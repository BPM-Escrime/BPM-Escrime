// @vitest-environment jsdom
/**
 * Paramètres → Système → « Mode développeur » (#2378) : réglage du poste `developerMode`,
 * décoché par défaut ; le cocher l'enregistre par updateStationSettings et prévient les écrans.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
import DeveloperModeSettingsSection from './DeveloperModeSettingsSection';
import { stationElectron } from '../testUtils/stationBridge';
import { ToastProvider } from './Toast';
import { APP_SETTINGS_DEFAULTS, type AppSettings } from '../../shared/types/appSettings';
import { DEVELOPER_MODE_EVENT } from '../hooks/useDeveloperMode';

let settings: Record<string, ReturnType<typeof vi.fn>>;
let stored: AppSettings;

beforeEach(() => {
  stored = { ...APP_SETTINGS_DEFAULTS };
  settings = {
    get: vi.fn(async () => stored),
    update: vi.fn(async (patch: Partial<AppSettings>) => (stored = { ...stored, ...patch })),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({ settings });
});
afterEach(() => {
  cleanup();
  delete (window as { electronAPI?: unknown }).electronAPI;
});

const renderSection = () =>
  render(
    <ToastProvider>
      <DeveloperModeSettingsSection />
    </ToastProvider>
  );

describe('DeveloperModeSettingsSection', () => {
  it('décoché sur un profil vierge', async () => {
    renderSection();
    const toggle = screen.getByTestId('developer-mode-toggle');
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    expect(APP_SETTINGS_DEFAULTS.developerMode).toBe(false);
  });

  it('cocher enregistre developerMode: true et prévient les écrans ouverts', async () => {
    const seen: boolean[] = [];
    const onChange = (e: Event) => seen.push((e as CustomEvent<boolean>).detail);
    window.addEventListener(DEVELOPER_MODE_EVENT, onChange);
    renderSection();
    const toggle = screen.getByTestId('developer-mode-toggle');
    await waitFor(() => expect(toggle).toBeEnabled());
    fireEvent.click(toggle);
    await waitFor(() => expect(settings.update).toHaveBeenCalledWith({ developerMode: true }));
    await waitFor(() => expect(toggle).toBeChecked());
    expect(seen).toEqual([true]);
    window.removeEventListener(DEVELOPER_MODE_EVENT, onChange);
  });
});
