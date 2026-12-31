/**
 * BPM - Escrime - Journée multi-épreuves (#1714, #1878) : opérations du contrat
 * (docs/adr/0022), reprise de l'ancien ipc/eventDayHandlers.ts. Les fonctions de domaine
 * (syncDay, importAndSyncDay, buildOverview) restent appelables directement (outils MCP).
 * Licensed under GPL-3.0
 */
import type { DatabaseManager } from '../../../database';
import type { DaySyncResult, EventDayOverview } from '../../../shared/types/eventDay';
import {
  busyElsewhere,
  computeDayStatuses,
  detectDayConflicts,
} from '../../../shared/utils/eventDay';
import { normalizeStripRule } from '../../../shared/domain/planning/stripRules';
import { setDayRefereeCheckIn, setDayRefereeCompetitions } from './dayAttendance';
import { CommandError, type CommandContext } from './context';
import { resolveCompetitionSettings } from '../../../shared/domain/formula/customFormulaSettings';
import { portOf, refuse, type StationHandler } from './stationSupport';
import { getDayTimeline, getMatchSchedule, tableauStateOf } from './dayTimeline';
import { formulaFactsOf } from '../../../shared/domain/dayTimeline/dayTimeline';
import {
  daySplitError,
  formulaStopAt,
  type DaySplit,
} from '../../../shared/domain/dayTimeline/competitionDays';

/** Synchronise les arbitres de la journée dans toutes ses épreuves */
export function syncDay(db: DatabaseManager, dayId: string): { added: number; updated: number } {
  const day = db.eventDays.getDay(dayId);
  const total = { added: 0, updated: 0 };
  for (const competitionId of day?.competitionIds ?? []) {
    const r = db.eventDays.syncCompetition(competitionId);
    total.added += r.added;
    total.updated += r.updated;
  }
  return total;
}

/**
 * Importe les arbitres des épreuves dans la journée puis les reporte dans chaque
 * épreuve selon son arme (#1872)
 */
export function importAndSyncDay(db: DatabaseManager, dayId: string): DaySyncResult {
  const { imported = 0, updated } = db.eventDays.importCompetitionReferees(dayId);
  const r = syncDay(db, dayId);
  return { added: r.added, updated: r.updated + updated, imported };
}

export function buildOverview(db: DatabaseManager, dayId: string): EventDayOverview {
  const refs = db.eventDays.listReferees(dayId);
  const assignments = db.eventDays.getAssignments(dayId);
  return {
    statuses: computeDayStatuses(refs, assignments),
    conflicts: detectDayConflicts(refs, assignments, db.eventDays.getCompetitionWeapons(dayId)),
  };
}

const splitLocked = () =>
  new CommandError(
    'day_split_locked',
    'Épreuve répartie sur cette journée : retirer la répartition'
  );

/** Les journées d'une épreuve répartie se suivent dans l'ordre des dates (docs/adr/0119 §3) */
function assertDatesKept(db: DatabaseManager, dayId: string, date: string): void {
  for (const competitionId of db.daySplits.competitionsOf(dayId)) {
    const days = db.daySplits
      .days(competitionId)
      .map(d => (d.eventDayId === dayId ? { ...d, date } : d));
    const firstId = db.eventDays.getCompetitionDayId(competitionId);
    const firstDay = days.find(d => d.eventDayId === firstId)!;
    const splits = db.daySplits.list(competitionId);
    const error = daySplitError({
      firstDay,
      days,
      previous: splits,
      next: splits,
      tableau: true,
      builtSize: null,
      startedSizes: [],
    });
    if (error === 'dates')
      throw new CommandError('invalid_date', 'Les journées d’une épreuve répartie se suivent');
  }
}

/** Répartition d'une épreuve sur plusieurs journées (docs/adr/0119 §7) */
function setDaySplits(ctx: CommandContext, competitionId: string, next: DaySplit[]): DaySplit[] {
  const { db } = ctx;
  const comp = db.getCompetition(competitionId);
  if (!comp) throw new CommandError('competition_not_found', 'Épreuve introuvable');
  const firstId = db.eventDays.getCompetitionDayId(competitionId);
  const days = db.eventDays.listDays().map(d => ({ eventDayId: d.id, date: d.date }));
  const firstDay = days.find(d => d.eventDayId === firstId);
  if (!firstDay)
    throw new CommandError('invalid_input', 'Épreuve hors journée : la rattacher d’abord');
  if (next.some(s => !days.some(d => d.eventDayId === s.eventDayId)))
    throw new CommandError('event_day_not_found', 'Journée multi-épreuves introuvable');
  const error = daySplitError({
    firstDay,
    days,
    previous: db.daySplits.list(competitionId),
    next,
    tableau: formulaFactsOf(comp.settings).tableau,
    stopAt: formulaStopAt(
      resolveCompetitionSettings(comp.weapon, comp.settings).formula?.phases as never
    ),
    ...tableauStateOf(ctx, comp),
  });
  if (error === 'dates')
    throw new CommandError('invalid_date', 'Journées distinctes, dates croissantes avec les tours');
  if (error === 'round_unknown')
    throw new CommandError('day_split_round_unknown', 'Tour de tableau inconnu dans la formule');
  if (error === 'round_started')
    throw new CommandError(
      'day_split_round_started',
      'Tour déjà commencé : il ne change pas de journée'
    );
  db.daySplits.set(competitionId, next);
  // Arbitres de l'épreuve connus de chaque journée suivante (liés le jour venu, §5)
  for (const s of next) importAndSyncDay(db, s.eventDayId);
  return db.daySplits.list(competitionId);
}

type EventDayOps =
  | 'listEventDays'
  | 'createEventDay'
  | 'updateEventDayDetails'
  | 'deleteEventDay'
  | 'assignCompetitionToDay'
  | 'getEventDayOverview'
  | 'getCompetitionDaySplits'
  | 'setCompetitionDaySplits'
  | 'listEventDayReferees'
  | 'registerEventDayReferee'
  | 'updateEventDayRefereeDetails'
  | 'removeEventDayReferee'
  | 'syncEventDayReferees'
  | 'setDayRefereeCheckIn'
  | 'setDayRefereeCompetitions'
  | 'listBusyElsewhere'
  | 'getDayStripBoard'
  | 'getDayTimeline'
  | 'getMatchSchedule'
  | 'getDayStripOccupation'
  | 'assignDayStrip'
  | 'setDayStripRule'
  | 'setDayAutoAssign';

export const eventDayHandlers: { [N in EventDayOps]: StationHandler<N> } = {
  listEventDays: ctx => refuse(() => ctx.db.eventDays.listDays()),
  createEventDay: (ctx, input) => refuse(() => ctx.db.eventDays.createDay(input)),
  updateEventDayDetails: (ctx, { dayId, details }) =>
    refuse(() => {
      if (details.date !== undefined) assertDatesKept(ctx.db, dayId, details.date);
      return ctx.db.eventDays.updateDay(dayId, details);
    }),
  deleteEventDay: (ctx, { dayId }) =>
    refuse(() => {
      if (ctx.db.daySplits.isUsed(dayId)) throw splitLocked();
      return ctx.db.eventDays.deleteDay(dayId);
    }),
  getCompetitionDaySplits: (ctx, { competitionId }) =>
    refuse(() => ctx.db.daySplits.list(competitionId)),
  setCompetitionDaySplits: (ctx, input) =>
    refuse(() => setDaySplits(ctx, input.competitionId, input.splits)),
  assignCompetitionToDay: (ctx, { competitionId, dayId }) =>
    refuse(() => {
      if (dayId && !ctx.db.eventDays.getDay(dayId)) {
        throw new CommandError('event_day_not_found', 'Journée multi-épreuves introuvable');
      }
      if (
        ctx.db.daySplits.list(competitionId).length > 0 &&
        ctx.db.eventDays.getCompetitionDayId(competitionId) !== dayId
      )
        throw splitLocked();
      ctx.db.eventDays.setCompetitionDay(competitionId, dayId);
      // Rattachement : arbitres de l'épreuve importés dans la journée, puis reportés partout
      return dayId ? importAndSyncDay(ctx.db, dayId) : { added: 0, updated: 0 };
    }),
  getEventDayOverview: (ctx, { dayId }) => refuse(() => buildOverview(ctx.db, dayId)),
  listEventDayReferees: (ctx, { dayId }) => refuse(() => ctx.db.eventDays.listReferees(dayId)),
  registerEventDayReferee: (ctx, { dayId, details }) =>
    refuse(() => ctx.db.eventDays.createReferee(dayId, details)),
  updateEventDayRefereeDetails: (ctx, { refereeId, details }) =>
    refuse(() => ctx.db.eventDays.updateReferee(refereeId, details)),
  removeEventDayReferee: (ctx, { refereeId }) =>
    refuse(() => ctx.db.eventDays.deleteReferee(refereeId)),
  setDayRefereeCheckIn: (ctx, input) => setDayRefereeCheckIn(ctx, input),
  setDayRefereeCompetitions: (ctx, input) => setDayRefereeCompetitions(ctx, input),
  syncEventDayReferees: (ctx, { dayId }) => refuse(() => importAndSyncDay(ctx.db, dayId)),
  listBusyElsewhere: (ctx, { competitionId }) =>
    refuse(() => {
      const repo = ctx.db.eventDays;
      const dayId = ctx.db.eventDays.getCurrentDayId(competitionId);
      if (!dayId) return {};
      return busyElsewhere(
        repo.getAssignments(dayId),
        competitionId,
        repo.getLinks({ competitionId })
      );
    }),
  getDayStripBoard: (ctx, { dayId }) => refuse(() => portOf(ctx).dayStrips.board(dayId)),
  getDayTimeline: (ctx, { dayId }) => getDayTimeline(ctx, dayId),
  getMatchSchedule: (ctx, { competitionId }) => getMatchSchedule(ctx, competitionId),
  getDayStripOccupation: (ctx, { dayId }) =>
    refuse(() => ctx.db.eventDays.getStripOccupation(dayId)),
  assignDayStrip: (ctx, { dayId, strip, key }) =>
    refuse(() => portOf(ctx).dayStrips.assign(dayId, strip, key)),
  // Réservation et affectation automatique : écrites ici, le port ne fait que lire et
  // déplacer le travail des serveurs distants (ADR-0005, #2134)
  setDayStripRule: (ctx, { dayId, strip, rule }) =>
    refuse(() => {
      const day = ctx.db.eventDays.getDay(dayId);
      if (!day || strip > (day.stripCount ?? 0)) return false;
      ctx.db.stripRules.setStripRule(dayId, strip, rule === null ? null : normalizeStripRule(rule));
      return true;
    }),
  setDayAutoAssign: (ctx, { dayId, on }) =>
    refuse(() => {
      if (!ctx.db.eventDays.getDay(dayId)) return false;
      ctx.db.stripRules.setAutoAssign(dayId, on);
      return true;
    }),
};
