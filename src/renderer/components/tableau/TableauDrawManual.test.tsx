// @vitest-environment jsdom
/**
 * Tirage du tableau à l'écran, amendement du 2026-11-29 (docs/adr/0045) : choix « tirage par la
 * machine » (graine facultative, transmise) ou « tirage manuel » (paires : un clic pour
 * l'emplacement du haut ; groupes : emplacement de chacun) ; « Rejouer avec cette graine »
 * (confirmation et `replace` si des matchs sont joués) ; tirage manuel affiché sans graine.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, renderHook } from '@testing-library/react';

const showToast = vi.fn();
vi.mock('../Toast', () => ({
  useToast: () => ({ showToast }),
  ToastProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import { ConfirmProvider } from '../ConfirmDialog';
import { TableauDrawStart } from './TableauDrawStart';
import { TableauDrawPanel } from './TableauDrawPanel';
import { drawChoiceRequest } from './TableauDrawChoice';
import { useTableauGenerate } from '../../hooks/usePoolsLaunch';
import { BpmClientProvider } from '../../api/BpmClientContext';
import { PlatformProvider } from '../../platform/PlatformContext';
import { fakePlatform } from '../../../shared/platform/testing';
import type { BpmClient } from '../../../shared/api/client';

const PAIRS = [
  { emplacements: [1, 2], ids: ['a', 'b'] },
  { emplacements: [3, 4], ids: ['c', 'd'] },
];

const renderStart = (blocks = PAIRS) => {
  const call = vi.fn(async (_op: string, _input: unknown) => ({ draw: { blocks } }));
  const onDraw = vi.fn(async (_r: unknown) => undefined);
  render(
    <BpmClientProvider client={{ call } as unknown as BpmClient}>
      <TableauDrawStart
        competitionId="c1"
        thirdPlaceMatch={false}
        nameOf={id => id.toUpperCase()}
        onDraw={onDraw}
      />
    </BpmClientProvider>
  );
  return { call, onDraw };
};

describe('TableauDrawStart : tirage par la machine', () => {
  it('graine vide : le moteur la tire (aucune graine envoyée)', async () => {
    const { onDraw } = renderStart();
    fireEvent.click(screen.getByTestId('tableau-draw-submit'));
    await waitFor(() => expect(onDraw).toHaveBeenCalledWith({}));
  });

  it('graine saisie : transmise en seed', async () => {
    const { onDraw } = renderStart();
    fireEvent.change(screen.getByTestId('tableau-draw-seed-input'), { target: { value: '4242' } });
    fireEvent.click(screen.getByTestId('tableau-draw-submit'));
    await waitFor(() => expect(onDraw).toHaveBeenCalledWith({ seed: 4242 }));
  });

  it('graine invalide : tirage impossible', () => {
    renderStart();
    fireEvent.change(screen.getByTestId('tableau-draw-seed-input'), { target: { value: '-3' } });
    expect(screen.getByTestId('tableau-draw-submit')).toHaveAttribute('aria-disabled', 'true');
    expect(
      drawChoiceRequest({ kind: 'machine', seed: '4294967296', manualOrder: null })
    ).toBeNull();
  });
});

describe('TableauDrawStart : tirage manuel', () => {
  it('par paires : aperçu du moteur, un clic désigne l’emplacement du haut', async () => {
    const { call, onDraw } = renderStart();
    fireEvent.click(screen.getByTestId('tableau-draw-kind-manual'));
    await screen.findByTestId('tableau-draw-block-1');
    expect(call).toHaveBeenCalledWith('generateTableau', {
      competitionId: 'c1',
      thirdPlaceMatch: false,
      dryRun: true,
    });
    expect(screen.getByTestId('tableau-draw-top-a')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('tableau-draw-top-b'));
    expect(screen.getByTestId('tableau-draw-top-b')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('tableau-draw-top-a')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByTestId('tableau-draw-submit'));
    await waitFor(() => expect(onDraw).toHaveBeenCalledWith({ manualOrder: ['b', 'a', 'c', 'd'] }));
  });

  it('groupe : emplacement choisi pour chacun, l’occupant prend sa place', async () => {
    const { onDraw } = renderStart([
      { emplacements: [1], ids: ['a'] },
      { emplacements: [2, 3, 4], ids: ['b', 'c', 'd'] },
    ]);
    fireEvent.click(screen.getByTestId('tableau-draw-kind-manual'));
    fireEvent.change(await screen.findByTestId('tableau-draw-slot-d'), { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('tableau-draw-submit'));
    await waitFor(() => expect(onDraw).toHaveBeenCalledWith({ manualOrder: ['a', 'd', 'c', 'b'] }));
  });
});

describe('useTableauGenerate : graine, saisie manuelle, remplacement', () => {
  const hook = () => {
    const call = vi.fn(async () => ({}));
    const { result } = renderHook(() => useTableauGenerate('c1'), {
      wrapper: ({ children }) => (
        <BpmClientProvider client={{ call } as unknown as BpmClient}>{children}</BpmClientProvider>
      ),
    });
    return { call, run: result.current };
  };
  it('seed, manualOrder et replace transmis au moteur', async () => {
    const { call, run } = hook();
    await run(null, false, undefined, { seed: 7, replace: true });
    expect(call).toHaveBeenLastCalledWith('generateTableau', {
      competitionId: 'c1',
      thirdPlaceMatch: false,
      seed: 7,
      replace: true,
    });
    await run(null, false, 'F', { manualOrder: ['a', 'b'] });
    expect(call).toHaveBeenLastCalledWith('generateTableau', {
      competitionId: 'c1',
      thirdPlaceMatch: false,
      manualOrder: ['a', 'b'],
      group: 'F',
    });
  });
});

describe('TableauDrawPanel : tirage manuel affiché, « Rejouer avec cette graine »', () => {
  const renderPanel = (
    tableauDraw: Record<string, unknown>,
    opts: { played?: boolean; byEntryRank?: boolean } = {}
  ) => {
    const client = {
      query: vi.fn(async () => ({ state: { tableauDraw } })),
    } as unknown as BpmClient;
    const onReplay = vi.fn(async (_seed: number, _replace: boolean) => undefined);
    render(
      <PlatformProvider platform={fakePlatform()}>
        <BpmClientProvider client={client}>
          <ConfirmProvider>
            <TableauDrawPanel
              competitionId="c1"
              competition={{ title: 'Coupe' }}
              group={null}
              size={2}
              entrants={[]}
              emplacements={{}}
              byEntryRank={opts.byEntryRank ?? false}
              refreshKey={1}
              played={opts.played}
              onReplay={onReplay}
            />
          </ConfirmProvider>
        </BpmClientProvider>
      </PlatformProvider>
    );
    return onReplay;
  };

  it('tirage manuel : « tirage manuel » à la place de la graine, pas de bouton Rejouer', async () => {
    renderPanel({ mode: 'pairs', manual: true, at: '', order: ['a', 'b'] });
    expect(await screen.findByTestId('tableau-draw-manual-label')).toHaveTextContent(
      'tableauDraw.manual'
    );
    expect(screen.queryByTestId('tableau-draw-seed')).toBeNull();
    expect(screen.queryByTestId('tableau-draw-replay')).toBeNull();
  });

  it('aucun match joué : rejoue avec la graine, sans confirmation ni replace', async () => {
    const onReplay = renderPanel({ mode: 'pairs', seed: 99, at: '', order: ['a', 'b'] });
    fireEvent.click(await screen.findByTestId('tableau-draw-replay'));
    await waitFor(() => expect(onReplay).toHaveBeenCalledWith(99, false));
  });

  it('matchs joués : confirmation explicite, puis replace', async () => {
    const onReplay = renderPanel(
      { mode: 'random', seed: 5, at: '', order: ['a', 'b'] },
      { played: true }
    );
    fireEvent.click(await screen.findByTestId('tableau-draw-replay'));
    expect(await screen.findByText('tableauDraw.replay_confirm')).toBeInTheDocument();
    expect(onReplay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(onReplay).toHaveBeenCalledWith(5, true));
  });

  it('strict après des poules : la graine ne fait rien, pas de bouton Rejouer', async () => {
    renderPanel({ mode: 'strict', seed: 5, at: '', order: ['a', 'b'] });
    await screen.findByTestId('tableau-draw-seed');
    expect(screen.queryByTestId('tableau-draw-replay')).toBeNull();
  });
});

describe('Tirage du tableau : primitives de BPM (Card, ToggleChip, Button)', () => {
  it('choix : carte titrée, modes en ToggleChip, bouton « Tirer » principal dans l’en-tête', async () => {
    renderStart();
    const choice = screen.getByTestId('tableau-draw-choice');
    const card = choice.querySelector('.card');
    expect(card).not.toBeNull();
    expect(card!.querySelector('.card-header .card-title')).toHaveTextContent(
      'tableauDraw.choice_title'
    );
    const machine = screen.getByTestId('tableau-draw-kind-machine');
    const manual = screen.getByTestId('tableau-draw-kind-manual');
    expect(machine).toHaveClass('toggle-chip', 'is-on');
    expect(manual).toHaveClass('toggle-chip');
    expect(manual).not.toHaveClass('is-on');
    const submit = screen.getByTestId('tableau-draw-submit');
    expect(submit).toHaveClass('btn', 'btn-primary');
    expect(card!.querySelector('.card-header')).toContainElement(submit);
    expect(
      screen.getByTestId('tableau-draw-seed-input').closest('.tableau-draw-seed')
    ).not.toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('tirage manuel : une ligne par paire, qualifiés en ToggleChip, le choisi activé', async () => {
    renderStart();
    fireEvent.click(screen.getByTestId('tableau-draw-kind-manual'));
    const block = await screen.findByTestId('tableau-draw-block-1');
    expect(screen.getByTestId('tableau-draw-kind-manual')).toHaveClass('is-on');
    expect(block).toHaveClass('tableau-draw-block');
    expect(block.querySelector('.tableau-draw-slots')).toHaveTextContent(
      'tableauDraw.emplacements'
    );
    expect(screen.getByTestId('tableau-draw-top-a')).toHaveClass('toggle-chip', 'is-on');
    expect(screen.getByTestId('tableau-draw-top-b')).not.toHaveClass('is-on');
  });

  it('bandeau du tirage : faits puis actions en boutons BPM regroupés à droite', async () => {
    const client = {
      query: vi.fn(async () => ({
        state: { tableauDraw: { mode: 'pairs', seed: 12, at: '', order: ['a', 'b'] } },
      })),
    } as unknown as BpmClient;
    render(
      <PlatformProvider platform={fakePlatform()}>
        <BpmClientProvider client={client}>
          <ConfirmProvider>
            <TableauDrawPanel
              competitionId="c1"
              competition={{ title: 'Coupe' }}
              group={null}
              size={2}
              entrants={[]}
              emplacements={{}}
              byEntryRank
              refreshKey={1}
              onReplay={async () => undefined}
            />
          </ConfirmProvider>
        </BpmClientProvider>
      </PlatformProvider>
    );
    const banner = await screen.findByTestId('tableau-draw');
    expect(banner).toHaveClass('tableau-draw');
    const actions = banner.querySelector('.tableau-draw-actions');
    expect(actions).toContainElement(screen.getByTestId('tableau-draw-print'));
    expect(actions).toContainElement(screen.getByTestId('tableau-draw-replay'));
    expect(screen.getByTestId('tableau-draw-print')).toHaveClass('btn', 'btn-sm');
    expect(banner.querySelectorAll('.tableau-draw-fact')).toHaveLength(2);
  });
});
