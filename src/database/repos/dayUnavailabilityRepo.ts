/**
 * BPM - Escrime - Indisponibilités datées d'une journée (#2700, docs/adr/0068) : fenêtres
 * [début, fin[ des arbitres du groupe et des pistes de la salle (table event_day_unavailability).
 * Contrôles dans le moteur (shared/domain/availability) ; ici, lecture et écriture seulement.
 * Licensed under GPL-3.0
 */
import { v4 as uuidv4 } from 'uuid';
import type {
  DayUnavailability,
  DayUnavailabilityReason,
  DayUnavailabilityResource,
} from '../../shared/types/eventDay';
import type { SqlExecutor } from './sqlExecutor';

interface Row {
  id: string;
  event_day_id: string;
  resource: string;
  day_referee_id: string | null;
  strip: number | null;
  start_at: string | null;
  end_at: string | null;
  reason: string;
  created_at: string;
  updated_at: string;
}

const toWindow = (r: Row): DayUnavailability => ({
  id: r.id,
  eventDayId: r.event_day_id,
  resource: r.resource as DayUnavailabilityResource,
  dayRefereeId: r.day_referee_id,
  strip: r.strip,
  start: r.start_at,
  end: r.end_at,
  reason: r.reason as DayUnavailabilityReason,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export type DayUnavailabilityInput = Pick<
  DayUnavailability,
  'resource' | 'dayRefereeId' | 'strip' | 'start' | 'end' | 'reason'
>;

export class DayUnavailabilityRepo {
  constructor(private readonly sql: SqlExecutor) {}

  /** Fenêtres de la journée, par ressource puis début */
  public list(dayId: string): DayUnavailability[] {
    if (!this.sql.db || !dayId) return [];
    return this.sql
      .queryAll<Row>(
        `SELECT * FROM event_day_unavailability WHERE event_day_id = ?
         ORDER BY resource, strip, day_referee_id, COALESCE(start_at, ''), created_at`,
        [dayId]
      )
      .map(toWindow);
  }

  public add(dayId: string, w: DayUnavailabilityInput, at: string): DayUnavailability {
    if (!this.sql.db) throw new Error('Database not open');
    const id = uuidv4();
    this.sql.run(
      `INSERT INTO event_day_unavailability
         (id, event_day_id, resource, day_referee_id, strip, start_at, end_at, reason, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        dayId,
        w.resource,
        w.resource === 'referee' ? w.dayRefereeId : null,
        w.resource === 'strip' ? w.strip : null,
        w.start,
        w.end,
        w.reason,
        at,
        at,
      ]
    );
    return toWindow(
      this.sql.queryOne<Row>('SELECT * FROM event_day_unavailability WHERE id = ?', [id])!
    );
  }

  /** Retire une fenêtre de la journée ; false si elle n'existe pas */
  public remove(dayId: string, id: string): boolean {
    if (!this.sql.db) throw new Error('Database not open');
    const found = this.sql.queryOne<{ id: string }>(
      'SELECT id FROM event_day_unavailability WHERE id = ? AND event_day_id = ?',
      [id, dayId]
    );
    if (!found) return false;
    this.sql.run('DELETE FROM event_day_unavailability WHERE id = ?', [id]);
    return true;
  }

  /** Remplace l'arrivée et le départ d'un arbitre (dans la transaction appelante) */
  public replacePresence(
    dayId: string,
    dayRefereeId: string,
    windows: Array<Pick<DayUnavailability, 'reason' | 'start' | 'end'>>,
    at: string
  ): void {
    if (!this.sql.db) throw new Error('Database not open');
    this.sql.run(
      `DELETE FROM event_day_unavailability
       WHERE event_day_id = ? AND day_referee_id = ? AND reason IN ('arrival', 'departure')`,
      [dayId, dayRefereeId]
    );
    for (const w of windows) {
      this.add(
        dayId,
        {
          resource: 'referee',
          dayRefereeId,
          strip: null,
          start: w.start,
          end: w.end,
          reason: w.reason,
        },
        at
      );
    }
  }
}
