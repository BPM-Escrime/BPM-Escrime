/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : lecture, sans écriture, des épreuves d'un `.bpm`
 * ouvert à part (copie temporaire). Tireurs, matchs de poule et de tableau, touches et cartons,
 * rendus tels que le domaine pur les attend (`competitionPlan`).
 * Licensed under GPL-3.0
 */
import type {
  SourceCompetition,
  SourceFencer,
  SourceMatch,
} from '../../shared/domain/club/competitionPlan';
import type { ImportScore } from '../../shared/domain/club/competitionBouts';
import type { SqlExecutor } from './sqlExecutor';

interface CompetitionRow {
  id: string;
  title: string;
  date: string;
  weapon: string;
  category: string | null;
  is_team_event: number | null;
}

interface FencerRow {
  id: string;
  first_name: string;
  last_name: string;
  birth_date: string | null;
  club: string | null;
  license: string | null;
  final_ranking: number | null;
  status: string | null;
}

interface MatchRow {
  id: string;
  pool_id: string | null;
  fencer_a_id: string | null;
  fencer_b_id: string | null;
  score_a: string | null;
  score_b: string | null;
  max_score: number;
  status: string | null;
  round: number | null;
  duration: number | null;
  /** Absentes d'un fichier antérieur à la migration 71 */
  salves_a?: number | null;
  salves_b?: number | null;
}

function parseScore(raw: string | null): ImportScore | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ImportScore> | number | null;
    if (v === null) return null;
    if (typeof v === 'number') return { value: v };
    return {
      value: typeof v.value === 'number' ? v.value : null,
      isVictory: v.isVictory === true,
      isAbstention: v.isAbstention === true,
      isExclusion: v.isExclusion === true,
      isForfait: v.isForfait === true,
    };
  } catch {
    return null;
  }
}

/** Date ISO AAAA-MM-JJ d'une date de compétition ; vide si illisible */
function isoDay(raw: string | null | undefined): string {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw ?? '');
  return m ? m[1] : '';
}

/** Année de naissance d'une date `AAAA-…` ; undefined si illisible */
function birthYearOf(raw: string | null): number | undefined {
  const m = /^(\d{4})-/.exec(raw ?? '');
  const y = m ? Number(m[1]) : NaN;
  return y >= 1900 && y <= 2100 ? y : undefined;
}

export class CompetitionSourceRepo {
  constructor(private readonly sql: SqlExecutor) {}

  /** Épreuves du fichier (par date), avec leurs tireurs et leurs matchs */
  public readCompetitions(): SourceCompetition[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<CompetitionRow>(
        'SELECT id, title, date, weapon, category, is_team_event FROM competitions ORDER BY date, title'
      )
      .map(c => ({
        id: c.id,
        title: c.title,
        date: isoDay(c.date),
        weapon: c.weapon,
        category: c.category ?? undefined,
        isTeamEvent: c.is_team_event === 1,
        fencers: this.readFencers(c.id),
        matches: c.is_team_event === 1 ? [] : this.readMatches(c.id),
      }));
  }

  private readFencers(competitionId: string): SourceFencer[] {
    return this.sql
      .queryAll<FencerRow>(
        `SELECT id, first_name, last_name, birth_date, club, license, final_ranking, status
         FROM fencers WHERE competition_id = ? ORDER BY ref`,
        [competitionId]
      )
      .map(f => ({
        id: f.id,
        firstName: f.first_name ?? '',
        lastName: f.last_name ?? '',
        license: f.license?.trim() || undefined,
        birthYear: birthYearOf(f.birth_date),
        club: f.club?.trim() || undefined,
        finalRank:
          typeof f.final_ranking === 'number' && f.final_ranking > 0 ? f.final_ranking : undefined,
      }));
  }

  private readMatches(competitionId: string): SourceMatch[] {
    const pool = this.sql.queryAll<MatchRow>(
      `SELECT m.* FROM matches m
         JOIN pools p ON m.pool_id = p.id
         JOIN phases ph ON p.phase_id = ph.id
       WHERE ph.competition_id = ?`,
      [competitionId]
    );
    const tableau = this.sql.queryAll<MatchRow>(
      `SELECT * FROM matches WHERE pool_id IS NULL AND table_id = ? AND round IS NOT NULL`,
      [competitionId]
    );
    const touches = new Map<string, { fencerId: string; zone: string }[]>();
    const cards = new Map<string, { fencerId: string; type: string }[]>();
    const matchIds = [...pool, ...tableau].map(m => m.id);
    // Touches et cartons en lots (limite de paramètres SQLite)
    for (let i = 0; i < matchIds.length; i += 400) {
      const chunk = matchIds.slice(i, i + 400);
      const ph = chunk.map(() => '?').join(',');
      for (const t of this.sql.queryAll<{ match_id: string; fencer_id: string; zone: string }>(
        `SELECT match_id, fencer_id, zone FROM match_touches
         WHERE match_id IN (${ph}) AND COALESCE(is_reversed, 0) = 0 ORDER BY timestamp, rowid`,
        chunk
      )) {
        const l = touches.get(t.match_id) ?? [];
        l.push({ fencerId: t.fencer_id, zone: t.zone });
        touches.set(t.match_id, l);
      }
      for (const c of this.sql.queryAll<{ match_id: string; fencer_id: string; card_type: string }>(
        `SELECT match_id, fencer_id, card_type FROM match_cards
         WHERE match_id IN (${ph}) ORDER BY timestamp, rowid`,
        chunk
      )) {
        const l = cards.get(c.match_id) ?? [];
        l.push({ fencerId: c.fencer_id, type: c.card_type });
        cards.set(c.match_id, l);
      }
    }
    const toMatch = (m: MatchRow, phase: string): SourceMatch => ({
      id: m.id,
      phase,
      round: m.round ?? undefined,
      status: m.status ?? 'not_started',
      maxScore: m.max_score,
      scoreA: parseScore(m.score_a),
      scoreB: parseScore(m.score_b),
      duration: m.duration ?? undefined,
      salvesA: m.salves_a ?? undefined,
      salvesB: m.salves_b ?? undefined,
      fencerAId: m.fencer_a_id,
      fencerBId: m.fencer_b_id,
      // Aucune ligne dans toute l'épreuve : ancien fichier ou saisie sans touches ni cartons,
      // donc inconnu (NULL, ADR-0094), pas « aucun carton »
      touches: touches.size > 0 ? (touches.get(m.id) ?? []) : undefined,
      cards: cards.size > 0 ? (cards.get(m.id) ?? []) : undefined,
    });
    return [...pool.map(m => toMatch(m, 'pool')), ...tableau.map(m => toMatch(m, 'tableau'))];
  }
}
