/**
 * Appels du DT par le contrat (docs/adr/0059 §1, §2) : registre en mémoire alimenté par le
 * serveur distant, relu par listDtCalls, suivi par onDtCalls, acquitté par acknowledgeDtCall
 * (idempotent). Sans base : un appel n'est pas un fait de l'épreuve.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { invoke, subscribe } from '../api/engine';
import { onCompetitionEvent, type CompetitionEventPayload } from '../api/events';
import type { CommandContext } from './context';
import type { DtCallChange } from '../../../shared/domain/dtCalls/dtCalls';
import { resetDtCalls } from './dtCalls';
import { cancelStripDtCall, raiseStripDtCall } from '../../remote/remoteActivity';

/** Sans journal (pas de eventLog) : la commande s'exécute sans transaction du journal */
const ctx = { db: {} } as unknown as CommandContext;

const abandon = (arenaId: string) => ({
  arenaId,
  arenaNumber: 2,
  matchNumber: 7,
  reason: 'abandon' as const,
  fencerId: 'f9',
});

afterEach(() => resetDtCalls());

describe('appels du DT par le contrat (ADR-0059)', () => {
  it('un appel levé par la tablette se relit par listDtCalls, identifiants seulement', async () => {
    raiseStripDtCall('c1', abandon('arena2'));
    const calls = (await invoke(ctx, 'listDtCalls', { competitionId: 'c1' })) as unknown[];
    expect(calls).toEqual([
      expect.objectContaining({
        competitionId: 'c1',
        arenaId: 'arena2',
        arenaNumber: 2,
        matchNumber: 7,
        reason: 'abandon',
        fencerId: 'f9',
      }),
    ]);
    expect(calls[0]).not.toHaveProperty('fencerName');
    expect(await invoke(ctx, 'listDtCalls', { competitionId: 'c2' })).toEqual([]);
  });

  it('onDtCalls : levé, annulé, acquitté ; filtré par épreuve', async () => {
    const forC1: DtCallChange[] = [];
    const forAll: DtCallChange[] = [];
    const offC1 = subscribe(ctx, 'onDtCalls', { competitionId: 'c1' }, e =>
      forC1.push(e as DtCallChange)
    );
    const offAll = subscribe(ctx, 'onDtCalls', {}, e => forAll.push(e as DtCallChange));
    raiseStripDtCall('c1', abandon('arena1'));
    raiseStripDtCall('c2', abandon('arena1'));
    cancelStripDtCall('c2', 'arena1');
    raiseStripDtCall('c1', abandon('arena3'));
    await invoke(ctx, 'acknowledgeDtCall', { competitionId: 'c1', arenaId: 'arena3' });
    offC1();
    offAll();
    expect(forC1.map(e => `${e.change}:${e.call.arenaId}`)).toEqual([
      'raised:arena1',
      'raised:arena3',
      'acknowledged:arena3',
    ]);
    expect(forAll.map(e => `${e.change}:${e.call.competitionId}`)).toEqual([
      'raised:c1',
      'raised:c2',
      'cancelled:c2',
      'raised:c1',
      'acknowledged:c1',
    ]);
    expect(await invoke(ctx, 'listDtCalls', { competitionId: 'c1' })).toEqual([
      expect.objectContaining({ arenaId: 'arena1' }),
    ]);
  });

  it('acquitter deux fois, ou un appel absent : rien ne change, un seul avis', async () => {
    const seen: DtCallChange[] = [];
    const off = subscribe(ctx, 'onDtCalls', {}, e => seen.push(e as DtCallChange));
    raiseStripDtCall('c1', abandon('arena1'));
    const input = { competitionId: 'c1', arenaId: 'arena1' };
    await invoke(ctx, 'acknowledgeDtCall', input);
    await invoke(ctx, 'acknowledgeDtCall', input);
    off();
    expect(seen.map(e => e.change)).toEqual(['raised', 'acknowledged']);
  });

  it('un nouvel appel sur la même arène remplace le précédent', async () => {
    raiseStripDtCall('c1', abandon('arena1'));
    raiseStripDtCall('c1', { ...abandon('arena1'), reason: 'black_card' });
    expect(await invoke(ctx, 'listDtCalls', { competitionId: 'c1' })).toEqual([
      expect.objectContaining({ reason: 'black_card' }),
    ]);
  });

  it('serveur d’entraînement ou sans épreuve : pas d’appel', async () => {
    const seen: DtCallChange[] = [];
    const off = subscribe(ctx, 'onDtCalls', {}, e => seen.push(e as DtCallChange));
    raiseStripDtCall('__training__', abandon('arena1'));
    raiseStripDtCall(null, abandon('arena1'));
    off();
    expect(seen).toEqual([]);
  });

  it('acquitter n’écrit rien au journal : révision inchangée, aucune diffusion (ADR-0005)', async () => {
    // Journal simulé en lecture seule : toute écriture échouerait (méthode absente)
    const getRevision = vi.fn(() => 3);
    const journaled = {
      db: {
        eventLog: { getRevision, hasCommand: () => false },
        transaction: (fn: () => unknown) => fn(),
      },
    } as unknown as CommandContext;
    const published: CompetitionEventPayload[] = [];
    const off = onCompetitionEvent(e => published.push(e));
    raiseStripDtCall('c1', abandon('arena1'));
    await invoke(journaled, 'acknowledgeDtCall', { competitionId: 'c1', arenaId: 'arena1' });
    off();
    expect(getRevision).toHaveBeenCalled();
    expect(published).toEqual([]);
    expect(await invoke(ctx, 'listDtCalls', { competitionId: 'c1' })).toEqual([]);
  });
});
