/**
 * BPM - Escrime - Cartons des matchs individuels par le moteur (docs/adr/0104)
 * giveMatchCard, cancelMatchCard (Directoire technique, tablette pour le dernier carton). Écrit match_cards dans la transaction de
 * la commande, identifiant et heure fournis ; journal MatchCardGiven, MatchCardCancelled. Aucun
 * effet sur le score. Noir : tireur retiré (ADR-0016). Règle : shared/domain/penalties/matchCards.
 * Licensed under GPL-3.0
 */
import { isWithdrawn } from '../../../shared/domain/fencers/fencerStatus';
import type { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type { CardGroup, CardReason } from '../../../shared/types';
import type { matchCardOperations } from '../../../shared/api/contractMatchCards';
import { matchCardFor, type MatchCardType } from '../../../shared/domain/penalties/matchCards';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { EVENT, recordEvents } from './eventLog';
import { withdrawFencer } from './withdrawal';
import { refereeMayCancel } from '../../../shared/domain/penalties/refereeCorrection';
import { recordScore, listMatches } from './sport';

type Ops = typeof matchCardOperations;
type Handler<N extends keyof Ops> = (
  ctx: CommandContext,
  input: z.output<Ops[N]['input']>
) => z.output<Ops[N]['output']>;

/** Identifiant et heure injectés (ADR-0002) ; défaut : tirés ici */
export interface Given {
  now?: Date;
  newId?: () => string;
}

/**
 * Match en base, sinon match de l'état de session (classement, consolante, barrage), enregistré
 * sous `<competitionId>-<matchId>` (ADR-0104 § 6)
 */
function sessionCardMatch(ctx: CommandContext, competitionId: string, matchId: string) {
  const prefix = `${competitionId}-`;
  const own = matchId.startsWith(prefix) ? matchId.slice(prefix.length) : matchId;
  const found = listMatches(ctx, competitionId).find(m => m.matchId === own);
  if (!found) return null;
  return {
    id: `${prefix}${own}`,
    fencerAId: found.fencerA?.id ?? null,
    fencerBId: found.fencerB?.id ?? null,
    poolMatch: found.kind !== 'bracket',
    barrage: found.kind === 'barrage',
  };
}

/** Match d'un carton : en base, sinon dans l'état de session ; null si inconnu */
export function findCardMatch(ctx: CommandContext, competitionId: string, matchId: string) {
  return (
    ctx.db.getCardMatch(competitionId, matchId) ?? sessionCardMatch(ctx, competitionId, matchId)
  );
}

function matchOrThrow(ctx: CommandContext, competitionId: string, matchId: string) {
  const match = findCardMatch(ctx, competitionId, matchId);
  if (!match) throw new CommandError('match_not_found', `Match introuvable : ${matchId}`);
  return match;
}

function changed(ctx: CommandContext, competitionId: string) {
  ctx.emitChange?.({ scope: 'session', competitionIds: [competitionId] });
}

export function giveMatchCard(
  ctx: CommandContext,
  input: {
    competitionId: string;
    matchId: string;
    side: 'A' | 'B';
    reason?: CardReason;
    type?: MatchCardType;
    score?: { scoreA: number; scoreB: number };
    dryRun?: boolean;
  },
  { now = new Date(), newId = uuidv4 }: Given = {}
) {
  if ((input.reason === undefined) === (input.type === undefined)) {
    throw new CommandError('invalid_input', 'Exactement un de « reason » (motif) ou « type »');
  }
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const match = matchOrThrow(ctx, comp.id, input.matchId);
  const matchId = match.id;
  const fencerId = input.side === 'A' ? match.fencerAId : match.fencerBId;
  if (!fencerId) throw new CommandError('match_not_ready', 'Tireur pas encore connu');
  const r = matchCardFor({
    id: newId(),
    at: now,
    matchId,
    fencerId,
    given: input.reason !== undefined ? { reason: input.reason } : { type: input.type! },
    matchCards: ctx.db.getCards(matchId).map(c => ({
      fencerId: c.fencerId,
      type: c.cardType,
      group: c.cardGroup as CardGroup | null,
    })),
    weapon: comp.weapon,
    poolMatch: match.poolMatch,
  });
  if (!r.ok) {
    throw new CommandError(
      r.code,
      r.code === 'unsupported_format'
        ? 'Carton P : élimination directe en escrime olympique seulement'
        : 'Motif hors du règlement de l’arme, ou type impossible'
    );
  }
  const { card } = r;
  const black = card.type === 'black';
  if (input.score && !black) {
    throw new CommandError('invalid_input', '« score » : carton noir seulement');
  }
  // Refus du score ou du retrait vérifiés avant toute écriture
  const withdrawal = {
    competitionId: comp.id,
    fencerId,
    reason: 'exclusion' as const,
    blackCard: true,
    matchId,
  };
  // Score de la tablette ou de l'appareil : identifiant de l'état de session. Barrage : pas de
  // score, il refuse l'exclusion (ADR-0049) ; carton et retrait seulement (ADR-0104 § 4)
  const barrage = 'barrage' in match && match.barrage;
  // Barrage sans score : un tireur déjà retiré garde son retrait, le carton reste à écrire
  const withdraw = black && !(barrage && isWithdrawn(ctx.db.getFencer(fencerId)));
  const finish = !barrage &&
    input.score && {
      matchId: matchId.startsWith(`${comp.id}-`) ? matchId.slice(comp.id.length + 1) : matchId,
      ...input.score,
      winner: input.side === 'A' ? ('B' as const) : ('A' as const),
      specialStatus: 'exclusion' as const,
      blackCard: true,
    };
  if (finish) recordScore(ctx, comp.id, { ...finish, dryRun: true });
  else if (withdraw) withdrawFencer(ctx, { ...withdrawal, dryRun: true });
  const out = {
    matchId,
    card: {
      id: card.id,
      fencerId,
      type: card.type,
      reason: card.reason,
      group: card.group,
      pointsAwarded: card.pointsAwarded,
      excludes: card.excludes,
      at: card.at,
    },
    fencerWithdrawn: black,
  };
  if (input.dryRun) return { dryRun: true, ...out };

  ctx.db.saveCard({
    id: card.id,
    matchId: card.matchId,
    fencerId,
    cardType: card.type,
    reason: card.reason,
    cardGroup: card.group,
    timestamp: card.at,
    pointsAwarded: card.pointsAwarded,
    resultingExclusion: card.excludes,
  });
  recordEvents(ctx, comp.id, [
    {
      type: EVENT.matchCardGiven,
      payload: {
        matchId,
        fencerId,
        cardId: card.id,
        type: card.type,
        reason: card.reason,
      },
    },
  ]);
  // Même transaction et même commandId (ADR-0016)
  if (finish) recordScore(ctx, comp.id, finish);
  else if (withdraw) withdrawFencer(ctx, withdrawal);
  changed(ctx, comp.id);
  return { dryRun: false, ...out };
}

/** Annulation : Directoire technique ; tablette : dernier carton (ADR-0104 § 8) ; jamais l'appareil */
export function cancelMatchCard(
  ctx: CommandContext,
  input: { competitionId: string; matchId: string; cardId: string; dryRun?: boolean }
) {
  const source = ctx.actor?.source;
  if (source === 'cyrano' || source === 'opp2') {
    throw new CommandError(
      'permission_denied',
      'Annulation d’un carton : Directoire technique seulement (écran, MCP)'
    );
  }
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const { id: matchId } = matchOrThrow(ctx, comp.id, input.matchId);
  const cards = ctx.db.getCards(matchId);
  const found = cards.find(c => c.id === input.cardId);
  if (!found) {
    throw new CommandError('card_not_found', `Carton inconnu dans le match : ${input.cardId}`);
  }
  if (found.cardType === 'black') {
    throw new CommandError(
      'already_withdrawn',
      'Carton noir : le tireur est retiré ; annuler par la réintégration (reinstateFencer)'
    );
  }
  // Tablette : le dernier carton du tireur seulement, cartons P à part (ADR-0104 § 8)
  if (source === 'tablet') {
    const held = cards.map(c => ({
      id: c.id,
      holder: `${c.fencerId}:${c.cardType.startsWith('p-')}`,
      black: c.cardType === 'black' || c.cardType === 'p-black',
    }));
    if (!refereeMayCancel(held, input.cardId)) {
      throw new CommandError('permission_denied', 'Carton plus ancien : au Directoire technique');
    }
  }
  const out = { matchId, cardId: input.cardId };
  if (input.dryRun) return { dryRun: true, ...out };
  ctx.db.deleteCard(input.cardId);
  recordEvents(ctx, comp.id, [{ type: EVENT.matchCardCancelled, payload: out }]);
  changed(ctx, comp.id);
  return { dryRun: false, ...out };
}

export const matchCardHandlers: { [N in keyof Ops]: Handler<N> } = {
  giveMatchCard: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    giveMatchCard(ctx, input),
  cancelMatchCard: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    cancelMatchCard(ctx, input),
};
