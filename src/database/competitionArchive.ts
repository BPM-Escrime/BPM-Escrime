/**
 * BPM - Escrime - Archive .bpm d'une compétition (#1117)
 * Un .bpm est une base SQLite. L'export n'y garde qu'une compétition ; l'ouverture
 * fusionne ses compétitions dans la base active (état d'avancement compris)
 * au lieu de remplacer la base.
 * Licensed under GPL-3.0
 */

import type Database from 'better-sqlite3-multiple-ciphers';

type Db = Database.Database;

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** « ?, ?, ? » pour une liste de paramètres */
const marks = (values: readonly unknown[]) => values.map(() => '?').join(', ');

const listTables = (db: Db, schema: string): string[] =>
  (
    db
      .prepare(
        `SELECT name FROM ${schema}.sqlite_master
         WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'`
      )
      .all() as { name: string }[]
  ).map(r => r.name);

/**
 * Tables que l'ouverture d'une archive ne fusionne pas : les réglages du poste restent ceux du
 * poste (docs/adr/0108 § 1, comme la restauration, ADR-0106 § 2). Règlements artistiques du poste
 * aussi : ils s'échangent par `.choreg`, validés, sans rien écraser (docs/adr/0125 § 4).
 */
const NOT_MERGED_TABLES = new Set(['app_settings', 'rules_profiles']);

/** Mode Club : `clubs` et toutes les tables `club_*` (docs/adr/0108 § 3), y compris les futures */
const isClubTable = (name: string): boolean => name === 'clubs' || name.startsWith('club_');

/**
 * Le vocabulaire de chorégraphie du poste (clé vide) reste au poste : la même clé sur tous les
 * postes ferait écraser celui qui ouvre l'archive.
 */
const STATION_VOCABULARY = 'choreography_vocabularies';
const STATION_ROWS = `club_id = ''`;

const listColumns = (db: Db, schema: string, table: string): string[] =>
  (db.prepare(`PRAGMA ${schema}.table_info(${quote(table)})`).all() as { name: string }[]).map(
    r => r.name
  );

/** Ordre parents → enfants selon les clés étrangères (REPLACE d'un parent purge ses enfants) */
const sortByDependencies = (db: Db, tables: string[]): string[] => {
  const set = new Set(tables);
  const parents = new Map<string, string[]>();
  for (const t of tables) {
    const fks = db.prepare(`PRAGMA foreign_key_list(${quote(t)})`).all() as { table: string }[];
    parents.set(
      t,
      fks.map(f => f.table).filter(p => p !== t && set.has(p))
    );
  }
  const sorted: string[] = [];
  const seen = new Set<string>();
  const visit = (t: string, stack: Set<string>) => {
    if (seen.has(t) || stack.has(t)) return;
    stack.add(t);
    for (const p of parents.get(t) ?? []) visit(p, stack);
    stack.delete(t);
    seen.add(t);
    sorted.push(t);
  };
  for (const t of tables) visit(t, new Set());
  return sorted;
};

/**
 * Supprime les lignes orphelines (clé étrangère vers un parent absent) jusqu'à stabilité.
 * Un .bpm peut en contenir (export depuis une base déjà incohérente) : sans purge,
 * le contrôle différé échoue au commit (« FOREIGN KEY constraint failed »).
 */
const pruneForeignKeyViolations = (db: Db): void => {
  for (let pass = 0; pass < 10; pass++) {
    const violations = db.prepare('PRAGMA foreign_key_check').all() as {
      table: string;
      rowid: number | null;
    }[];
    if (violations.length === 0) return;
    let removed = 0;
    for (const v of violations) {
      if (v.rowid == null) continue;
      removed += db.prepare(`DELETE FROM ${quote(v.table)} WHERE rowid = ?`).run(v.rowid).changes;
    }
    if (removed === 0) return;
  }
};

/** Tables propres à une journée (`event_day_id`), sans les arbitres */
const DAY_TABLES = [
  'competition_day_splits',
  'event_day_unavailability',
  'event_day_plan_versions',
  'event_day_plan_pins',
  'event_day_strip_rules',
] as const;

/** Données du Mode Club sans le préfixe `club_` (docs/adr/0027) */
const CLUB_DOCUMENT_TABLES = ['choreographies', 'choreography_vocabularies'] as const;

/** Table présente dans le seul fichier d'un événement (docs/adr/0117 § 1) */
const EVENT_MANIFEST = 'bpm_event_manifest';

/**
 * Supprime poules, matchs et signatures des autres compétitions : ces tables n'ont
 * pas de `competition_id`. Sans cela, le .bpm embarque les matchs des autres
 * compétitions et leur ouverture écrase leurs scores dans la base active.
 * Les matchs de tableau (`table_id` = compétition) sont conservés même sans tireur
 * (tours à venir, places vides) : ils font partie de l'état à restaurer.
 */
const pruneUnownedRows = (
  db: Db,
  competitionIds: readonly string[],
  dayIds?: readonly string[]
): void => {
  const tables = new Set(listTables(db, 'main'));
  const has = (...names: string[]) => names.every(n => tables.has(n));
  if (has('event_days', 'competitions')) {
    // Journées gardées : celles demandées, sinon celles des épreuves gardées (#1714) ; plan
    // publié (docs/adr/0079), indisponibilités et règles de pistes les suivent
    const kept = dayIds
      ? dayIds.map(id => `'${id.replace(/'/g, "''")}'`).join(', ')
      : `SELECT event_day_id FROM competitions WHERE event_day_id IS NOT NULL${
          has('competition_day_splits')
            ? ' UNION SELECT event_day_id FROM competition_day_splits'
            : ''
        }`;
    for (const t of [...DAY_TABLES, 'event_day_referees']) {
      if (has(t)) db.exec(`DELETE FROM ${t} WHERE event_day_id NOT IN (${kept})`);
    }
    db.exec(`DELETE FROM event_days WHERE id NOT IN (${kept})`);
  }
  if (has('pools', 'phases')) {
    db.exec('DELETE FROM pools WHERE phase_id NOT IN (SELECT id FROM phases)');
  }
  if (has('pool_fencers', 'pools')) {
    db.exec('DELETE FROM pool_fencers WHERE pool_id NOT IN (SELECT id FROM pools)');
  }
  if (has('pool_signatures', 'pools')) {
    db.exec('DELETE FROM pool_signatures WHERE pool_id NOT IN (SELECT id FROM pools)');
  }
  if (has('matches', 'pools', 'fencers')) {
    const bracket = has('bracket_nodes')
      ? 'OR id IN (SELECT match_id FROM bracket_nodes WHERE match_id IS NOT NULL)'
      : '';
    const hasTableId = listColumns(db, 'main', 'matches').includes('table_id');
    db.prepare(
      `DELETE FROM matches WHERE NOT (
         ${hasTableId ? `COALESCE(table_id IN (${marks(competitionIds)}), 0) OR` : ''}
         COALESCE(pool_id IN (SELECT id FROM pools), 0)
         OR COALESCE(fencer_a_id IN (SELECT id FROM fencers), 0)
         OR COALESCE(fencer_b_id IN (SELECT id FROM fencers), 0)
         ${bracket}
       )`
    ).run(...(hasTableId ? competitionIds : []));
  }
  // Sans clé étrangère vers matches (ADR-0104) : le tireur dit à quelle épreuve est le carton
  if (has('match_cards', 'fencers')) {
    db.exec('DELETE FROM match_cards WHERE fencer_id NOT IN (SELECT id FROM fencers)');
  }
  if (has('de_match_signatures', 'matches')) {
    db.exec('DELETE FROM de_match_signatures WHERE match_id NOT IN (SELECT id FROM matches)');
  }
};

/**
 * Retire d'une copie de base tout ce qui n'est pas des compétitions données : autres
 * compétitions, lignes portant un autre `competition_id`, réglages du poste et Mode Club
 * (docs/adr/0108 § 3). `dayIds` : journées gardées (défaut : celles des compétitions).
 */
function keepOnly(db: Db, competitionIds: readonly string[], dayIds?: readonly string[]): void {
  const others = competitionIds.length ? `NOT IN (${marks(competitionIds)})` : 'IS NOT NULL';
  db.pragma('foreign_keys = ON');
  db.transaction(() => {
    db.pragma('defer_foreign_keys = ON');
    db.prepare(
      `DELETE FROM pool_signatures WHERE pool_id IN (
         SELECT p.id FROM pools p JOIN phases ph ON p.phase_id = ph.id WHERE ph.competition_id ${others}
       )`
    ).run(...competitionIds);
    for (const table of listTables(db, 'main')) {
      if (table === 'competitions') continue;
      if (listColumns(db, 'main', table).includes('competition_id')) {
        db.prepare(`DELETE FROM ${quote(table)} WHERE competition_id ${others}`).run(
          ...competitionIds
        );
      }
    }
    db.prepare(`DELETE FROM competitions WHERE id ${others}`).run(...competitionIds);
    // Réglages du poste et Mode Club n'ont aucun lien avec l'épreuve : ils ne sortent pas
    // avec son fichier (docs/adr/0108 § 3). Pas de clé étrangère vers ces tables.
    for (const table of listTables(db, 'main')) {
      if (NOT_MERGED_TABLES.has(table) || isClubTable(table)) {
        db.prepare(`DELETE FROM ${quote(table)}`).run();
      } else if (table === STATION_VOCABULARY) {
        db.prepare(`DELETE FROM ${quote(table)} WHERE ${STATION_ROWS}`).run();
      }
    }
    pruneUnownedRows(db, competitionIds, dayIds);
    pruneForeignKeyViolations(db);
  })();
}

/** Copie réduite à une seule compétition (#1117) */
export function keepOnlyCompetition(db: Db, competitionId: string): void {
  keepOnly(db, [competitionId]);
}

/** Épreuve répartie (docs/adr/0119 §8) : toutes ses journées partent avec l'une d'elles */
function withSplitDays(db: Db, dayIds: readonly string[]): string[] {
  const days = new Set(dayIds);
  if (!listTables(db, 'main').includes('competition_day_splits')) return [...days];
  const links = db
    .prepare(
      `SELECT c.id, c.event_day_id AS day FROM competitions c
         JOIN competition_day_splits s ON s.competition_id = c.id
       UNION SELECT competition_id, event_day_id FROM competition_day_splits`
    )
    .all() as { id: string; day: string }[];
  for (let size = 0; size !== days.size;) {
    size = days.size;
    const touched = new Set(links.filter(l => days.has(l.day)).map(l => l.id));
    for (const l of links) if (touched.has(l.id) && l.day) days.add(l.day);
  }
  return [...days];
}

/**
 * Copie réduite aux journées données et à leurs épreuves, avec les seules salles qu'elles
 * utilisent, et marquée comme fichier d'événement (docs/adr/0117 § 1, § 2)
 */
export function keepOnlyEventDays(db: Db, requested: readonly string[]): void {
  const dayIds = withSplitDays(db, requested);
  const competitionIds = (
    db
      .prepare(`SELECT id FROM competitions WHERE event_day_id IN (${marks(dayIds)})`)
      .all(...dayIds) as { id: string }[]
  ).map(r => r.id);
  // Journée sans salle désignée : celle par défaut, écrite pour voyager avec elle
  db.prepare(
    `UPDATE event_days SET venue_id = (SELECT id FROM venues WHERE is_default = 1)
     WHERE venue_id IS NULL AND id IN (${marks(dayIds)})`
  ).run(...dayIds);
  keepOnly(db, competitionIds, dayIds);
  db.transaction(() => {
    // Chorégraphies du Mode Club (docs/adr/0027, 0117 § 2)
    const present = new Set(listTables(db, 'main'));
    for (const t of CLUB_DOCUMENT_TABLES) if (present.has(t)) db.exec(`DELETE FROM ${t}`);
    const used = `SELECT venue_id FROM event_days WHERE venue_id IS NOT NULL
      UNION SELECT venue_id FROM competitions WHERE venue_id IS NOT NULL`;
    db.exec(`DELETE FROM venue_strips WHERE venue_id NOT IN (${used})`);
    db.exec(`DELETE FROM venues WHERE id NOT IN (${used})`);
    db.exec(
      `CREATE TABLE ${EVENT_MANIFEST} (version INTEGER NOT NULL, event_day_id TEXT NOT NULL)`
    );
    const add = db.prepare(`INSERT INTO ${EVENT_MANIFEST} VALUES (1, ?)`);
    for (const id of dayIds) add.run(id);
  })();
}

/**
 * Règles d'ouverture d'un fichier d'événement (docs/adr/0117 § 4), autour de la copie : salles
 * du poste gardées, journées remplacées, arbitres de journée du poste gardés sauf même licence.
 */
function eventMergeRules(db: Db, schema: string) {
  const days = `(SELECT event_day_id FROM ${schema}.${EVENT_MANIFEST})`;
  const venues = new Set(
    (db.prepare('SELECT id FROM main.venues').all() as { id: string }[]).map(r => r.id)
  );
  const hasDefault = !!db.prepare('SELECT 1 FROM main.venues WHERE is_default = 1').get();
  const local = db
    .prepare(
      `SELECT * FROM main.event_day_referees WHERE event_day_id IN ${days}
         AND id NOT IN (SELECT id FROM ${schema}.event_day_referees)`
    )
    .all() as Array<Record<string, unknown>>;
  const sameLicense = db.prepare(
    `SELECT id FROM ${schema}.event_day_referees
     WHERE event_day_id = ? AND license = ? AND license != ''`
  );
  // Arbitres du poste gardés (sans jumeau par licence) : leurs indisponibilités le sont aussi
  const kept = local.filter(r => !sameLicense.get(r.event_day_id, r.license ?? ''));
  const windows = kept.flatMap(
    r =>
      db
        .prepare('SELECT * FROM main.event_day_unavailability WHERE day_referee_id = ?')
        .all(r.id) as Array<Record<string, unknown>>
  );
  // Épreuves réparties du poste absentes du fichier : répartition gardée (docs/adr/0117 § 4)
  const splits = db
    .prepare(
      `SELECT * FROM main.competition_day_splits
       WHERE competition_id NOT IN (SELECT id FROM ${schema}.competitions)`
    )
    .all() as Array<Record<string, unknown>>;
  const insert = (table: string, row: Record<string, unknown>) => {
    const cols = Object.keys(row);
    db.prepare(
      `INSERT OR IGNORE INTO main.${table} (${cols.map(quote).join(', ')}) VALUES (${marks(cols)})`
    ).run(...cols.map(c => row[c]));
  };
  return {
    /** Journée remplacée : ce qu'elle porte sur le poste part avec elle */
    before(): void {
      for (const t of DAY_TABLES) db.exec(`DELETE FROM main.${t} WHERE event_day_id IN ${days}`);
    },
    /** Copie des salles : seules les absentes, sans seconde salle par défaut */
    copyVenues(table: string, cols: string[]): boolean {
      if (table !== 'venues' && table !== 'venue_strips') return false;
      const key = table === 'venues' ? 'id' : 'venue_id';
      const select = cols.map(c => (c === 'is_default' && hasDefault ? '0' : quote(c))).join(', ');
      const rows = db.prepare(`SELECT DISTINCT ${key} AS id FROM ${schema}.${table}`).all() as {
        id: string;
      }[];
      const add = db.prepare(
        `INSERT INTO main.${table} (${cols.map(quote).join(', ')})
         SELECT ${select} FROM ${schema}.${table} WHERE ${key} = ?`
      );
      for (const { id } of rows) if (!venues.has(id)) add.run(id);
      return true;
    },
    after(): void {
      for (const row of splits) insert('competition_day_splits', row);
      for (const referee of local) {
        const twin = sameLicense.get(referee.event_day_id, referee.license ?? '') as
          { id: string } | undefined;
        if (twin) {
          db.prepare('UPDATE main.referees SET day_referee_id = ? WHERE day_referee_id = ?').run(
            twin.id,
            referee.id
          );
          db.prepare('DELETE FROM main.event_day_referees WHERE id = ?').run(referee.id);
        } else {
          insert('event_day_referees', referee);
        }
      }
      for (const window of windows) insert('event_day_unavailability', window);
    },
  };
}

/**
 * Fusionne la base attachée sous `schema` dans la base principale.
 * Les lignes de même identifiant sont remplacées : rouvrir un .bpm restaure
 * l'état sauvegardé. Renvoie les identifiants des compétitions importées.
 * `deleteCompetition` purge au préalable une compétition déjà présente.
 */
export function mergeAttachedDatabase(
  db: Db,
  schema: string,
  deleteCompetition: (id: string) => void
): string[] {
  const ids = (db.prepare(`SELECT id FROM ${schema}.competitions`).all() as { id: string }[]).map(
    r => r.id
  );
  const mainTables = new Set(listTables(db, 'main'));
  const tables = sortByDependencies(
    db,
    listTables(db, schema).filter(t => mainTables.has(t) && !NOT_MERGED_TABLES.has(t))
  );

  const isEvent = !!db
    .prepare(`SELECT 1 FROM ${schema}.sqlite_master WHERE type = 'table' AND name = ?`)
    .get(EVENT_MANIFEST);

  db.transaction(() => {
    db.pragma('defer_foreign_keys = ON');
    const event = isEvent ? eventMergeRules(db, schema) : null;
    event?.before();
    for (const id of ids) {
      const exists = db.prepare('SELECT 1 FROM main.competitions WHERE id = ?').get(id);
      if (exists) deleteCompetition(id);
    }
    for (const table of tables) {
      const mainCols = new Set(listColumns(db, 'main', table));
      const cols = listColumns(db, schema, table).filter(c => mainCols.has(c));
      if (cols.length === 0 || event?.copyVenues(table, cols)) continue;
      const colList = cols.map(quote).join(', ');
      db.prepare(
        `INSERT OR REPLACE INTO main.${quote(table)} (${colList})
         SELECT ${colList} FROM ${schema}.${quote(table)}
         ${table === STATION_VOCABULARY ? `WHERE NOT (${STATION_ROWS})` : ''}`
      ).run();
    }
    event?.after();
    pruneForeignKeyViolations(db);
  })();
  return ids;
}
