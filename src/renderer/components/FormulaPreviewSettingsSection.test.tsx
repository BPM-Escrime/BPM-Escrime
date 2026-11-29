// @vitest-environment jsdom
/**
 * Paramètres → Système → « Nouvelle interface de formule (aperçu) » (docs/adr/0032, amendée
 * le 2026-11-29, #2397) : réglage du poste `formulaPreview`, activé par défaut ; le décocher
 * rend l'ancienne interface et l'enregistre par updateStationSettings.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
import FormulaPreviewSettingsSection from './FormulaPreviewSettingsSection';
import { stationElectron } from '../testUtils/stationBridge';
import { ToastProvider } from './Toast';
import { APP_SETTINGS_DEFAULTS, type AppSettings } from '../../shared/types/appSettings';
import { FORMULA_PREVIEW_EVENT } from '../hooks/useFormulaPreview';

let settings: Record<string, ReturnType<typeof vi.fn>>;
let stored: AppSettings;

/** Profil vierge : le poste n'a rien enregistré, les valeurs par défaut du code s'appliquent */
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
      <FormulaPreviewSettingsSection />
    </ToastProvider>
  );

describe('FormulaPreviewSettingsSection', () => {
  it('libellé « Nouvelle interface de formule (aperçu) » ; case cochée sur un profil vierge', async () => {
    renderSection();
    expect(screen.getByText('Nouvelle interface de formule (aperçu)')).toBeInTheDocument();
    const toggle = screen.getByTestId('formula-preview-toggle');
    await waitFor(() => expect(toggle).toBeChecked());
    expect(APP_SETTINGS_DEFAULTS.formulaPreview).toBe(true);
  });

  it('décocher enregistre formulaPreview: false et prévient les écrans ouverts', async () => {
    const seen: boolean[] = [];
    const onChange = (e: Event) => seen.push((e as CustomEvent<boolean>).detail);
    window.addEventListener(FORMULA_PREVIEW_EVENT, onChange);
    renderSection();
    const toggle = screen.getByTestId('formula-preview-toggle');
    await waitFor(() => expect(toggle).toBeChecked());
    fireEvent.click(toggle);
    await waitFor(() => expect(settings.update).toHaveBeenCalledWith({ formulaPreview: false }));
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(seen).toEqual([false]);
    window.removeEventListener(FORMULA_PREVIEW_EVENT, onChange);
  });

  it('poste qui a désactivé le réglage : case décochée', async () => {
    stored = { ...APP_SETTINGS_DEFAULTS, formulaPreview: false };
    renderSection();
    const toggle = screen.getByTestId('formula-preview-toggle');
    await waitFor(() => expect(toggle).not.toBeDisabled());
    expect(toggle).not.toBeChecked();
  });
});
