/**
 * BPM - Escrime - Signatures des feuilles (tablette) : feuille de poule et feuille de match du
 * tableau (#2159). Pièce jointe hors journal de l'épreuve : une signature valide une feuille,
 * elle ne change ni score ni classement, et l'image n'a pas sa place dans le journal (RGPD).
 * Règles reprises des routes du serveur distant : tireur de la poule, ses matchs terminés,
 * feuille verrouillée une fois signée par tous ; signature de match réservée au tableau.
 * Licensed under GPL-3.0
 */
import { MatchStatus } from '../../../shared/types';
import { publishCompetitionEvent } from '../api/events';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { readSession } from './sessionView';
import { sessionPools, sessionTableau } from './sport';
import { allTableauMatches } from '../../../shared/domain/ranking/splitGroups';

interface SheetMatch {
  status?: unknown;
  poolId?: unknown;
  fencerA?: { id?: string } | null;
  fencerB?: { id?: string } | null;
  fencerAId?: string;
  fencerBId?: string;
}

const sideIds = (m: SheetMatch) =>
  [m.fencerA?.id ?? m.fencerAId, m.fencerB?.id ?? m.fencerBId].filter((id): id is string => !!id);

const isFinished = (m: SheetMatch) => m.status === MatchStatus.FINISHED || m.status === 'finished';

/** Matchs d'une feuille de poule : base, sinon état de session (poule pas encore enregistrée) */
function poolSheetMatches(
  ctx: CommandContext,
  competitionId: string,
  poolId: string
): SheetMatch[] {
  const fromDb = ctx.db.getMatchesByPool(poolId) as SheetMatch[];
  if (fromDb.length) return fromDb;
  return (sessionPools(readSession(ctx, competitionId)).find(p => p.id === poolId)?.matches ??
    []) as SheetMatch[];
}

export function signPoolSheet(
  ctx: CommandContext,
  input: { competitionId: string; poolId: string; fencerId: string; signatureData: string }
) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const matches = poolSheetMatches(ctx, comp.id, input.poolId);
  if (matches.length === 0) {
    throw new CommandError('pool_not_found', `Poule introuvable : ${input.poolId}`);
  }
  const own = matches.filter(m => sideIds(m).includes(input.fencerId));
  if (own.length === 0) {
    throw new CommandError('fencer_not_in_pool', 'Tireur absent de cette poule');
  }
  if (!own.every(isFinished)) {
    throw new CommandError('fencer_matches_pending', 'Matchs du tireur pas tous terminés');
  }
  const poolFencers = new Set(matches.flatMap(sideIds));
  const signed = new Set(ctx.db.getPoolSignatures(input.poolId).map(s => s.fencerId));
  if ([...poolFencers].every(id => signed.has(id))) {
    throw new CommandError('signatures_locked', 'Feuille déjà signée par tous les tireurs');
  }
  ctx.db.savePoolSignature(input.poolId, input.fencerId, input.signatureData);
  signed.add(input.fencerId);
  return {
    poolId: input.poolId,
    fencerId: input.fencerId,
    signed: signed.size,
    total: poolFencers.size,
    locked: [...poolFencers].every(id => signed.has(id)),
  };
}

export function signMatchSheet(
  ctx: CommandContext,
  input: { competitionId: string; matchId: string; fencerId: string; signatureData: string }
) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  // Identifiant de tableau (« r16-3 ») ou composite en base (« ${competitionId}-r16-3 »)
  const match: SheetMatch | undefined =
    ctx.db.getMatch(input.matchId) ??
    ctx.db.getMatch(`${comp.id}-${input.matchId}`) ??
    sessionTableau(readSession(ctx, comp.id)).find(m => m.id === input.matchId) ??
    undefined;
  if (!match) throw new CommandError('match_not_found', `Match introuvable : ${input.matchId}`);
  if (match.poolId) {
    throw new CommandError('signature_tableau_only', 'Signature de match réservée au tableau');
  }
  ctx.db.saveDEMatchSignature(input.matchId, input.fencerId, input.signatureData);
  return { matchId: input.matchId, fencerId: input.fencerId };
}

/**
 * Remise à zéro d'une feuille de poule signée par tous (ADR-0072, variante B) : efface les
 * signatures de la poule, les tablettes se déverrouillent et doivent re-signer. Hors journal
 * (image, RGPD) ; le cache distant est vidé par l'avis `pool:signatures_reset` du bus.
 */
export function resetPoolSignatures(
  ctx: CommandContext,
  input: { competitionId: string; poolId: string }
) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  // Même recherche que signPoolSheet : une feuille signable est une feuille remise à zéro
  if (poolSheetMatches(ctx, comp.id, input.poolId).length === 0) {
    throw new CommandError('pool_not_found', `Poule introuvable : ${input.poolId}`);
  }
  // Tableau tiré : poules figées (ADR-0072), même garde que les commandes de poule
  if (allTableauMatches(readSession(ctx, comp.id)).length > 0) {
    throw new CommandError('bracket_exists', 'Tableau déjà tiré : poules figées');
  }
  const cleared = ctx.db.getPoolSignatures(input.poolId).length;
  if (cleared === 0) {
    throw new CommandError('pool_not_signed', 'Aucune signature sur cette feuille de poule');
  }
  ctx.db.deletePoolSignatures(input.poolId);
  publishCompetitionEvent({
    type: 'pool:signatures_reset',
    competitionId: comp.id,
    poolId: input.poolId,
  });
  return { poolId: input.poolId, cleared };
}
