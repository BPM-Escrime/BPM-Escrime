// @vitest-environment jsdom
/**
 * Paramètres → Salles et pistes → pastille rouge de l'onglet Salle (#2706, docs/adr/0067 §5) :
 * réglages `dayBlockedAlert` et `dayBlockedMinutes` (1–120) enregistrés par updateStationSettings ;
 * repos entre deux tours `dayRestMinutes` (0–60, #1958, docs/adr/0069 §4) ; seuil de retard du plan
 * publié `dayLateMinutes` (1–120, défaut 15, #2702, docs/adr/0077 §7).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
import DayAlertSettingsSection from './DayAlertSettingsSection';
import { stationElectron } from '../testUtils/stationBridge';
import { ToastProvider } from './Toast';
import { APP_SETTINGS_DEFAULTS, type AppSettings } from '../../shared/types/appSettings';

const LATE_LABEL = "Retard toléré avant l'orange et « Publier » (minutes)";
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
      <DayAlertSettingsSection />
    </ToastProvider>
  );

describe('DayAlertSettingsSection', () => {
  it('profil vierge : alerte allumée, seuil 10 min', async () => {
    renderSection();
    const toggle = screen.getByRole('checkbox');
    await waitFor(() => expect(toggle).toBeChecked());
    expect(screen.getByLabelText('Seuil (minutes)')).toHaveValue(10);
    expect(screen.getByLabelText('Repos entre deux tours (minutes)')).toHaveValue(10);
    expect(screen.getByLabelText(LATE_LABEL)).toHaveValue(15);
  });

  it('retard toléré : 1 à 120 enregistré, hors bornes refusé sans écriture', async () => {
    renderSection();
    const late = screen.getByLabelText(LATE_LABEL);
    await waitFor(() => expect(late).toBeEnabled());
    fireEvent.change(late, { target: { value: '30' } });
    fireEvent.blur(late);
    await waitFor(() => expect(settings.update).toHaveBeenCalledWith({ dayLateMinutes: 30 }));
    settings.update.mockClear();
    for (const bad of ['0', '121', '']) {
      fireEvent.change(late, { target: { value: bad } });
      fireEvent.blur(late);
      await waitFor(() => expect(late).toHaveValue(30));
    }
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('repos entre deux tours : 0 à 60 enregistré, hors bornes refusé, actif même alerte éteinte', async () => {
    stored = { ...stored, dayBlockedAlert: false };
    renderSection();
    const rest = screen.getByLabelText('Repos entre deux tours (minutes)');
    await waitFor(() => expect(rest).toBeEnabled());
    fireEvent.change(rest, { target: { value: '0' } });
    fireEvent.blur(rest);
    await waitFor(() => expect(settings.update).toHaveBeenCalledWith({ dayRestMinutes: 0 }));
    settings.update.mockClear();
    fireEvent.change(rest, { target: { value: '61' } });
    fireEvent.blur(rest);
    await waitFor(() => expect(rest).toHaveValue(0));
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('seuil valide enregistré ; hors 1–120 refusé sans écriture', async () => {
    renderSection();
    const minutes = screen.getByLabelText('Seuil (minutes)');
    await waitFor(() => expect(minutes).toBeEnabled());
    fireEvent.change(minutes, { target: { value: '15' } });
    fireEvent.blur(minutes);
    await waitFor(() => expect(settings.update).toHaveBeenCalledWith({ dayBlockedMinutes: 15 }));
    settings.update.mockClear();
    fireEvent.change(minutes, { target: { value: '121' } });
    fireEvent.blur(minutes);
    await waitFor(() => expect(minutes).toHaveValue(15));
    expect(settings.update).not.toHaveBeenCalled();
  });

  it('décocher éteint l’alerte et grise le seuil', async () => {
    renderSection();
    const toggle = screen.getByRole('checkbox');
    await waitFor(() => expect(toggle).toBeChecked());
    fireEvent.click(toggle);
    await waitFor(() => expect(settings.update).toHaveBeenCalledWith({ dayBlockedAlert: false }));
    await waitFor(() => expect(screen.getByLabelText('Seuil (minutes)')).toBeDisabled());
  });
});
