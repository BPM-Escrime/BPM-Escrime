/**
 * BPM - Escrime - Cartons des matchs individuels : règle pure (docs/adr/0104)
 * Exactement un de `reason` (escalade sur les cartons du tireur dans le match, t.159) ou `type`
 * (appareil de piste, carton P). Types au format de `match_cards` : minuscules, `p-red`, `p-black`.
 * Identifiant et heure du carton viennent de l'appelant (ADR-0002). Aucun effet sur le score.
 * Licensed under GPL-3.0
 */

import type { CardGroup, CardReason, Weapon } from '../../types';
import { individualPassivityAllowed, isIndividualPassivityCard } from '../teams/passivityCards';
import { buildCard, getAvailableReasons, getWeaponCardConfig, type PriorCard } from './cards';
import { CardType } from './penalty.types';

export const MATCH_CARD_TYPES = ['white', 'yellow', 'red', 'black', 'p-red', 'p-black'] as const;
export type MatchCardType = (typeof MATCH_CARD_TYPES)[number];

export interface MatchCard {
  id: string;
  matchId: string;
  fencerId: string;
  type: MatchCardType;
  /** Nuls : carton imposé par un appareil de piste, « groupe à compléter » */
  reason: CardReason | null;
  group: CardGroup | null;
  at: string;
  pointsAwarded: number;
  excludes: boolean;
}

export interface MatchCardInput {
  id: string;
  at: Date;
  matchId: string;
  fencerId: string;
  given: { reason: CardReason } | { type: MatchCardType };
  /** Cartons déjà enregistrés du match (tous tireurs) */
  matchCards: ReadonlyArray<{ fencerId: string; type: string; group?: CardGroup | null }>;
  weapon: Weapon;
  /** Match de poule : aucun carton P (ADR-0028 § 5 bis) */
  poolMatch: boolean;
}

/** Cartons du tireur vus par l'escalade ; les cartons P n'y entrent pas */
const priorCards = (input: MatchCardInput): PriorCard[] =>
  input.matchCards
    .filter(c => c.fencerId === input.fencerId && !isIndividualPassivityCard(c.type))
    .map(c => ({ type: c.type.toUpperCase(), group: c.group ?? null }));

export function matchCardFor(
  input: MatchCardInput
): { ok: true; card: MatchCard } | { ok: false; code: 'invalid_input' | 'unsupported_format' } {
  const { id, at, matchId, fencerId, given, weapon, poolMatch } = input;
  const base = { id, matchId, fencerId, at: at.toISOString() };

  if ('reason' in given) {
    if (!getAvailableReasons(weapon).includes(given.reason)) {
      return { ok: false, code: 'invalid_input' };
    }
    const card = buildCard({
      id,
      at,
      matchId,
      fencerId,
      reason: given.reason,
      previousCards: priorCards(input),
      weapon,
    });
    return {
      ok: true,
      card: {
        ...base,
        type: card.type.toLowerCase() as MatchCardType,
        reason: given.reason,
        group: card.group,
        pointsAwarded: card.pointsAwarded,
        excludes: card.resultingExclusion,
      },
    };
  }

  const { type } = given;
  if (!MATCH_CARD_TYPES.includes(type)) return { ok: false, code: 'invalid_input' };
  const config = getWeaponCardConfig(weapon);
  if (isIndividualPassivityCard(type)) {
    if (!individualPassivityAllowed(weapon, poolMatch)) {
      return { ok: false, code: 'unsupported_format' };
    }
    return {
      ok: true,
      card: { ...base, type, reason: null, group: null, pointsAwarded: 0, excludes: false },
    };
  }
  // Pas de blanc en escrime olympique (t.162)
  if (type === 'white' && config.escalation === 'fie') return { ok: false, code: 'invalid_input' };
  return {
    ok: true,
    card: {
      ...base,
      type,
      reason: null,
      group: null,
      pointsAwarded: config.scoreImpact[type as Lowercase<CardType>],
      excludes: type === 'black',
    },
  };
}
