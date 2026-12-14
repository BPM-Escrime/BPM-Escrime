/**
 * BPM - Escrime - Plan publié de la journée (#2702, docs/adr/0077) : versions figées
 * (event_day_plan_versions, jamais modifiées) et blocs déplacés du brouillon
 * (event_day_plan_pins). Contrôles dans le moteur ; ici, lecture et écriture seulement.
 * Licensed under GPL-3.0
 */
import type {
  DayPlanEvent,
  DayPlanPin,
  PublishedDayPlan,
  PublishedDayPlanBlock,
} from '../../shared/types/eventDay';
import type { SqlExecutor } from './sqlExecutor';

interface VersionRow {
  event_day_id: string;
  version: number;
  published_at: string;
  published_by: string | null;
  plan: string;
}

interface PinRow {
  block_id: string;
  strips: string;
  start_at: string;
}

const parse = <T>(json: string, fallback: T): T => {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
};

const toPlan = (r: VersionRow): PublishedDayPlan => {
  const plan = parse<{ blocks?: PublishedDayPlanBlock[]; events?: DayPlanEvent[] }>(r.plan, {});
  return {
    dayId: r.event_day_id,
    version: r.version,
    publishedAt: r.published_at,
    publishedBy: r.published_by,
    blocks: plan.blocks ?? [],
    events: plan.events ?? [],
  };
};

export class DayPlanRepo {
  constructor(private readonly sql: SqlExecutor) {}

  /** Version demandée, sinon la dernière ; null si aucune */
  public getVersion(dayId: string, version?: number): PublishedDayPlan | null {
    if (!this.sql.db || !dayId) return null;
    const row =
      version === undefined
        ? this.sql.queryOne<VersionRow>(
            'SELECT * FROM event_day_plan_versions WHERE event_day_id = ? ORDER BY version DESC LIMIT 1',
            [dayId]
          )
        : this.sql.queryOne<VersionRow>(
            'SELECT * FROM event_day_plan_versions WHERE event_day_id = ? AND version = ?',
            [dayId, version]
          );
    return row ? toPlan(row) : null;
  }

  /** Toutes les versions de la journée, la première en tête */
  public listVersions(dayId: string): PublishedDayPlan[] {
    if (!this.sql.db || !dayId) return [];
    return this.sql
      .queryAll<VersionRow>(
        'SELECT * FROM event_day_plan_versions WHERE event_day_id = ? ORDER BY version',
        [dayId]
      )
      .map(toPlan);
  }

  /** Ajoute une version (dans la transaction appelante) */
  public addVersion(plan: PublishedDayPlan): void {
    if (!this.sql.db) throw new Error('Database not open');
    this.sql.run(
      `INSERT INTO event_day_plan_versions (event_day_id, version, published_at, published_by, plan)
       VALUES (?, ?, ?, ?, ?)`,
      [
        plan.dayId,
        plan.version,
        plan.publishedAt,
        plan.publishedBy,
        JSON.stringify({ blocks: plan.blocks, events: plan.events }),
      ]
    );
  }

  /** Blocs déplacés du brouillon */
  public listPins(dayId: string): DayPlanPin[] {
    if (!this.sql.db || !dayId) return [];
    return this.sql
      .queryAll<PinRow>(
        'SELECT block_id, strips, start_at FROM event_day_plan_pins WHERE event_day_id = ? ORDER BY start_at, block_id',
        [dayId]
      )
      .map(r => ({
        blockId: r.block_id,
        strips: parse<number[]>(r.strips, []),
        start: r.start_at,
      }));
  }

  /** Déplace un bloc (remplace son déplacement précédent) */
  public setPin(dayId: string, pin: DayPlanPin, at: string): void {
    if (!this.sql.db) throw new Error('Database not open');
    this.sql.run(
      `INSERT INTO event_day_plan_pins (event_day_id, block_id, strips, start_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (event_day_id, block_id)
       DO UPDATE SET strips = excluded.strips, start_at = excluded.start_at, updated_at = excluded.updated_at`,
      [dayId, pin.blockId, JSON.stringify(pin.strips), pin.start, at]
    );
  }

  /** Rend un bloc au planificateur ; false s'il n'était pas déplacé */
  public removePin(dayId: string, blockId: string): boolean {
    if (!this.sql.db) throw new Error('Database not open');
    const found = this.sql.queryOne<{ block_id: string }>(
      'SELECT block_id FROM event_day_plan_pins WHERE event_day_id = ? AND block_id = ?',
      [dayId, blockId]
    );
    if (!found) return false;
    this.sql.run('DELETE FROM event_day_plan_pins WHERE event_day_id = ? AND block_id = ?', [
      dayId,
      blockId,
    ]);
    return true;
  }
}
