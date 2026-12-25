/**
 * BPM - Escrime - Cartons des matchs individuels des pistes (docs/adr/0104 § 7)
 * Tablette : un carton par message `card_given` (motif, sinon type ; commandId rejoué sans
 * doublon). Appareil : différence entre ses compteurs et les cartons enregistrés. Le carton noir
 * passe avec le score de fin de match (scoreCommand).
 * Licensed under GPL-3.0
 */
import { findCardMatch } from '../engine/commands/matchCards';
import type { DatabaseManager } from '../../database';
import type { CardReason } from '../../shared/types';
import type { MatchCardType } from '../../shared/domain/penalties/matchCards';
import {
  deviceCardCounts,
  newDeviceCards,
  recordedCardCounts,
} from '../../shared/domain/teams/teamCards';
import { logger, LogCategory } from '../../shared/services/logger';
import { runRemoteCommand } from './remoteCommand';

export interface ArenaCardMatch {
  competitionId: string;
  /** Identifiant du match (base ou état de session) */
  matchId: string;
}

export function giveArenaCard(
  db: DatabaseManager,
  match: ArenaCardMatch,
  side: 'A' | 'B',
  given: { reason: CardReason } | { type: MatchCardType },
  {
    source = 'tablet',
    commandId,
  }: { source?: 'tablet' | 'cyrano' | 'opp2'; commandId?: string } = {}
): void {
  // Refus tracé par runRemoteCommand ; le combat continue
  runRemoteCommand(
    db,
    'giveMatchCard',
    { ...match, side, ...given, ...(commandId ? { commandId } : {}) },
    source
  );
}

/**
 * Annule le dernier carton d'un tireur à la demande de l'arbitre (ADR-0104 § 8) ; carton P : la
 * paire. Null : rien à annuler ou refus du moteur.
 */
export function cancelLastArenaCard(
  db: DatabaseManager,
  match: ArenaCardMatch,
  side: 'A' | 'B',
  passivity: boolean
): { type: string; group: number | null } | null {
  const found = findCardMatch({ db }, match.competitionId, match.matchId);
  if (!found) return null;
  const cancel = (fencerId: string | null) => {
    const own = db
      .getCards(found.id)
      .filter(c => c.fencerId === fencerId && c.cardType.startsWith('p-') === passivity);
    const last = own[own.length - 1];
    if (!last) return null;
    const out = runRemoteCommand(db, 'cancelMatchCard', { ...match, cardId: last.id }, 'tablet');
    return out.ok ? { type: last.cardType, group: last.cardGroup } : null;
  };
  if (!passivity) return cancel(side === 'A' ? found.fencerAId : found.fencerBId);
  const a = cancel(found.fencerAId);
  const b = cancel(found.fencerBId);
  return a ?? b;
}

/** Cartons montrés par l'appareil et pas encore enregistrés (le noir : fin de match) */
export function recordDeviceMatchCards(
  db: DatabaseManager,
  match: ArenaCardMatch,
  shown: { A?: readonly string[]; B?: readonly string[] },
  source: 'cyrano' | 'opp2' = 'cyrano'
): void {
  // Écriture secondaire : son échec n'interrompt pas l'application de l'état de l'appareil
  try {
    record(db, match, shown, source);
  } catch (e) {
    logger.warn(LogCategory.NETWORK, '[recordDeviceMatchCards] cartons non enregistrés', e);
  }
}

function record(
  db: DatabaseManager,
  match: ArenaCardMatch,
  shown: { A?: readonly string[]; B?: readonly string[] },
  source: 'cyrano' | 'opp2'
): void {
  const found = findCardMatch({ db }, match.competitionId, match.matchId);
  if (!found) return;
  const recorded = db.getCards(found.id);
  for (const side of ['A', 'B'] as const) {
    const list = shown[side];
    const fencerId = side === 'A' ? found.fencerAId : found.fencerBId;
    if (!list || !fencerId) continue;
    const own = recorded.filter(c => c.fencerId === fencerId).map(c => ({ type: c.cardType }));
    for (const type of newDeviceCards(recordedCardCounts(own), deviceCardCounts(list))) {
      // Carton P en poule : ignoré (t.124.1), comme à l'affichage
      if (type.startsWith('p-') && found.poolMatch) continue;
      giveArenaCard(db, match, side, { type }, { source });
    }
  }
}

/** Fautes enregistrées dans le match, par côté et par groupe (récidive à la tablette, ADR-0104) */
export function matchFaultHistory(db: DatabaseManager, match: ArenaCardMatch) {
  const history = { A: { 1: 0, 2: 0, 3: 0 }, B: { 1: 0, 2: 0, 3: 0 } };
  const found = findCardMatch({ db }, match.competitionId, match.matchId);
  if (!found) return history;
  for (const card of db.getCards(found.id)) {
    const side = card.fencerId === found.fencerAId ? history.A : history.B;
    if (card.cardGroup === 1 || card.cardGroup === 2 || card.cardGroup === 3)
      side[card.cardGroup] += 1;
  }
  return history;
}
