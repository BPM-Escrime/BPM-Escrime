/**
 * BPM - Escrime - Avis du serveur distant à l'écran du poste (#1981 lot 2, docs/adr/0010 et
 * 0022). Remplace les `mainWindow.webContents.send('match:finished' …)` du serveur : l'avis est
 * publié sur le bus du main, que lit l'abonnement `onRemoteActivity` du contrat. Sans fenêtre
 * principale (MCP, --headless), rien n'est émis, comme avec l'ancien envoi IPC.
 * Licensed under GPL-3.0
 */
import type { RemoteActivity } from '../../shared/types/remote';
import type { TrainingActivity } from '../../shared/types/training';
import { publishRemoteActivity, publishTrainingActivity } from '../engine/api/events';
import { getSharedMainWindow } from '../mainWindowRef';
import type { DtCallRequest } from '../../shared/domain/dtCalls/dtCalls';
import { cancelDtCallFromStrip, raiseDtCallFromStrip } from '../engine/commands/dtCalls';

export function notifyScreen(event: RemoteActivity): void {
  if (getSharedMainWindow()) publishRemoteActivity(event);
}

/** Avis du serveur d'entraînement (onTrainingActivity) : même règle, sans fenêtre rien n'est émis */
export function notifyTraining(event: TrainingActivity): void {
  if (getSharedMainWindow()) publishTrainingActivity(event);
}

/** Serveur d'une épreuve (pas celui d'entraînement, `__training__`) */
const servesCompetition = (id: string | null | undefined): id is string =>
  !!id && id !== '__training__';

/**
 * Appel du DT levé par la tablette ou l'appareil de piste (docs/adr/0059 §1) : registre du
 * moteur, lu par tous les postes (listDtCalls, onDtCalls), avec ou sans fenêtre principale
 * (--server). Serveur sans épreuve (entraînement) : pas d'appel.
 */
export function raiseStripDtCall(
  competitionId: string | null | undefined,
  call: Omit<DtCallRequest, 'competitionId'>
): void {
  if (servesCompetition(competitionId)) raiseDtCallFromStrip({ competitionId, ...call });
}

/** Appel annulé depuis la tablette (docs/adr/0059 §1) */
export function cancelStripDtCall(competitionId: string | null | undefined, arenaId: string): void {
  if (servesCompetition(competitionId)) cancelDtCallFromStrip(competitionId, arenaId);
}
