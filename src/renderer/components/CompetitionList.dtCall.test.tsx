// @vitest-environment jsdom
/**
 * Badge « Appel DT » des cartes d'accueil (docs/adr/0062 §4, #2533) : lu dans l'état des appels
 * que suit l'écran (listDtCalls / onDtCalls, ADR-0059), partagé avec le panneau des appels ;
 * numéros de piste en texte ; listCompetitionProgress inchangé.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, act, cleanup, fireEvent } from '@testing-library/react';
import CompetitionList from './CompetitionList';
import DTCallNotification from './DTCallNotification';
import { DtCallsProvider } from '../contexts/DtCallsContext';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import type { DtCall } from '../../shared/domain/dtCalls/dtCalls';
import { Category, Competition, Gender, Weapon } from '../../shared/types';

vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
vi.mock('./ConfirmDialog', () => ({ useConfirm: () => ({ confirm: vi.fn(async () => true) }) }));

const comp = (id: string, title: string) =>
  ({
    id,
    title,
    date: '2026-01-01',
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
    gender: Gender.MALE,
    status: 'draft',
    fencers: [],
    color: '#3B5BDB',
  }) as unknown as Competition;

const call = (arenaId: string, arenaNumber: number | null, competitionId = 'c1'): DtCall => ({
  id: `dt-${competitionId}-${arenaId}`,
  competitionId,
  arenaId,
  arenaNumber,
  matchNumber: null,
  reason: null,
  fencerId: null,
  timestamp: 1_700_000_000_000,
});

describe('CompetitionList : badge « Appel DT » (ADR-0062 §4)', () => {
  let listed: DtCall[];
  let handlers: Array<{ name: string; input: unknown; cb: (e: unknown) => void }>;
  let query: ReturnType<typeof vi.fn>;
  let callOp: ReturnType<typeof vi.fn>;

  /** Badges affichés (d'autres zones de l'accueil sont aussi des role="status") */
  const badges = () => [...document.querySelectorAll<HTMLElement>('.comp-card-dt-call')];

  const emit = (change: string, c: DtCall) =>
    act(() => {
      for (const h of handlers) if (h.name === 'onDtCalls') h.cb({ change, call: c });
    });

  const show = async (withPanel = false) => {
    const client = {
      query,
      call: callOp,
      subscribe: vi.fn((name: string, input: unknown, cb: (e: unknown) => void) => {
        const h = { name, input, cb };
        handlers.push(h);
        return () => {
          handlers = handlers.filter(x => x !== h);
        };
      }),
    } as unknown as BpmClient;
    render(
      <BpmClientProvider client={client}>
        <DtCallsProvider competitionIds={['c1', 'c2']}>
          {withPanel && <DTCallNotification />}
          <CompetitionList
            competitions={[comp('c1', 'Alpha'), comp('c2', 'Bravo')]}
            isLoading={false}
            onSelect={() => {}}
            onDelete={() => {}}
            onNewCompetition={() => {}}
          />
        </DtCallsProvider>
      </BpmClientProvider>
    );
    await act(async () => {});
  };

  beforeEach(() => {
    listed = [];
    handlers = [];
    query = vi.fn(async (name: string, input: { competitionId?: string }) => {
      if (name === 'listDtCalls')
        return listed.filter(c => c.competitionId === input.competitionId);
      return [];
    });
    callOp = vi.fn(async () => undefined);
    vi.stubGlobal(
      'AudioContext',
      class {
        currentTime = 0;
        destination = {};
        createOscillator() {
          return {
            connect: () => undefined,
            frequency: { setValueAtTime: () => undefined },
            start: () => undefined,
            stop: () => undefined,
          };
        }
        createGain() {
          return {
            connect: () => undefined,
            gain: {
              setValueAtTime: () => undefined,
              exponentialRampToValueAtTime: () => undefined,
            },
          };
        }
      }
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('pistes en texte, croissantes, sur la seule carte de l’épreuve appelante ; annoncé', async () => {
    listed = [call('a5', 5), call('a2', 2)];
    await show();
    const shown = badges();
    expect(shown).toHaveLength(1);
    expect(shown[0]).toHaveAttribute('role', 'status');
    expect(shown[0]).toHaveTextContent('Appel DT — Pistes 2, 5');
    expect(shown[0].closest('.comp-card-inner')).toHaveTextContent('Alpha');
    // Avancement inchangé : une requête, sans appel du DT
    expect(query.mock.calls.filter(([n]) => n === 'listCompetitionProgress')).toEqual([
      ['listCompetitionProgress', {}],
    ]);
  });

  it('une piste : son numéro ; piste inconnue : « Appel DT » seul', async () => {
    listed = [call('a3', 3), call('ax', null, 'c2')];
    await show();
    expect(screen.getByText('Appel DT — Piste 3')).toBeInTheDocument();
    expect(screen.getByText('Appel DT')).toBeInTheDocument();
  });

  it('en direct : levé, puis acquitté ailleurs (onDtCalls)', async () => {
    await show();
    expect(badges()).toHaveLength(0);
    emit('raised', call('a4', 4));
    expect(badges()[0]).toHaveTextContent('Appel DT — Piste 4');
    emit('acknowledged', call('a4', 4));
    expect(badges()).toHaveLength(0);
  });

  it('état partagé avec le panneau : une lecture par épreuve, acquitter retire le badge', async () => {
    listed = [call('a1', 1)];
    await show(true);
    expect(query.mock.calls.filter(([n]) => n === 'listDtCalls')).toHaveLength(2);
    expect(badges()[0]).toHaveTextContent('Appel DT — Piste 1');
    await act(async () => {
      fireEvent.click(screen.getByText('DT en route — Résolu'));
    });
    expect(callOp).toHaveBeenCalledWith('acknowledgeDtCall', {
      competitionId: 'c1',
      arenaId: 'a1',
    });
    expect(badges()).toHaveLength(0);
  });

  it('sans fournisseur des appels : aucun badge', async () => {
    const client = {
      query: vi.fn(async () => []),
      call: vi.fn(),
      subscribe: vi.fn(() => () => {}),
    } as unknown as BpmClient;
    render(
      <BpmClientProvider client={client}>
        <CompetitionList
          competitions={[comp('c1', 'Alpha')]}
          isLoading={false}
          onSelect={() => {}}
          onDelete={() => {}}
          onNewCompetition={() => {}}
        />
      </BpmClientProvider>
    );
    await act(async () => {});
    expect(badges()).toHaveLength(0);
  });
});
