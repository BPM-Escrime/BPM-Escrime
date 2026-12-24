/**
 * BPM - Escrime - Épreuves choisies et pointage unique des arbitres de la journée
 * (#2497, docs/adr/0111) : la journée est la source, les fiches d'épreuve en sont la recopie.
 * Licensed under GPL-3.0
 */
import { MatchStatus } from '../../../shared/types';
import { competitionSelected, removalOutcome } from '../../../shared/domain/referees/dayAttendance';
import { canOfficiate } from '../../../shared/utils/eventDay';
import type { DayReferee } from '../../../shared/types/eventDay';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { readSession } from './sessionView';
import { sessionPools, sessionTableau } from './sport';
import { tableauSlots } from './groupTableaux';
import { readRoleBook, tableauTargetId } from './refereeAssignments';

type RoleEntry = { refereeId: string };

/** Arbitre d'épreuve posé sur une rencontre : en cours (ou à venir), ou dans l'historique */
function ficheUse(ctx: CommandContext, competitionId: string, refereeId: string) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const session = readSession(ctx, competitionId);
  const book = readRoleBook(ctx, competitionId);
  const done = (status?: string) =>
    status === MatchStatus.FINISHED || status === MatchStatus.CANCELLED;
  const holds = (roles: readonly RoleEntry[]) => roles.some(a => a.refereeId === refereeId);
  let active = false;
  for (const pool of sessionPools(session)) {
    const open = pool.matches.filter(m => !done(m.status));
    if (open.length === 0) continue;
    if (holds(book.pool(pool.id))) active = true;
    if (open.some(m => m.referee?.id === refereeId || holds(book.match(m.id)))) active = true;
  }
  // Tous les tableaux : unique, de groupe, de classement et consolante
  const bouts = [
    ...sessionTableau(session),
    ...tableauSlots(comp, session).flatMap(s => [
      ...s.matches,
      ...s.brackets.flatMap(b => b.matches),
      ...(s.plate?.matches ?? []),
    ]),
  ];
  for (const m of bouts) {
    if (m.winner || m.isBye) continue;
    if (
      m.referee?.id === refereeId ||
      m.referees?.some(r => r.id === refereeId) ||
      holds(book.match(tableauTargetId(competitionId, m.id)))
    )
      active = true;
  }
  const history =
    active ||
    bouts.some(m => m.referee?.id === refereeId) ||
    (ctx.db.refereeAssignments?.listByCompetition(competitionId) ?? []).some(
      a => a.refereeId === refereeId
    ) ||
    ctx.db.getMatchesWithReferees(competitionId).some(m => m.refereeId === refereeId) ||
    ctx.db.getRefereeComments(competitionId, refereeId).length > 0;
  return { active, history };
}

function dayRefereeOf(ctx: CommandContext, dayRefereeId: string): DayReferee {
  const ref = ctx.db.eventDays.getReferee(dayRefereeId);
  if (!ref) throw new CommandError('referee_not_found', `Arbitre introuvable : ${dayRefereeId}`);
  return ref;
}

const changed = (ctx: CommandContext, competitionIds: string[]) => {
  if (competitionIds.length) ctx.emitChange?.({ scope: 'referees', competitionIds });
};

/** Pointage unique : présent, absent, ou rendu à chaque épreuve (null) */
export function setDayRefereeCheckIn(
  ctx: CommandContext,
  input: { dayRefereeId: string; present: boolean | null }
): { competitionIds: string[] } {
  dayRefereeOf(ctx, input.dayRefereeId);
  const competitionIds = ctx.db.eventDays.setRefereeCheckIn(input.dayRefereeId, input.present);
  changed(ctx, competitionIds);
  return { competitionIds };
}

/**
 * Épreuves de l'arbitre : fiches créées dans les épreuves ajoutées ; dans les épreuves retirées,
 * refus si une affectation est en cours, fiche gardée non pointée si elle a un historique,
 * supprimée sinon. null : toutes les épreuves de la journée.
 */
export function setDayRefereeCompetitions(
  ctx: CommandContext,
  input: { dayRefereeId: string; competitionIds: string[] | null }
): { competitionIds: string[] | null } {
  const ref = dayRefereeOf(ctx, input.dayRefereeId);
  const day = ctx.db.eventDays.getDay(ref.eventDayId);
  if (!day) throw new CommandError('event_day_not_found', 'Journée introuvable');
  const weapons = ctx.db.eventDays.getCompetitionWeapons(day.id);
  const ids = input.competitionIds && [...new Set(input.competitionIds)];
  for (const id of ids ?? []) {
    if (!day.competitionIds.includes(id))
      throw new CommandError('invalid_composition', `Épreuve hors de la journée : ${id}`);
    if (!canOfficiate(ref, weapons[id]))
      throw new CommandError('invalid_composition', 'Arme non arbitrée par cet arbitre');
  }
  const next = { competitionIds: ids };
  const removals: Array<{ competitionId: string; refereeId: string; drop: boolean }> = [];
  for (const competitionId of day.competitionIds) {
    // Retirées par cet appel seulement : une épreuve déjà retirée n'est pas recontrôlée
    if (competitionSelected(next, competitionId) || !competitionSelected(ref, competitionId))
      continue;
    const links = ctx.db.eventDays.getLinks({ competitionId });
    for (const [refereeId, dayRefereeId] of Object.entries(links)) {
      if (dayRefereeId !== ref.id) continue;
      const outcome = removalOutcome(ficheUse(ctx, competitionId, refereeId));
      if (outcome === 'refuse')
        throw new CommandError(
          'referee_busy',
          `Arbitre affecté dans « ${getCompetitionOrThrow(ctx, competitionId).title} » : retirer l’affectation d’abord`
        );
      removals.push({ competitionId, refereeId, drop: outcome === 'delete' });
    }
  }
  ctx.db.transaction(() => {
    for (const r of removals) {
      if (r.drop) ctx.db.deleteReferee(r.refereeId);
      else ctx.db.updateReferee(r.refereeId, { status: 'unavailable' });
    }
    ctx.db.eventDays.setRefereeCompetitions(ref.id, ids);
    for (const competitionId of day.competitionIds) ctx.db.eventDays.syncCompetition(competitionId);
  });
  changed(ctx, day.competitionIds);
  return { competitionIds: ids };
}
