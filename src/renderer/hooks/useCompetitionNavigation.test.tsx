// @vitest-environment jsdom
/**
 * Passage au tableau depuis le classement (#1996) : un tableau déjà tiré n'est jamais refait.
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useCompetitionNavigation } from './useCompetitionNavigation';
import type { TableauMatch } from '../../shared/domain/tableau/tableauTypes';
import React from 'react';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import { getTableauTies, setTableauTies } from './tableauTiesChoice';
import { FencerStatus, type PoolRanking } from '../../shared/types';

vi.mock('../components/Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
const { confirmMock, chooseMock } = vi.hoisted(() => ({
  confirmMock: vi.fn(),
  chooseMock: vi.fn(),
}));
vi.mock('../components/ConfirmDialog', () => ({
  useConfirm: () => ({ confirm: confirmMock, choose: chooseMock }),
}));
const { planOverride } = vi.hoisted(() => ({ planOverride: { current: null as unknown } }));
vi.mock('../../shared/domain/pools/roundSeeding', async importOriginal => {
  const actual = await importOriginal<typeof import('../../shared/domain/pools/roundSeeding')>();
  return {
    ...actual,
    nextRoundPlan: (input: Parameters<typeof actual.nextRoundPlan>[0]) =>
      planOverride.current ?? actual.nextRoundPlan(input),
  };
});
vi.mock('./useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p?.names ? `${k}:${String(p.names)}` : k),
  }),
}));

const setup = (
  tableauMatches: TableauMatch[],
  rankingChanged = false,
  thirdPlaceMatch = false,
  client?: BpmClient,
  extra: Record<string, unknown> = {}
) => {
  const fns = {
    setCurrentPhase: vi.fn(),
    setTableauMatches: vi.fn(),
    setConsolationBrackets: vi.fn(),
    setRankingChanged: vi.fn(),
  };
  const onUpdate = vi.fn();
  const params = {
    competition: { id: 'c', settings: {} },
    onUpdate,
    fencers: [
      { id: 'f1', lastName: 'ALPHA', firstName: 'A' },
      { id: 'f2', lastName: 'BRAVO', firstName: 'B' },
    ],
    updateFencers: vi.fn(),
    getCheckedInFencers: () => [],
    pools: [],
    setPools: vi.fn(),
    overallRanking: [],
    setOverallRanking: vi.fn(),
    computeOverallRanking: vi.fn(() => []),
    nextPoolRound: vi.fn(),
    currentPoolRound: 1,
    currentAppelFencers: [],
    poolRoundQualifiers: undefined,
    customFormula: undefined,
    hasDirectElimination: true,
    thirdPlaceMatch,
    playAllPositions: false,
    isRapieres: false,
    setPoolsLaunched: vi.fn(),
    setViewedPoolRound: vi.fn(),
    setRankingValidated: vi.fn(),
    setSkipPoolPhase: vi.fn(),
    rankingChanged,
    tableauMatches,
    consolationBrackets: [],
    finalResults: [],
    setFinalResults: vi.fn(),
    activeSplitGroup: null,
    groupTableaux: {},
    showSplitGroup: vi.fn(),
    ...fns,
    ...extra,
  };
  const { result } = renderHook(
    () =>
      useCompetitionNavigation(params as unknown as Parameters<typeof useCompetitionNavigation>[0]),
    client
      ? {
          wrapper: ({ children }: { children: React.ReactNode }) => (
            <BpmClientProvider client={client}>{children}</BpmClientProvider>
          ),
        }
      : undefined
  );
  return {
    ...fns,
    params,
    onUpdate,
    go: result.current.handleGoToTableau,
    nextRound: result.current.handleNextPoolRound,
    quest: result.current.handleQuestConfigUpdate,
  };
};

describe('handleGoToTableau (#1996)', () => {
  it('tableau déjà tiré : retour au tableau, rien n’est effacé', () => {
    const s = setup([{ id: '16-0' } as TableauMatch], true);
    s.go();
    expect(s.setCurrentPhase).toHaveBeenCalledWith('tableau');
    expect(s.setTableauMatches).not.toHaveBeenCalled();
    expect(s.setConsolationBrackets).not.toHaveBeenCalled();
    expect(s.onUpdate).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'pas encore de tableau : petite finale reprise de la formule, sans question (#2013) — %s',
    thirdPlace => {
      const s = setup([], false, thirdPlace);
      s.go();
      expect(s.onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          settings: expect.objectContaining({ thirdPlaceMatch: thirdPlace }),
        })
      );
      expect(s.setCurrentPhase).toHaveBeenCalledWith('tableau');
    }
  );
});

describe('passage au tableau des rapières : plus de fenêtre de mode (docs/adr/0043, F4b)', () => {
  const t = (id: string) => ({ id, status: FencerStatus.QUALIFIED });
  const poolOf = (number: number, ids: string[]) => ({
    number,
    fencers: ids.map(t),
    matches: [],
    ranking: ids.map((id, i) => ({ fencer: t(id), rank: i + 1 })),
  });
  const rows = (ids: string[], ranks: number[]) =>
    ids.map((id, i) => ({ fencer: t(id), rank: ranks[i] })) as unknown as PoolRanking[];

  it('tirage direct avec les réglages de la formule (3e place), sans rien demander', () => {
    chooseMock.mockClear();
    const s = setup([], false, true, undefined, { isRapieres: true });
    s.go();
    expect(chooseMock).not.toHaveBeenCalled();
    expect(s.onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ settings: expect.objectContaining({ thirdPlaceMatch: true }) })
    );
    expect(s.setCurrentPhase).toHaveBeenCalledWith('tableau');
  });

  it('demi-finales (têtes de poule 4) : ex aequo à la barre proposés comme pour toute épreuve', async () => {
    setTableauTies('c', undefined);
    chooseMock.mockResolvedValueOnce('initial_ranking');
    const formula = {
      version: 2,
      general: {},
      phases: [
        { kind: 'pool', id: 'p', qualification: { mode: 'pool_heads', count: 4 } },
        { kind: 'tableau', id: 't' },
      ],
    };
    // 3 poules : les 3 premiers, puis une place pour a2 et b2 ex aequo
    const s = setup([], false, true, undefined, {
      isRapieres: true,
      competition: { id: 'c', settings: { formula } },
      pools: [poolOf(1, ['a1', 'a2']), poolOf(2, ['b1', 'b2']), poolOf(3, ['c1', 'c2'])],
      overallRanking: rows(['a1', 'b1', 'c1', 'a2', 'b2', 'c2'], [1, 2, 3, 4, 4, 6]),
    });
    s.go();
    await vi.waitFor(() => expect(s.setCurrentPhase).toHaveBeenCalledWith('tableau'));
    const asked = chooseMock.mock.calls[chooseMock.mock.calls.length - 1][0];
    expect(asked.message).toContain('tiesAtBar.notice');
    expect(getTableauTies('c')).toBe('initial_ranking');
  });
  it('formule réglée en barrage (docs/adr/0049) : le choix pour ce tableau est proposé (ADR-0040) ; un autre réglage tire le tableau sans barrage', async () => {
    setTableauTies('c', undefined);
    chooseMock.mockClear();
    chooseMock.mockResolvedValueOnce('initial_ranking');
    const formula = {
      version: 2,
      general: {},
      phases: [
        {
          kind: 'pool',
          id: 'p',
          qualification: { mode: 'pool_heads', count: 4, ties: 'barrage' },
        },
        { kind: 'tableau', id: 't' },
      ],
    };
    const call = vi.fn(async (name: string) =>
      name === 'generateTableau' ? { dryRun: true, tiedAtBar: null } : {}
    );
    const s = setup([], false, true, { call } as unknown as BpmClient, {
      isRapieres: true,
      competition: { id: 'c', settings: { formula } },
      pools: [poolOf(1, ['a1', 'a2']), poolOf(2, ['b1', 'b2']), poolOf(3, ['c1', 'c2'])],
      overallRanking: rows(['a1', 'b1', 'c1', 'a2', 'b2', 'c2'], [1, 2, 3, 4, 4, 6]),
    });
    s.go();
    await vi.waitFor(() => expect(s.setCurrentPhase).toHaveBeenCalledWith('tableau'));
    const asked = chooseMock.mock.calls[chooseMock.mock.calls.length - 1][0];
    expect(asked.message).toContain('tiesAtBar.notice');
    expect(getTableauTies('c')).toBe('initial_ranking');
    expect(call).not.toHaveBeenCalledWith('generateBarrage', expect.anything());
  });
});

describe('passage au tableau : barrage à la borne d’une entrée directe (docs/adr/0049)', () => {
  // Formule mixte A : 1 entrée directe des poules au tableau principal, réglée en barrage
  const formula = {
    version: 2,
    general: {},
    phases: [
      { kind: 'pool', id: 'poules', qualification: { mode: 'all' } },
      { kind: 'tableau', id: 'preliminaire', stopAt: 2 },
      {
        kind: 'tableau',
        id: 'principal',
        entries: [{ from: 'poules', ranks: { from: 1, to: 1 }, ties: 'barrage' }],
      },
    ],
  };

  it('« Générer le tableau » : bandeau des ex aequo, « Lancer le barrage » appelle generateBarrage, tableau suspendu', async () => {
    confirmMock.mockReset();
    confirmMock.mockResolvedValueOnce(true);
    const barrage = { phase: 'poules', bar: 1, places: 1, fencerIds: ['f1', 'f2'], entry: true };
    const call = vi.fn(async (name: string) =>
      name === 'generateBarrage' ? { barrageId: 'b1' } : { dryRun: true, barrage, tiedAtBar: null }
    );
    const s = setup([], false, false, { call } as unknown as BpmClient, {
      competition: { id: 'c', settings: { formula } },
    });
    s.go();
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith('generateBarrage', {
        competitionId: 'c',
        at: { phase: 'poules', bar: 1 },
      })
    );
    expect(call).toHaveBeenCalledWith('generateTableau', { competitionId: 'c', dryRun: true });
    expect(confirmMock.mock.calls[0][0]).toMatchObject({ confirmLabel: 'barrage.launch' });
    expect(confirmMock.mock.calls[0][0].message).toContain('barrage.launch_confirm');
    // Les ex aequo sont nommés dans le bandeau
    expect(confirmMock.mock.calls[0][0].message).toMatch(/tiesAtBar\.notice:.+, .+/);
    expect(s.setCurrentPhase).not.toHaveBeenCalledWith('tableau');
  });
});

describe('passage au tableau : ex aequo à la barre (ADR-0040)', () => {
  // Formule : un tour, 1 qualifié pour le tableau ; deux tireurs ex aequo à la 1re place
  const formula = {
    version: 2,
    general: {},
    phases: [
      { kind: 'pool', id: 'p', qualification: { mode: 'fixed_count', count: 1 } },
      { kind: 'tableau', id: 't' },
    ],
  };
  const row = (id: string): PoolRanking =>
    ({ fencer: { id, status: FencerStatus.QUALIFIED }, rank: 1 }) as PoolRanking;
  const extra = {
    competition: { id: 'c', settings: { formula } },
    overallRanking: [row('f1'), row('f2')],
  };

  it('ex aequo listés avant la génération ; le choix vaut pour ce tableau', async () => {
    setTableauTies('c', undefined);
    chooseMock.mockResolvedValueOnce('initial_ranking');
    const s = setup([], false, false, undefined, extra);
    s.go();
    await vi.waitFor(() => expect(s.setCurrentPhase).toHaveBeenCalledWith('tableau'));
    const asked = chooseMock.mock.calls[chooseMock.mock.calls.length - 1][0];
    expect(asked.message).toContain('tiesAtBar.notice');
    expect(getTableauTies('c')).toBe('initial_ranking');
  });

  it('choix annulé : rien n’est tiré', async () => {
    chooseMock.mockResolvedValueOnce(null);
    const s = setup([], false, false, undefined, extra);
    s.go();
    await Promise.resolve();
    await Promise.resolve();
    expect(s.setCurrentPhase).not.toHaveBeenCalled();
    expect(s.onUpdate).not.toHaveBeenCalled();
  });

  it('sans ex aequo à la barre : pas de question, choix précédent oublié', () => {
    setTableauTies('c', 'all');
    chooseMock.mockClear();
    const s = setup([], false, false);
    s.go();
    expect(chooseMock).not.toHaveBeenCalled();
    expect(getTableauTies('c')).toBeUndefined();
    expect(s.setCurrentPhase).toHaveBeenCalledWith('tableau');
  });
});

describe('handleNextPoolRound par le moteur (docs/adr/0017)', () => {
  it('simulation pour la confirmation, puis closePoolRound ; écran vers l’appel', async () => {
    const call = vi.fn(async (_name: string, input: { dryRun?: boolean }) =>
      input.dryRun
        ? { dryRun: true, round: 1, nextRound: 2, qualified: 8, eliminated: 4 }
        : { dryRun: false, round: 1, nextRound: 2, qualified: 8, eliminated: 4 }
    );
    confirmMock.mockResolvedValueOnce(true);
    const s = setup([], false, false, { call } as unknown as BpmClient);
    await s.nextRound();
    expect(confirmMock).toHaveBeenCalledWith('pools.next_round_confirm');
    expect(call).toHaveBeenNthCalledWith(1, 'closePoolRound', { competitionId: 'c', dryRun: true });
    expect(call).toHaveBeenNthCalledWith(2, 'closePoolRound', { competitionId: 'c' });
    expect(s.setCurrentPhase).toHaveBeenCalledWith('checkin');
    // Rien d'écrit par l'écran : le moteur a éliminé et archivé le tour
    expect(s.params.updateFencers).not.toHaveBeenCalled();
    expect(s.params.nextPoolRound).not.toHaveBeenCalled();
  });

  it('confirmation refusée : aucune clôture', async () => {
    const call = vi.fn(async () => ({ nextRound: 2, qualified: 8, eliminated: 4 }));
    confirmMock.mockResolvedValueOnce(false);
    const s = setup([], false, false, { call } as unknown as BpmClient);
    await s.nextRound();
    expect(call).toHaveBeenCalledTimes(1);
    expect(s.setCurrentPhase).not.toHaveBeenCalled();
  });

  it('ex aequo à la barre (ADR-0040) : listés, choix pour cette coupe, closePoolRound avec « ties »', async () => {
    const tiedAtBar = { rank: 4, fencerIds: ['f1', 'f2'], places: 1 };
    const call = vi.fn(async (_name: string, input: { dryRun?: boolean; ties?: string }) => ({
      dryRun: !!input.dryRun,
      round: 1,
      nextRound: 2,
      qualified: input.ties === 'initial_ranking' ? 4 : 5,
      eliminated: 2,
      tiedAtBar,
    }));
    chooseMock.mockResolvedValueOnce('initial_ranking');
    confirmMock.mockResolvedValueOnce(true);
    const s = setup([], false, false, { call } as unknown as BpmClient);
    await s.nextRound();
    const asked = chooseMock.mock.calls[0][0];
    // « barrage » proposé aussi (docs/adr/0049)
    expect(asked.choices.map((c: { value: string }) => c.value)).toEqual([
      'all',
      'initial_ranking',
      'draw',
      'barrage',
    ]);
    expect(asked.message).toContain('tiesAtBar.notice');
    expect(call).toHaveBeenNthCalledWith(2, 'closePoolRound', {
      competitionId: 'c',
      dryRun: true,
      ties: 'initial_ranking',
    });
    expect(call).toHaveBeenNthCalledWith(3, 'closePoolRound', {
      competitionId: 'c',
      ties: 'initial_ranking',
    });
  });

  it('barrage en attente (docs/adr/0049) : bandeau des ex aequo, « Lancer le barrage » appelle generateBarrage, coupe suspendue', async () => {
    const barrage = { phase: 'poules', bar: 4, places: 1, fencerIds: ['f1', 'f2'] };
    const call = vi.fn(async (name: string, input: { dryRun?: boolean }) =>
      name === 'generateBarrage'
        ? { barrageId: 'b1' }
        : {
            dryRun: !!input.dryRun,
            round: 1,
            nextRound: 2,
            qualified: 4,
            eliminated: 2,
            tiedAtBar: null,
            barrage,
          }
    );
    confirmMock.mockResolvedValueOnce(true);
    const s = setup([], false, false, { call } as unknown as BpmClient);
    await s.nextRound();
    // Le bandeau liste les ex aequo et propose « Lancer le barrage »
    expect(confirmMock.mock.calls[0][0]).toMatchObject({ confirmLabel: 'barrage.launch' });
    expect(confirmMock.mock.calls[0][0].message).toContain('barrage.launch_confirm');
    expect(confirmMock.mock.calls[0][0].message).toMatch(/tiesAtBar\.notice:.+, .+/);
    expect(call).toHaveBeenCalledWith('generateBarrage', {
      competitionId: 'c',
      at: { phase: 'poules', bar: 4 },
    });
    // Coupe suspendue : pas de closePoolRound réel
    expect(call).not.toHaveBeenCalledWith('closePoolRound', { competitionId: 'c' });
    expect(s.setCurrentPhase).not.toHaveBeenCalled();
  });

  it('ex aequo à la barre : choix annulé, aucune clôture', async () => {
    const call = vi.fn(async () => ({
      nextRound: 2,
      qualified: 5,
      eliminated: 2,
      tiedAtBar: { rank: 4, fencerIds: ['f1', 'f2'], places: 1 },
    }));
    chooseMock.mockResolvedValueOnce(null);
    const s = setup([], false, false, { call } as unknown as BpmClient);
    await s.nextRound();
    expect(call).toHaveBeenCalledTimes(1);
    expect(s.setCurrentPhase).not.toHaveBeenCalled();
  });

  it('moteur absent (repli local) : ex aequo listés et choisis, comme le moteur', async () => {
    const row = (id: string, rank: number, entry: number) =>
      ({
        fencer: {
          id,
          lastName: id,
          firstName: 'P',
          ranking: entry,
          status: FencerStatus.QUALIFIED,
        },
        rank,
      }) as unknown as PoolRanking;
    // 4 qualifiés ; c, d, e ex aequo à la 3e place : e (rang d'entrée 1) passe
    planOverride.current = {
      ranking: [row('a', 1, 5), row('b', 2, 6), row('c', 3, 7), row('d', 3, 8), row('e', 3, 1)],
      qualifierCount: 4,
      ties: undefined,
      seeding: 'previous_round',
    };
    const call = vi.fn(async () => {
      throw Object.assign(new Error('absent'), { code: 'unavailable' });
    });
    chooseMock.mockResolvedValueOnce('initial_ranking');
    confirmMock.mockResolvedValueOnce(true);
    const s = setup([], false, false, { call } as unknown as BpmClient);
    await s.nextRound();
    planOverride.current = null;
    expect(chooseMock).toHaveBeenCalled();
    // Qualifiés : a, b, puis e et c départagés au rang d'entrée (quota de 4 tenu)
    const updates = (s.params.updateFencers as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(Object.keys(updates).sort()).toEqual(['a', 'b', 'c', 'e']);
  });
});

describe('Tour Quest : réglages écrits dans sa brique (ADR-0036, amendée le 2026-11-30, PR 2)', () => {
  const questFormula = {
    version: 2,
    general: { restTimeSeconds: 60 },
    phases: [
      {
        kind: 'quest',
        id: 'q',
        config: { enabled: true, hasPreliminaryPools: false, opponentConstraint: 'none' },
      },
      {
        kind: 'tableau',
        id: 't',
        maxScore: 15,
        timerSeconds: 180,
        thirdPlace: false,
        allPlaces: false,
        qualification: { mode: 'all' },
      },
    ],
  };
  it('setPhase « quest » par la commande de formule, champs modifiables seulement', async () => {
    const call = vi.fn().mockResolvedValue({});
    const s = setup([], false, false, { call } as unknown as BpmClient, {
      competition: { id: 'c', weapon: 'L', category: 'SEN', settings: { formula: questFormula } },
    });
    await s.quest({ numberOfArenas: 4, enabled: true });
    expect(call).toHaveBeenCalledWith('updateCompetitionFormula', {
      competitionId: 'c',
      operations: [{ op: 'setPhase', phase: 'quest', settings: { numberOfArenas: 4 } }],
    });
  });

  it('sans Tour Quest dans la formule : rien n’est écrit', async () => {
    const call = vi.fn().mockResolvedValue({});
    const s = setup([], false, false, { call } as unknown as BpmClient, {
      competition: { id: 'c', weapon: 'E', category: 'SEN', settings: {} },
    });
    await s.quest({ numberOfArenas: 4 });
    expect(call).not.toHaveBeenCalledWith('updateCompetitionFormula', expect.anything());
  });
});
