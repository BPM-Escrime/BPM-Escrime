// @vitest-environment jsdom
/**
 * Tests de composant - TableauView
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));

import TableauView from './TableauView';
import { TableauMatch, FinalResult } from '../../shared/domain/tableau/tableauTypes';
import type { PlateTableau } from '../../shared/domain/tableau/plate';
import type { ConsolationBracket } from '../../shared/domain/tableau/tableauTypes';
import { ToastProvider } from './Toast';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import { ConfirmProvider } from './ConfirmDialog';
import { Fencer, Gender, FencerStatus, PoolRanking } from '../../shared/types';

const fencer = (n: number, status = FencerStatus.CHECKED_IN): Fencer => ({
  id: `f${n}`,
  ref: n,
  lastName: `Nom${n}`,
  firstName: 'Prenom',
  gender: Gender.MALE,
  nationality: 'FRA',
  status,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const rankingOf = (count: number): PoolRanking[] =>
  Array.from({ length: count }, (_, i) => ({
    fencer: fencer(i + 1),
    rank: i + 1,
    victories: 0,
    defeats: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  })) as unknown as PoolRanking[];

/** Hôte à état : TableauView est contrôlé via matches/onMatchesChange. */
const Host: React.FC<{
  ranking: PoolRanking[];
  onMatchesSpy?: (m: TableauMatch[]) => void;
  onComplete?: (r: FinalResult[]) => void;
  initial?: TableauMatch[];
  readOnly?: boolean;
  thirdPlaceMatch?: boolean;
  playAllPositions?: boolean;
  onBracketsSpy?: (b: unknown[]) => void;
  competitionId?: string;
  client?: BpmClient;
  arenaCount?: number;
}> = ({
  ranking,
  onMatchesSpy,
  onComplete,
  initial = [],
  readOnly,
  thirdPlaceMatch,
  playAllPositions,
  onBracketsSpy,
  competitionId,
  client,
  arenaCount,
}) => {
  const [matches, setMatches] = useState<TableauMatch[]>(initial);
  return (
    <BpmClientProvider client={client}>
      <ToastProvider>
        <ConfirmProvider>
          <TableauView
            competitionId={competitionId}
            arenaCount={arenaCount}
            ranking={ranking}
            matches={matches}
            onMatchesChange={m => {
              onMatchesSpy?.(m);
              setMatches(m);
            }}
            onComplete={onComplete}
            readOnly={readOnly}
            thirdPlaceMatch={thirdPlaceMatch}
            playAllPositions={playAllPositions}
            onConsolationBracketsChange={onBracketsSpy}
            maxScore={15}
          />
        </ConfirmProvider>
      </ToastProvider>
    </BpmClientProvider>
  );
};

describe('TableauView', () => {
  beforeEach(() => {
    (window as any).electronAPI = {
      db: { getRefereesByCompetition: vi.fn().mockResolvedValue([]) },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('génère un tableau de 8 pour 5 à 8 tireurs (7 matchs, byes inclus)', async () => {
    const spy = vi.fn();
    render(<Host ranking={rankingOf(6)} onMatchesSpy={spy} />);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const generated: TableauMatch[] = spy.mock.calls[0][0];
    const rounds = new Set(generated.map(m => m.round));
    expect(rounds.has(8)).toBe(true);
    expect(rounds.has(16)).toBe(false);
    expect(generated.filter(m => m.round === 8)).toHaveLength(4);
    expect(generated.filter(m => m.isBye)).toHaveLength(2);
  });

  it('place chaque tireur éligible une seule fois au premier tour', async () => {
    const spy = vi.fn();
    render(<Host ranking={rankingOf(8)} onMatchesSpy={spy} />);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const first: TableauMatch[] = spy.mock.calls[0][0].filter((m: TableauMatch) => m.round === 8);
    const ids = first.flatMap(m => [m.fencerA?.id, m.fencerB?.id]).filter(Boolean);
    expect(new Set(ids).size).toBe(8);
    // Tête de série 1 contre 8 (placement FIE)
    const m1 = first.find(m => m.fencerA?.id === 'f1' || m.fencerB?.id === 'f1')!;
    expect([m1.fencerA?.id, m1.fencerB?.id].sort()).toEqual(['f1', 'f8']);
  });

  it('exclut les tireurs abandon / forfait / exclu du tableau', async () => {
    const spy = vi.fn();
    const ranking = rankingOf(8);
    ranking[7].fencer = fencer(8, FencerStatus.ABANDONED);
    ranking[6].fencer = fencer(7, FencerStatus.FORFAIT);
    ranking[5].fencer = fencer(6, FencerStatus.EXCLUDED);
    render(<Host ranking={ranking} onMatchesSpy={spy} />);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const generated: TableauMatch[] = spy.mock.calls[0][0];
    const ids = generated.flatMap(m => [m.fencerA?.id, m.fencerB?.id]);
    expect(ids).not.toContain('f6');
    expect(ids).not.toContain('f7');
    expect(ids).not.toContain('f8');
  });

  describe('affectation automatique des arbitres d\u2019un tour (docs/adr/0084 §9)', () => {
    const out = {
      dryRun: false,
      assignments: [],
      matchAssignments: [
        { matchId: 'c1-8-0', round: 8, referee: 'A B', refereeId: 'r1', role: 'P' },
      ],
      unassignedMatches: [],
      unassigned: [],
      warnings: [],
      revision: 3,
    };
    const open = async (call = vi.fn().mockResolvedValue(out)) => {
      const spy = vi.fn();
      render(
        <Host
          ranking={rankingOf(8)}
          onMatchesSpy={spy}
          competitionId="c1"
          client={{ call, query: vi.fn(async () => []) } as unknown as BpmClient}
        />
      );
      await waitFor(() => expect(spy).toHaveBeenCalled());
      return call;
    };

    it('bouton frère de l\u2019en-tête du tour, jamais dans le bouton replier / déplier', async () => {
      await open();
      const buttons = await screen.findAllByRole('button', { name: 'Affecter les arbitres' });
      // Un bouton par tour : quarts (8), demi-finales (4), finale (2)
      expect(buttons).toHaveLength(3);
      for (const b of buttons) expect(b.closest('button[aria-expanded]')).toBeNull();
    });

    it('clic : assignReferees du tour, puis « Remplacer » coché : replace vrai', async () => {
      const call = await open();
      const buttons = await screen.findAllByRole('button', { name: 'Affecter les arbitres' });
      fireEvent.click(buttons[0]);
      await waitFor(() =>
        expect(call).toHaveBeenCalledWith('assignReferees', {
          competitionId: 'c1',
          scope: 'tableauRound',
          round: 8,
          replace: false,
        })
      );
      fireEvent.click(screen.getByRole('button', { name: /Options/ }));
      fireEvent.click(screen.getByLabelText('Remplacer'));
      fireEvent.click(screen.getAllByRole('button', { name: 'Affecter les arbitres' })[0]);
      await waitFor(() =>
        expect(call).toHaveBeenLastCalledWith('assignReferees', {
          competitionId: 'c1',
          scope: 'tableauRound',
          round: 8,
          replace: true,
        })
      );
    });

    it('pistes : case sous chaque tour, cocher attribue les pistes (#2928)', async () => {
      const spy = vi.fn();
      render(<Host ranking={rankingOf(8)} onMatchesSpy={spy} arenaCount={2} />);
      const boxes = await screen.findAllByRole('checkbox', { name: 'Assignation auto des pistes' });
      expect(boxes).toHaveLength(3);
      fireEvent.click(boxes[0]);
      const last: TableauMatch[] = spy.mock.calls[spy.mock.calls.length - 1][0];
      expect(last.some(m => m.arena != null)).toBe(true);
    });

    it('case des pistes mémorisée par épreuve ; au retour, pistes manuelles gardées (#2928)', async () => {
      const name = 'Assignation auto des pistes';
      const first = render(<Host ranking={rankingOf(8)} competitionId="c-strips" arenaCount={2} />);
      fireEvent.click((await screen.findAllByRole('checkbox', { name }))[0]);
      first.unmount();

      const playable = (id: string, arena: number | null, position: number) =>
        ({
          id,
          round: 4,
          position,
          fencerA: fencer(position * 2 + 1),
          fencerB: fencer(position * 2 + 2),
          scoreA: null,
          scoreB: null,
          winner: null,
          isBye: false,
          arena,
        }) as unknown as TableauMatch;
      const spy = vi.fn();
      render(
        <Host
          ranking={rankingOf(4)}
          competitionId="c-strips"
          arenaCount={2}
          initial={[playable('4-0', 2, 0), playable('4-1', null, 1)]}
          onMatchesSpy={spy}
        />
      );
      for (const box of await screen.findAllByRole('checkbox', { name })) expect(box).toBeChecked();
      const last: TableauMatch[] = spy.mock.calls[spy.mock.calls.length - 1][0];
      expect(last.find(m => m.id === '4-0')?.arena).toBe(2);
      expect(last.find(m => m.id === '4-1')?.arena).not.toBeNull();
      localStorage.clear();
    });

    it('manques rendus par le moteur : affichés traduits', async () => {
      const call = await open(
        vi.fn().mockResolvedValue({
          ...out,
          matchAssignments: [],
          unassignedMatches: [
            {
              matchId: 'c1-4-0',
              role: 'V',
              conflicts: [{ referee: 'Jean A', refereeId: 'r2', reasons: ['club'] }],
            },
          ],
        })
      );
      fireEvent.click((await screen.findAllByRole('button', { name: 'Affecter les arbitres' }))[1]);
      await waitFor(() => expect(call).toHaveBeenCalled());
      expect(await screen.findByText(/Postes sans arbitre disponible : 1/)).toBeInTheDocument();
      expect(screen.getByText(/Vidéo \(V\) : Jean A \(club\)/)).toBeInTheDocument();
    });

    it('sans identifiant d\u2019épreuve ou en lecture seule : pas de bouton', async () => {
      render(<Host ranking={rankingOf(8)} />);
      await screen.findAllByText(/Nom1/);
      expect(screen.queryByRole('button', { name: 'Affecter les arbitres' })).toBeNull();
    });
  });

  it('petite finale à droite de la finale, même hauteur, avec ses affectations (#2931)', async () => {
    const call = vi.fn().mockResolvedValue({
      assignments: [],
      matchAssignments: [],
      unassignedMatches: [],
      unassigned: [],
    });
    const { container } = render(
      <Host
        ranking={rankingOf(8)}
        thirdPlaceMatch
        competitionId="c1"
        client={{ call, query: call, subscribe: () => () => {} } as unknown as BpmClient}
        arenaCount={2}
      />
    );
    const header = await screen.findByText('Petite finale');
    const third = header.closest('button')!.parentElement!;
    const final = third.previousElementSibling as HTMLElement;
    expect(final).toHaveTextContent('Finale');
    expect(third.nextElementSibling).toBeNull();
    const cardTop = (col: HTMLElement) =>
      (col.lastElementChild!.firstElementChild!.firstElementChild as HTMLElement).style.top;
    expect(cardTop(third)).toBe(cardTop(final));
    expect(third.querySelector('.tableau-round-strips')).toBeInTheDocument();
    fireEvent.click(within(third).getByText('Affecter les arbitres'));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('assignReferees', {
        competitionId: 'c1',
        scope: 'tableauRound',
        round: 3,
        replace: false,
      })
    );
  });

  it('ajoute une petite finale (round 3) avec thirdPlaceMatch', async () => {
    const spy = vi.fn();
    render(<Host ranking={rankingOf(8)} onMatchesSpy={spy} thirdPlaceMatch />);
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(spy.mock.calls[0][0].some((m: TableauMatch) => m.round === 3)).toBe(true);
  });

  it('en lecture seule, ne génère ni ne modifie le tableau', async () => {
    const spy = vi.fn();
    render(<Host ranking={rankingOf(8)} onMatchesSpy={spy} readOnly />);
    await new Promise(r => setTimeout(r, 20));
    expect(spy).not.toHaveBeenCalled();
  });

  it('affiche les noms des tireurs et ouvre la saisie de score au clic sur un match', async () => {
    render(<Host ranking={rankingOf(4)} />);
    const card = (await screen.findAllByText(/Nom1 P\./))[0].closest('.match-card') as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain('Nom4 P.');
    fireEvent.click(card);
    expect(await screen.findAllByRole('spinbutton')).toHaveLength(2);
  });

  describe('vue pyramidale (#2480)', () => {
    const openPyramid = async (count: number) => {
      render(<Host ranking={rankingOf(count)} />);
      await screen.findAllByText(/Nom1 P\./);
      fireEvent.click(screen.getByRole('button', { name: /Pyramide/ }));
      await screen.findByRole('button', { name: /Vue horizontale/ });
    };

    it('disposition horizontale : un clic sur un match à deux tireurs ouvre la saisie', async () => {
      await openPyramid(4);
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
      fireEvent.click(screen.getByText(/Nom1 P\./));
      expect(await screen.findAllByRole('spinbutton')).toHaveLength(2);
    });

    it('disposition pyramide : un clic sur un match à deux tireurs ouvre la saisie', async () => {
      await openPyramid(4);
      fireEvent.click(screen.getAllByRole('button', { name: /Vue pyramidale/ }).pop()!);
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
      fireEvent.click(screen.getByText(/Nom1 P\./));
      expect(await screen.findAllByRole('spinbutton')).toHaveLength(2);
    });

    it('un exempt n’ouvre pas la saisie', async () => {
      await openPyramid(3);
      fireEvent.click(screen.getByText('EXEMPT'));
      await new Promise(r => setTimeout(r, 20));
      expect(screen.queryAllByRole('spinbutton')).toHaveLength(0);
    });

    it('le score validé apparaît dans la vue pyramidale', async () => {
      const spy = vi.fn();
      render(<Host ranking={rankingOf(4)} onMatchesSpy={spy} />);
      await screen.findAllByText(/Nom1 P\./);
      fireEvent.click(screen.getByRole('button', { name: /Pyramide/ }));
      await screen.findByRole('button', { name: /Vue horizontale/ });
      fireEvent.click(screen.getByText(/Nom1 P\./));
      const [inputB, inputA] = await screen.findAllByRole('spinbutton');
      fireEvent.change(inputA, { target: { value: '15' } });
      fireEvent.change(inputB, { target: { value: '9' } });
      const submit = screen
        .getAllByRole('button')
        .find(b => /valider|enregistrer/i.test(b.textContent || ''))!;
      fireEvent.click(submit);
      await waitFor(() => expect(screen.queryAllByRole('spinbutton')).toHaveLength(0));
      const last: TableauMatch[] = spy.mock.calls[spy.mock.calls.length - 1][0];
      const played = last.find(m => m.round === 4 && m.winner)!;
      expect(played.scoreA).toBe(15);
      expect(played.scoreB).toBe(9);
      expect(screen.getAllByText('15').length).toBeGreaterThan(0);
    });
  });

  it('saisir un score fait avancer le vainqueur au tour suivant', async () => {
    const spy = vi.fn();
    render(<Host ranking={rankingOf(4)} onMatchesSpy={spy} />);
    const card = (await screen.findAllByText(/Nom1 P\./))[0].closest('.match-card') as HTMLElement;
    fireEvent.click(card);
    // Saisie à l'image de la piste : second appelé (B) à gauche (#1826)
    const [inputB, inputA] = await screen.findAllByRole('spinbutton');
    // Nom1 est le fencerA ou fencerB selon le placement : on gagne avec 15 côté A puis on vérifie le vainqueur
    fireEvent.change(inputA, { target: { value: '15' } });
    fireEvent.change(inputB, { target: { value: '9' } });
    const submit = screen
      .getAllByRole('button')
      .find(b => /valider|enregistrer/i.test(b.textContent || ''));
    expect(submit).toBeTruthy();
    const before = spy.mock.calls.length;
    fireEvent.click(submit!);
    await waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(before));
    const last: TableauMatch[] = spy.mock.calls[spy.mock.calls.length - 1][0];
    const played = last.find(m => m.round === 4 && m.winner);
    expect(played).toBeTruthy();
    expect(played!.scoreA).toBe(15);
    expect(played!.scoreB).toBe(9);
    const final = last.find(m => m.round === 2)!;
    expect([final.fencerA?.id, final.fencerB?.id]).toContain(played!.winner!.id);
  });

  it('playAllPositions : notifie les brackets de consolation sans erreur', async () => {
    const brackets = vi.fn();
    render(<Host ranking={rankingOf(8)} playAllPositions onBracketsSpy={brackets} />);
    await waitFor(() => expect(brackets).toHaveBeenCalled());
  });

  it('tableau à tirer par le moteur, sans poule : taille prévue et « Classement d’entrée »', async () => {
    const onGenerateTableau = vi.fn();
    render(
      <ToastProvider>
        <ConfirmProvider>
          <TableauView
            ranking={rankingOf(10)}
            matches={[]}
            onMatchesChange={vi.fn()}
            maxScore={15}
            engineDraw
            byEntryRank
            onGenerateTableau={onGenerateTableau}
          />
        </ConfirmProvider>
      </ToastProvider>
    );
    expect(await screen.findByRole('heading', { name: /Tableau de 16/ })).toHaveTextContent(
      '10 qualifiés'
    );
    expect(screen.queryByText(/Tableau de 0/)).toBeNull();
    expect(screen.getByRole('heading', { name: /Classement d'entrée/ })).toBeInTheDocument();
    expect(screen.queryByText('Classement après poules')).toBeNull();
    // Rien n'est tiré à l'ouverture : le DT choisit le tirage d'abord (ADR-0045 amendée)
    expect(onGenerateTableau).not.toHaveBeenCalled();
  });

  it('après des poules : titre « Classement après poules » inchangé', async () => {
    render(<Host ranking={rankingOf(6)} />);
    expect(
      await screen.findByRole('heading', { name: /Classement après poules/ })
    ).toBeInTheDocument();
  });

  // Consolante (docs/adr/0078) : section à part, relue dans l'état, jamais créée par l'écran
  describe('consolante', () => {
    const plateMatch = (position: number): TableauMatch => ({
      id: `plate-2-${position}`,
      round: 2,
      position,
      fencerA: fencer(10 + position * 2),
      fencerB: fencer(11 + position * 2),
      scoreA: null,
      scoreB: null,
      winner: null,
      isBye: false,
    });
    const plate: PlateTableau = {
      id: 'plate',
      size: 2,
      isComplete: false,
      entrants: ['f10', 'f11'],
      matches: [plateMatch(0)],
    };
    const renderWith = (withPlate: PlateTableau | null) =>
      render(
        <ToastProvider>
          <ConfirmProvider>
            <TableauView
              ranking={rankingOf(8)}
              matches={[]}
              onMatchesChange={vi.fn()}
              maxScore={15}
              plate={withPlate}
            />
          </ConfirmProvider>
        </ToastProvider>
      );

    it('avec plate : la section « plate-section » est rendue avec ses matchs', async () => {
      renderWith(plate);
      const section = await screen.findByTestId('plate-section');
      expect(section).toHaveTextContent('Consolante');
      expect(section.querySelector('[data-match-id="plate-2-0"]')).not.toBeNull();
    });

    it('sans plate : pas de section', async () => {
      renderWith(null);
      await screen.findByRole('heading', { name: /Classement après poules/ });
      expect(screen.queryByTestId('plate-section')).toBeNull();
    });

    it('onComplete attend la fin de la consolante (plateSettled)', async () => {
      const onComplete = vi.fn();
      const final = (winner: Fencer | null): TableauMatch[] => [
        {
          id: 't-2-0',
          round: 2,
          position: 0,
          fencerA: fencer(1),
          fencerB: fencer(2),
          scoreA: winner ? 15 : null,
          scoreB: winner ? 10 : null,
          winner,
          isBye: false,
        },
      ];
      const view = (matches: TableauMatch[], withPlate: PlateTableau) => (
        <ToastProvider>
          <ConfirmProvider>
            <TableauView
              ranking={rankingOf(2)}
              matches={matches}
              onMatchesChange={vi.fn()}
              onComplete={onComplete}
              maxScore={15}
              plate={withPlate}
            />
          </ConfirmProvider>
        </ToastProvider>
      );
      const { rerender } = render(view(final(null), plate));
      // Finale du tableau jouée, consolante en cours : pas de classement final
      rerender(view(final(fencer(1)), plate));
      await screen.findByTestId('plate-section');
      expect(onComplete).not.toHaveBeenCalled();
      // Consolante terminée : le classement final part
      const done: PlateTableau = {
        ...plate,
        isComplete: true,
        matches: [{ ...plateMatch(0), scoreA: 15, scoreB: 3, winner: fencer(10) }],
      };
      rerender(view(final(fencer(1)), done));
      await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    });

    it('piste d’un match de la consolante : écrite par le moteur (onPlateAssign)', async () => {
      const onPlateAssign = vi.fn();
      render(
        <ToastProvider>
          <ConfirmProvider>
            <TableauView
              ranking={rankingOf(8)}
              matches={[]}
              onMatchesChange={vi.fn()}
              maxScore={15}
              arenaCount={4}
              plate={plate}
              onPlateAssign={onPlateAssign}
            />
          </ConfirmProvider>
        </ToastProvider>
      );
      const section = await screen.findByTestId('plate-section');
      fireEvent.click(section.querySelector('[data-tour="match-arena"]')!);
      fireEvent.click(await screen.findByRole('button', { name: /2$/ }));
      expect(onPlateAssign).toHaveBeenCalledWith({ matchId: 'plate-2-0', strip: 2 });
    });

    it('plate sans match : pas de section', async () => {
      renderWith({ ...plate, matches: [] });
      await screen.findByRole('heading', { name: /Classement après poules/ });
      expect(screen.queryByTestId('plate-section')).toBeNull();
    });
  });

  // Arbitres d'un match d'un tableau de classement (docs/adr/0084 §5, §9)
  describe('arbitres d’un match de classement', () => {
    const bout = (position: number): TableauMatch => ({
      id: `cons-2-${position}`,
      round: 2,
      position,
      fencerA: fencer(5),
      fencerB: fencer(6),
      scoreA: null,
      scoreB: null,
      winner: null,
      isBye: false,
    });
    const bracket: ConsolationBracket = {
      id: 'cons',
      name: 'Places 5 à 6',
      firstPlace: 5,
      matches: [bout(0)],
      size: 2,
      isComplete: false,
      sourceRound: 4,
      parentBracketId: 'main',
    };
    const refereesList = [
      { id: 'r1', firstName: 'Anne', lastName: 'Durand', club: 'C', status: 'available' },
      { id: 'r2', firstName: 'Paul', lastName: 'Martin', club: 'C', status: 'available' },
    ];
    const setup = (withBracketAssign: boolean, withRoles: boolean) => {
      const onBracketAssign = vi.fn();
      const onBracketsChange = vi.fn();
      const withRef = {
        ...bracket,
        matches: [
          {
            ...bout(0),
            referee: { id: 'r1', firstName: 'Anne', lastName: 'Durand' },
            // Liste de compatibilité : la position n'en fait pas un assistant
            referees: [
              { id: 'r1', firstName: 'Anne', lastName: 'Durand' },
              { id: 'r2', firstName: 'Paul', lastName: 'Martin' },
            ],
            ...(withRoles
              ? {
                  refereeRoles: [
                    {
                      referee: { id: 'r1', firstName: 'Anne', lastName: 'Durand' },
                      role: 'P',
                      strip: 0,
                    },
                    {
                      referee: { id: 'r2', firstName: 'Paul', lastName: 'Martin' },
                      role: 'V',
                      strip: 0,
                    },
                  ],
                }
              : {}),
          } as TableauMatch,
        ],
      };
      const client = {
        call: vi.fn(),
        query: vi.fn(async () => refereesList),
      } as unknown as BpmClient;
      render(
        <BpmClientProvider client={client}>
          <ToastProvider>
            <ConfirmProvider>
              <TableauView
                competitionId="c1"
                ranking={rankingOf(8)}
                matches={[]}
                onMatchesChange={vi.fn()}
                maxScore={15}
                playAllPositions
                consolationBrackets={[withRef]}
                onConsolationBracketsChange={onBracketsChange}
                onBracketAssign={withBracketAssign ? onBracketAssign : undefined}
              />
            </ConfirmProvider>
          </ToastProvider>
        </BpmClientProvider>
      );
      return { onBracketAssign, onBracketsChange };
    };
    const openModal = async () => {
      const btn = await waitFor(() => {
        const b = document.querySelector('[data-match-id="cons-2-0"] [data-tour="match-referee"]');
        expect(b).not.toBeNull();
        return b as HTMLElement;
      });
      fireEvent.click(btn);
      await screen.findByRole('button', { name: /Durand Anne/ });
    };

    it('la liste complète avec ses rôles passe par le moteur, non par l’état de session', async () => {
      const { onBracketAssign, onBracketsChange } = setup(true, true);
      await openModal();
      // Rôles lus du moteur : P (Anne) et V (Paul) ; on garde les deux et on valide
      expect(screen.getByLabelText('Rôle de Martin Paul')).toHaveValue('V');
      // (la vue notifie d'elle-même ses tableaux de classement à l'ouverture)
      const before = onBracketsChange.mock.calls.length;
      fireEvent.click(screen.getByRole('button', { name: /Valider \(2\)/ }));
      expect(onBracketAssign).toHaveBeenCalledWith({
        matchId: 'cons-2-0',
        referees: [
          { refereeId: 'r1', role: 'P' },
          { refereeId: 'r2', role: 'V' },
        ],
      });
      expect(onBracketsChange).toHaveBeenCalledTimes(before);
    });

    it('sans refereeRoles : seul le principal connu est P, aucun rôle déduit de la position', async () => {
      setup(true, false);
      await openModal();
      expect(screen.getByLabelText('Rôle de Durand Anne')).toHaveValue('P');
      expect(screen.queryByLabelText('Rôle de Martin Paul')).toBeNull();
    });
  });
});
