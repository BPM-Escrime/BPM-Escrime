/**
 * BPM - Escrime - Épreuve répartie sur plusieurs journées (docs/adr/0119, #2703) : table
 * competition_day_splits. competitions.event_day_id reste la première journée.
 * Les règles sont dans shared/domain/dayTimeline/competitionDays.
 * Licensed under GPL-3.0
 */
import type { CompetitionDay } from '../../shared/domain/dayTimeline/competitionDays';
import type { DaySplit } from '../../shared/types/eventDay';
import type { SqlExecutor } from './sqlExecutor';

/** Épreuves d'une journée : première journée ou journée suivante ; deux fois `dayId` en paramètre */
export const DAY_COMPETITIONS = `(SELECT id FROM competitions WHERE event_day_id = ?
  UNION SELECT competition_id FROM competition_day_splits WHERE event_day_id = ?)`;

/** Date locale du poste (AAAA-MM-JJ) */
export function localToday(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export class DaySplitRepo {
  constructor(private readonly sql: SqlExecutor) {}

  public list(competitionId: string): DaySplit[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<{ event_day_id: string; from_round: string; scratch_at: string | null }>(
        `SELECT s.event_day_id, s.from_round, s.scratch_at FROM competition_day_splits s
         JOIN event_days d ON d.id = s.event_day_id
         WHERE s.competition_id = ? ORDER BY d.date`,
        [competitionId]
      )
      .map(r => ({
        eventDayId: r.event_day_id,
        fromRound: r.from_round,
        scratchAt: r.scratch_at,
      }));
  }

  /** Remplace les journées suivantes de l'épreuve */
  public set(competitionId: string, splits: ReadonlyArray<DaySplit>): void {
    this.sql.transaction(() => {
      this.sql.run('DELETE FROM competition_day_splits WHERE competition_id = ?', [competitionId]);
      for (const s of splits) {
        this.sql.run(
          `INSERT INTO competition_day_splits (competition_id, event_day_id, from_round, scratch_at)
           VALUES (?, ?, ?, ?)`,
          [competitionId, s.eventDayId, s.fromRound, s.scratchAt]
        );
      }
    });
  }

  /** Journées de l'épreuve, la première d'abord puis par date ; vide hors journée */
  public days(competitionId: string): CompetitionDay[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<{ id: string; date: string }>(
        `SELECT d.id, d.date FROM event_days d
         JOIN competitions c ON c.event_day_id = d.id WHERE c.id = ?
         UNION ALL
         SELECT d.id, d.date FROM event_days d
         JOIN competition_day_splits s ON s.event_day_id = d.id WHERE s.competition_id = ?
         ORDER BY 2`,
        [competitionId, competitionId]
      )
      .map(r => ({ eventDayId: r.id, date: r.date }));
  }

  /** La journée porte-t-elle une épreuve répartie (première journée comprise, §11) ? */
  public isUsed(dayId: string): boolean {
    if (!this.sql.db) return false;
    return !!this.sql.queryOne(
      `SELECT 1 FROM competition_day_splits s JOIN competitions c ON c.id = s.competition_id
       WHERE s.event_day_id = ? OR c.event_day_id = ? LIMIT 1`,
      [dayId, dayId]
    );
  }

  /** Épreuves réparties sur la journée */
  public competitionsOf(dayId: string): string[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<{ id: string }>(
        `SELECT DISTINCT c.id FROM competition_day_splits s
         JOIN competitions c ON c.id = s.competition_id
         WHERE s.event_day_id = ? OR c.event_day_id = ?`,
        [dayId, dayId]
      )
      .map(r => r.id);
  }
}
