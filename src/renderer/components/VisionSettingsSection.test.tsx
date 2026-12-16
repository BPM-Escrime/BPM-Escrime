// @vitest-environment jsdom
/**
 * Paramètres → Affichage → Vision des couleurs et contraste (#2472) : champs étiquetés,
 * aide liée au choix daltonien, valeur choisie remontée telle quelle.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
import { VisionSettingsSection } from './VisionSettingsSection';

afterEach(cleanup);

describe('VisionSettingsSection (#2472)', () => {
  it('choix daltonien et contraste élevé remontés ; aide décrite', () => {
    const onColorVisionChange = vi.fn();
    const onContrastChange = vi.fn();
    render(
      <VisionSettingsSection
        colorVision="standard"
        contrast="system"
        onColorVisionChange={onColorVisionChange}
        onContrastChange={onContrastChange}
      />
    );
    const vision = screen.getByLabelText('Vision des couleurs');
    expect(vision).toHaveValue('standard');
    expect(vision).toHaveAttribute('aria-describedby', 'settings-color-vision-hint');
    expect(document.getElementById('settings-color-vision-hint')).toHaveTextContent(/protanopie/);
    fireEvent.change(vision, { target: { value: 'colorblind' } });
    expect(onColorVisionChange).toHaveBeenCalledWith('colorblind');
    fireEvent.change(screen.getByLabelText('Contraste'), { target: { value: 'more' } });
    expect(onContrastChange).toHaveBeenCalledWith('more');
  });
});
