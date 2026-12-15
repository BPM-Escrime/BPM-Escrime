/**
 * BPM - Escrime - Registre des appels du DT en cours (docs/adr/0059 §1, §2), en mémoire du
 * moteur : pas de journal ni de base, un redémarrage le vide (comme le bail, ADR-0029). Alimenté
 * par le serveur distant (arenaControl, matchFinish, matchRoutes) ; lu et acquitté par le contrat
 * (listDtCalls, onDtCalls, acknowledgeDtCall), sur le poste serveur comme sur un poste client.
 * Règle : src/shared/domain/dtCalls.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { dtCallOperations } from '../../../shared/api/contractDtCalls';
import {
  dtCallsOf,
  raiseDtCall,
  removeDtCall,
  type DtCall,
  type DtCallRequest,
} from '../../../shared/domain/dtCalls/dtCalls';
import { onDtCallChangeEvent, publishDtCallChange } from '../api/events';
import type { CommandContext } from './context';

type Ops = typeof dtCallOperations;
type Handler<N extends Exclude<keyof Ops, 'onDtCalls'>> = (
  ctx: CommandContext,
  input: z.output<Ops[N]['input']>
) => z.output<Ops[N]['output']>;

let calls: readonly DtCall[] = [];
let seq = 0;

/** Appel levé par la tablette ou l'appareil de piste ; remplace celui de la même arène */
export function raiseDtCallFromStrip(request: DtCallRequest, at: number = Date.now()): DtCall {
  const out = raiseDtCall(calls, request, at, ++seq);
  calls = out.calls;
  publishDtCallChange({ change: 'raised', call: out.call });
  return out.call;
}

/** Appel annulé depuis la tablette ; aucun appel en cours sur l'arène : rien */
export function cancelDtCallFromStrip(competitionId: string, arenaId: string): void {
  const out = removeDtCall(calls, competitionId, arenaId);
  if (!out.removed) return;
  calls = out.calls;
  publishDtCallChange({ change: 'cancelled', call: out.removed });
}

/** Registre vidé (tests) */
export function resetDtCalls(): void {
  calls = [];
  seq = 0;
}

export const dtCallHandlers: {
  listDtCalls: Handler<'listDtCalls'>;
  acknowledgeDtCall: Handler<'acknowledgeDtCall'>;
} = {
  listDtCalls: (_ctx, { competitionId }) => dtCallsOf(calls, competitionId),
  // Idempotent : deux postes peuvent acquitter en même temps. La tablette est prévenue par le
  // serveur distant de l'épreuve, abonné à l'avis `acknowledged` (remoteRegistry)
  acknowledgeDtCall: (_ctx, { competitionId, arenaId }) => {
    const out = removeDtCall(calls, competitionId, arenaId);
    if (!out.removed) return;
    calls = out.calls;
    publishDtCallChange({ change: 'acknowledged', call: out.removed });
  },
};

/** Abonnement onDtCalls : avis d'une épreuve, ou de toutes sans `competitionId` */
export const onDtCalls = (
  _ctx: CommandContext,
  { competitionId }: z.output<Ops['onDtCalls']['input']>,
  emit: (event: z.output<Ops['onDtCalls']['output']>) => void
): (() => void) =>
  onDtCallChangeEvent(e => {
    if (!competitionId || e.call.competitionId === competitionId) emit(e);
  });
