// @vitest-environment jsdom
/**
 * Tests de composant - PoolSignaturesModal (#1826)
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
const confirmAnswer = vi.hoisted(() => ({ value: false }));
vi.mock('../ConfirmDialog', () => ({
  useConfirm: () => ({
    confirm: async () => confirmAnswer.value,
    prompt: async () => null,
    choose: async () => null,
  }),
}));
import { PoolSignaturesModal } from './PoolSignaturesModal';
import { Fencer, Gender, FencerStatus } from '../../../shared/types';
import { fakeApiBridge } from '../../testUtils/apiBridge';

const fencer = (id: string, last: string): Fencer => ({
  id,
  ref: Number(id),
  lastName: last,
  firstName: 'Prenom',
  gender: Gender.MALE,
  nationality: 'FRA',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe('PoolSignaturesModal', () => {
  it('liste les tireurs, signature affichée ou « non signé », sans édition', async () => {
    const getPoolSignatures = vi
      .fn()
      .mockResolvedValue([{ fencerId: '1', signatureData: 'data:image/png;base64,AAA' }]);
    // Contrat d'API (#1981) : requête getPoolSignatures
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      api: fakeApiBridge({ getPoolSignatures }),
    };
    render(
      <PoolSignaturesModal
        competitionId="c1"
        poolId="p1"
        poolNumber={2}
        fencers={[fencer('1', 'DUPONT'), fencer('2', 'MARTIN')]}
        onClose={() => {}}
        onReset={() => {}}
      />
    );
    const img = await screen.findByAltText('DUPONT Prenom');
    expect(getPoolSignatures).toHaveBeenCalledWith({ poolId: 'p1' });
    expect(img).toHaveAttribute('src', 'data:image/png;base64,AAA');
    expect(screen.getByText('poolView.not_signed')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('remise à zéro refusée à la confirmation : aucune commande', async () => {
    confirmAnswer.value = false;
    const getPoolSignatures = vi
      .fn()
      .mockResolvedValue([{ fencerId: '1', signatureData: 'data:image/png;base64,AAA' }]);
    const resetPoolSignatures = vi.fn().mockResolvedValue({ poolId: 'p1', cleared: 1 });
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      api: fakeApiBridge({ getPoolSignatures, resetPoolSignatures }),
    };
    const onReset = vi.fn();
    render(
      <PoolSignaturesModal
        competitionId="c1"
        poolId="p1"
        poolNumber={2}
        fencers={[fencer('1', 'DUPONT')]}
        onClose={() => {}}
        onReset={onReset}
      />
    );
    await screen.findByAltText('DUPONT Prenom');
    fireEvent.click(screen.getByText('poolView.signatures_reset'));
    await new Promise(r => setTimeout(r, 0));
    expect(resetPoolSignatures).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
  });

  it('remise à zéro confirmée : commande envoyée, poste notifié', async () => {
    confirmAnswer.value = true;
    const getPoolSignatures = vi
      .fn()
      .mockResolvedValue([{ fencerId: '1', signatureData: 'data:image/png;base64,AAA' }]);
    const resetPoolSignatures = vi.fn().mockResolvedValue({ poolId: 'p1', cleared: 1 });
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      api: fakeApiBridge({ getPoolSignatures, resetPoolSignatures }),
    };
    const onReset = vi.fn();
    render(
      <PoolSignaturesModal
        competitionId="c1"
        poolId="p1"
        poolNumber={2}
        fencers={[fencer('1', 'DUPONT')]}
        onClose={() => {}}
        onReset={onReset}
      />
    );
    await screen.findByAltText('DUPONT Prenom');
    fireEvent.click(screen.getByText('poolView.signatures_reset'));
    await vi.waitFor(() => expect(onReset).toHaveBeenCalledTimes(1));
    expect(resetPoolSignatures).toHaveBeenCalledWith({ competitionId: 'c1', poolId: 'p1' });
  });

  it('remise à zéro refusée par le moteur : code affiché, onReset non appelé', async () => {
    confirmAnswer.value = true;
    const { ApiError } = await import('../../../shared/api/client');
    const getPoolSignatures = vi
      .fn()
      .mockResolvedValue([{ fencerId: '1', signatureData: 'data:image/png;base64,AAA' }]);
    const resetPoolSignatures = vi
      .fn()
      .mockRejectedValue(new ApiError('pool_not_signed', 'Aucune signature'));
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      api: fakeApiBridge({ getPoolSignatures, resetPoolSignatures }),
    };
    const onReset = vi.fn();
    render(
      <PoolSignaturesModal
        competitionId="c1"
        poolId="p1"
        poolNumber={2}
        fencers={[fencer('1', 'DUPONT')]}
        onClose={() => {}}
        onReset={onReset}
      />
    );
    await screen.findByAltText('DUPONT Prenom');
    fireEvent.click(screen.getByText('poolView.signatures_reset'));
    expect(await screen.findByRole('alert')).toHaveTextContent('apiError.pool_not_signed');
    expect(onReset).not.toHaveBeenCalled();
  });

  it('après erreur du moteur : la liste est relue pour refléter l’état réel', async () => {
    confirmAnswer.value = true;
    const { ApiError } = await import('../../../shared/api/client');
    const getPoolSignatures = vi
      .fn()
      .mockResolvedValue([{ fencerId: '1', signatureData: 'data:image/png;base64,AAA' }]);
    const resetPoolSignatures = vi
      .fn()
      .mockRejectedValue(new ApiError('pool_not_signed', 'Aucune signature'));
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      api: fakeApiBridge({ getPoolSignatures, resetPoolSignatures }),
    };
    render(
      <PoolSignaturesModal
        competitionId="c1"
        poolId="p1"
        poolNumber={2}
        fencers={[fencer('1', 'DUPONT')]}
        onClose={() => {}}
        onReset={() => {}}
      />
    );
    await screen.findByAltText('DUPONT Prenom');
    const before = getPoolSignatures.mock.calls.length;
    fireEvent.click(screen.getByText('poolView.signatures_reset'));
    await screen.findByRole('alert');
    await vi.waitFor(() => expect(getPoolSignatures.mock.calls.length).toBeGreaterThan(before));
  });
});
