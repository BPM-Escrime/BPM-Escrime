// @vitest-environment jsdom
/**
 * Tests de composant - pointage par carte de membre (#2383, docs/adr/0051)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

let decode: (text: string) => void = () => undefined;
vi.mock('../club/QrScanner', () => ({
  QrScanner: ({ onDecode }: { onDecode: (t: string) => void }) => {
    decode = onDecode;
    return null;
  },
}));
import { CardCheckInModal } from './CardCheckInModal';
import { BpmClientProvider } from '../../api/BpmClientContext';
import { ApiError, type BpmClient } from '../../../shared/api/client';

function setup(call: ReturnType<typeof vi.fn>, query = vi.fn()) {
  const onCheckedIn = vi.fn();
  render(
    <BpmClientProvider client={{ call, query, subscribe: vi.fn() } as unknown as BpmClient}>
      <CardCheckInModal competitionId="c1" onClose={vi.fn()} onCheckedIn={onCheckedIn} />
    </BpmClientProvider>
  );
  return { onCheckedIn };
}

describe('CardCheckInModal', () => {
  it('carte lue → checkInByMemberCard, liste rechargée', async () => {
    const call = vi.fn().mockResolvedValue({
      fencerId: 'f1',
      ref: 3,
      lastName: 'DUPONT',
      firstName: 'Léa',
      alreadyPresent: false,
    });
    const { onCheckedIn } = setup(call);
    await act(async () => decode('BPC1:M:A1B2C3D4E5'));
    expect(call).toHaveBeenCalledWith('checkInByMemberCard', {
      competitionId: 'c1',
      card: 'BPC1:M:A1B2C3D4E5',
    });
    expect(onCheckedIn).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('#3 DUPONT Léa pointé présent');
  });

  it('refus → repli par nom ; rien pointé avant confirmation', async () => {
    const call = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('member_license_missing', 'sans licence'))
      .mockResolvedValue({ updated: 1, skipped: 0 });
    const query = vi
      .fn()
      .mockResolvedValue([{ id: 'f1', ref: 3, lastName: 'DUPONT', firstName: 'Léa' }]);
    const { onCheckedIn } = setup(call, query);
    await act(async () => decode('BPC1:M:A1B2C3D4E5'));
    expect(screen.getByRole('status')).toHaveTextContent('Licence absente de la fiche du membre');
    fireEvent.change(screen.getByPlaceholderText('Nom'), {
      target: { value: 'dupont' },
    });
    fireEvent.click(screen.getByText('Chercher'));
    await waitFor(() => expect(screen.getByTestId('card-checkin-candidates')).toBeInTheDocument());
    expect(query).toHaveBeenCalledWith('listCheckInCandidates', {
      competitionId: 'c1',
      lastName: 'dupont',
      firstName: undefined,
    });
    expect(call).toHaveBeenCalledTimes(1);
    expect(onCheckedIn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Pointer'));
    await waitFor(() =>
      expect(call).toHaveBeenLastCalledWith('checkIn', {
        competitionId: 'c1',
        fencers: ['f1'],
        present: true,
      })
    );
    expect(onCheckedIn).toHaveBeenCalled();
  });

  it.each(['member_card_unknown', 'fencer_not_found', 'license_ambiguous'])(
    '%s ouvre le repli par nom',
    async code => {
      setup(vi.fn().mockRejectedValue(new ApiError(code as never, 'x')));
      await act(async () => decode('BPC1:M:A1B2C3D4E5'));
      expect(screen.getByPlaceholderText('Nom')).toBeInTheDocument();
    }
  );

  it('fencer_status_locked : message, pas de repli', async () => {
    setup(vi.fn().mockRejectedValue(new ApiError('fencer_status_locked', 'x')));
    await act(async () => decode('BPC1:M:A1B2C3D4E5'));
    expect(screen.getByRole('status')).toHaveTextContent('Tireur retiré, exclu ou forfait');
    expect(screen.queryByPlaceholderText('Nom')).not.toBeInTheDocument();
  });

  it('plusieurs résultats : liste à choisir ; zéro : message', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([
        { id: 'f1', ref: 1, lastName: 'DUPONT', firstName: 'Léa' },
        { id: 'f2', ref: 2, lastName: 'DUPONT', firstName: 'Paul' },
      ])
      .mockResolvedValueOnce([]);
    const call = vi.fn();
    setup(call, query);
    fireEvent.click(screen.getByText('Chercher par nom'));
    fireEvent.change(screen.getByPlaceholderText('Nom'), { target: { value: 'dupont' } });
    fireEvent.click(screen.getByText('Chercher'));
    await waitFor(() => expect(screen.getAllByText('Pointer')).toHaveLength(2));
    expect(screen.getByText('Plusieurs tireurs correspondent : choisissez.')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Chercher'));
    await waitFor(() =>
      expect(screen.getByText("Aucun tireur de l'épreuve à ce nom")).toBeInTheDocument()
    );
    expect(call).not.toHaveBeenCalled();
  });
});
