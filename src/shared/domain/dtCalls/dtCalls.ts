/**
 * BPM - Escrime - Appels du DT en cours (docs/adr/0059 §1) : règle pure du registre tenu en
 * mémoire par le moteur. Heure et numéro de l'appel injectés (ADR-0002). Un nouvel appel sur
 * une arène remplace le précédent ; annulation et acquittement le retirent ; retirer un appel
 * absent ne fait rien (deux postes peuvent acquitter en même temps).
 * Licensed under GPL-3.0
 */

/** Motif de l'appel signalé par la tablette ou l'appareil ; absent : appel sans motif */
export type DtCallReason = 'black_card' | 'abandon' | 'material' | 'other';

/** Appel du DT : identifiants seulement, jamais de nom (le poste le résout dans l'épreuve) */
export interface DtCall {
  /** Identifiant de l'appel, unique dans le registre */
  id: string;
  competitionId: string;
  arenaId: string;
  arenaNumber: number | null;
  matchNumber: number | null;
  reason: DtCallReason | null;
  fencerId: string | null;
  /** Heure de l'appel (ms depuis l'époque) */
  timestamp: number;
}

/** Appel levé par le serveur distant, avant numérotation */
export type DtCallRequest = Omit<DtCall, 'id' | 'timestamp'>;

/** Avis de l'abonnement onDtCalls */
export interface DtCallChange {
  change: 'raised' | 'cancelled' | 'acknowledged';
  call: DtCall;
}

const sameArena = (call: DtCall, competitionId: string, arenaId: string): boolean =>
  call.competitionId === competitionId && call.arenaId === arenaId;

/** Lève un appel : celui de la même arène de l'épreuve est remplacé */
export function raiseDtCall(
  calls: readonly DtCall[],
  request: DtCallRequest,
  at: number,
  seq: number
): { calls: readonly DtCall[]; call: DtCall } {
  const call: DtCall = { ...request, id: `dt-${at}-${seq}`, timestamp: at };
  const others = calls.filter(c => !sameArena(c, request.competitionId, request.arenaId));
  return { calls: [...others, call], call };
}

/** Retire l'appel d'une arène (annulation, acquittement) ; absent : registre inchangé, null */
export function removeDtCall(
  calls: readonly DtCall[],
  competitionId: string,
  arenaId: string
): { calls: readonly DtCall[]; removed: DtCall | null } {
  const removed = calls.find(c => sameArena(c, competitionId, arenaId)) ?? null;
  if (!removed) return { calls, removed: null };
  return { calls: calls.filter(c => c !== removed), removed };
}

/** Appels en cours d'une épreuve, du plus ancien au plus récent */
export function dtCallsOf(calls: readonly DtCall[], competitionId: string): DtCall[] {
  return calls
    .filter(c => c.competitionId === competitionId)
    .sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * Numéros des pistes qui appellent le DT dans une épreuve, croissants et sans doublon ; un appel
 * sans numéro de piste n'en ajoute pas (badge « Appel DT » de la carte, docs/adr/0062 §4)
 */
export function dtCallStrips(calls: readonly DtCall[], competitionId: string): number[] {
  const strips = new Set<number>();
  for (const c of calls) {
    if (c.competitionId === competitionId && c.arenaNumber != null) strips.add(c.arenaNumber);
  }
  return [...strips].sort((a, b) => a - b);
}
