/**
 * BPM - Escrime - Suivi des impressions (#2603, docs/adr/0064)
 * recordPrint : un événement DocumentPrinted par impression (identifiants et empreintes),
 * dans la transaction de runCommand. listPrints : lecture du journal, dernière impression et
 * dernier PDF par empreinte. L'état (imprimé, modifié, nouveau) est déduit par l'écran
 * (shared/domain/printing).
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import type { printOperations } from '../../../shared/api/contractPrints';
import { getCompetitionOrThrow } from './competitions';
import type { CommandContext } from './context';
import { EVENT, recordEvents } from './eventLog';

type Ops = typeof printOperations;
type Out<N extends keyof Ops> = z.output<Ops[N]['output']>;
type In<N extends keyof Ops> = z.output<Ops[N]['input']>;

export function recordPrint(
  ctx: CommandContext,
  input: Omit<In<'recordPrint'>, 'expectedRevision' | 'commandId'>
): Out<'recordPrint'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  // Un document cité deux fois dans la même impression : une seule ligne
  const seen = new Set<string>();
  const documents = input.documents.filter(d => {
    const k = `${d.kind}\u001f${d.key}\u001f${d.fingerprint}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  // dryRun : nombre de documents qui seraient enregistrés, rien d'écrit (ADR-0008)
  if (input.dryRun) return { dryRun: true, recorded: documents.length };
  recordEvents(ctx, id, [
    { type: EVENT.documentPrinted, payload: { output: input.output, documents } },
  ]);
  return { dryRun: false, recorded: documents.length };
}

export function listPrints(ctx: CommandContext, input: In<'listPrints'>): Out<'listPrints'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const latest = new Map<string, Out<'listPrints'>['prints'][number]>();
  for (const e of ctx.db.eventLog?.getByTypes(id, [EVENT.documentPrinted]) ?? []) {
    if (e.type !== EVENT.documentPrinted) continue;
    for (const d of e.payload.documents) {
      const k = `${d.kind}\u001f${d.key}\u001f${d.fingerprint}\u001f${e.payload.output}`;
      const prev = latest.get(k);
      if (!prev || e.at >= prev.at) {
        latest.set(k, {
          ...d,
          output: e.payload.output,
          at: e.at,
          author: e.author,
          source: e.source,
        });
      }
    }
  }
  return { prints: [...latest.values()] };
}

export const printHandlers = {
  recordPrint: (
    ctx: CommandContext,
    { expectedRevision: _r, commandId: _c, ...input }: In<'recordPrint'>
  ) => recordPrint(ctx, input),
  listPrints,
};
