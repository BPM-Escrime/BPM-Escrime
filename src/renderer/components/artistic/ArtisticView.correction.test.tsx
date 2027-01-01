// @vitest-environment jsdom
/**
 * Correction de bout en bout depuis Résultats (docs/adr/0127 § 13), écran et moteur réels sur une
 * base SQLite : réouverture, bulletin corrigé, clôture du bulletin, nouvelle validation.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../../../main/engine/api/engine';
import type { CommandContext } from '../../../main/engine/commands/context';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';
import ArtisticView from './ArtisticView';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));
const toast = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock('../Toast', () => ({ useToast: () => toast }));
vi.mock('../../hooks/useTranslation', () => {
  const value = { t: (k: string) => k, language: 'fr' };
  return { useTranslation: () => value };
});
vi.mock('./ArtisticRemote', () => ({ default: () => null }));

const d = hasNodeSqlite ? describe : describe.skip;

d('ArtisticView : correction depuis Résultats (moteur réel)', () => {
  let db: DatabaseManager;
  let ctx: CommandContext;
  const listeners = new Set<(event: unknown) => void>();

  beforeEach(async () => {
    db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    ctx = { db };
  });
  afterEach(() => db.close());

  const call = (op: string, input: Record<string, unknown>) =>
    invoke(ctx, op as never, input as never) as Promise<any>;

  it('réouverture, bulletin corrigé, nouvelle clôture puis validation', async () => {
    const competitionId = db.createCompetition({
      title: 'Chorégraphie',
      date: new Date('2026-12-17'),
      location: 'Gymnase',
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await call('setArtisticProfile', { competitionId, profileId: 'laser-asl-ffe-2026-2027' });
    const { performanceId } = await call('registerArtisticPerformance', {
      competitionId,
      title: 'Solo',
      fencerIds: [],
    });
    await call('composeArtisticJury', { competitionId, judgeIds: ['J1'] });
    const target = { competitionId, performanceId, program: 'single', judgeId: 'J1' };
    await call('submitArtisticBallot', {
      ...target,
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 8 }],
      criteria: { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 },
    });
    await call('closeArtisticBallot', target);
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated']) {
      await call('changeArtisticPerformanceStatus', { competitionId, performanceId, status });
    }

    const client = {
      query: (op: string, input: Record<string, unknown>) => call(op, input),
      call: async (op: string, input: Record<string, unknown>) => {
        const out = await call(op, input);
        listeners.forEach(emit => emit({ type: 'journal:appended', competitionId }));
        return out;
      },
      subscribe: (_op: string, _input: unknown, emit: (event: unknown) => void) => {
        listeners.add(emit);
        return () => listeners.delete(emit);
      },
    } as unknown as BpmClient;
    const perf = async () =>
      (await call('getArtisticState', { competitionId })).performances[0] as any;
    const click = async (element: HTMLElement) => {
      await act(async () => {
        fireEvent.click(element);
      });
    };

    render(
      <BpmClientProvider client={client}>
        <ArtisticView competition={{ id: competitionId, title: 'Chorégraphie' } as never} />
      </BpmClientProvider>
    );
    const tab = await screen.findByText('artistic.tab_results', { selector: '.phase-step-label' });
    await click(tab);
    await click(screen.getByRole('button', { name: 'artistic.correct Solo' }));

    // Prestation déjà choisie : réouverture
    await click(await screen.findByText('artistic.reopen'));
    await vi.waitFor(async () => expect((await perf()).status).toBe('deliberating'));

    // Bulletin corrigé : juge choisi, une note de critère changée
    const ballot = within(screen.getByRole('region', { name: 'artistic.ballot' }));
    fireEvent.change(ballot.getByLabelText('artistic.judge'), { target: { value: 'J1' } });
    const story = await ballot.findByRole('textbox', { name: /artistic\.criterion_story/ });
    await vi.waitFor(() => expect(story).toHaveValue('8'));
    fireEvent.change(story, { target: { value: '6' } });
    await act(async () => {
      fireEvent.blur(story);
    });
    await vi.waitFor(async () =>
      expect((await perf()).ballots[0]).toMatchObject({ ballotVersion: 2, closed: false })
    );

    // Nouvelle clôture du bulletin
    await click(await ballot.findByText('artistic.close_ballot'));
    await click(ballot.getByText('artistic.confirm'));
    await vi.waitFor(async () =>
      expect((await perf()).ballots[0]).toMatchObject({ ballotVersion: 2, closed: true })
    );

    // Nouvelle validation, sans avoir re-sélectionné la prestation
    await click(await screen.findByRole('button', { name: 'artistic.status_validated' }));
    await vi.waitFor(async () => expect((await perf()).status).toBe('validated'));
    expect(toast.showToast).not.toHaveBeenCalled();
  });
});
