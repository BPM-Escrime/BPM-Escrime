/**
 * BPM - Escrime - Ressources d'une journée (#2474, docs/adr/0111) : lit arbitres, occupations,
 * fenêtres et rencontres en cours, confiés au domaine (shared/domain/dayTimeline/dayResources).
 * Lecture seule.
 * Licensed under GPL-3.0
 */
import type { DayResources, DayUnavailability } from '../../../shared/types/eventDay';
import {
  dayResourcesOf,
  type UnrefereedBout,
} from '../../../shared/domain/dayTimeline/dayResources';
import { poolFencing, type RefereeFencing } from '../../../shared/domain/dayTimeline/dayPeople';
import type { CommandContext } from './context';
import { readRoleBook, tableauTargetId } from './refereeAssignments';
import { readSession } from './sessionView';
import { tableauSlots } from './groupTableaux';
import { sessionTableau } from './sport';

type SessionPool = { id: string; number: number; strips?: number[] };

export function readDayResources(
  ctx: CommandContext,
  dayId: string,
  now: number,
  windows: ReadonlyArray<DayUnavailability>,
  fencing: ReadonlyArray<RefereeFencing>
): DayResources {
  const { db } = ctx;
  const competitionIds = db.eventDays.getDay(dayId)?.competitionIds ?? [];
  const strips = db.eventDays.getStripOccupation(dayId);
  const links: Record<string, Record<string, string>> = {};
  const refereed: Array<{ dayRefereeId: string; end: number | null }> = [];
  const unrefereed = new Map<number, UnrefereedBout>();

  for (const competitionId of competitionIds) {
    const own = db.eventDays.getLinks({ competitionId });
    links[competitionId] = Object.fromEntries(
      Object.entries(own).map(([refereeId, dayRefereeId]) => [dayRefereeId, refereeId])
    );
    const timings = db.getMatchTimings(competitionId);
    for (const m of timings) {
      const dayRefereeId = m.refereeId ? own[m.refereeId] : undefined;
      if (m.status !== 'finished' || !dayRefereeId) continue;
      const end = m.endTime ? Date.parse(m.endTime) : NaN;
      refereed.push({ dayRefereeId, end: Number.isFinite(end) ? end : null });
    }

    const occupied = strips.filter(s => s.competitionId === competitionId);
    if (occupied.length === 0) continue;
    const book = readRoleBook(ctx, competitionId);
    const session = readSession(ctx, competitionId);
    const pools = (session.pools ?? []) as SessionPool[];
    // Matchs de tableau que assignReferee sait viser : tableau racine et consolantes
    const comp = db.getCompetition(competitionId);
    const assignable = new Set(
      comp
        ? [
            ...sessionTableau(session),
            ...tableauSlots(comp, session).flatMap(slot => slot.plate?.matches ?? []),
          ].map(x => x.id)
        : []
    );
    for (const s of occupied) {
      if (s.kind === 'pool') {
        const pool = pools.find(p => p.number === s.number);
        if (!pool) continue;
        // Poule dédoublée : un principal par piste, `strip` = rang de la piste (docs/adr/0084)
        const rank = pool.strips && pool.strips.length > 1 ? pool.strips.indexOf(s.strip) : -1;
        const principal = book
          .pool(pool.id)
          .some(r => r.role === 'P' && (rank < 0 || r.strip === rank));
        if (!principal)
          unrefereed.set(s.strip, {
            poolNumber: pool.number,
            ...(rank >= 0 ? { splitStrip: s.strip } : {}),
          });
      } else {
        const match = timings.find(
          m => !m.poolId && m.strip === s.strip && m.status === 'in_progress'
        );
        const matchId = match?.matchId.replace(`${competitionId}-`, '');
        if (
          matchId &&
          assignable.has(matchId) &&
          !book.match(tableauTargetId(competitionId, matchId)).some(r => r.role === 'P')
        )
          unrefereed.set(s.strip, { matchId });
      }
    }
  }

  return dayResourcesOf({
    now,
    referees: db.eventDays.listReferees(dayId),
    assignments: db.eventDays.getAssignments(dayId),
    windows,
    fencing: new Set(
      // Créneaux de poule seuls : le tableau reste une alerte (docs/adr/0071 §4)
      poolFencing(fencing)
        .filter(f => f.start <= now && now < f.end)
        .map(f => f.refereeId)
    ),
    refereed,
    strips,
    unrefereed,
    weapons: db.eventDays.getCompetitionWeapons(dayId),
    links,
  });
}
