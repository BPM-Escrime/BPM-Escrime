/**
 * BPM - Escrime - Migration 61 : arbitres d'une rencontre avec leur rôle (docs/adr/0084 §2,
 * #2428), table referee_assignments. SQL seul (le moteur de migration n'exécute que du SQL) ;
 * fichier à part : migrations.ts est plafonné (check:quality).
 *
 * Reprise, dans l'ordre (une rencontre déjà reprise n'est plus touchée ; JSON invalide ignoré) :
 * 1. poules de l'état de session (tour courant et tours clos) : premier P, suivants A ; poule
 *    dédoublée : un P par piste, dans l'ordre des pistes (docs/adr/0074 §5) ;
 * 2. poules en base sans état de session : `pools.referee_ids` (liste JSON valide), sinon
 *    `pools.referee_id` ; poule dédoublée (matchs sur plusieurs pistes) : un P par piste ;
 * 3. matchs de poule : `referee` de l'état de session, puis `matches.referee_id`, en P, quand il
 *    diffère du principal de sa poule (de sa piste, même s'il est le principal d'une autre) :
 *    affectation propre au match ; sinon le match reprend les arbitres de sa poule ;
 * 4. matchs de tableau de l'état de session (tableau unique, tableaux de classement, consolante,
 *    tableaux des groupes, tableaux arrêtés clos de `stageHistory`) : `referee` en P, les autres
 *    de `referees` en A, dans l'ordre. Un identifiant présent à la fois dans le tableau en cours
 *    et dans une étape close (identifiants déterministes) : le tableau en cours d'abord, puis
 *    l'étape la plus récente. Le principal d'un match de tableau est repris de l'état de
 *    session et non de `matches.referee_id` : un tableau tiré de nouveau garde en base l'ancien arbitre de la case
 *    (l'enregistrement du tableau ne le remet pas à zéro), l'état de session seul fait foi ;
 * 5. `matches.referee_id` des matchs de tableau repris : recalé sur le P de la table, NULL sinon.
 * Arbitre absent de l'épreuve, ou épreuve absente : ligne ignorée (clés étrangères).
 * Licensed under GPL-3.0
 */
import type { Migration } from './index';

/** JSON de `x` s'il est valide et du type attendu, sinon une valeur vide (jamais d'erreur) */
const jsonOr = (x: string, type: 'array' | 'object', empty: string) =>
  `CASE WHEN json_valid(${x}) THEN CASE WHEN json_type(${x}) = '${type}' THEN ${x} ELSE '${empty}' END ELSE '${empty}' END`;

/** Identifiant d'un arbitre rangé en objet `{ id }` (ou en texte) dans un élément json_each */
const refId = (t: string) =>
  `CASE ${t}.type WHEN 'object' THEN json_extract(${t}.value, '$.id') WHEN 'text' THEN ${t}.value END`;

const KNOWN = `referee_id IN (SELECT id FROM referees)`;

const INSERT = `INSERT OR IGNORE INTO referee_assignments
  (competition_id, target_kind, target_id, referee_id, role, strip, position)`;

/** États de session lisibles et poules qu'ils portent (tour courant, tours clos) */
const SESSION_POOLS = `
WITH ss AS (
  SELECT competition_id, state_json AS js FROM session_state
  WHERE json_valid(state_json) AND json_type(state_json) = 'object'
    AND competition_id IN (SELECT id FROM competitions)
),
sp AS (
  SELECT ss.competition_id, p.value AS pool
  FROM ss, json_each(${jsonOr(`json_extract(ss.js, '$.pools')`, 'array', '[]')}) p
  WHERE p.type = 'object'
  UNION ALL
  SELECT ss.competition_id, p.value
  FROM ss, json_each(${jsonOr(`json_extract(ss.js, '$.poolHistory')`, 'array', '[]')}) h,
    json_each(CASE WHEN h.type = 'array' THEN h.value ELSE '[]' END) p
  WHERE p.type = 'object'
),
spool AS (
  SELECT competition_id, pool, json_extract(pool, '$.id') AS pool_id,
    CASE WHEN json_type(pool, '$.strips') = 'array' AND json_array_length(pool, '$.strips') > 1
      THEN json_array_length(pool, '$.strips') ELSE 0 END AS width
  FROM sp WHERE json_type(pool, '$.id') = 'text'
)`;

/** Matchs de tableau de l'état de session : tableau, classement, consolante, groupes */
const SESSION_TABLEAU = `
WITH ss AS (
  SELECT competition_id, state_json AS js FROM session_state
  WHERE json_valid(state_json) AND json_type(state_json) = 'object'
    AND competition_id IN (SELECT id FROM competitions)
),
slot AS (
  SELECT competition_id, js AS t FROM ss
  UNION ALL
  SELECT ss.competition_id, g.value
  FROM ss, json_each(${jsonOr(`json_extract(ss.js, '$.groupTableaux')`, 'object', '{}')}) g
  WHERE g.type = 'object'
),
list AS (
  SELECT competition_id, json_extract(t, '$.tableauMatches') AS ms, 0 AS prio FROM slot
  UNION ALL
  SELECT slot.competition_id, json_extract(b.value, '$.matches'), 0
  FROM slot, json_each(${jsonOr(`json_extract(slot.t, '$.consolationBrackets')`, 'array', '[]')}) b
  WHERE b.type = 'object'
  UNION ALL
  SELECT competition_id, json_extract(t, '$.plate.matches'), 0 FROM slot
  WHERE json_type(t, '$.plate') = 'object'
  UNION ALL
  -- Tableaux arrêtés clos (ADR-0037) : après le tableau en cours, le plus récent d'abord
  SELECT slot.competition_id, json_extract(st.value, '$.matches'),
    json_array_length(${jsonOr(`json_extract(slot.t, '$.stageHistory')`, 'array', '[]')}) - st.key
  FROM slot, json_each(${jsonOr(`json_extract(slot.t, '$.stageHistory')`, 'array', '[]')}) st
  WHERE st.type = 'object' AND json_extract(st.value, '$.kind') = 'tableau'
),
cand AS (
  SELECT list.competition_id, m.value AS match, list.prio,
    list.competition_id || '-' || json_extract(m.value, '$.id') AS target_id,
    CASE json_type(m.value, '$.referee') WHEN 'object' THEN json_extract(m.value, '$.referee.id')
      WHEN 'text' THEN json_extract(m.value, '$.referee') END AS principal
  FROM list, json_each(${jsonOr('list.ms', 'array', '[]')}) m
  WHERE m.type = 'object' AND json_type(m.value, '$.id') IN ('text', 'integer')
),
-- Identifiant présent plusieurs fois (identifiants déterministes) : une seule source retenue
tm AS (
  SELECT competition_id, match, target_id, principal FROM (
    SELECT cand.*, ROW_NUMBER() OVER (PARTITION BY target_id ORDER BY prio) AS rn FROM cand
  ) WHERE rn = 1
)`;

/** Instructions de la migration 61, dans l'ordre */
export const REFEREE_ASSIGNMENTS_SQL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS referee_assignments (
    competition_id TEXT NOT NULL,
    target_kind TEXT NOT NULL CHECK (target_kind IN ('pool', 'match')),
    target_id TEXT NOT NULL,
    referee_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('P', 'A', 'V')),
    strip INTEGER NOT NULL DEFAULT 0 CHECK (strip >= 0),
    position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
    PRIMARY KEY (target_kind, target_id, referee_id),
    FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
    FOREIGN KEY (referee_id) REFERENCES referees(id) ON DELETE CASCADE
  )`,
  // Un seul principal par rencontre et par piste, un seul arbitre vidéo par rencontre
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_referee_assignments_principal
    ON referee_assignments (target_kind, target_id, strip) WHERE role = 'P'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_referee_assignments_video
    ON referee_assignments (target_kind, target_id) WHERE role = 'V'`,
  `CREATE INDEX IF NOT EXISTS idx_referee_assignments_competition
    ON referee_assignments (competition_id)`,
  // 1. Poules de l'état de session
  `${SESSION_POOLS},
  pr AS (
    SELECT spool.competition_id, spool.pool_id, spool.width, CAST(r.key AS INTEGER) AS idx,
      ${refId('r')} AS referee_id
    FROM spool, json_each(${jsonOr(`json_extract(spool.pool, '$.referees')`, 'array', '[]')}) r
  )
  ${INSERT}
  SELECT competition_id, 'pool', pool_id, referee_id,
    CASE WHEN width > 0 OR idx = 0 THEN 'P' ELSE 'A' END,
    CASE WHEN width > 0 THEN idx ELSE 0 END,
    CASE WHEN width > 0 OR idx = 0 THEN 0 ELSE idx - 1 END
  FROM pr
  WHERE ${KNOWN} AND (width = 0 OR idx < width)
    AND NOT EXISTS (SELECT 1 FROM referee_assignments a
      WHERE a.target_kind = 'pool' AND a.target_id = pr.pool_id)
  ORDER BY competition_id, pool_id, idx`,
  // 2. Poules en base sans arbitre repris de l'état de session
  `WITH dp AS (
    SELECT p.id AS pool_id, ph.competition_id, p.referee_id AS single,
      ${jsonOr('p.referee_ids', 'array', '')} AS list,
      (SELECT COUNT(DISTINCT m.strip) FROM matches m
        WHERE m.pool_id = p.id AND m.strip IS NOT NULL) AS width
    FROM pools p JOIN phases ph ON ph.id = p.phase_id
    WHERE ph.competition_id IN (SELECT id FROM competitions)
      AND NOT EXISTS (SELECT 1 FROM referee_assignments a
        WHERE a.target_kind = 'pool' AND a.target_id = p.id)
  ),
  ids AS (
    SELECT dp.competition_id, dp.pool_id, dp.width, CAST(j.key AS INTEGER) AS idx,
      j.value AS referee_id
    FROM dp, json_each(CASE WHEN dp.list = '' THEN '[]' ELSE dp.list END) j
    WHERE j.type = 'text'
    UNION ALL
    SELECT competition_id, pool_id, width, 0, single FROM dp
    WHERE single IS NOT NULL AND dp.list = ''
  )
  ${INSERT}
  SELECT competition_id, 'pool', pool_id, referee_id,
    CASE WHEN width > 1 OR idx = 0 THEN 'P' ELSE 'A' END,
    CASE WHEN width > 1 THEN idx ELSE 0 END,
    CASE WHEN width > 1 OR idx = 0 THEN 0 ELSE idx - 1 END
  FROM ids
  WHERE ${KNOWN} AND (width <= 1 OR idx < width)
  ORDER BY competition_id, pool_id, idx`,
  // 3a. Matchs de poule de l'état de session : arbitre propre, s'il diffère de celui de sa piste
  `${SESSION_POOLS},
  pm AS (
    SELECT spool.competition_id, spool.pool_id, spool.width, spool.pool,
      json_extract(m.value, '$.id') AS match_id,
      json_extract(m.value, '$.strip') AS match_strip,
      CASE json_type(m.value, '$.referee') WHEN 'object' THEN json_extract(m.value, '$.referee.id')
        WHEN 'text' THEN json_extract(m.value, '$.referee') END AS referee_id
    FROM spool, json_each(${jsonOr(`json_extract(spool.pool, '$.matches')`, 'array', '[]')}) m
    WHERE m.type = 'object' AND json_type(m.value, '$.id') = 'text'
  ),
  ps AS (
    SELECT pm.*,
      CASE WHEN width > 0 THEN (SELECT CAST(s.key AS INTEGER) FROM json_each(pm.pool, '$.strips') s
        WHERE s.value = pm.match_strip LIMIT 1) ELSE 0 END AS series
    FROM pm
  )
  ${INSERT}
  SELECT competition_id, 'match', match_id, referee_id, 'P', 0, 0
  FROM ps
  WHERE ${KNOWN}
    AND NOT EXISTS (SELECT 1 FROM referee_assignments a
      WHERE a.target_kind = 'match' AND a.target_id = ps.match_id)
    AND referee_id IS NOT (SELECT a.referee_id FROM referee_assignments a
      WHERE a.target_kind = 'pool' AND a.target_id = ps.pool_id AND a.role = 'P'
        AND a.strip = ps.series)`,
  // 3b. Matchs de poule en base : même règle, principal de sa piste (rang de la piste du match
  // parmi celles de la poule, croissantes ; 0 pour une poule ordinaire). Arbitre égal au
  // principal d'une autre piste : affectation propre, gardée
  `WITH dm AS (
    SELECT ph.competition_id, m.id, m.pool_id, m.referee_id,
      CASE WHEN m.strip IS NULL THEN 0 ELSE (SELECT COUNT(DISTINCT m2.strip) FROM matches m2
        WHERE m2.pool_id = m.pool_id AND m2.strip < m.strip) END AS series
    FROM matches m
    JOIN pools p ON p.id = m.pool_id
    JOIN phases ph ON ph.id = p.phase_id
    WHERE m.referee_id IS NOT NULL AND m.referee_id IN (SELECT id FROM referees)
      AND ph.competition_id IN (SELECT id FROM competitions)
  )
  ${INSERT}
  SELECT competition_id, 'match', id, referee_id, 'P', 0, 0
  FROM dm
  WHERE NOT EXISTS (SELECT 1 FROM referee_assignments a
      WHERE a.target_kind = 'match' AND a.target_id = dm.id)
    AND referee_id IS NOT (SELECT a.referee_id FROM referee_assignments a
      WHERE a.target_kind = 'pool' AND a.target_id = dm.pool_id AND a.role = 'P'
        AND a.strip = dm.series)`,
  // 4a. Matchs de tableau : principal
  `${SESSION_TABLEAU}
  ${INSERT}
  SELECT competition_id, 'match', target_id, principal, 'P', 0, 0
  FROM tm WHERE principal IN (SELECT id FROM referees)
    AND NOT EXISTS (SELECT 1 FROM referee_assignments a
      WHERE a.target_kind = 'match' AND a.target_id = tm.target_id)`,
  // 4b. Matchs de tableau : arbitres secondaires, dans l'ordre (#908)
  `${SESSION_TABLEAU},
  sec AS (
    SELECT tm.competition_id, tm.target_id, ${refId('r')} AS referee_id,
      CAST(r.key AS INTEGER) AS idx, tm.principal
    FROM tm, json_each(${jsonOr(`json_extract(tm.match, '$.referees')`, 'array', '[]')}) r
  ),
  ranked AS (
    SELECT competition_id, target_id, referee_id,
      ROW_NUMBER() OVER (PARTITION BY target_id ORDER BY idx) - 1 AS position
    FROM sec WHERE referee_id IS NOT principal AND ${KNOWN}
  )
  ${INSERT}
  SELECT competition_id, 'match', target_id, referee_id, 'A', 0, position
  FROM ranked ORDER BY target_id, position`,
  // 5. Colonne recopiée des matchs de tableau repris : le P de la table, NULL sinon (jamais
  // l'arbitre d'un tableau tiré auparavant, docs/adr/0084 §2)
  `${SESSION_TABLEAU}
  UPDATE matches SET referee_id = (SELECT a.referee_id FROM referee_assignments a
      WHERE a.target_kind = 'match' AND a.target_id = matches.id AND a.role = 'P' AND a.strip = 0)
  WHERE id IN (SELECT target_id FROM tm)`,
];

export const REFEREE_ASSIGNMENTS_MIGRATION: Migration = {
  version: 61,
  description:
    'Arbitres d’une rencontre avec leur rôle (P, A, V) : table referee_assignments, reprise des poules, des matchs et de l’état de session (docs/adr/0084, #2428)',
  up(db) {
    for (const sql of REFEREE_ASSIGNMENTS_SQL) db.run(sql);
  },
};
