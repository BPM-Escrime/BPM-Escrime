/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : combats de compétition importés d'un `.bpm`.
 * Écriture des combats (idempotente : index unique club · épreuve · match), séance fictive par
 * épreuve (kind « competition »), palmarès, correspondances tireur → membre, annulation d'un import.
 * Aucune lecture d'épreuve ici (voir competitionSourceRepo).
 * Licensed under GPL-3.0
 */
import { v4 as uuidv4 } from 'uuid';
import type {
  ClubCompetitionImport,
  ClubCompetitionRef,
  ClubCompetitionResult,
} from '../../shared/types/club';
import type { ClubWeaponCode } from '../../shared/utils/clubWeapon';
import type { ConvertedBout } from '../../shared/domain/club/competitionBouts';
import type { SqlExecutor } from './sqlExecutor';

/** Épreuve à écrire : identité, date, arme, combats retenus et palmarès des membres */
export interface CompetitionToWrite {
  ref: string;
  title: string;
  date: string;
  weapon?: ClubWeaponCode;
  category?: string;
  bouts: ConvertedBout[];
  results: { memberId: string; rank?: number; participants: number }[];
}

export interface CompetitionImportInput {
  clubId: string;
  fileName: string;
  fileHash: string;
  competitions: CompetitionToWrite[];
  /** Combats écartés à la conversion (compte rendu) */
  skipped: number;
  /** Correspondances validées : clé du tireur → membre (null : tireur ignoré) */
  mappings: Record<string, string | null>;
}

export interface CompetitionImportReport {
  import: ClubCompetitionImport;
  /** Combats déjà présents (ré-import), non ajoutés */
  duplicates: number;
  /** Vrai : le fichier avait déjà été importé, rien n'est écrit */
  alreadyImported: boolean;
}

interface ImportRow {
  id: string;
  club_id: string;
  file_name: string;
  file_hash: string;
  imported_at: string;
  competitions: string;
  bouts: number;
  members: number;
  skipped: number;
}

interface ResultRow {
  id: string;
  club_id: string;
  import_id: string;
  member_id: string;
  competition_ref: string;
  title: string;
  date: string;
  weapon: string | null;
  category: string | null;
  rank: number | null;
  participants: number;
}

const WEAPONS = new Set(['E', 'F', 'S', 'L', 'A']);
const MAX_MAPPINGS = 5000;

function parseCompetitions(raw: string): ClubCompetitionRef[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? (v as ClubCompetitionRef[]) : [];
  } catch {
    return [];
  }
}

function rowToImport(r: ImportRow): ClubCompetitionImport {
  return {
    id: r.id,
    clubId: r.club_id,
    fileName: r.file_name,
    fileHash: r.file_hash,
    importedAt: r.imported_at,
    competitions: parseCompetitions(r.competitions),
    bouts: r.bouts,
    members: r.members,
    skipped: r.skipped,
  };
}

function rowToResult(r: ResultRow): ClubCompetitionResult {
  return {
    id: r.id,
    clubId: r.club_id,
    importId: r.import_id,
    memberId: r.member_id,
    competitionRef: r.competition_ref,
    title: r.title,
    date: r.date,
    weapon: r.weapon && WEAPONS.has(r.weapon) ? (r.weapon as ClubWeaponCode) : undefined,
    category: r.category ?? undefined,
    rank: r.rank ?? undefined,
    participants: r.participants,
  };
}

export class ClubCompetitionRepo {
  constructor(private readonly sql: SqlExecutor) {}

  private ensureOpen(): void {
    if (!this.sql.db) throw new Error('Database not open');
  }

  /** Imports du club, du plus récent au plus ancien */
  public listImports(clubId: string): ClubCompetitionImport[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<ImportRow>(
        'SELECT * FROM club_competition_imports WHERE club_id = ? ORDER BY imported_at DESC, id',
        [clubId]
      )
      .map(r => ({ ...rowToImport(r), results: this.listResultsOfImport(r.id) }));
  }

  private listResultsOfImport(importId: string): ClubCompetitionResult[] {
    return this.sql
      .queryAll<ResultRow>(
        'SELECT * FROM club_competition_results WHERE import_id = ? ORDER BY date DESC, title',
        [importId]
      )
      .map(rowToResult);
  }

  public findImportByHash(clubId: string, fileHash: string): ClubCompetitionImport | null {
    if (!this.sql.db) return null;
    const r = this.sql.queryOne<ImportRow>(
      'SELECT * FROM club_competition_imports WHERE club_id = ? AND file_hash = ?',
      [clubId, fileHash]
    );
    return r ? rowToImport(r) : null;
  }

  /** Épreuves déjà importées (référence → true), pour signaler un ré-import */
  public importedRefs(clubId: string): Set<string> {
    const refs = new Set<string>();
    for (const imp of this.listImports(clubId)) for (const c of imp.competitions) refs.add(c.ref);
    return refs;
  }

  /** Palmarès d'un membre, du plus récent au plus ancien */
  public listResults(clubId: string, memberId?: string): ClubCompetitionResult[] {
    if (!this.sql.db) return [];
    const where = memberId ? 'club_id = ? AND member_id = ?' : 'club_id = ?';
    const params = memberId ? [clubId, memberId] : [clubId];
    return this.sql
      .queryAll<ResultRow>(
        `SELECT * FROM club_competition_results WHERE ${where} ORDER BY date DESC, title`,
        params
      )
      .map(rowToResult);
  }

  /** Correspondances gardées : clé du tireur → membre ou null (ignoré) */
  public getMappings(clubId: string): Record<string, string | null> {
    if (!this.sql.db) return {};
    const out: Record<string, string | null> = {};
    for (const r of this.sql.queryAll<{ fencer_key: string; member_id: string | null }>(
      'SELECT fencer_key, member_id FROM club_import_mappings WHERE club_id = ?',
      [clubId]
    )) {
      out[r.fencer_key] = r.member_id;
    }
    return out;
  }

  /**
   * Écrit un import en une transaction. Le même fichier (empreinte) déjà importé : rien n'est écrit.
   * Un combat déjà présent (même club, épreuve et match) est compté en doublon, pas ajouté.
   */
  public writeImport(input: CompetitionImportInput): CompetitionImportReport {
    this.ensureOpen();
    const club = this.sql.queryOne<{ id: string }>('SELECT id FROM clubs WHERE id = ?', [
      input.clubId,
    ]);
    if (!club) throw new Error('Club inconnu');
    const existing = this.findImportByHash(input.clubId, input.fileHash);
    if (existing) return { import: existing, duplicates: 0, alreadyImported: true };

    return this.sql.transaction(() => {
      const now = new Date().toISOString();
      const importId = uuidv4();
      const refs: ClubCompetitionRef[] = [];
      const memberIds = new Set<string>();
      let added = 0;
      let duplicates = 0;
      for (const comp of input.competitions) {
        // Séance fictive de l'épreuve : fermée, sans présences, hors plan (kind « competition »)
        const sessionId = uuidv4();
        this.sql.run(
          `INSERT INTO club_sessions (id, club_id, date, label, weapon, weapons, strip_count, status,
             kind, opened_at, closed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, 'closed', 'competition', ?, ?, ?, ?)`,
          [
            sessionId,
            input.clubId,
            comp.date,
            comp.title,
            comp.weapon ?? null,
            comp.weapon ?? null,
            now,
            now,
            now,
            now,
          ]
        );
        refs.push({
          ref: comp.ref,
          title: comp.title,
          date: comp.date,
          weapon: comp.weapon,
          sessionId,
        });
        for (const b of comp.bouts) {
          const r = this.sql.run(
            `INSERT OR IGNORE INTO club_bouts (id, club_id, session_id, date, strip, member_a_id,
               member_b_id, score_a, score_b, max_score, winner_id, status, entry_mode, weapon,
               finished_at, duration, zones_a, zones_b, cards_a, cards_b, source, competition_ref,
               source_match_id, phase, opponent_name, opponent_club, opponent_license,
               salves_a, salves_b, created_at, updated_at)
             VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 'finished', 'master', ?, ?, ?, ?, ?, ?, ?,
               'competition', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              uuidv4(),
              input.clubId,
              sessionId,
              comp.date,
              b.memberAId,
              b.memberBId,
              b.scoreA,
              b.scoreB,
              b.maxScore,
              b.winnerId,
              comp.weapon ?? null,
              comp.date,
              b.duration ?? null,
              b.zonesA ?? null,
              b.zonesB ?? null,
              b.cardsA ?? null,
              b.cardsB ?? null,
              comp.ref,
              b.sourceMatchId,
              b.phase,
              b.opponent?.name ?? null,
              b.opponent?.club ?? null,
              b.opponent?.license ?? null,
              b.salvesA ?? null,
              b.salvesB ?? null,
              now,
              now,
            ]
          );
          if (r.changes > 0) {
            added++;
            if (b.memberAId) memberIds.add(b.memberAId);
            if (b.memberBId) memberIds.add(b.memberBId);
          } else {
            duplicates++;
          }
        }
        for (const res of comp.results) {
          memberIds.add(res.memberId);
          this.sql.run(
            `INSERT OR IGNORE INTO club_competition_results (id, club_id, import_id, member_id,
               competition_ref, title, date, weapon, category, rank, participants)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              uuidv4(),
              input.clubId,
              importId,
              res.memberId,
              comp.ref,
              comp.title,
              comp.date,
              comp.weapon ?? null,
              comp.category ?? null,
              res.rank ?? null,
              res.participants,
            ]
          );
        }
      }
      this.sql.run(
        `INSERT INTO club_competition_imports (id, club_id, file_name, file_hash, imported_at,
           competitions, bouts, members, skipped) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          importId,
          input.clubId,
          input.fileName.slice(0, 255),
          input.fileHash,
          now,
          JSON.stringify(refs),
          added,
          memberIds.size,
          input.skipped,
        ]
      );
      // Seules les associations à un membre sont gardées : un tireur ignoré (adversaire hors club)
      // ne laisse aucun nom hors de son combat (RGPD, docs/adr/0100)
      for (const [key, memberId] of Object.entries(input.mappings).slice(0, MAX_MAPPINGS)) {
        if (memberId === null) continue;
        this.sql.run(
          `INSERT OR REPLACE INTO club_import_mappings (club_id, fencer_key, member_id, updated_at)
           VALUES (?, ?, ?, ?)`,
          [input.clubId, key.slice(0, 300), memberId, now]
        );
      }
      return {
        import: rowToImport(
          this.sql.queryOne<ImportRow>('SELECT * FROM club_competition_imports WHERE id = ?', [
            importId,
          ])!
        ),
        duplicates,
        alreadyImported: false,
      };
    });
  }

  /** Annule un import : combats, palmarès, séances fictives et l'import lui-même */
  public deleteImport(importId: string): ClubCompetitionImport | null {
    this.ensureOpen();
    const r = this.sql.queryOne<ImportRow>('SELECT * FROM club_competition_imports WHERE id = ?', [
      importId,
    ]);
    if (!r) return null;
    const imp = rowToImport(r);
    this.sql.transaction(() => {
      for (const c of imp.competitions) {
        this.sql.run('DELETE FROM club_bouts WHERE session_id = ? AND club_id = ?', [
          c.sessionId,
          imp.clubId,
        ]);
        this.sql.run(`DELETE FROM club_sessions WHERE id = ? AND kind = 'competition'`, [
          c.sessionId,
        ]);
      }
      this.sql.run('DELETE FROM club_competition_results WHERE import_id = ?', [importId]);
      this.sql.run('DELETE FROM club_competition_imports WHERE id = ?', [importId]);
    });
    return imp;
  }
}
