/**
 * Escrime artistique : accès des juges par code, sans compte (docs/adr/0098).
 * configureArtisticJuryAccess ouvre ou ferme l'espace « Jury » de la saisie distante et rend les
 * codes une seule fois ; getArtisticJuryAccessStatus ne rend jamais de code. Le serveur ne garde
 * que des empreintes, en mémoire : rien au journal, rien en base.
 * Licensed under GPL-3.0
 */
import { getCompetitionOrThrow } from './competitions';
import { CommandError, type CommandContext, type JuryAccessPort } from './context';
import { silentPresidentOf } from '../../../shared/domain/artistic';
import { artisticStateOf } from './artisticJournal';

type Codes = { judgeId: string; code: string }[];

function portOf(ctx: CommandContext, competitionId: string): JuryAccessPort | undefined {
  getCompetitionOrThrow(ctx, competitionId);
  return ctx.remote?.juryAccess?.(competitionId);
}

/** Porteurs d'un code : juges du jury, et président qui ne note pas (ADR-0127 § 8) ; vide : non composé */
function codeHoldersOf(ctx: CommandContext, competitionId: string): string[] {
  const { jury } = artisticStateOf(ctx, competitionId);
  const silent = silentPresidentOf(jury);
  return [...(jury?.judgeIds ?? []), ...(silent ? [silent] : [])];
}

export function getArtisticJuryAccessStatus(
  ctx: CommandContext,
  input: { competitionId: string }
): { running: boolean } & ReturnType<JuryAccessPort['status']> {
  const port = portOf(ctx, input.competitionId);
  return port
    ? { running: true, ...port.status() }
    : { running: false, enabled: false, judgeIds: [], connectedJudgeIds: [] };
}

export function configureArtisticJuryAccess(
  ctx: CommandContext,
  input: { competitionId: string; enabled?: boolean; regenerate?: boolean; dryRun?: boolean }
): { dryRun: boolean; enabled: boolean; codes: Codes } {
  const port = portOf(ctx, input.competitionId);
  if (!port) {
    throw new CommandError('remote_not_running', 'Saisie distante de l’épreuve non démarrée');
  }
  const wasEnabled = port.status().enabled;
  const opens = (input.enabled === true && !wasEnabled) || input.regenerate === true;
  const judgeIds = codeHoldersOf(ctx, input.competitionId);
  if (opens && judgeIds.length === 0) {
    throw new CommandError(
      'artistic_jury_not_composed',
      'Jury non composé : aucun juge à qui remettre un code'
    );
  }
  const willBeEnabled = opens ? true : (input.enabled ?? wasEnabled);
  if (input.dryRun) return { dryRun: true, enabled: willBeEnabled, codes: [] };
  let codes: Codes = [];
  if (opens) codes = port.open(judgeIds);
  else if (input.enabled === false) port.close();
  return { dryRun: false, enabled: port.status().enabled, codes };
}
