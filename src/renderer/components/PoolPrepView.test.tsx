// @vitest-environment jsdom
/**
 * Tests de composant - PoolPrepView (#1499)
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import PoolPrepView from './PoolPrepView';
import { TranslationProvider } from '../contexts/TranslationContext';
import { Fencer, FencerStatus, Gender, Pool } from '../../shared/types';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import type { DayRefereeAssignment, DayUnavailability } from '../../shared/types/eventDay';

// Arbitres occupés sur une autre épreuve de la journée (#1714), par test
const busy = vi.hoisted(() => ({ value: {} as Record<string, DayRefereeAssignment[]> }));
vi.mock('../hooks/useBusyElsewhere', () => ({ useBusyElsewhere: () => busy.value }));
// Arrivée, départ, pauses des arbitres de la journée (#2700, docs/adr/0068), par test
const absences = vi.hoisted(() => ({ value: {} as Record<string, DayUnavailability[]> }));
vi.mock('../hooks/useRefereeAbsences', () => ({ useRefereeAbsences: () => absences.value }));

const fencer = (n: number): Fencer =>
  ({
    id: `f${n}`,
    ref: n,
    lastName: `Nom${n}`,
    firstName: 'Prenom',
    gender: Gender.MALE,
    nationality: 'FRA',
    club: `Club${n % 3}`,
    ranking: n,
    status: FencerStatus.CHECKED_IN,
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as Fencer;

const pool = (fencers: Fencer[]): Pool =>
  ({
    id: 'p1',
    number: 1,
    phaseId: 'phase-pools',
    fencers,
    matches: [],
    referees: [],
    isComplete: false,
    hasError: false,
    ranking: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as unknown as Pool;

const view = (fencers: Fencer[], initialPools: Pool[], poolsLaunched = false) => (
  <TranslationProvider>
    <PoolPrepView
      fencers={fencers}
      initialPools={initialPools}
      maxScore={5}
      poolsLaunched={poolsLaunched}
      onPoolsConfirm={vi.fn()}
    />
  </TranslationProvider>
);

describe('PoolPrepView (#1499)', () => {
  const base = [1, 2, 3, 4].map(fencer);

  it('titres Min / Max séparés au-dessus des deux champs', () => {
    render(view(base, [pool(base)]));
    expect(screen.getByText('Tireurs Min')).toBeInTheDocument();
    expect(screen.getByText('Tireurs Max')).toBeInTheDocument();
    expect(screen.queryByText(/Tireurs \/ poule/)).toBeNull();
  });

  it("le tireur ajouté depuis l'appel n'entre pas dans les poules avant la repréparation", () => {
    const { rerender } = render(view(base, [pool(base)]));
    expect(screen.queryByText(/non placé/)).toBeNull();

    rerender(view([...base, fencer(5)], [pool(base)]));
    expect(screen.queryByText('Nom5')).toBeNull();
    expect(screen.getByText(/1 tireur\(s\) ajouté\(s\) depuis l'appel/)).toBeInTheDocument();
  });

  it('bouton « Lancer » puis « Relancer » une fois les poules lancées', () => {
    const onLaunch = vi.fn();
    const props = {
      fencers: base,
      initialPools: [pool(base)],
      maxScore: 5,
      onPoolsConfirm: vi.fn(),
    };
    render(
      <TranslationProvider>
        <PoolPrepView {...props} onLaunchActionChange={onLaunch} />
      </TranslationProvider>
    );
    expect(onLaunch).toHaveBeenCalledWith(expect.objectContaining({ label: 'Lancer les poules' }));

    onLaunch.mockClear();
    render(
      <TranslationProvider>
        <PoolPrepView {...props} poolsLaunched onLaunchActionChange={onLaunch} />
      </TranslationProvider>
    );
    expect(onLaunch).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'Relancer les poules' })
    );
  });

  it('poules lancées non modifiées : « Aller aux poules », sans relance (#1992)', () => {
    const onLaunch = vi.fn();
    const onGoToPools = vi.fn();
    const onPoolsConfirm = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          poolsLaunched
          onGoToPools={onGoToPools}
          onPoolsConfirm={onPoolsConfirm}
          onLaunchActionChange={onLaunch}
        />
      </TranslationProvider>
    );
    const last = onLaunch.mock.lastCall?.[0];
    expect(last.label).toBe('Aller aux poules');
    last.action();
    expect(onGoToPools).toHaveBeenCalledTimes(1);
    expect(onPoolsConfirm).not.toHaveBeenCalled();
    expect(screen.queryByText('Annuler les modifications')).toBeNull();
  });

  it('repréparation modifiée : « Relancer », retour par « Annuler la repréparation » seulement (docs/adr/0066)', () => {
    const onLaunch = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          poolsLaunched
          onGoToPools={vi.fn()}
          onCancelReprepare={vi.fn()}
          onPoolsConfirm={vi.fn()}
          onLaunchActionChange={onLaunch}
          draft={{ pools: [{ ...pool(base.slice(0, 3)), id: 'pd' }], poolCount: 1, criteria: [] }}
        />
      </TranslationProvider>
    );
    expect(onLaunch.mock.lastCall?.[0].label).toBe('Relancer les poules');
    // « Annuler les modifications » (#1992) disparaît : la vue figée remplace ce retour
    expect(screen.queryByText('Annuler les modifications')).toBeNull();
    expect(screen.getByTestId('pool-prep-reprepare-cancel')).toBeInTheDocument();
  });

  it("brouillon : modifications reprises au retour depuis l'appel (#1649)", () => {
    const onDraft = vi.fn();
    const draftPools = [{ ...pool(base.slice(0, 3)), id: 'pd' }];
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          onPoolsConfirm={vi.fn()}
          draft={{
            pools: draftPools,
            poolCount: 1,
            criteria: [
              { key: 'byNation', enabled: true },
              { key: 'byClub', enabled: false },
            ],
          }}
          onDraftChange={onDraft}
        />
      </TranslationProvider>
    );
    expect(screen.queryByText('#4')).toBeNull();
    expect(screen.getByText('#1')).toBeInTheDocument();
    const last = onDraft.mock.lastCall?.[0];
    expect(last.pools[0].id).toBe('pd');
    expect(last.criteria[0]).toEqual({ key: 'byNation', enabled: true });
    expect(last.criteria.find((c: { key: string }) => c.key === 'byClub').enabled).toBe(false);
  });

  it("sans brouillon : publie l'état initial", () => {
    const onDraft = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          onPoolsConfirm={vi.fn()}
          onDraftChange={onDraft}
        />
      </TranslationProvider>
    );
    expect(onDraft).toHaveBeenCalledWith(expect.objectContaining({ poolCount: 1 }));
  });
});

describe('PoolPrepView – brouillon de préparation (#1649)', () => {
  const base = [1, 2, 3, 4, 5, 6].map(fencer);

  it("le brouillon prime sur les poules initiales (retour depuis l'appel)", () => {
    const draftPools = [pool([base[0], base[1], base[2]]), { ...pool(base.slice(3)), id: 'p2' }];
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          onPoolsConfirm={vi.fn()}
          draft={{ pools: draftPools, poolCount: 2, criteria: [] }}
        />
      </TranslationProvider>
    );
    expect(document.querySelector('.pool-prep-stepper-value')).toHaveTextContent('2');
  });

  it('modification manuelle → brouillon transmis', () => {
    const onDraftChange = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          onPoolsConfirm={vi.fn()}
          onDraftChange={onDraftChange}
        />
      </TranslationProvider>
    );
    fireEvent.click(screen.getAllByRole('button', { pressed: true })[0]);
    expect(onDraftChange).toHaveBeenCalledWith(
      expect.objectContaining({
        poolCount: 1,
        criteria: expect.arrayContaining([expect.objectContaining({ enabled: false })]),
      })
    );
  });
});

describe('PoolPrepView — pastille du critère prioritaire (#1440)', () => {
  it('club en priorité 1 : pastille club, orange si doublon dans la poule', () => {
    // 2 poules : f1 et f4 (Club1) ensemble → au-delà du quota ⌈2/2⌉ = 1
    const base = [1, 2, 3, 4].map(fencer);
    const pools = [pool([base[0], base[3]]), { ...pool([base[1], base[2]]), id: 'p2', number: 2 }];
    const { container } = render(view(base, pools));
    const pills = [...container.querySelectorAll('.pool-prep-club-pill')];
    expect(pills.map(p => p.textContent)).toEqual(['Club1', 'Club1', 'Club2', 'Club0']);
    expect(pills.filter(p => p.classList.contains('conflict'))).toHaveLength(2);
  });

  it('doublon inévitable (quota BPM - Escrime) : pas d’alerte', () => {
    // 1 poule : Club1 ×2 ≤ ⌈2/1⌉
    const base = [1, 2, 3, 4].map(fencer);
    const { container } = render(view(base, [pool(base)]));
    const pills = [...container.querySelectorAll('.pool-prep-club-pill')];
    expect(pills.filter(p => p.classList.contains('conflict'))).toHaveLength(0);
  });
});

describe('PoolPrepView — ordre officiel des matchs (#1964)', () => {
  const seven = [1, 2, 3, 4, 5, 6, 7].map(n => ({
    ...fencer(n),
    club: [2, 4, 7].includes(n) ? 'ClubA' : `Solo${n}`,
  }));

  it('trio du même club : n° 1, 2, 3 et table « trio de 7 »', () => {
    const onConfirm = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView fencers={seven} maxScore={5} onPoolsConfirm={onConfirm} />
      </TranslationProvider>
    );
    expect(screen.getByTestId('pool-bout-table')).toHaveTextContent('Ordre trio (poule de 7)');
    expect(screen.getByTestId('pool-bout-table')).toHaveAttribute('title', 'ClubA : n° 1, 2, 3');
  });

  it('pastille d’ordre sur sa propre ligne, après le titre « Poule N » (#2300)', () => {
    render(
      <TranslationProvider>
        <PoolPrepView fencers={seven} maxScore={5} onPoolsConfirm={vi.fn()} />
      </TranslationProvider>
    );
    const badge = screen.getByTestId('pool-bout-table');
    const line = badge.parentElement as HTMLElement;
    expect(line).toHaveClass('pool-prep-card-subtitle');
    // Hors du titre : une carte étroite ne l'écrase pas sous les pistes
    const header = line.parentElement as HTMLElement;
    expect(header).toHaveClass('pool-prep-card-header');
    expect(header.lastElementChild).toBe(line);
    expect(header.querySelector('h3')).toHaveTextContent('Poule 1');
  });

  it('ordre libre : pas de placement, pastille « Ordre libre »', () => {
    render(
      <TranslationProvider>
        <PoolPrepView fencers={seven} maxScore={5} boutOrderMode="free" onPoolsConfirm={vi.fn()} />
      </TranslationProvider>
    );
    expect(screen.getByTestId('pool-bout-table')).toHaveTextContent('Ordre libre');
  });
});

describe('PoolPrepView — arbitres de la préparation (docs/adr/0053)', () => {
  const base = [1, 2, 3, 4].map(fencer);
  // Tireurs : Club1, Club2, Club0, Club1
  const refDto = (id: string, club: string, status = 'available') => ({
    id,
    ref: 1,
    firstName: `Prenom${id}`,
    lastName: `Arb${id}`,
    gender: 'M',
    club,
    license: null,
    nationality: 'FRA',
    region: null,
    category: null,
    status,
  });
  const referees = [
    refDto('ra', 'Club1'),
    refDto('rb', 'Club9'),
    refDto('rc', 'Club9', 'unavailable'),
  ];

  const setup = (
    over: {
      call?: ReturnType<typeof vi.fn>;
      initial?: Pool[];
      competitionId?: string | null;
      stripsPerPool?: number;
    } = {}
  ) => {
    const query = vi.fn(async () => referees);
    const call = over.call ?? vi.fn();
    const onDraft = vi.fn();
    const competitionId = over.competitionId === null ? undefined : 'c1';
    render(
      <TranslationProvider>
        <BpmClientProvider client={{ query, call } as unknown as BpmClient}>
          <PoolPrepView
            fencers={base}
            competitionId={competitionId}
            initialPools={over.initial ?? [pool(base)]}
            maxScore={5}
            onPoolsConfirm={vi.fn()}
            onDraftChange={onDraft}
            stripsPerPool={over.stripsPerPool}
          />
        </BpmClientProvider>
      </TranslationProvider>
    );
    const lastReferees = () =>
      (onDraft.mock.lastCall?.[0].pools[0].referees as Array<{ id: string }>).map(r => r.id);
    return { query, call, lastReferees };
  };

  /** Pastille arbitre de la poule (même interface que la poule lancée, #2487) */
  const pill = (i = 0) =>
    document.querySelectorAll<HTMLButtonElement>('.pool-prep-referees .pv-pill')[i];
  /** Ouvre la modale de la poule et choisit l'arbitre (liste chargée) */
  const pick = async (id: string, i = 0) => {
    fireEvent.click(pill(i));
    fireEvent.click(
      await screen.findByRole('button', { name: new RegExp(`Arb${id} Prenom${id}`) })
    );
    fireEvent.click(screen.getByRole('button', { name: /Valider \(\d+\)/ }));
  };

  it('choix à la main par la modale de la poule lancée : non pointés masqués, arbitre stocké', async () => {
    const { lastReferees } = setup();
    expect(pill()).toHaveTextContent('+Arbitre');
    fireEvent.click(pill());
    await screen.findByRole('button', { name: /Arbrb Prenomrb/ });
    expect(screen.getByRole('button', { name: /Aucun arbitre/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Arbrc/ })).toBeNull();
    // Conflit de neutralité visible dans la modale, sans refus
    expect(screen.getByRole('button', { name: /Arbra Prenomra/ })).toHaveTextContent(
      /Conflit de neutralité : club/
    );
    fireEvent.click(screen.getByRole('button', { name: /Arbrb Prenomrb/ }));
    fireEvent.click(screen.getByRole('button', { name: /Valider \(1\)/ }));
    expect(lastReferees()).toEqual(['rb']);
    expect(pill()).toHaveTextContent('Arbrb');
    expect(pill()).toHaveClass('is-assigned');
    expect(screen.queryByText(/Conflit de neutralité/)).toBeNull();
  });

  it('plusieurs arbitres sans plafond, dans l’ordre : P puis A1, A2, rôles dans le brouillon (ADR-0084)', async () => {
    const onDraft = vi.fn();
    const call = vi.fn();
    render(
      <TranslationProvider>
        <BpmClientProvider
          client={
            {
              query: vi.fn(async () => [...referees, refDto('rd', 'Club9')]),
              call,
            } as unknown as BpmClient
          }
        >
          <PoolPrepView
            fencers={base}
            competitionId="c1"
            initialPools={[pool(base)]}
            maxScore={5}
            onPoolsConfirm={vi.fn()}
            onDraftChange={onDraft}
          />
        </BpmClientProvider>
      </TranslationProvider>
    );
    fireEvent.click(pill());
    fireEvent.click(await screen.findByRole('button', { name: /Arbrb Prenomrb/ }));
    fireEvent.click(screen.getByRole('button', { name: /Arbra Prenomra/ }));
    // Aucun plafond : le troisième arbitre se choisit encore
    const third = screen.getByRole('button', { name: /Arbrd Prenomrd/ });
    expect(third).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(third);
    expect(screen.getByRole('button', { name: /Arbrb Prenomrb/ })).toHaveTextContent('P');
    expect(screen.getByRole('button', { name: /Arbra Prenomra/ })).toHaveTextContent('A1');
    expect(screen.getByRole('button', { name: /Arbrd Prenomrd/ })).toHaveTextContent('A2');
    fireEvent.click(screen.getByRole('button', { name: /Valider \(3\)/ }));
    const draft = onDraft.mock.lastCall?.[0].pools[0] as {
      referees: Array<{ id: string }>;
      refereeRoles: Array<{ referee: { id: string }; role: string; strip: number }>;
    };
    expect(draft.referees.map(r => r.id)).toEqual(['rb', 'ra', 'rd']);
    expect(draft.refereeRoles.map(e => [e.referee.id, e.role, e.strip])).toEqual([
      ['rb', 'P', 0],
      ['ra', 'A', 0],
      ['rd', 'A', 0],
    ]);
    expect(pill()).toHaveTextContent('Arbrb / Arbra / Arbrd');
    // Brouillon seulement : rien n'est écrit (ADR-0053)
    expect(call).not.toHaveBeenCalled();
  });

  it('arbitre qui arrive plus tard (présence, #2700) : heure signalée sans refus', async () => {
    absences.value = {
      rb: [
        {
          id: 'w1',
          eventDayId: 'd1',
          resource: 'referee',
          dayRefereeId: 'dr1',
          strip: null,
          start: null,
          end: new Date(2026, 11, 12, 12, 0).toISOString(),
          reason: 'arrival',
          createdAt: '',
          updatedAt: '',
        },
      ],
    };
    try {
      const { lastReferees } = setup();
      await pick('rb');
      expect(lastReferees()).toEqual(['rb']);
      expect(screen.getByText(/Arrive à 12:00/)).toBeInTheDocument();
    } finally {
      absences.value = {};
    }
  });

  it('arbitre occupé sur une autre épreuve de la journée : avertissement sans refus (#1714)', async () => {
    busy.value = {
      rb: [
        {
          dayRefereeId: 'dr1',
          refereeId: 'x',
          competitionId: 'c2',
          competitionTitle: 'Sabre U15',
          kind: 'pool',
          number: 3,
          strip: 4,
        },
      ],
    };
    try {
      const { lastReferees } = setup();
      await pick('rb');
      expect(lastReferees()).toEqual(['rb']);
      expect(screen.getByText(/Occupé ailleurs : .*Sabre U15/)).toBeInTheDocument();
      expect(screen.queryByText(/Conflit de neutralité/)).toBeNull();
    } finally {
      busy.value = {};
    }
  });

  it('retrait de l’arbitre', async () => {
    const { lastReferees, call } = setup();
    await pick('rb');
    fireEvent.click(pill());
    fireEvent.click(await screen.findByRole('button', { name: /Aucun arbitre/ }));
    expect(lastReferees()).toEqual([]);
    expect(pill()).toHaveTextContent('+Arbitre');
    // Choix et retrait à la main : brouillon seulement, aucune commande (ADR-0053)
    expect(call).not.toHaveBeenCalled();
  });

  it('ordre d’entrée provisoire (moteur qui tire) : ni choix ni proposition, indication', async () => {
    const query = vi.fn(async () => referees);
    render(
      <TranslationProvider>
        <BpmClientProvider client={{ query, call: vi.fn() } as unknown as BpmClient}>
          <PoolPrepView
            fencers={base}
            competitionId="c1"
            refereePlanning={false}
            initialPools={[pool(base)]}
            maxScore={5}
            onPoolsConfirm={vi.fn()}
          />
        </BpmClientProvider>
      </TranslationProvider>
    );
    expect(
      await screen.findByText(/les arbitres s'affectent après le lancement/)
    ).toBeInTheDocument();
    expect(pill()).toBeUndefined();
    expect(screen.queryByRole('button', { name: /Proposer les arbitres/ })).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('conflit recalculé à la permutation d’un tireur entre poules (docs/adr/0053)', async () => {
    const p1Fencers = [1, 2, 3, 4].map(fencer); // Club1, Club2, Club0, Club1
    const p2Fencers = [5, 6, 8, 9].map(fencer); // Club2, Club0, Club2, Club0
    const all = [...p1Fencers, ...p2Fencers];
    render(
      <TranslationProvider>
        <BpmClientProvider
          client={{ query: vi.fn(async () => referees), call: vi.fn() } as unknown as BpmClient}
        >
          <PoolPrepView
            fencers={all}
            competitionId="c1"
            initialPools={[pool(p1Fencers), { ...pool(p2Fencers), id: 'p2', number: 2 }]}
            maxScore={5}
            onPoolsConfirm={vi.fn()}
          />
        </BpmClientProvider>
      </TranslationProvider>
    );
    // Arbitre du Club1 sur la poule 2 : neutre tant qu'aucun tireur du Club1 n'y est
    await pick('ra', 1);
    expect(screen.queryByText(/Conflit de neutralité : club/)).toBeNull();
    // Nom1 (Club1) glissé de la poule 1 vers la poule 2 : conflit affiché
    const cards = document.querySelectorAll('.pool-prep-card');
    fireEvent.dragStart(cards[0].querySelectorAll('.pool-prep-fencer-row')[0]);
    fireEvent.drop(cards[1]);
    expect(screen.getByText(/Conflit de neutralité : club/)).toBeInTheDocument();
  });

  it('conflit de neutralité (club d’un tireur) : texte et icône', async () => {
    setup();
    await pick('ra');
    expect(screen.getByText(/Conflit de neutralité : club/)).toBeInTheDocument();
  });

  it('proposition du moteur en aperçu, appliquée par numéro de poule', async () => {
    const call = vi.fn(async (..._args: unknown[]) => ({
      dryRun: true,
      assignments: [
        { poolNumber: 1, referee: 'Prenomrb Arbrb', refereeId: 'rb', role: 'P', strip: 0 },
      ],
      unassigned: [],
      warnings: [],
    }));
    const { lastReferees, query } = setup({ call });
    await waitFor(() => expect(query).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Proposer les arbitres' }));
    await waitFor(() => expect(lastReferees()).toEqual(['rb']));
    expect(call).toHaveBeenCalledWith(
      'assignReferees',
      expect.objectContaining({ competitionId: 'c1', dryRun: true })
    );
    const sent = call.mock.calls[0][1] as { composition: Array<{ number: number }> };
    expect(sent.composition[0].number).toBe(1);
  });

  it('poule dédoublée : sur chaque piste son P puis ses A, renvoyés avec leur piste (ADR-0084 §1, §5)', async () => {
    const call = vi.fn(async (..._args: unknown[]) => ({
      dryRun: true,
      // Ordre du moteur : les principaux par piste, puis les assistants
      assignments: [
        { poolNumber: 1, referee: 'Prenomrb Arbrb', refereeId: 'rb', role: 'P', strip: 0 },
        { poolNumber: 1, referee: 'Prenomra Arbra', refereeId: 'ra', role: 'P', strip: 1 },
        { poolNumber: 1, referee: 'Prenomrc Arbrc', refereeId: 'rc', role: 'A', strip: 0 },
      ],
      unassigned: [],
      warnings: [],
    }));
    const { lastReferees, query } = setup({ call, stripsPerPool: 2 });
    await waitFor(() => expect(query).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Proposer les arbitres' }));
    await waitFor(() => expect(lastReferees()).toEqual(['rb', 'ra', 'rc']));
    const sent = call.mock.calls[0][1] as { composition: Array<{ strips?: number[] }> };
    expect(sent.composition[0].strips).toEqual([1, 2]);
    // Aperçu suivant : la composition renvoie rôles et pistes (jamais « P0, P1, A0 » en refereeIds)
    fireEvent.click(screen.getByRole('button', { name: 'Proposer les arbitres' }));
    await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    const again = call.mock.calls[1][1] as {
      composition: Array<{ refereeIds?: string[]; referees?: unknown[] }>;
    };
    expect(again.composition[0].refereeIds).toBeUndefined();
    expect(again.composition[0].referees).toEqual([
      { refereeId: 'rb', role: 'P', strip: 0 },
      { refereeId: 'rc', role: 'A', strip: 0 },
      { refereeId: 'ra', role: 'P', strip: 1 },
    ]);
  });

  it('les arbitres déjà choisis partent dans la composition de la proposition', async () => {
    const call = vi.fn(async (..._args: unknown[]) => ({
      dryRun: true,
      assignments: [],
      unassigned: [],
      warnings: [],
    }));
    const initial = [{ ...pool(base), referees: [{ id: 'rb' }] }] as unknown as Pool[];
    setup({ call, initial });
    await screen.findByText('Proposer les arbitres');
    fireEvent.click(screen.getByRole('button', { name: 'Proposer les arbitres' }));
    await waitFor(() => expect(call).toHaveBeenCalled());
    const sent = call.mock.calls[0][1] as {
      composition: Array<{ refereeIds?: string[] }>;
    };
    // Brouillon sans refereeRoles : la liste part en refereeIds, le moteur donne les rôles
    expect(sent.composition[0].refereeIds).toEqual(['rb']);
  });

  it('les arbitres suivent le numéro de poule à un nouveau tirage', async () => {
    const initial = [{ ...pool(base), referees: [{ id: 'rb' }] }] as unknown as Pool[];
    const { lastReferees } = setup({ initial });
    fireEvent.click(screen.getByRole('button', { name: 'Augmenter' }));
    await waitFor(() => expect(lastReferees()).toEqual(['rb']));
  });

  it('sans épreuve (hors moteur) : ni proposition ni choix', () => {
    setup({ competitionId: null });
    expect(screen.queryByRole('button', { name: 'Proposer les arbitres' })).toBeNull();
    expect(pill()).toBeUndefined();
  });
});

describe('PoolPrepView — préparation figée après le lancement (docs/adr/0066)', () => {
  const base = [1, 2, 3, 4].map(fencer);
  const preparation = {
    poolCount: 1,
    minPerPool: 4,
    maxPerPool: 6,
    separation: [
      { key: 'byRanking' as const, enabled: true },
      { key: 'byNation' as const, enabled: true },
      { key: 'byClub' as const, enabled: false },
      { key: 'byRegion' as const, enabled: true },
    ],
  };
  const refereeDto = (id: string, club: string) => ({
    id,
    ref: 1,
    firstName: `Prenom${id}`,
    lastName: `Arb${id}`,
    gender: 'M',
    club,
    license: null,
    nationality: 'FRA',
    region: null,
    category: null,
    status: 'available',
  });
  const referees = [
    refereeDto('ra', 'Club1'),
    {
      id: 'rb',
      ref: 1,
      firstName: 'Prenomrb',
      lastName: 'Arbrb',
      gender: 'M',
      club: 'Club9',
      license: null,
      nationality: 'FRA',
      region: null,
      category: null,
      status: 'available',
    },
  ];

  const setup = (
    frozen: Partial<React.ComponentProps<typeof PoolPrepView>['frozen']> & { editable: boolean },
    extra: Partial<React.ComponentProps<typeof PoolPrepView>> = {}
  ) => {
    const onLaunch = vi.fn();
    const onGoToPools = vi.fn();
    const onPoolsConfirm = vi.fn();
    render(
      <TranslationProvider>
        <BpmClientProvider
          client={{ query: vi.fn(async () => referees), call: vi.fn() } as unknown as BpmClient}
        >
          <PoolPrepView
            fencers={base}
            competitionId="c1"
            initialPools={[pool(base)]}
            maxScore={5}
            poolsLaunched
            frozen={frozen}
            draft={{
              pools: [pool(base)],
              poolCount: 1,
              criteria: frozen.preparation?.separation ?? [],
            }}
            onGoToPools={onGoToPools}
            onPoolsConfirm={onPoolsConfirm}
            onLaunchActionChange={onLaunch}
            {...extra}
          />
        </BpmClientProvider>
      </TranslationProvider>
    );
    return { onLaunch, onGoToPools, onPoolsConfirm };
  };

  it('lecture seule : réglages lancés affichés, ni nombre ni tailles modifiables', () => {
    setup({ editable: true, preparation });
    expect(screen.getByTestId('pool-prep-frozen')).toHaveTextContent(
      'Poules : 1 · tireurs par poule : 4 à 6'
    );
    expect(document.querySelector('.pool-prep-stepper')).toBeNull();
    expect(document.querySelector('.pool-prep-minmax')).toBeNull();
    // Critères dans l'ordre enregistré, désactivés
    const pills = [...document.querySelectorAll<HTMLButtonElement>('.pool-prep-pill-toggle')];
    expect(pills.map(p => p.textContent)).toEqual([
      expect.stringContaining('Classement'),
      expect.stringContaining('Nation'),
      expect.stringContaining('Club'),
      expect.stringContaining('Région'),
    ]);
    expect(pills.every(p => p.disabled)).toBe(true);
    expect(pills[2]).toHaveAttribute('aria-pressed', 'false');
    // Pas de glisser-déposer des tireurs, pas d'annulation
    expect(document.querySelector('.pool-prep-fencer-row')).toHaveAttribute('draggable', 'false');
    expect(screen.queryByText('Annuler')).toBeNull();
  });

  it('« Aller aux poules » sans relance ; « Repréparer » proposé tour ouvert', () => {
    const onReprepare = vi.fn();
    const { onLaunch, onGoToPools, onPoolsConfirm } = setup({
      editable: true,
      preparation,
      onReprepare,
    });
    const last = onLaunch.mock.lastCall?.[0];
    expect(last.label).toBe('Aller aux poules');
    last.action();
    expect(onGoToPools).toHaveBeenCalledTimes(1);
    expect(onPoolsConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('pool-prep-reprepare'));
    expect(onReprepare).toHaveBeenCalledTimes(1);
  });

  it('arbitre modifiable tour ouvert : écrit par onRefereesChange', async () => {
    const onRefereesChange = vi.fn();
    setup({ editable: true, preparation, onRefereesChange });
    const pill = document.querySelector<HTMLButtonElement>('.pool-prep-referees .pv-pill')!;
    expect(pill).not.toBeDisabled();
    fireEvent.click(pill);
    fireEvent.click(await screen.findByRole('button', { name: /Arbrb Prenomrb/ }));
    fireEvent.click(screen.getByRole('button', { name: /Valider \(1\)/ }));
    expect(onRefereesChange).toHaveBeenCalledWith('p1', [
      expect.objectContaining({
        referee: expect.objectContaining({ id: 'rb' }),
        role: 'P',
        strip: 0,
      }),
    ]);
    // Pas d'affichage anticipé : l'arbitre apparaît avec l'état relu (initialPools)
    expect(pill).toHaveTextContent('+Arbitre');
  });

  it('arbitre non neutre en vue figée : avertissement affiché, sans refus (ADR-0014, 0053)', async () => {
    const onRefereesChange = vi.fn();
    setup({ editable: true, preparation, onRefereesChange });
    fireEvent.click(document.querySelector<HTMLButtonElement>('.pool-prep-referees .pv-pill')!);
    const ra = await screen.findByRole('button', { name: /Arbra Prenomra/ });
    expect(ra).toHaveTextContent(/Conflit de neutralité : club/);
    fireEvent.click(ra);
    fireEvent.click(screen.getByRole('button', { name: /Valider \(1\)/ }));
    expect(onRefereesChange).toHaveBeenCalledWith('p1', [
      expect.objectContaining({ referee: expect.objectContaining({ id: 'ra' }), role: 'P' }),
    ]);
  });

  it('arbitre occupé ailleurs dans la journée, vue figée : avertissement sans refus (ADR-0053, 0066 §2)', async () => {
    busy.value = {
      rb: [
        {
          dayRefereeId: 'dr1',
          refereeId: 'x',
          competitionId: 'c2',
          competitionTitle: 'Sabre U15',
          kind: 'pool',
          number: 3,
          strip: 4,
        },
      ],
    };
    try {
      const onRefereesChange = vi.fn();
      setup({ editable: true, preparation, onRefereesChange });
      fireEvent.click(document.querySelector<HTMLButtonElement>('.pool-prep-referees .pv-pill')!);
      const rb = await screen.findByRole('button', { name: /Arbrb Prenomrb/ });
      expect(rb).toHaveTextContent(/Occupé ailleurs : .*Sabre U15/);
      fireEvent.click(rb);
      fireEvent.click(screen.getByRole('button', { name: /Valider \(1\)/ }));
      expect(onRefereesChange).toHaveBeenCalledWith('p1', [
        expect.objectContaining({ referee: expect.objectContaining({ id: 'rb' }) }),
      ]);
    } finally {
      busy.value = {};
    }
  });

  it('conflits de séparation affichés, sans « Optimiser » (tireurs figés, ADR-0066 §2)', () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8].map(fencer);
    const two = [
      { ...pool(all.slice(0, 4)), id: 'p1', number: 1 },
      { ...pool(all.slice(4)), id: 'p2', number: 2 },
    ] as Pool[];
    const byClub = {
      ...preparation,
      poolCount: 2,
      separation: preparation.separation.map(c => ({ ...c, enabled: true })),
    };
    setup(
      { editable: true, preparation: byClub, onReprepare: vi.fn() },
      {
        fencers: all,
        initialPools: two,
        draft: { pools: two, poolCount: 2, criteria: byClub.separation },
      }
    );
    expect(document.querySelector('.pool-prep-conflict-summary')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Optimiser' })).toBeNull();
  });

  it('piste modifiable tour ouvert (mode expert) : écrite par onStripChange, sans affichage anticipé', () => {
    const onStripChange = vi.fn();
    setup({ editable: true, preparation }, { expertMode: true, arenaCount: 3, onStripChange });
    const select = document.querySelector<HTMLSelectElement>('.pool-prep-strip-select')!;
    expect(select).not.toBeDisabled();
    fireEvent.change(select, { target: { value: '2' } });
    expect(onStripChange).toHaveBeenCalledWith('p1', 2);
    expect(select.value).toBe('');
  });

  it('tableau généré : lecture seule totale, pas de « Repréparer »', () => {
    setup(
      { editable: false, preparation, onReprepare: vi.fn() },
      { expertMode: true, arenaCount: 3 }
    );
    expect(document.querySelector('.pool-prep-strip-select')).toBeDisabled();
    expect(screen.getByText('Tableau généré : préparation en lecture seule.')).toBeInTheDocument();
    expect(screen.queryByTestId('pool-prep-reprepare')).toBeNull();
    expect(
      document.querySelector<HTMLButtonElement>('.pool-prep-referees .pv-pill')
    ).toBeDisabled();
  });

  it('réglages inconnus (lancement antérieur) : critères « non enregistrés »', () => {
    setup({ editable: true });
    expect(screen.getByText(/Critères de séparation non enregistrés/)).toBeInTheDocument();
    // Tailles lues sur les poules lancées (une poule de 4), pas sur les bornes du poste
    expect(screen.getByTestId('pool-prep-frozen')).toHaveTextContent(
      'Poules : 1 · tireurs par poule : 4 à 4'
    );
    expect(document.querySelector('.pool-prep-pill-toggle')).toBeNull();
  });
});

describe('PoolPrepView — réglages envoyés au lancement (docs/adr/0066)', () => {
  const base = [1, 2, 3, 4].map(fencer);

  it('« Lancer » transmet nombre, tailles et critères ordonnés', () => {
    const onLaunch = vi.fn();
    const onPoolsConfirm = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          minFencersPerPool={4}
          maxFencersPerPool={6}
          draft={{
            pools: [pool(base)],
            poolCount: 1,
            criteria: [
              { key: 'byNation', enabled: true },
              { key: 'byRanking', enabled: true },
            ],
          }}
          onPoolsConfirm={onPoolsConfirm}
          onLaunchActionChange={onLaunch}
        />
      </TranslationProvider>
    );
    onLaunch.mock.lastCall?.[0].action();
    expect(onPoolsConfirm).toHaveBeenCalledWith([expect.objectContaining({ id: 'p1' })], {
      poolCount: 1,
      minPerPool: 4,
      maxPerPool: 6,
      separation: [
        { key: 'byNation', enabled: true },
        { key: 'byRanking', enabled: true },
        { key: 'byClub', enabled: true },
        { key: 'byRegion', enabled: true },
      ],
    });
  });

  it('repréparation : « Annuler la repréparation » revient à la vue figée', () => {
    const onCancel = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          poolsLaunched
          onGoToPools={vi.fn()}
          onCancelReprepare={onCancel}
          onPoolsConfirm={vi.fn()}
        />
      </TranslationProvider>
    );
    expect(screen.queryByText('Annuler les modifications')).toBeNull();
    fireEvent.click(screen.getByTestId('pool-prep-reprepare-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe('PoolPrepView — poule dédoublée (docs/adr/0074 §1)', () => {
  const eight = [1, 2, 3, 4, 5, 6, 7, 8].map(fencer);
  const render8 = (props: Record<string, unknown>) => {
    const onLaunch = vi.fn();
    const onPoolsConfirm = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={eight}
          initialPools={[pool(eight)]}
          maxScore={5}
          minFencersPerPool={8}
          maxFencersPerPool={8}
          draft={{
            pools: [pool(eight)],
            poolCount: 1,
            criteria: [{ key: 'byNation', enabled: true }],
          }}
          onPoolsConfirm={onPoolsConfirm}
          onLaunchActionChange={onLaunch}
          {...props}
        />
      </TranslationProvider>
    );
    return { onLaunch, onPoolsConfirm };
  };

  it('formule à 2 pistes : « Pistes 1-2 », pistes envoyées au lancement', () => {
    const { onLaunch, onPoolsConfirm } = render8({ stripsPerPool: 2 });
    expect(screen.getByText('Pistes 1-2')).toBeInTheDocument();
    onLaunch.mock.lastCall?.[0].action();
    expect(onPoolsConfirm.mock.lastCall?.[0][0]).toMatchObject({ strip: 1, strips: [1, 2] });
  });

  it('mode expert : nombre de pistes de la poule, retour à une piste', () => {
    const { onLaunch, onPoolsConfirm } = render8({ expertMode: true, arenaCount: 6 });
    const count = document.querySelector<HTMLSelectElement>('.pool-prep-strip-count-select')!;
    expect([...count.options].map(o => o.value)).toEqual(['1', '2', '3', '4']);
    fireEvent.change(count, { target: { value: '2' } });
    expect(screen.getByText('Pistes 1-2')).toBeInTheDocument();
    fireEvent.change(count, { target: { value: '1' } });
    onLaunch.mock.lastCall?.[0].action();
    const launched = onPoolsConfirm.mock.lastCall?.[0][0];
    expect(launched.strips).toBeUndefined();
    expect(launched.strip).toBe(1);
  });
});

describe('PoolPrepView — poules de niveau par rang (docs/adr/0081)', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => fencer(i + 1));
  type Draft = {
    pools: Pool[];
    criteria: Array<{ key: string; enabled: boolean }>;
  };
  const renderByRank = (draft?: Parameters<typeof PoolPrepView>[0]['draft']) => {
    const onDraft = vi.fn();
    const utils = render(
      <TranslationProvider>
        <PoolPrepView
          fencers={twelve}
          initialPools={[]}
          maxScore={5}
          distribution="byRank"
          onPoolsConfirm={vi.fn()}
          onDraftChange={onDraft}
          draft={draft}
        />
      </TranslationProvider>
    );
    const last = () => onDraft.mock.calls[onDraft.mock.calls.length - 1][0] as Draft;
    return { ...utils, last };
  };

  it('poules tirées en blocs de rangs consécutifs, meilleurs en poule 1', async () => {
    const { last } = renderByRank();
    await waitFor(() => expect(last().pools.length).toBeGreaterThan(1));
    const pools = [...last().pools].sort((a, b) => a.number - b.number);
    const ranks = pools.map(p => p.fencers.map(f => f.ranking!).sort((a, b) => a - b));
    let next = 1;
    for (const block of ranks) {
      expect(block).toEqual(Array.from({ length: block.length }, (_, i) => next + i));
      next += block.length;
    }
    expect(next).toBe(13);
  });

  it('club, région, nation inactifs et non modifiables, avec la raison', async () => {
    const { last } = renderByRank();
    await waitFor(() => expect(last().pools.length).toBeGreaterThan(1));
    expect(
      last()
        .criteria.filter(c => c.enabled)
        .map(c => c.key)
    ).toEqual(['byRanking']);
    const club = screen.getByRole('button', { name: /Club/ });
    expect(club).toBeDisabled();
    expect(club).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(club);
    expect(last().criteria.find(c => c.key === 'byClub')!.enabled).toBe(false);
    expect(screen.getByText(/Répartition par rang \(poules de niveau\)/)).toBeInTheDocument();
  });

  it('brouillon avec le club actif : rendu inactif', () => {
    const pools = [pool(twelve.slice(0, 6)), { ...pool(twelve.slice(6)), id: 'p2', number: 2 }];
    const { last } = renderByRank({
      pools,
      poolCount: 2,
      criteria: [
        { key: 'byRanking', enabled: true },
        { key: 'byClub', enabled: true },
        { key: 'byRegion', enabled: true },
        { key: 'byNation', enabled: false },
      ],
    } as never);
    expect(
      last()
        .criteria.filter(c => c.enabled)
        .map(c => c.key)
    ).toEqual(['byRanking']);
  });
});

describe('PoolPrepView — poules de niveau par rang : déplacement à la main (docs/adr/0081)', () => {
  it('le DT déplace toujours un tireur d’une poule à l’autre', () => {
    const p1 = [1, 2, 3].map(fencer);
    const p2 = [4, 5, 6].map(fencer);
    const onDraft = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={[...p1, ...p2]}
          initialPools={[pool(p1), { ...pool(p2), id: 'p2', number: 2 }]}
          maxScore={5}
          distribution="byRank"
          onPoolsConfirm={vi.fn()}
          onDraftChange={onDraft}
        />
      </TranslationProvider>
    );
    const cards = document.querySelectorAll('.pool-prep-card');
    fireEvent.dragStart(cards[0].querySelectorAll('.pool-prep-fencer-row')[0]);
    fireEvent.drop(cards[1]);
    const last = onDraft.mock.calls[onDraft.mock.calls.length - 1][0] as { pools: Pool[] };
    const second = last.pools.find(p => p.number === 2)!;
    expect(second.fencers.map(f => f.id)).toContain('f1');
    expect(last.pools.find(p => p.number === 1)!.fencers.map(f => f.id)).not.toContain('f1');
  });
});

describe('PoolPrepView — poules de niveau par rang : lancement (docs/adr/0081, ADR-0066 §1)', () => {
  it('préparation envoyée au lancement : classement seul actif, même avec le club actif au brouillon', () => {
    const p1 = [1, 2, 3].map(fencer);
    const p2 = [4, 5, 6].map(fencer);
    const onPoolsConfirm = vi.fn();
    const onLaunch = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={[...p1, ...p2]}
          initialPools={[]}
          maxScore={5}
          distribution="byRank"
          draft={{
            pools: [pool(p1), { ...pool(p2), id: 'p2', number: 2 }],
            poolCount: 2,
            criteria: [
              { key: 'byClub', enabled: true },
              { key: 'byRanking', enabled: true },
              { key: 'byRegion', enabled: true },
              { key: 'byNation', enabled: true },
            ],
          }}
          onPoolsConfirm={onPoolsConfirm}
          onLaunchActionChange={onLaunch}
        />
      </TranslationProvider>
    );
    onLaunch.mock.lastCall?.[0].action();
    const preparation = onPoolsConfirm.mock.lastCall?.[1] as {
      separation: Array<{ key: string; enabled: boolean }>;
    };
    expect(preparation.separation.filter(c => c.enabled).map(c => c.key)).toEqual(['byRanking']);
    expect(preparation.separation.map(c => c.key).sort()).toEqual(
      ['byClub', 'byNation', 'byRanking', 'byRegion'].sort()
    );
  });
});

describe('PoolPrepView — taille des poules d’un tour en vagues (docs/adr/0043)', () => {
  const base = [1, 2, 3, 4].map(fencer);

  // « poules de 2 à 10 tireurs, de 2 à 15 en vagues classiques »
  it.each([
    ['waves', 10],
    ['waves_classic', 15],
  ] as const)('ordre %s : tailles de 2 à %i admises, au-delà refusées', (order, max) => {
    const onSettingsChange = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={base}
          initialPools={[pool(base)]}
          maxScore={5}
          boutOrderMode={order}
          onSettingsChange={onSettingsChange}
          onPoolsConfirm={vi.fn()}
        />
      </TranslationProvider>
    );
    const [minInput, maxInput] = screen.getAllByRole('spinbutton') as HTMLInputElement[];
    expect(minInput.min).toBe('2');
    expect(maxInput.max).toBe(String(max));

    fireEvent.change(minInput, { target: { value: '1' } });
    expect(onSettingsChange).not.toHaveBeenCalled();
    fireEvent.change(minInput, { target: { value: '2' } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(2, 7);

    fireEvent.change(maxInput, { target: { value: String(max) } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(2, max);
    onSettingsChange.mockClear();
    fireEvent.change(maxInput, { target: { value: String(max + 1) } });
    expect(onSettingsChange).not.toHaveBeenCalled();
    expect(maxInput.value).toBe(String(max));

    fireEvent.change(maxInput, { target: { value: '2' } });
    expect(onSettingsChange).toHaveBeenLastCalledWith(2, 2);
  });
});

describe('PoolPrepView — poules « par niveau » (docs/adr/0043 F4c)', () => {
  it('byLevel : critère « Niveau » actif et rang de niveau transmis au tirage', () => {
    const fencers = Array.from({ length: 12 }, (_, i) => fencer(i + 1));
    // Niveau alterné avec le classement : un serpentin mêlerait les deux niveaux
    const level = (f: Fencer) => f.ranking! % 2;
    const onConfirm = vi.fn();
    render(
      <TranslationProvider>
        <PoolPrepView
          fencers={fencers}
          maxScore={5}
          distribution="byLevel"
          levelRankOf={level}
          onPoolsConfirm={onConfirm}
        />
      </TranslationProvider>
    );
    expect(screen.getByRole('button', { name: /Niveau/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Lancer les poules/ }));
    const pools = onConfirm.mock.calls[0][0] as Pool[];
    expect(pools).toHaveLength(2);
    expect(pools.map(p => [...new Set(p.fencers.map(level))])).toEqual(
      expect.arrayContaining([[0], [1]])
    );
  });
});
