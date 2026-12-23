// @vitest-environment jsdom
/**
 * Assistant de premier démarrage du serveur (docs/adr/0099) : trois étapes passables, « plus tard »
 * ne termine pas l'assistant, rôle par défaut écrit par setDefaultAccountRole seulement.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { FirstSetupWizard } from './FirstSetupWizard';
import { fakeApiBridge } from '../testUtils/apiBridge';
import { ApiError } from '../../shared/api/client';

vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));

let getSetup: Mock<() => Promise<unknown>>;
let complete: Mock<(input: any) => Promise<unknown>>;
let setRole: Mock<(input: any) => Promise<unknown>>;

const state = (over: Record<string, unknown> = {}) => ({
  done: false,
  allowedSubnet: null,
  proposed: ['192.168.1.0/24'],
  ...over,
});

beforeEach(() => {
  sessionStorage.clear();
  getSetup = vi.fn(async () => state());
  complete = vi.fn(async (input: any) =>
    state({ done: true, allowedSubnet: input.allowedSubnet ?? null })
  );
  setRole = vi.fn(async (input: any) => ({ roleId: input.roleId }));
  (window as any).electronAPI = {
    api: fakeApiBridge({
      getFirstSetup: getSetup,
      completeFirstSetup: complete,
      getDefaultAccountRole: async () => ({ roleId: 'assistant' }),
      setDefaultAccountRole: setRole,
      listRoles: async () => ({ roles: [], systemRoles: [] }),
    }),
  };
});

afterEach(() => {
  delete (window as any).electronAPI;
});

describe('FirstSetupWizard (docs/adr/0099)', () => {
  it("n'apparaît pas pour un compte refusé ni une fois terminé", async () => {
    getSetup.mockRejectedValueOnce(new ApiError('permission_denied', 'refusé'));
    const { unmount } = render(<FirstSetupWizard />);
    await waitFor(() => expect(getSetup).toHaveBeenCalled());
    expect(screen.queryByText('Premier démarrage du serveur')).not.toBeInTheDocument();
    unmount();
    getSetup.mockResolvedValueOnce(state({ done: true }));
    render(<FirstSetupWizard />);
    await waitFor(() => expect(getSetup).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Premier démarrage du serveur')).not.toBeInTheDocument();
  });

  it('« Plus tard » masque l’assistant sans le terminer', async () => {
    render(<FirstSetupWizard />);
    fireEvent.click(await screen.findByText('Plus tard'));
    expect(screen.queryByText('Premier démarrage du serveur')).not.toBeInTheDocument();
    expect(complete).not.toHaveBeenCalled();
    expect(setRole).not.toHaveBeenCalled();
  });

  it('« Plus tard » tient pour la session (rechargement) ; la marque effacée, il revient', async () => {
    const first = render(<FirstSetupWizard />);
    fireEvent.click(await screen.findByText('Plus tard'));
    first.unmount();
    // Rechargement de la page dans la même session : toujours masqué
    render(<FirstSetupWizard />);
    await waitFor(() => expect(getSetup).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('Premier démarrage du serveur')).not.toBeInTheDocument();
    cleanup();
    // Connexion suivante : login.ts efface la marque, l'assistant revient
    sessionStorage.removeItem('bpm-first-setup-later');
    render(<FirstSetupWizard />);
    expect(await screen.findByText('Premier démarrage du serveur')).toBeInTheDocument();
  });

  it('récapitulatif : adresse du serveur ; rôle choisi mais passé = rôle réellement enregistré', async () => {
    render(<FirstSetupWizard />);
    fireEvent.click(await screen.findByText('Passer'));
    fireEvent.change(await screen.findByLabelText('Rôle par défaut'), {
      target: { value: 'referee' },
    });
    fireEvent.click(screen.getByText('Passer'));
    expect(
      await screen.findByText(`Adresse du serveur : ${window.location.origin}`)
    ).toBeInTheDocument();
    expect(setRole).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Rôle par défaut des nouveaux comptes : Assistant/)
    ).toBeInTheDocument();
  });

  it('parcours complet : plage proposée, rôle par défaut, récapitulatif, fin', async () => {
    render(<FirstSetupWizard />);
    expect(await screen.findByDisplayValue('192.168.1.0/24')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Suivant'));
    fireEvent.change(await screen.findByLabelText('Rôle par défaut'), {
      target: { value: 'checkIn' },
    });
    fireEvent.click(screen.getByText('Suivant'));
    await waitFor(() => expect(setRole).toHaveBeenCalledWith({ roleId: 'checkIn' }));
    expect(await screen.findByText(/Réseau autorisé : 192\.168\.1\.0\/24/)).toBeInTheDocument();
    expect(screen.getByText(/Rôle par défaut des nouveaux comptes/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Terminer'));
    await waitFor(() => expect(complete).toHaveBeenCalledWith({ allowedSubnet: '192.168.1.0/24' }));
    await waitFor(() =>
      expect(screen.queryByText('Premier démarrage du serveur')).not.toBeInTheDocument()
    );
  });

  it('étapes passées : aucune plage envoyée, aucun rôle écrit', async () => {
    render(<FirstSetupWizard />);
    fireEvent.click(await screen.findByText('Passer'));
    fireEvent.click(await screen.findByText('Passer'));
    expect(await screen.findByText(/interfaces privées actives \(repli\)/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Terminer'));
    await waitFor(() => expect(complete).toHaveBeenCalledWith({ allowedSubnet: undefined }));
    expect(setRole).not.toHaveBeenCalled();
  });

  it('plage refusée : message affiché, retour à l’étape du réseau', async () => {
    complete.mockRejectedValueOnce(
      new ApiError('invalid_input', 'Plage refusée : seules les plages privées sont admises')
    );
    render(<FirstSetupWizard />);
    fireEvent.change(await screen.findByLabelText('Plage autorisée (CIDR)'), {
      target: { value: '8.8.8.0/24' },
    });
    fireEvent.click(screen.getByText('Suivant'));
    fireEvent.click(await screen.findByText('Passer'));
    fireEvent.click(await screen.findByText('Terminer'));
    expect(await screen.findByRole('alert')).toHaveTextContent('seules les plages privées');
    expect(screen.getByLabelText('Plage autorisée (CIDR)')).toBeInTheDocument();
  });
});
