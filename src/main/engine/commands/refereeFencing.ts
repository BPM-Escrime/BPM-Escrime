/**
 * BPM - Escrime - Arbitre qui tire (#2701, docs/adr/0071 §4) : ses créneaux de poule deviennent
 * des fenêtres d'indisponibilité (motif `fencing`), calculées à chaque lecture, jamais écrites,
 * ajoutées à celles de l'ADR-0068 pour l'affectation (commande et écran).
 * Licensed under GPL-3.0
 */
import type { DayUnavailability } from '../../../shared/types/eventDay';
import type { CommandContext } from './context';
import { refereeAbsences } from './dayUnavailability';
import { refereeFencingOf } from './dayTimeline';
import { localHhmm } from '../../../shared/domain/availability/availability';
import { nextPoolFencing, poolFencing } from '../../../shared/domain/dayTimeline/dayPeople';

const iso = (t: number) => new Date(t).toISOString();

/**
 * Fenêtres de chaque arbitre de l'épreuve (clé : arbitre de l'épreuve) : celles de la journée
 * (ADR-0068) et, s'il tire, ses créneaux de poule avancés de 20 min (dur, docs/adr/0071 §4).
 */
export function refereeAbsencesWithFencing(
  ctx: CommandContext,
  competitionId: string,
  now: number = Date.now()
): Record<string, DayUnavailability[]> {
  const out = refereeAbsences(ctx.db, competitionId);
  const fencing = refereeFencingOf(ctx, competitionId, now);
  const dayId = ctx.db.eventDays.getCompetitionDayId(competitionId) ?? '';
  for (const [refereeId, list] of Object.entries(fencing)) {
    const windows = poolFencing(list).map((f): DayUnavailability => ({
      id: `fencing:${f.blockId}`,
      eventDayId: dayId,
      resource: 'referee',
      dayRefereeId: f.refereeId,
      strip: null,
      start: iso(f.start),
      end: iso(f.end),
      reason: 'fencing',
      createdAt: iso(now),
      updatedAt: iso(now),
    }));
    if (windows.length) out[refereeId] = [...(out[refereeId] ?? []), ...windows];
  }
  return out;
}

/**
 * Motif d'un arbitre écarté : « tire en <épreuve> à HH:MM » s'il tire en poule plus tard dans la
 * journée (docs/adr/0071 §4), sinon « présence » (ADR-0068).
 */
export function absenceNote(
  ctx: CommandContext,
  competitionId: string,
  refereeId: string,
  now: number = Date.now()
): string {
  const next = nextPoolFencing(refereeFencingOf(ctx, competitionId, now)[refereeId] ?? [], now);
  if (!next) return 'présence';
  const title = ctx.db.getCompetition(next.eventId)?.title ?? next.eventId;
  return `tire en ${title} à ${localHhmm(iso(next.fencesAt))}`;
}
