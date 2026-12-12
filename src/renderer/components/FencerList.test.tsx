// @vitest-environment jsdom
/**
 * Tests de composant - FencerList
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('./fencerList/CardCheckInModal', () => ({
  default: ({ onCheckedIn }: { onCheckedIn: () => void }) => (
    <button onClick={onCheckedIn}>scan-done</button>
  ),
}));
vi.mock('./ConfirmDialog', () => ({ useConfirm: () => ({ confirm: vi.fn(async () => true) }) }));
const pdf = vi.hoisted(() => ({ printAppelHTML: vi.fn(async () => undefined) }));
vi.mock('../../shared/utils/pdfExport', () => pdf);

import FencerList from './FencerList';
import { ToastProvider } from './Toast';
import { Fencer, Gender, FencerStatus } from '../../shared/types';

const fencer = (id: string, last: string): Fencer => ({
  id,
  ref: Number(id),
  lastName: last,
  firstName: 'Prenom',
  gender: Gender.MALE,
  nationality: 'FRA',
  status: FencerStatus.NOT_CHECKED_IN,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const setup = (over: Partial<Record<string, any>> = {}) => {
  const onAddFencer = vi.fn();
  const onCheckIn = vi.fn();
  render(
    <FencerList
      fencers={[fencer('1', 'Dupont'), fencer('2', 'Martin')]}
      onCheckIn={onCheckIn}
      onAddFencer={onAddFencer}
      {...(over as any)}
    />
  );
  return { onAddFencer, onCheckIn };
};

describe('FencerList', () => {
  it('affiche les tireurs', () => {
    setup();
    expect(screen.getByText('Dupont')).toBeInTheDocument();
    expect(screen.getByText('Martin')).toBeInTheDocument();
  });

  it('filtre via la recherche (debounce)', async () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'actions.search' }));
    fireEvent.change(screen.getByPlaceholderText('fencerList.search_placeholder'), {
      target: { value: 'martin' },
    });
    await waitFor(() => expect(screen.queryByText('Dupont')).not.toBeInTheDocument());
    expect(screen.getByText('Martin')).toBeInTheDocument();
  });

  it('colonne nationalité masquée par défaut, affichable avec drapeau', () => {
    const { unmount } = render(
      <FencerList fencers={[fencer('1', 'Dupont')]} onCheckIn={vi.fn()} onAddFencer={vi.fn()} />
    );
    expect(screen.queryByText('fencerList.col_nationality')).toBeNull();
    unmount();
    render(
      <FencerList
        fencers={[fencer('1', 'Dupont')]}
        onCheckIn={vi.fn()}
        onAddFencer={vi.fn()}
        hiddenColumns={[]}
      />
    );
    expect(screen.getByText(/FRA/)).toBeInTheDocument();
  });

  it('le bouton ajouter déclenche onAddFencer', () => {
    const { onAddFencer } = setup();
    fireEvent.click(screen.getByRole('button', { name: /fencer\.add/ }));
    expect(onAddFencer).toHaveBeenCalled();
  });

  it('abandon : sans modale, toast Annuler qui restaure le statut', async () => {
    const onSetFencerStatus = vi.fn();
    const f = { ...fencer('1', 'Dupont'), status: FencerStatus.CHECKED_IN };
    render(
      <ToastProvider>
        <FencerList
          fencers={[f]}
          onCheckIn={vi.fn()}
          onAddFencer={vi.fn()}
          onSetFencerStatus={onSetFencerStatus}
        />
      </ToastProvider>
    );
    fireEvent.click(screen.getByTitle('fencerList.abandon'));
    expect(onSetFencerStatus).toHaveBeenCalledWith('1', FencerStatus.ABANDONED);
    fireEvent.click(await screen.findByRole('button', { name: 'fencerList.undo' }));
    expect(onSetFencerStatus).toHaveBeenLastCalledWith('1', FencerStatus.CHECKED_IN);
  });

  it('entrée en équipes (docs/adr/0043) : colonne Niveau et marqueur HANDI', () => {
    const team = { ...fencer('1', 'Les Lames'), level: 2, handicap: true } as Fencer;
    const { unmount } = render(
      <FencerList
        fencers={[team]}
        onCheckIn={vi.fn()}
        onAddFencer={vi.fn()}
        teamLevels={['beginner', 'intermediate', 'expert']}
      />
    );
    expect(screen.getByText('fencerList.col_level')).toBeInTheDocument();
    expect(screen.getByText('teamEntry.level_intermediate')).toBeInTheDocument();
    expect(screen.getByText(/teamEntry\.handicap/)).toBeInTheDocument();
    unmount();
    // Entrée individuelle : ni colonne, ni niveau
    render(<FencerList fencers={[team]} onCheckIn={vi.fn()} onAddFencer={vi.fn()} />);
    expect(screen.queryByText('fencerList.col_level')).toBeNull();
    expect(screen.queryByText('teamEntry.level_intermediate')).toBeNull();
  });

  it('« Scanner une carte » (docs/adr/0051) : fenêtre ouverte, liste rechargée après pointage', async () => {
    const onCardCheckedIn = vi.fn();
    setup({ competitionId: 'c1', onCardCheckedIn });
    fireEvent.click(screen.getByTestId('card-checkin'));
    fireEvent.click(await screen.findByText('scan-done'));
    expect(onCardCheckedIn).toHaveBeenCalled();
  });

  it('pas de bouton de scan sans rechargement ni épreuve', () => {
    setup({ competitionId: 'c1' });
    expect(screen.queryByTestId('card-checkin')).not.toBeInTheDocument();
  });

  it("imprime l'appel affiché avec le titre de l'épreuve et le modèle « Appel » (#2718)", async () => {
    setup({ competition: { title: 'Épée Dames M20' } });
    fireEvent.click(screen.getByTestId('print-appel'));
    await waitFor(() => expect(pdf.printAppelHTML).toHaveBeenCalledTimes(1));
    const [list, cols, title, , template] = pdf.printAppelHTML.mock.calls[0] as unknown[];
    expect((list as Fencer[]).map(f => f.lastName)).toEqual(['Dupont', 'Martin']);
    expect(cols).toContain('lastName');
    expect(title).toBe('Épée Dames M20');
    expect((template as { docType: string }).docType).toBe('appel');
  });

  it("feuille d'appel : niveaux par défaut traduits, libellé saisi tel quel (ADR-0043, #2718)", async () => {
    pdf.printAppelHTML.mockClear();
    setup({ teamLevels: ['beginner', 'Confirmé', 'expert'] });
    fireEvent.click(screen.getByTestId('print-appel'));
    await waitFor(() => expect(pdf.printAppelHTML).toHaveBeenCalledTimes(1));
    const levels = (pdf.printAppelHTML.mock.calls[0] as unknown[])[5];
    expect(levels).toEqual(['teamEntry.level_beginner', 'Confirmé', 'teamEntry.level_expert']);
  });
});

describe('FencerList : archives et photos sur un poste client (#2725)', () => {
  it('poste client : exports .bpf et photos inactifs, réservés au poste serveur', async () => {
    const { BpmClientProvider } = await import('../api/BpmClientContext');
    const client = {
      query: vi.fn(async (name: string) =>
        name === 'getClientConnection' ? { status: 'connected' } : null
      ),
      call: vi.fn(),
      subscribe: vi.fn(() => () => undefined),
    };
    render(
      <BpmClientProvider client={client as never}>
        <FencerList
          competitionId="c1"
          fencers={[fencer('1', 'Dupont')]}
          onCheckIn={vi.fn()}
          onAddFencer={vi.fn()}
        />
      </BpmClientProvider>
    );
    fireEvent.click(screen.getByText('fencerList.export_menu'));
    const bpf = screen.getByText('fencerList.export_bpf').closest('button') as HTMLElement;
    const photos = screen.getByText('fencerList.export_photos').closest('button') as HTMLElement;
    await waitFor(() => expect(bpf).toHaveAttribute('aria-disabled', 'true'));
    expect(photos).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(bpf);
    expect(client.query).not.toHaveBeenCalledWith('getFencersArchive', expect.anything());
  });
});
