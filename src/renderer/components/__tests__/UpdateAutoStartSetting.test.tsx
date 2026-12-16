// @vitest-environment jsdom
import '@testing-library/jest-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import UpdateAutoStartSetting from '../UpdateAutoStartSetting';
import { fakeApiBridge } from '../../testUtils/apiBridge';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

describe('UpdateAutoStartSetting (ADR-0077)', () => {
  type Handler = (input: Record<string, unknown>) => Promise<unknown>;
  let set: ReturnType<typeof vi.fn<Handler>>;

  const mount = async (state: { enabled: boolean; supported: boolean }, autoCheck = true) => {
    set = vi.fn<Handler>(async i => i);
    Object.assign(window, {
      electronAPI: {
        api: fakeApiBridge({ getUpdateAutoOnStart: async () => state, setUpdateAutoOnStart: set }),
      },
    });
    await act(async () => {
      render(<UpdateAutoStartSetting autoCheckEnabled={autoCheck} />);
    });
  };

  beforeEach(() => {
    Object.assign(window, { electronAPI: undefined });
  });

  it('Windows : case décochée, le clic envoie la commande', async () => {
    await mount({ enabled: false, supported: true });
    const box = screen.getByRole('checkbox');
    expect(box).not.toBeChecked();
    await act(async () => {
      fireEvent.click(box);
    });
    expect(set).toHaveBeenCalledWith({ enabled: true });
    expect(box).toBeChecked();
  });

  it("l'aide dit que l'application peut se fermer et se relancer au démarrage", async () => {
    await mount({ enabled: false, supported: true });
    expect(screen.getByText(/sans fenêtre/)).toHaveTextContent(/relance l'application/);
  });

  it('commande refusée : la case revient à son état', async () => {
    await mount({ enabled: false, supported: true });
    set.mockRejectedValueOnce(new Error('refusé'));
    const box = screen.getByRole('checkbox');
    await act(async () => {
      fireEvent.click(box);
    });
    expect(box).not.toBeChecked();
  });

  it('sans « Vérifier automatiquement » : case inactive', async () => {
    await mount({ enabled: false, supported: true }, false);
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });

  it('hors Windows ou hors poste : réglage masqué', async () => {
    await mount({ enabled: false, supported: false });
    expect(screen.queryByRole('checkbox')).toBeNull();
    Object.assign(window, { electronAPI: undefined });
    await act(async () => {
      render(<UpdateAutoStartSetting autoCheckEnabled />);
    });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
