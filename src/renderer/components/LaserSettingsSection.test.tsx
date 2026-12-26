// @vitest-environment jsdom
/**
 * Paramètres → Sabre Laser : correction d'un carton (docs/adr/0104 § 8), désactivée par défaut.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LaserSettingsSection } from './LaserSettingsSection';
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

describe('LaserSettingsSection : correction d’un carton', () => {
  it('rangée dans Paramètres → Sabre Laser', () => {
    const laser = SETTINGS_SECTIONS.find(s => s.items.some(i => i.id === 'laser_salve'));
    expect(laser?.items.map(i => i.id)).toContain('laser_card_correction');
  });

  it('décochée par défaut ; cochée, écrit le réglage du poste', async () => {
    render(<LaserSettingsSection item="laser_card_correction" />);
    const box = screen.getByRole('checkbox') as HTMLInputElement;
    await waitFor(() => expect(box.disabled).toBe(false));
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    await waitFor(() => expect(update).toHaveBeenCalledWith({ laserCardCorrection: true }));
  });
});
