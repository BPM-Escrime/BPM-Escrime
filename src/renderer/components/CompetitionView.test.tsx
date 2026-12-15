// @vitest-environment jsdom
/**
 * Tests de composant - CompetitionView
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import CompetitionView from './CompetitionView';

// Props reçues par l'écran des résultats (heure annoncée du PDF complet, docs/adr/0079 §9, #2813)
const resultsProps = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));
const lastResultsProps = (): Record<string, unknown> | null => resultsProps.last;
vi.mock('./ResultsView', () => ({
  default: (props: Record<string, unknown>) => {
    resultsProps.last = props;
    return <div data-testid="results-view" />;
  },
}));
// Props reçues par useExport (export du menu, #1957) : appel réel, props gardées
const exportProps = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));
vi.mock('../hooks/useExport', async importOriginal => {
  const real = await importOriginal<typeof import('../hooks/useExport')>();
  const useExport = (props: Parameters<typeof real.useExport>[0]) => {
    exportProps.last = props as unknown as Record<string, unknown>;
    return real.useExport(props);
  };
  return { ...real, useExport, default: useExport };
});
import { ToastProvider } from './Toast';
import { ConfirmProvider } from './ConfirmDialog';
import { TranslationProvider } from '../contexts/TranslationContext';
import {
  Category,
  Competition,
  CompetitionSettings,
  Fencer,
  FencerStatus,
  Gender,
  Pool,
  Weapon,
} from '../../shared/types';
import { buildDefaultCompetitionSettings } from '../../shared/utils/defaultCompetitionSettings';
import { applyOperationsV2 } from '../../shared/domain/formula/formulaV2Operations';

const fencer = (n: number, status = FencerStatus.CHECKED_IN): Fencer => ({
  id: `f${n}`,
  ref: n,
  lastName: `Nom${n}`,
  firstName: 'Prenom',
  gender: Gender.MALE,
  nationality: 'FRA',
  club: `Club${n % 3}`,
  ranking: n,
  status,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const competition = (settings: Record<string, unknown> = {}): Competition =>
  ({
    id: 'c1',
    title: 'Coupe Test',
    date: new Date(),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    color: '#3b5bdb',
    fencers: [],
    referees: [],
    phases: [],
    currentPhaseIndex: 0,
    isTeamEvent: false,
    status: 'in_progress',
    settings: {
      poolRounds: 1,
      hasDirectElimination: true,
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 15,
      ...settings,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as unknown as Competition;

/** API Electron factice : toute méthode existe et résout une valeur neutre. */
function mockElectronAPI(
  fencers: Fencer[],
  session: unknown = null,
  preparedPools: unknown[] = [],
  /** Réponses du contrat par opération (lectures) */
  apiData: Record<string, unknown> = {}
) {
  const overrides: Record<string, (...args: any[]) => unknown> = {
    getFencersByCompetition: () => fencers,
    getPhasesByCompetition: () => [],
    createPhase: () => ({ id: 'ph1', type: 'pool' }),
    updateFencer: () => undefined,
  };
  const calls: Record<string, any[][]> = {};
  const group = (): any =>
    new Proxy(
      {},
      {
        get: (_t, key) => {
          if (typeof key !== 'string' || key === 'then') return undefined;
          return (...args: any[]) => {
            (calls[key] ??= []).push(args);
            let value: unknown;
            if (overrides[key]) value = overrides[key](...args);
            else if (/^(get|list)/.test(key) && !/(Info|State|Snapshot)$/.test(key)) value = [];
            return Promise.resolve(value);
          };
        },
      }
    );
  const groups = ['file', 'dialog', 'updater', 'crypto', 'remote', 'training', 'themes'];
  (window as any).electronAPI = {
    ...Object.fromEntries(groups.map(g => [g, group()])),
    // Contrat d'API (#1981) : enveloppe de succès, appels relevés sous « api:<opération> »
    api: {
      invoke: (name: string, input: unknown) => {
        (calls[`api:${name}`] ??= []).push([input]);
        // Pas de moteur derrière le bouchon : poules et tableau retombent sur l'écran
        if (
          [
            'generatePools',
            'generateTableau',
            'clearScore',
            'assignMatches',
            'adjustRanking',
            'skipPools',
            'clearTableau',
          ].includes(name)
        ) {
          return Promise.resolve({
            ok: false,
            error: { code: 'unavailable', message: 'moteur absent (test)' },
          });
        }
        return Promise.resolve({
          ok: true,
          data:
            name in apiData
              ? apiData[name]
              : name === 'checkIn'
                ? { dryRun: false, status: 'x', matched: 1, updated: 1, skipped: 0, unknown: [] }
                : name === 'listFencers'
                  ? fencers
                  : // État de l'épreuve par le contrat (docs/adr/0017) : bloc du bouchon
                    name === 'getCompetitionState'
                    ? { state: session, sessionRevision: 0, revision: 0, preparedPools }
                    : null,
        });
      },
      subscribe: () => Promise.resolve({ ok: true, data: null }),
      unsubscribe: () => {},
      onEvent: () => () => {},
    },
    initialLanguage: null,
    removeAllListeners: () => {},
    ...Object.fromEntries(
      [
        'onMenuCompetitionProperties',
        'onMenuImport',
        'onMenuExport',
        'onFileOpened',
        'onMenuAddFencer',
        'onMenuNextPhase',
      ].map(k => [k, () => () => {}])
    ),
  };
  return calls;
}

const renderView = (
  comp = competition(),
  props: Record<string, unknown> = {},
  onCommit: () => void = () => {}
) =>
  render(
    <TranslationProvider>
      <ToastProvider>
        <ConfirmProvider>
          <React.Profiler id="cv" onRender={onCommit}>
            <CompetitionView competition={comp} onUpdate={vi.fn()} {...props} />
          </React.Profiler>
        </ConfirmProvider>
      </ToastProvider>
    </TranslationProvider>
  );

describe('CompetitionView', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('affiche la navigation des phases, appel actif et poules verrouillées', async () => {
    mockElectronAPI([1, 2, 3, 4].map(n => fencer(n)));
    renderView();
    expect(await screen.findByText('Nom1')).toBeInTheDocument();
    const nav = document.querySelector('.phase-nav') as HTMLElement;
    expect(nav).toBeTruthy();
    expect(nav.querySelector('.phase-step-active')).toBeTruthy();
    const steps = Array.from(nav.querySelectorAll('.phase-step'));
    // appel, préparation, poules, classement, tableau, résultats, saisie distante
    expect(steps.length).toBeGreaterThanOrEqual(7);
    expect(steps[0]).toHaveClass('phase-step-active');
    expect(steps[2]).toHaveClass('phase-step-disabled');
  });

  it('sans élimination directe, la phase tableau est absente', async () => {
    mockElectronAPI([1, 2, 3, 4].map(n => fencer(n)));
    renderView(competition({ hasDirectElimination: false }));
    await screen.findByText('Nom1');
    const nav = document.querySelector('.phase-nav') as HTMLElement;
    expect(within(nav).queryByText('🏆')).toBeNull();
  });

  it('« Préparer les poules » désactivé sous 3 tireurs pointés', async () => {
    mockElectronAPI([fencer(1), fencer(2), fencer(3, FencerStatus.NOT_CHECKED_IN)]);
    renderView();
    await screen.findByText('Nom1');
    const btn = screen.getByRole('button', { name: /Préparer les poules/ });
    expect(btn).toHaveAttribute('aria-disabled', 'true');
  });

  // Préparation non lancée gardée par le poste, par tour (docs/adr/0066)
  const POOL_DRAFT_KEY = 'bellepoule-pooldraft-c1-r1';
  const poolDraftPools = (): Pool[] =>
    JSON.parse(localStorage.getItem(POOL_DRAFT_KEY) ?? '{"pools":[]}').pools;

  it('3 tireurs pointés : une poule unique de 3 (#2666)', async () => {
    mockElectronAPI([fencer(1), fencer(2), fencer(3), fencer(4, FencerStatus.NOT_CHECKED_IN)]);
    renderView();
    await screen.findByText('Nom1');
    const btn = screen.getByRole('button', { name: /Préparer les poules/ });
    expect(btn).not.toHaveAttribute('aria-disabled');
    fireEvent.click(btn);
    await waitFor(() => expect(localStorage.getItem(POOL_DRAFT_KEY)).not.toBeNull());
    const draft = poolDraftPools();
    expect(draft).toHaveLength(1);
    expect(draft[0].fencers).toHaveLength(3);
    expect(draft[0].matches).toHaveLength(3);
  });

  it('génère les poules, sans rien écrire en base, et passe en préparation', async () => {
    const calls = mockElectronAPI(Array.from({ length: 10 }, (_, i) => fencer(i + 1)));
    renderView();
    await screen.findByText('Nom1');
    const btn = screen.getByRole('button', { name: /Préparer les poules/ });
    expect(btn).not.toHaveAttribute('aria-disabled');
    fireEvent.click(btn);
    await waitFor(() =>
      expect(document.querySelectorAll('.phase-step')[1]).toHaveClass('phase-step-active')
    );
    // Tirage non lancé : travail du poste (docs/adr/0024, lot N), aucune écriture par le préload
    const draft = poolDraftPools();
    // 10 tireurs en poules de 5 à 7 : 2 poules
    expect(draft).toHaveLength(2);
    expect(new Set(draft.flatMap((p: Pool) => p.fencers.map(f => f.id))).size).toBe(10);
    for (const write of ['createPool', 'addFencerToPool', 'createMatch', 'createPhase']) {
      expect(calls[write] ?? []).toHaveLength(0);
    }
  });

  it('préparation non lancée : le tirage du poste est relu au rechargement, pas de nouveau tirage', async () => {
    const all = Array.from({ length: 10 }, (_, i) => fencer(i + 1));
    mockElectronAPI(all);
    const first = renderView();
    await screen.findByText('Nom1');
    fireEvent.click(screen.getByRole('button', { name: /Préparer les poules/ }));
    await waitFor(() => expect(localStorage.getItem(POOL_DRAFT_KEY)).not.toBeNull());
    const drawn = JSON.stringify(poolDraftPools());
    first.unmount();

    // Rechargement avant « Lancer » : pas d'état du moteur, tirage relu sur le poste
    mockElectronAPI(all);
    renderView();
    await screen.findByText('Nom1');
    // Appel inchangé : « Aller à la préparation », pas « Préparer » ni « Repréparer »
    const resume = document.querySelector('[data-tour="generate-pools"]') as HTMLElement;
    await waitFor(() => expect(resume).toHaveTextContent('Aller à la préparation'));
    fireEvent.click(resume);
    await waitFor(() =>
      expect(document.querySelectorAll('.phase-step')[1]).toHaveClass('phase-step-active')
    );
    // Même appel : préparation reprise telle quelle, aucun nouveau tirage
    expect(JSON.stringify(poolDraftPools())).toBe(drawn);
  });

  it('préparation non lancée : nombre et critères gardés par le poste, repris au rechargement (docs/adr/0066)', async () => {
    const all = Array.from({ length: 10 }, (_, i) => fencer(i + 1));
    mockElectronAPI(all);
    const first = renderView();
    await screen.findByText('Nom1');
    fireEvent.click(screen.getByRole('button', { name: /Préparer les poules/ }));
    const clubPill = async () =>
      (await screen.findAllByRole('button', { pressed: true }, { timeout: 5000 })).find(b =>
        b.textContent?.includes('Club')
      );
    fireEvent.click((await clubPill())!);
    await waitFor(
      () => {
        const draft = JSON.parse(localStorage.getItem(POOL_DRAFT_KEY) ?? '{}');
        expect(draft.poolCount).toBe(2);
        expect(draft.criteria.find((c: { key: string }) => c.key === 'byClub').enabled).toBe(false);
      },
      { timeout: 5000 }
    );
    first.unmount();

    mockElectronAPI(all);
    renderView();
    await screen.findByText('Nom1');
    const resume = document.querySelector('[data-tour="generate-pools"]') as HTMLElement;
    await waitFor(() => expect(resume).toHaveTextContent('Aller à la préparation'), {
      timeout: 5000,
    });
    fireEvent.click(resume);
    const pill = await screen.findByRole(
      'button',
      { name: /Club/, pressed: false },
      { timeout: 5000 }
    );
    expect(pill).toHaveAttribute('aria-pressed', 'false');
  });

  it('lancement : réglages envoyés avec la composition, brouillon du poste effacé, préparation figée (docs/adr/0066)', async () => {
    const calls = mockElectronAPI(Array.from({ length: 10 }, (_, i) => fencer(i + 1)));
    renderView();
    await screen.findByText('Nom1');
    fireEvent.click(screen.getByRole('button', { name: /Préparer les poules/ }));
    await waitFor(() => expect(localStorage.getItem(POOL_DRAFT_KEY)).not.toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: /^Lancer les poules/ }));
    await waitFor(() => expect(calls['api:generatePools']).toBeDefined());
    expect(calls['api:generatePools'][0][0]).toMatchObject({
      preparation: {
        poolCount: 2,
        minPerPool: 5,
        maxPerPool: 7,
        separation: expect.arrayContaining([{ key: 'byClub', enabled: true }]),
      },
    });
    await waitFor(() => expect(localStorage.getItem(POOL_DRAFT_KEY)).toBeNull());
    fireEvent.click(document.querySelectorAll('.phase-step')[1]);
    expect(await screen.findByTestId('pool-prep-frozen')).toBeInTheDocument();
    expect(document.querySelector('.pool-prep-stepper')).toBeNull();
  });

  /** Poules lancées (repli local, moteur absent du bouchon), onglet Préparation figé ouvert */
  const launchAndOpenFrozen = async (apiData: Record<string, unknown> = {}) => {
    const calls = mockElectronAPI(
      Array.from({ length: 10 }, (_, i) => fencer(i + 1)),
      null,
      [],
      apiData
    );
    renderView();
    await screen.findByText('Nom1');
    fireEvent.click(screen.getByRole('button', { name: /Préparer les poules/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Lancer les poules/ }));
    await waitFor(() =>
      expect(document.querySelectorAll('.phase-step')[2]).toHaveClass('phase-step-active')
    );
    fireEvent.click(document.querySelectorAll('.phase-step')[1]);
    await screen.findByTestId('pool-prep-frozen', {}, { timeout: 5000 });
    return calls;
  };

  it('vue figée : arbitre choisi écrit par assignMatches (pools[].refereeIds, ADR-0014 amendée)', async () => {
    const calls = await launchAndOpenFrozen({
      listReferees: [
        {
          id: 'r1',
          ref: 1,
          firstName: 'Jean',
          lastName: 'ARBITRE',
          gender: 'M',
          club: 'Ailleurs',
          license: null,
          nationality: 'FRA',
          region: null,
          category: null,
          status: 'available',
        },
      ],
    });
    const pill = document.querySelector<HTMLButtonElement>('.pool-prep-referees .pv-pill')!;
    fireEvent.click(pill);
    fireEvent.click(await screen.findByRole('button', { name: /ARBITRE Jean/ }));
    await waitFor(() => expect(calls['api:assignMatches']).toBeDefined());
    const assigned = calls['api:assignMatches'];
    const input = assigned[assigned.length - 1][0];
    expect(input.pools).toEqual([{ poolId: expect.any(String), refereeIds: ['r1'] }]);
  });

  it('repréparation : rien n’est écrit avant « Relancer » (ni commande, ni brouillon du poste)', async () => {
    const calls = await launchAndOpenFrozen();
    const launches = calls['api:generatePools'].length;
    fireEvent.click(screen.getByTestId('pool-prep-reprepare'));
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));
    await screen.findByTestId('pool-prep-reprepare-cancel', {}, { timeout: 5000 });
    // Vue rééditable : un critère change, le tirage est refait à l'écran seulement
    const club = (await screen.findAllByRole('button', { pressed: true })).find(b =>
      b.textContent?.includes('Club')
    );
    fireEvent.click(club!);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Club/, pressed: false })).toBeInTheDocument()
    );
    expect(calls['api:generatePools']).toHaveLength(launches);
    expect(calls['api:assignMatches'] ?? []).toHaveLength(0);
    expect(localStorage.getItem(POOL_DRAFT_KEY)).toBeNull();
    // Annuler : retour à la vue figée
    fireEvent.click(screen.getByTestId('pool-prep-reprepare-cancel'));
    expect(await screen.findByTestId('pool-prep-frozen')).toBeInTheDocument();
  });

  it('préparation écrite en base par une version précédente : relue (lecture seule)', async () => {
    const all = Array.from({ length: 10 }, (_, i) => fencer(i + 1));
    const dbPools = [0, 1].map(n => ({
      id: `pool-${n}`,
      number: n + 1,
      fencers: all.filter((_, i) => i % 2 === n),
      matches: [],
    }));
    // Poules relues par getCompetitionState (preparedPools), plus par window.electronAPI.db
    const calls = mockElectronAPI(all, null, dbPools);
    expect((window as any).electronAPI.db).toBeUndefined();
    renderView();
    await screen.findByText('Nom1');
    await waitFor(() => expect(calls['api:getCompetitionState']?.length).toBeGreaterThan(0));
    const resume = document.querySelector('[data-tour="generate-pools"]') as HTMLElement;
    await waitFor(() => expect(resume).toHaveTextContent('Aller à la préparation'));
    expect(calls.createPool ?? []).toHaveLength(0);
  });

  describe('accès aux étapes et relance (#1499)', () => {
    const steps = () => Array.from(document.querySelectorAll('.phase-step'));

    it('Préparation grisée avant « Préparer », Poules grisée avant « Lancer »', async () => {
      const calls = mockElectronAPI(Array.from({ length: 10 }, (_, i) => fencer(i + 1)));
      renderView();
      await screen.findByText('Nom1');
      expect(steps()[1]).toHaveClass('phase-step-disabled');
      expect(steps()[2]).toHaveClass('phase-step-disabled');

      fireEvent.click(screen.getByRole('button', { name: /Préparer les poules/ }));
      await waitFor(() => expect(steps()[1]).toHaveClass('phase-step-active'));
      // Titres Min / Max au-dessus des deux champs
      expect(screen.getByText('Tireurs Min')).toBeInTheDocument();
      expect(screen.getByText('Tireurs Max')).toBeInTheDocument();
      // Préparées mais pas lancées : Poules reste grisée
      expect(steps()[2]).toHaveClass('phase-step-disabled');

      fireEvent.click(await screen.findByRole('button', { name: /^Lancer les poules/ }));
      await waitFor(() => expect(steps()[2]).toHaveClass('phase-step-active'));
      // Composition préparée envoyée au moteur (docs/adr/0017)
      expect(calls['api:generatePools'][0][0]).toMatchObject({ replace: true });
      // Déplacement libre ensuite
      fireEvent.click(steps()[0]);
      await waitFor(() => expect(steps()[0]).toHaveClass('phase-step-active'));
      expect(steps()[1]).not.toHaveClass('phase-step-disabled');
      expect(steps()[2]).not.toHaveClass('phase-step-disabled');
      // Appel inchangé : « Aller à la préparation », sans régénérer ni alerte (#1992)
      expect(screen.getByRole('button', { name: /Aller à la préparation/ })).not.toHaveAttribute(
        'aria-disabled'
      );
      expect(screen.queryByRole('button', { name: /Repréparer les poules/ })).toBeNull();

      // Poules lancées, rien de modifié en préparation : « Aller aux poules », sans alerte (#1992)
      fireEvent.click(steps()[1]);
      fireEvent.click(await screen.findByRole('button', { name: /Aller aux poules/ }));
      await waitFor(() => expect(steps()[2]).toHaveClass('phase-step-active'));
    });
  });

  it('restaure la phase sauvegardée (session) et permet de revenir en arrière', async () => {
    mockElectronAPI(
      [1, 2, 3, 4].map(n => fencer(n)),
      {
        currentPhase: 1,
        pools: [],
        uiState: { currentPhase: 'poolprep', currentPoolRound: 1, pools: 0 },
      }
    );
    renderView();
    await waitFor(() =>
      expect(document.querySelectorAll('.phase-step')[1]).toHaveClass('phase-step-active')
    );
    fireEvent.click(screen.getByRole('button', { name: /Retour/ }));
    await waitFor(() =>
      expect(document.querySelectorAll('.phase-step')[0]).toHaveClass('phase-step-active')
    );
  });

  it('résultats : horaire annoncé et poules du tour courant transmis au PDF complet (ADR-0079 §9, #2813)', async () => {
    const schedule = {
      competitionId: 'c1',
      version: 1,
      publishedAt: '2026-12-15T08:00:00.000Z',
      blocks: [],
      event: null,
    };
    const pool = { id: 'p1', number: 1, fencers: [], matches: [] };
    mockElectronAPI(
      [1, 2, 3, 4].map(n => fencer(n)),
      { currentPhase: 6, currentPoolRound: 1, pools: [pool] },
      [],
      { getAnnouncedSchedule: schedule }
    );
    resultsProps.last = null;
    renderView();
    await screen.findByTestId('results-view');
    await waitFor(() => expect(lastResultsProps()?.announcedSchedule).toEqual(schedule));
    expect((lastResultsProps()?.announcedPools as Array<{ id: string }>).map(p => p.id)).toEqual([
      'p1',
    ]);
  });

  it('résultats : abandon d’un tireur issu du tour d’avant sur un tour abandonLast, dernier du tour au classement transmis (ADR-0083)', async () => {
    const round = {
      kind: 'pool',
      sizeMin: 3,
      sizeMax: 3,
      maxScore: 5,
      timerSeconds: 180,
      qualification: { mode: 'all' },
      seeding: 'previous_round',
      boutOrder: 'fie',
    };
    const formula = {
      version: 2,
      general: {},
      phases: [
        { ...round, id: 'p1' },
        { ...round, id: 'p2', abandonLast: true },
      ],
    };
    const fencers = [fencer(1, FencerStatus.ABANDONED), ...[2, 3, 4, 5, 6].map(n => fencer(n))];
    const pool = (id: string, xs: Fencer[]) => ({ id, number: 1, fencers: xs, matches: [] });
    const row = (x: Fencer, rank: number) => ({
      fencer: x,
      rank,
      victories: 0,
      defeats: 0,
      matchesPlayed: 0,
      touchesScored: 0,
      touchesReceived: 0,
      index: 0,
      ratio: 0,
    });
    mockElectronAPI(fencers, {
      currentPhase: 6,
      currentPoolRound: 2,
      pools: [pool('b', fencers.slice(0, 3))],
      poolHistory: [[pool('a', fencers.slice(0, 3)), pool('c', fencers.slice(3, 6))]],
      overallRanking: fencers.map((x, i) => row(x, i + 1)),
    });
    resultsProps.last = null;
    renderView(competition({ poolRounds: 2, hasDirectElimination: false, formula }));
    await screen.findByTestId('results-view');
    await waitFor(() =>
      expect(
        (lastResultsProps()?.poolRanking as Array<{ fencer: Fencer }> | undefined)?.map(
          r => r.fencer.id
        )
      ).toEqual(['f2', 'f3', 'f1', 'f4', 'f5', 'f6'])
    );
  });

  it('résultats : tours clos, tour courant et entrants du tableau arrêté transmis à l’export XML (#1957, ADR-0076 décision 6)', async () => {
    const [f1, f2, f3] = [1, 2, 3].map(n => fencer(n));
    const closed = { id: 'h1', number: 1, fencers: [f1, f2, f3], matches: [] };
    const current = { id: 'p2', number: 1, fencers: [f1, f2], matches: [] };
    const stageMatch = { id: 's1', round: 4, position: 1, fencerA: f1, fencerB: f3 };
    mockElectronAPI([f1, f2, f3], {
      currentPhase: 6,
      currentPoolRound: 2,
      pools: [current],
      poolHistory: [[closed]],
      stageHistory: [{ kind: 'tableau', stopAt: 2, matches: [stageMatch], eliminated: [] }],
    });
    resultsProps.last = null;
    renderView(competition({ poolRounds: 2 }));
    await screen.findByTestId('results-view');
    await waitFor(() =>
      expect(
        (lastResultsProps()?.poolRounds as Array<Array<{ id: string }>>).map(r => r.map(p => p.id))
      ).toEqual([['h1'], ['p2']])
    );
    expect(lastResultsProps()?.stageEntrantIds).toEqual([f1.id, f3.id]);
    // Sans formule : tableau arrêté écrit comme avant (xmlTableauMatches)
    expect(lastResultsProps()?.xmlTableauMatches).toEqual([stageMatch]);
    // Export du menu : mêmes tours et tableau arrêté (useCompetitionCore → useExport)
    const menu = exportProps.last as Record<string, unknown>;
    expect((menu.currentPools as Array<{ id: string }>).map(p => p.id)).toEqual(['p2']);
    expect((menu.poolHistory as Array<Array<{ id: string }>>).map(r => r.map(p => p.id))).toEqual([
      ['h1'],
    ]);
    expect((menu.stageHistory as Array<{ matches: unknown[] }>)[0].matches).toEqual([stageMatch]);
  });

  it('résultats, formule poules → tableau arrêté → poules : tableau arrêté hors de l’export XML de l’écran (#1957, ADR-0076 décision 6)', async () => {
    const settings = buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as CompetitionSettings;
    const formula = applyOperationsV2(
      { weapon: Weapon.EPEE, category: Category.SENIOR, settings },
      [
        { op: 'setPhase', phase: 'tableau', settings: { stopAt: 2 } },
        { op: 'insertPhase', brick: 'pool', at: 2 },
      ],
      () => 'x'
    );
    const [f1, f2, f3] = [1, 2, 3].map(n => fencer(n));
    const closed = { id: 'h1', number: 1, fencers: [f1, f2, f3], matches: [] };
    const current = { id: 'p2', number: 1, fencers: [f1, f2], matches: [] };
    const stageMatch = { id: 's1', round: 4, position: 1, fencerA: f1, fencerB: f3 };
    const session = (pools: unknown[], poolHistory: unknown[][]) => ({
      currentPhase: 6,
      currentPoolRound: poolHistory.length + 1,
      pools,
      poolHistory,
      stageHistory: [{ kind: 'tableau', stopAt: 2, matches: [stageMatch], eliminated: [] }],
    });
    // Tour d’après le tableau arrêté tiré : le tableau arrêté le précède, pas écrit
    mockElectronAPI([f1, f2, f3], session([current], [[closed]]));
    resultsProps.last = null;
    const first = renderView(competition({ poolRounds: 2, formula }));
    await screen.findByTestId('results-view');
    await waitFor(() => expect(lastResultsProps()?.poolRounds).toHaveLength(2));
    expect(lastResultsProps()?.xmlTableauMatches).toEqual([]);
    first.unmount();
    // Tour d’après pas encore tiré : le tableau arrêté suit le dernier tour écrit, écrit
    mockElectronAPI([f1, f2, f3], session([], [[closed]]));
    resultsProps.last = null;
    renderView(competition({ poolRounds: 2, formula }));
    await screen.findByTestId('results-view');
    await waitFor(() => expect(lastResultsProps()?.poolRounds).toHaveLength(2));
    expect(lastResultsProps()?.xmlTableauMatches).toEqual([stageMatch]);
  });

  it('cliquer une phase désactivée ne change pas de phase', async () => {
    mockElectronAPI([1, 2, 3, 4].map(n => fencer(n)));
    renderView();
    await screen.findByText('Nom1');
    const steps = document.querySelectorAll('.phase-step');
    fireEvent.click(steps[2]);
    expect(steps[0]).toHaveClass('phase-step-active');
    expect(steps[2]).not.toHaveClass('phase-step-active');
  });

  it('plusieurs tours de poules : libellé « tour 1/2 »', async () => {
    mockElectronAPI([1, 2, 3, 4].map(n => fencer(n)));
    renderView(competition({ poolRounds: 2 }));
    await screen.findByText('Nom1');
    const steps = Array.from(document.querySelectorAll('.phase-step'));
    expect(steps[2].textContent).toMatch(/1.*2/);
  });

  it("l'appel se stabilise : plus aucun rendu une fois chargé", async () => {
    // Régression : visibleCols recréé à chaque rendu → onAppelStateChange → boucle infinie
    mockElectronAPI([1, 2, 3, 4].map(n => fencer(n)));
    let commits = 0;
    renderView(competition(), {}, () => commits++);
    await screen.findByText('Nom1');
    await new Promise(r => setTimeout(r, 400));
    const settled = commits;
    await new Promise(r => setTimeout(r, 100));
    expect(commits).toBe(settled);
  });

  it('pointer un tireur met à jour son statut en base', async () => {
    const calls = mockElectronAPI([fencer(1, FencerStatus.NOT_CHECKED_IN), fencer(2)]);
    renderView();
    await screen.findByText('Nom1');
    fireEvent.click(screen.getByRole('button', { name: 'Pointer' }));
    // Un seul chemin d'écriture : la commande checkIn du contrat (#1980, ADR-0005)
    await waitFor(() => expect(calls['api:checkIn']?.length).toBeGreaterThan(0));
    expect(calls['api:checkIn'][0][0]).toMatchObject({ fencers: ['f1'], present: true });
    expect(calls.updateFencer).toBeUndefined();
  });

  describe('compétition par équipes (#1085)', () => {
    const teamComp = () => ({ ...competition(), isTeamEvent: true }) as Competition;
    const labels = () =>
      Array.from(document.querySelectorAll('.phase-step')).map(el => el.textContent ?? '');

    it('remplace poules/tableau individuels par les phases équipes', async () => {
      mockElectronAPI([1, 2, 3, 4].map(n => fencer(n)));
      renderView(teamComp());
      await screen.findByText('Nom1');
      const l = labels();
      expect(l.some(x => /Équipes(fait|en cours|à faire|bloqué)$/.test(x))).toBe(true);
      expect(l.some(x => /Poule équipes/.test(x))).toBe(true);
      expect(l.some(x => /Tableau équipes/.test(x))).toBe(true);
      expect(l.some(x => /Classement équipes/.test(x))).toBe(true);
      expect(l.some(x => /Préparation/.test(x))).toBe(false);
      expect(screen.queryByRole('button', { name: /Préparer les poules/ })).toBeNull();
    });

    it('« Composer les équipes » ouvre la phase équipes intégrée (sans modale)', async () => {
      mockElectronAPI([1, 2, 3, 4].map(n => fencer(n)));
      renderView(teamComp());
      await screen.findByText('Nom1');
      fireEvent.click(screen.getByRole('button', { name: /Composer les équipes/ }));
      // Écran des équipes : état lu par le contrat (docs/adr/0024, lot E3)
      expect(await screen.findByPlaceholderText('Ex : équipe A')).toBeInTheDocument();
      const active = document.querySelector('.phase-step-active');
      expect(active?.textContent).toMatch(/Équipes(fait|en cours|à faire|bloqué)$/);
      expect(document.querySelector('.fixed.inset-0')).toBeNull();
    });
  });
});
