/**
 * BPM - Escrime - Rejeu des faits d'une épreuve par équipes (docs/adr/0024, lots E1 et E2)
 * Poules d'équipes, tableau, rencontres et leurs relais, score de chaque relais, rencontres
 * terminées, remplaçants, cartons (E, relais, P) et équipes retirées (docs/adr/0028). Les dérivés (cumul, classement de poule, avancement du tableau) se
 * recalculent ; seul le retrait de la rencontre suivante à la réouverture d'un relais suit la
 * règle du moteur (reopenRelay : rencontre suivante pas encore commencée, donc retirée).
 * Licensed under GPL-3.0
 */
import { JOURNAL_EVENT, type JournalEventBody } from '../../api/events';
import type { TableauDrawFact, TeamsFact } from './projectCompetition';
import type { TableauDrawMode } from '../tableau/tableauDraw';
import { PASSIVITY_TYPE_PREFIX } from '../teams/passivityCardTypes';
import { TEAM_CARD_REASON } from '../teams/teamCardEscalation';
import { dependentTeamMatches, tableOfMatch } from '../teams/teamClassification';

/** Tirage rejoué depuis la charge d'un événement (graine, ou tirage manuel) */
export const tableauDrawFactOf = (draw: {
  mode: TableauDrawMode;
  seed?: number;
  manual?: true;
  order: readonly string[];
}): TableauDrawFact => ({
  mode: draw.mode,
  ...(draw.manual ? { manual: true as const } : { seed: draw.seed }),
  order: [...draw.order],
});

type TeamEvent = Extract<
  JournalEventBody,
  {
    type:
      | typeof JOURNAL_EVENT.teamPoolsGenerated
      | typeof JOURNAL_EVENT.teamMatchScheduled
      | typeof JOURNAL_EVENT.teamTableauGenerated
      | typeof JOURNAL_EVENT.relayScoreRecorded
      | typeof JOURNAL_EVENT.relayReopened
      | typeof JOURNAL_EVENT.teamMatchDecided
      | typeof JOURNAL_EVENT.teamFencerSubstituted
      | typeof JOURNAL_EVENT.teamCardGiven
      | typeof JOURNAL_EVENT.relayCardGiven
      | typeof JOURNAL_EVENT.passivityCardGiven
      | typeof JOURNAL_EVENT.teamCardCancelled
      | typeof JOURNAL_EVENT.relayCardCancelled
      | typeof JOURNAL_EVENT.teamWithdrawn;
  }
>;

const empty = (): TeamsFact => ({
  pools: [],
  matches: [],
  tableau: null,
  relayResults: {},
  decisions: {},
  cards: [],
  cardMatchIds: [],
  cardsJournaled: false,
  withdrawn: {},
});

/** Rencontre dont le journal porte un carton (docs/adr/0028 § 10) */
function markCardMatch(teams: TeamsFact, matchId: string) {
  teams.cardsJournaled = true;
  if (!teams.cardMatchIds.includes(matchId)) teams.cardMatchIds.push(matchId);
}

/** Rencontres retirées avec leurs résultats */
function dropMatches(teams: TeamsFact, drop: (m: TeamsFact['matches'][number]) => boolean) {
  const gone = new Set(teams.matches.filter(drop).map(m => m.matchId));
  if (gone.size === 0) return;
  teams.matches = teams.matches.filter(m => !gone.has(m.matchId));
  for (const [relayId, r] of Object.entries(teams.relayResults)) {
    if (gone.has(r.matchId)) delete teams.relayResults[relayId];
  }
  for (const id of gone) delete teams.decisions[id];
  // Cartons retirés avec leur rencontre (tables : deleteTeamMatches)
  teams.cards = teams.cards.filter(c => !gone.has(c.matchId));
  teams.cardMatchIds = teams.cardMatchIds.filter(id => !gone.has(id));
}

/** Applique un fait d'équipe ; rend les faits mis à jour */
export function projectTeamEvent(current: TeamsFact | null, event: TeamEvent): TeamsFact {
  const teams = current ?? empty();
  switch (event.type) {
    case JOURNAL_EVENT.teamPoolsGenerated:
      // Nouveau tirage : il remplace les poules et leurs rencontres
      teams.pools = event.payload.pools.map(p => ({ number: p.number, teamIds: [...p.teamIds] }));
      dropMatches(teams, m => m.pool !== null);
      break;
    case JOURNAL_EVENT.teamTableauGenerated:
      // Nouveau tableau : il remplace les rencontres du tableau précédent
      teams.tableau = {
        size: event.payload.size,
        slots: event.payload.slots.map(s => ({ ...s })),
        // Tirage (docs/adr/0045) ; absent : événement antérieur
        ...(event.payload.draw ? { draw: tableauDrawFactOf(event.payload.draw) } : {}),
      };
      dropMatches(teams, m => m.pool === null);
      break;
    case JOURNAL_EVENT.teamMatchScheduled: {
      const p = event.payload;
      const afterCards = teams.cardsJournaled;
      dropMatches(teams, m => m.matchId === p.matchId);
      teams.matches.push({
        ...p,
        relays: p.relays.map(r => ({ ...r })),
        ...(afterCards ? { afterCards } : {}),
      });
      break;
    }
    case JOURNAL_EVENT.relayScoreRecorded: {
      const { matchId, relayId, scoreA, scoreB } = event.payload;
      teams.relayResults[relayId] = { matchId, scoreA, scoreB };
      break;
    }
    case JOURNAL_EVENT.relayReopened: {
      const { matchId, relayId } = event.payload;
      delete teams.relayResults[relayId];
      if (!(matchId in teams.decisions)) break;
      delete teams.decisions[matchId];
      // Tableau : les rencontres formées par son résultat sont retirées, comme au moteur
      // (reopenRelay) : case suivante de son tableau, petite finale d'une demi-finale, tableau
      // de classement de ses perdants (docs/adr/0046)
      const m = teams.matches.find(x => x.matchId === matchId);
      if (m && m.pool === null && m.round !== null && m.position !== null) {
        const tableau = teams.matches.filter(x => x.pool === null);
        const table = tableOfMatch(m);
        const main = m.table ? m.table.slice(0, m.table.lastIndexOf('-c')) : table;
        const gone = new Set(
          dependentTeamMatches(
            main,
            { round: m.round, position: m.position, table },
            tableau,
            tableOfMatch
          ).map(x => x.matchId)
        );
        dropMatches(teams, x => gone.has(x.matchId));
      }
      break;
    }
    case JOURNAL_EVENT.teamMatchDecided:
      teams.decisions[event.payload.matchId] = event.payload.winnerTeamId;
      break;
    case JOURNAL_EVENT.teamFencerSubstituted: {
      const { matchId, teamId, inFencerId, relayIds } = event.payload;
      const m = teams.matches.find(x => x.matchId === matchId);
      if (!m) break;
      const key = teamId === m.teamAId ? 'fencerAId' : 'fencerBId';
      for (const r of m.relays) if (relayIds.includes(r.relayId)) r[key] = inFencerId;
      break;
    }
    // Cartons (docs/adr/0028) : rangés par rencontre, retirés à l'annulation
    case JOURNAL_EVENT.teamCardGiven: {
      const { matchId, teamId, cardId, type, reason } = event.payload;
      markCardMatch(teams, matchId);
      // Événement antérieur à #2184 sans motif : `late_designation`, motif écrit à l'époque
      const motif = reason === undefined ? TEAM_CARD_REASON : reason;
      teams.cards.push({ cardId, matchId, teamId, type, reason: motif });
      break;
    }
    case JOURNAL_EVENT.relayCardGiven: {
      const { matchId, relayId, fencerId, cardId, type, reason } = event.payload;
      markCardMatch(teams, matchId);
      teams.cards.push({ cardId, matchId, relayId, fencerId, type, reason });
      break;
    }
    case JOURNAL_EVENT.passivityCardGiven: {
      // Carton P : aux deux équipes, sans équipe ni tireur ; type rangé en table (`p_…`)
      const { matchId, cardId, type } = event.payload;
      markCardMatch(teams, matchId);
      teams.cards.push({ cardId, matchId, type: `${PASSIVITY_TYPE_PREFIX}${type}` });
      break;
    }
    case JOURNAL_EVENT.teamCardCancelled:
    case JOURNAL_EVENT.relayCardCancelled:
      markCardMatch(teams, event.payload.matchId);
      teams.cards = teams.cards.filter(c => c.cardId !== event.payload.cardId);
      break;
    case JOURNAL_EVENT.teamWithdrawn: {
      const { teamId, matchId, reason } = event.payload;
      teams.withdrawn[teamId] = { matchId, reason };
      break;
    }
  }
  return teams;
}
