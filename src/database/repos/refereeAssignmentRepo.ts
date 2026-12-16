/**
 * BPM - Escrime - Arbitres d'une rencontre avec leur rôle (docs/adr/0084 §2, migration 61),
 * table referee_assignments : source unique des arbitres d'une poule ou d'un match.
 * `pools.referee_id` et `matches.referee_id` restent le principal, écrits ici dans la même
 * transaction pour les requêtes existantes (statistiques, matchs d'un arbitre) ;
 * `pools.referee_ids` n'est plus écrit. Écrit par les commandes du moteur seules (ADR-0005),
 * dans la transaction de `runCommand` ; le contrôle des règles est celui du domaine
 * (shared/domain/referees/refereeRoles), les contraintes SQL en sont le filet.
 * Licensed under GPL-3.0
 */
import type { RefereeAssignment, RefereeRole } from '../../shared/types';
import type { SqlExecutor } from './sqlExecutor';

/** Rencontre arbitrée : une poule (`pools.id`) ou un match (`matches.id`) */
export type RefereeTargetKind = 'pool' | 'match';

export interface StoredRefereeAssignment extends RefereeAssignment {
  targetKind: RefereeTargetKind;
  targetId: string;
}

interface Row {
  target_kind: RefereeTargetKind;
  target_id: string;
  referee_id: string;
  role: RefereeRole;
  strip: number;
  position: number;
}

const ORDER = `ORDER BY target_kind, target_id,
  CASE role WHEN 'P' THEN 0 WHEN 'A' THEN 1 ELSE 2 END, strip, position`;

const fromRow = (r: Row): StoredRefereeAssignment => ({
  targetKind: r.target_kind,
  targetId: r.target_id,
  refereeId: r.referee_id,
  role: r.role,
  strip: r.strip,
  position: r.position,
});

export class RefereeAssignmentRepo {
  constructor(private readonly sql: SqlExecutor) {}

  /** Affectations d'une épreuve, rangées par rencontre : P (par piste), A (dans l'ordre), V */
  public listByCompetition(competitionId: string): StoredRefereeAssignment[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<Row>(
        `SELECT target_kind, target_id, referee_id, role, strip, position
         FROM referee_assignments WHERE competition_id = ? ${ORDER}`,
        [competitionId]
      )
      .map(fromRow);
  }

  /** Arbitres d'une rencontre, rangés */
  public listForTarget(kind: RefereeTargetKind, targetId: string): RefereeAssignment[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<Row>(
        `SELECT target_kind, target_id, referee_id, role, strip, position
         FROM referee_assignments WHERE target_kind = ? AND target_id = ? ${ORDER}`,
        [kind, targetId]
      )
      .map(fromRow)
      .map(({ refereeId, role, strip, position }) => ({ refereeId, role, strip, position }));
  }

  /**
   * Remplace les arbitres d'une rencontre par `list` (liste complète), et écrit le principal
   * dans `pools.referee_id` / `matches.referee_id` : `principal` s'il est fourni (match de poule
   * qui reprend les arbitres de sa poule), sinon le P de la première piste. Une ligne de match
   * absente de la base (match de tableau jamais enregistré) : seule la table est écrite.
   */
  public replace(
    competitionId: string,
    kind: RefereeTargetKind,
    targetId: string,
    list: readonly RefereeAssignment[],
    principal?: string | null
  ): void {
    if (!this.sql.db) throw new Error('Database not open');
    this.sql.transaction(() => {
      this.sql.run('DELETE FROM referee_assignments WHERE target_kind = ? AND target_id = ?', [
        kind,
        targetId,
      ]);
      for (const a of list) {
        this.sql.run(
          `INSERT INTO referee_assignments
            (competition_id, target_kind, target_id, referee_id, role, strip, position)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [competitionId, kind, targetId, a.refereeId, a.role, a.strip, a.position]
        );
      }
      const first = [...list]
        .filter(a => a.role === 'P')
        .sort((a, b) => a.strip - b.strip)[0]?.refereeId;
      const legacy = principal !== undefined ? principal : (first ?? null);
      const now = new Date().toISOString();
      this.sql.run(
        `UPDATE ${kind === 'pool' ? 'pools' : 'matches'} SET referee_id = ?, updated_at = ? WHERE id = ?`,
        [legacy, now, targetId]
      );
    });
  }

  /** Efface les arbitres propres de matchs (rencontres recréées : poules relancées) */
  public clearMatches(matchIds: readonly string[]): void {
    if (!this.sql.db) throw new Error('Database not open');
    for (const id of matchIds) {
      this.sql.run(
        "DELETE FROM referee_assignments WHERE target_kind = 'match' AND target_id = ?",
        [id]
      );
    }
  }

  /**
   * Efface les arbitres des matchs d'un tableau tiré de nouveau : leurs identifiants
   * (`${competitionId}-${matchId}`) reviennent d'un tirage à l'autre. `group` : tableau d'un groupe
   * (identifiants `groupe:…`, docs/adr/0024) ; null : tableau unique (identifiants sans groupe).
   */
  public clearTableau(competitionId: string, group: string | null): void {
    if (!this.sql.db) throw new Error('Database not open');
    const prefix = `${competitionId}-${group === null ? '' : `${group}:`}`;
    // Identifiants du tableau : préfixe, et sans groupe (« : ») pour le tableau unique
    const match = (column: string) =>
      `substr(${column}, 1, ?) = ?` +
      (group === null ? ` AND instr(substr(${column}, ? + 1), ':') = 0` : '');
    const params =
      group === null ? [prefix.length, prefix, prefix.length] : [prefix.length, prefix];
    this.sql.transaction(() => {
      this.sql.run(
        `DELETE FROM referee_assignments
         WHERE competition_id = ? AND target_kind = 'match' AND ${match('target_id')}`,
        [competitionId, ...params]
      );
      // Principal recopié (docs/adr/0084 §2) : effacé avec la table, jamais d'ancien arbitre
      this.sql.run(
        `UPDATE matches SET referee_id = NULL, updated_at = ?
         WHERE referee_id IS NOT NULL AND ${match('id')}`,
        [new Date().toISOString(), ...params]
      );
    });
  }
}
