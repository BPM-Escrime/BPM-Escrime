// @vitest-environment jsdom
/**
 * Ordre d'entrée du premier tour à l'écran (ADR-0048 amendée le 2026-12-11) : un seul ordre,
 * figé par le moteur, relu par l'écran. Avant le gel : ordre provisoire tiré par la fonction du
 * domaine (hasard injecté), gardé par le poste, préparation tirée dessus, envoyé au lancement.
 * Intégration écran → contrat : moteur et base réels derrière usePoolsLaunch.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePoolEntryOrder } from './usePoolEntryOrder';
import { usePoolsLaunch } from '../usePoolsLaunch';
import { readEntryOrderDraft } from '../posteUiState';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';
import {
  Category,
  FencerStatus,
  Gender,
  Weapon,
  type Fencer,
  type Pool,
} from '../../../shared/types';
import { initialEntryOrder, poolEntryOrder } from '../../../shared/domain/formula/directEntries';
import { mulberry32 } from '../../../shared/domain/tableau/tableauDraw';
import { buildPools } from '../../../shared/domain/pools/poolOrchestration';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import type { CommandContext } from '../../../main/engine/commands/context';
import { invoke } from '../../../main/engine/api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));
vi.mock('../../components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

/** Rangs 1 à 6, huit non classés */
const fencer = (n: number, status = FencerStatus.CHECKED_IN): Fencer =>
  ({
    id: `f${n}`,
    lastName: `N${n}`,
    firstName: 'P',
    ranking: n <= 6 ? n : undefined,
    status,
  }) as Fencer;
const field = Array.from({ length: 14 }, (_, i) => fencer(i + 1));

beforeEach(() => localStorage.clear());

describe('usePoolEntryOrder (ADR-0048 amendée le 2026-12-11)', () => {
  it('pas encore figé : ordre provisoire de la fonction du domaine, stable, gardé par le poste', () => {
    const { result, rerender } = renderHook(
      ({ fencers }) => usePoolEntryOrder('c1', fencers, undefined, mulberry32(4)),
      { initialProps: { fencers: field } }
    );
    const order = result.current.current();
    // Même fonction que le gel du moteur, hasard injecté
    expect(order).toEqual(initialEntryOrder(field, undefined, mulberry32(4)));
    expect(order.slice(0, 6)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(readEntryOrderDraft('c1')).toEqual(order);
    // Relu, rendu de nouveau (autre hasard) : même ordre
    rerender({ fencers: [...field] });
    expect(result.current.current()).toEqual(order);
    expect(result.current.forLaunch(1)).toEqual(order);
    expect(result.current.forLaunch(2)).toBeUndefined();
  });

  it('rechargement du poste : l’ordre gardé est relu ; appel changé : nouvel ordre', () => {
    const first = renderHook(() => usePoolEntryOrder('c1', field, undefined, mulberry32(4)));
    const order = first.result.current.current();
    first.unmount();
    const reload = renderHook(
      ({ fencers }) => usePoolEntryOrder('c1', fencers, undefined, mulberry32(99)),
      { initialProps: { fencers: field } }
    );
    expect(reload.result.current.current()).toEqual(order);
    // Un tireur de plus pointé : l'ordre gardé ne vaut plus, tiré de nouveau et gardé
    const more = [...field, fencer(15)];
    reload.rerender({ fencers: more });
    const redrawn = reload.result.current.current();
    expect(redrawn).toHaveLength(15);
    expect(readEntryOrderDraft('c1')).toEqual(redrawn);
  });

  it('ordre figé relu dans l’état : il remplace l’ordre provisoire', () => {
    const { result, rerender } = renderHook(
      ({ frozen }: { frozen?: string[] }) => usePoolEntryOrder('c1', field, frozen, mulberry32(4)),
      { initialProps: {} }
    );
    const provisional = result.current.current();
    const frozen = [...provisional.slice(0, 6), ...provisional.slice(6).reverse()];
    rerender({ frozen });
    expect(result.current.current()).toEqual(frozen);
    expect(result.current.forLaunch(1)).toEqual(frozen);
  });
});

const d = hasNodeSqlite ? describe : describe.skip;

d('écran → contrat : ordre de la préparation figé par le moteur (#2663)', () => {
  let db: DatabaseManager;
  let ctx: CommandContext;
  beforeEach(async () => {
    db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    ctx = { db, emitChange: () => {} };
  });
  afterEach(() => db.close());

  const client = () =>
    ({
      call: (op: string, input: unknown) => invoke(ctx, op as never, input as never),
    }) as unknown as BpmClient;
  const session = (id: string) => (db.getSessionState(id) ?? {}) as Record<string, any>;
  const poolSets = (pools: Pool[]) => pools.map(p => p.fencers.map(f => f.id).sort());

  function competition() {
    const weapon = Weapon.FOIL;
    const comp = db.createCompetition({
      title: 'Ordre d’entrée',
      date: new Date('2026-12-11'),
      weapon,
      gender: Gender.MALE,
      category: Category.U13,
      settings: buildDefaultCompetitionSettings({ weapon, category: Category.U13 }) as never,
    });
    for (let i = 1; i <= 14; i++) {
      db.addFencer(comp.id, {
        lastName: `NOM${i}`,
        firstName: `P${i}`,
        gender: Gender.MALE,
        club: `Club${i}`,
        ranking: (i <= 6 ? i : undefined) as never,
        status: FencerStatus.CHECKED_IN,
      });
    }
    return comp.id;
  }

  /** Écran : ordre courant, préparation tirée dessus (serpentin), lanceur branché au moteur */
  function screen(id: string, seed: number) {
    const fencers = db.getFencersByCompetition(id);
    const hook = renderHook(
      ({ frozen }: { frozen?: string[] }) =>
        usePoolEntryOrder(id, fencers, frozen, mulberry32(seed)),
      { initialProps: {} }
    );
    const order = hook.result.current.current();
    let n = 0;
    const pools = buildPools(poolEntryOrder(fencers, order), {
      poolMaxScore: 4,
      newId: () => `${id}-${n++}`,
      random: mulberry32(seed + 1),
      now: () => new Date(),
    });
    const launch = renderHook(() => usePoolsLaunch(id), {
      wrapper: ({ children }) => (
        <BpmClientProvider client={client()}>{children}</BpmClientProvider>
      ),
    }).result.current;
    return { hook, order, pools, launch };
  }

  it('composition : ordre figé = ordre de la préparation ; relu par l’écran ; retirage = mêmes poules', async () => {
    const id = competition();
    const { hook, order, pools, launch } = screen(id, 5);
    expect(await launch(pools, undefined, hook.result.current.forLaunch(1))).toBe('recorded');
    expect(session(id).entryOrder).toEqual(order);
    expect(poolSets(session(id).pools)).toEqual(poolSets(pools));
    // Relu dans l'état : l'écran garde le même ordre
    const { state } = (await invoke(
      ctx,
      'getCompetitionState' as never,
      {
        competitionId: id,
      } as never
    )) as { state: { entryOrder: string[] } };
    hook.rerender({ frozen: state.entryOrder });
    expect(hook.result.current.current()).toEqual(order);
    // Retirage par le moteur : mêmes poules ; relance de l'écran admise
    await invoke(ctx, 'generatePools' as never, { competitionId: id, replace: true } as never);
    expect(poolSets(session(id).pools)).toEqual(poolSets(pools));
    expect(await launch(pools, undefined, hook.result.current.forLaunch(1))).toBe('recorded');
    expect(session(id).entryOrder).toEqual(order);
  }, 60_000);

  it('tirage du moteur avec l’ordre provisoire : le moteur fige l’ordre de l’écran', async () => {
    const id = competition();
    const { hook, order, pools, launch } = screen(id, 8);
    expect(
      await launch(pools, { minPerPool: 5, maxPerPool: 7 }, hook.result.current.forLaunch(1))
    ).toBe('recorded');
    expect(session(id).entryOrder).toEqual(order);
    expect(poolSets(session(id).pools)).toEqual(poolSets(pools));
  }, 60_000);
});
