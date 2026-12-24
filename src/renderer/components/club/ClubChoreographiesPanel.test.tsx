// @vitest-environment jsdom
/** Bibliothèque et éditeur de chorégraphies (#2164, docs/adr/0027) */
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyChoreography } from '../../../shared/domain/choreography';
import { ClubChoreographiesPanel } from './ClubChoreographiesPanel';

const record = {
  id: 'h1',
  clubId: 'c1',
  title: 'Duel',
  discipline: 'laserChoreography' as const,
  weapon: 'L' as const,
  revision: 3,
  createdAt: '',
  updatedAt: '',
  document: emptyChoreography('Duel'),
};
const api = {
  listChoreographies: vi.fn(async () => [record]),
  getChoreography: vi.fn(async () => record),
  updateChoreography: vi.fn(async () => ({ ...record, revision: 4 })),
};

vi.mock('../../api/clubApi', () => ({ useClubApi: () => api }));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../ConfirmDialog', () => ({ useConfirm: () => ({ confirm: vi.fn() }) }));

afterEach(cleanup);

describe('chorégraphies', () => {
  it('ouvre, saisit combattants et action, enregistre avec la révision lue', async () => {
    render(<ClubChoreographiesPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('actions.edit'));
    fireEvent.click(await screen.findByText('choreo.add_fighter'));
    fireEvent.click(screen.getByText('choreo.type_phrase'));
    fireEvent.click(screen.getByText('choreo.add_action'));
    fireEvent.change(screen.getByLabelText('1 · choreo.fighter 1 · choreo.rightHand'), {
      target: { value: 'Estoc' },
    });
    fireEvent.click(screen.getByText('actions.save'));
    await waitFor(() => expect(api.updateChoreography).toHaveBeenCalled());
    const [id, doc, revision] = api.updateChoreography.mock.calls[0] as unknown as [
      string,
      ReturnType<typeof emptyChoreography>,
      number,
    ];
    expect([id, revision]).toEqual(['h1', 3]);
    expect(doc.sequences[0].actions[0].moves[0].rightHand.technique).toBe('Estoc');
  });
});
