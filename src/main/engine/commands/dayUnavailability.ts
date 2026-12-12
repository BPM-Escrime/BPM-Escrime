/**
 * BPM - Escrime - Indisponibilités datées d'une journée (#2700, docs/adr/0068) : opérations du
 * poste (docs/adr/0022, sans journal). Le domaine (shared/domain/availability) contrôle, le
 * moteur lit et écrit.
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../../database';
import type { DayUnavailability } from '../../../shared/types/eventDay';
import {
  presenceError,
  presenceOf,
  presenceWindows,
  windowError,
  type WindowError,
} from '../../../shared/domain/availability/availability';
import { CommandError, type CommandContext } from './context';
import type { StationHandler } from './stationSupport';
import { refereeAbsencesWithFencing } from './refereeFencing';

type Ops =
  | 'listDayUnavailabilities'
  | 'setDayRefereePresence'
  | 'addDayUnavailability'
  | 'removeDayUnavailability'
  | 'listRefereeAbsences';

const WINDOW_ERRORS: Record<WindowError, string> = {
  reason:
    'Motif réservé à l’autre ressource (arbitre : arrivée, départ, pause ; piste : échauffement, cérémonie, réservation)',
  range: 'Heure illisible ou fin avant le début',
  unbounded: 'Fenêtre sans début ni fin : retirer la ressource de la journée',
  strip: 'Piste hors de la salle de la journée',
};

function dayOrThrow(db: DatabaseManager, dayId: string) {
  const day = db.eventDays.getDay(dayId);
  if (!day) throw new CommandError('event_day_not_found', 'Journée multi-épreuves introuvable');
  return day;
}

function refereeOfDay(db: DatabaseManager, dayId: string, dayRefereeId: string | null | undefined) {
  if (!dayRefereeId || !db.eventDays.listReferees(dayId).some(r => r.id === dayRefereeId)) {
    throw new CommandError('referee_not_found', 'Arbitre absent du groupe de la journée');
  }
  return dayRefereeId;
}

const at = () => new Date().toISOString();

/**
 * Fenêtres de chaque arbitre de l'épreuve (clé : arbitre de l'épreuve, comme listBusyElsewhere),
 * par son lien avec l'arbitre de journée ; vide hors journée.
 */
export function refereeAbsences(
  db: DatabaseManager,
  competitionId: string
): Record<string, DayUnavailability[]> {
  const dayId = db.eventDays.getCompetitionDayId(competitionId);
  if (!dayId) return {};
  const byDayReferee = new Map<string, DayUnavailability[]>();
  for (const w of db.dayUnavailability.list(dayId)) {
    if (w.resource !== 'referee' || !w.dayRefereeId) continue;
    byDayReferee.set(w.dayRefereeId, [...(byDayReferee.get(w.dayRefereeId) ?? []), w]);
  }
  const out: Record<string, DayUnavailability[]> = {};
  for (const [refereeId, dayRefereeId] of Object.entries(
    db.eventDays.getLinks({ competitionId })
  )) {
    const ws = byDayReferee.get(dayRefereeId);
    if (ws?.length) out[refereeId] = ws;
  }
  return out;
}

export const dayUnavailabilityHandlers: { [N in Ops]: StationHandler<N> } = {
  listDayUnavailabilities: (ctx, { dayId }) => {
    dayOrThrow(ctx.db, dayId);
    return ctx.db.dayUnavailability.list(dayId);
  },

  setDayRefereePresence: (ctx: CommandContext, { dayId, dayRefereeId, arrival, departure }) => {
    dayOrThrow(ctx.db, dayId);
    refereeOfDay(ctx.db, dayId, dayRefereeId);
    if (presenceError(arrival, departure)) {
      throw new CommandError('invalid_input', 'Arrivée illisible ou au départ ou après');
    }
    ctx.db.transaction(() =>
      ctx.db.dayUnavailability.replacePresence(
        dayId,
        dayRefereeId,
        presenceWindows(arrival, departure),
        at()
      )
    );
    return presenceOf(
      ctx.db.dayUnavailability.list(dayId).filter(w => w.dayRefereeId === dayRefereeId)
    );
  },

  addDayUnavailability: (ctx, input) => {
    const day = dayOrThrow(ctx.db, input.dayId);
    const w = {
      resource: input.resource,
      reason: input.reason,
      start: input.start ?? null,
      end: input.end ?? null,
      strip: input.resource === 'strip' ? (input.strip ?? null) : null,
      dayRefereeId:
        input.resource === 'referee' ? refereeOfDay(ctx.db, input.dayId, input.dayRefereeId) : null,
    };
    const error = windowError(w, day.stripCount ?? 0);
    if (error) throw new CommandError('invalid_input', WINDOW_ERRORS[error]);
    return ctx.db.dayUnavailability.add(input.dayId, w, at());
  },

  removeDayUnavailability: (ctx, { dayId, id }) => {
    dayOrThrow(ctx.db, dayId);
    return ctx.db.dayUnavailability.remove(dayId, id);
  },

  // Avec les créneaux de poule des arbitres qui tirent (docs/adr/0071 §4)
  listRefereeAbsences: (ctx, { competitionId }) => refereeAbsencesWithFencing(ctx, competitionId),
};
