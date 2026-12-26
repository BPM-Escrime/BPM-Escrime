// @vitest-environment jsdom
/**
 * Paramètres → Arbitrage : correction d'un carton (docs/adr/0104 § 8), activée par défaut.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CardCorrectionSettingsSection } from './CardCorrectionSettingsSection';
import { APP_SETTINGS_DEFAULTS } from '../../shared/types/appSettings';
import { SETTINGS_SECTIONS } from './settingsModal.helpers';

const update = vi.fn(async (u: object) => u);
const settings = { get: async () => APP_SETTINGS_DEFAULTS, update };

vi.mock('../api/stationApi', () => ({
  stationAvailable: () => true,
  useStationApi: () => ({ settings }),
}));
vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('./Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

describe('CardCorrectionSettingsSection', () => {
  it('rangée dans Paramètres → Arbitrage', () => {
    const referee = SETTINGS_SECTIONS.find(s => s.id === 'referee');
    expect(referee?.items.map(i => i.id)).toContain('card_correction');
  });

  it('cochée par défaut ; décochée, écrit le réglage du poste', async () => {
    render(<CardCorrectionSettingsSection />);
    const box = screen.getByRole('checkbox') as HTMLInputElement;
    await waitFor(() => expect(box.disabled).toBe(false));
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(update).toHaveBeenCalledWith({ cardCorrection: false }));
  });
});
