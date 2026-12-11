// @vitest-environment jsdom
/**
 * Couleur de l'épreuve (#2683) : palette (pastille choisie marquée) et couleur libre
 */
import '@testing-library/jest-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
import { CompetitionColorField } from './CompetitionColorField';
import { COMPETITION_COLORS } from '../../../shared/domain/competition/competitionColor';

afterEach(cleanup);

describe('CompetitionColorField', () => {
  it('une pastille par couleur de la palette, la couleur courante marquée', () => {
    render(<CompetitionColorField id="c" value="#ec4899" onChange={() => {}} />);
    const swatches = screen.getAllByRole('button');
    expect(swatches).toHaveLength(COMPETITION_COLORS.length);
    const pressed = swatches.filter(b => b.getAttribute('aria-pressed') === 'true');
    expect(pressed).toHaveLength(1);
    expect(pressed[0]).toHaveAttribute('title', '#EC4899');
    expect(pressed[0].style.getPropertyValue('--swatch-color')).toBe('#EC4899');
  });

  it('pastille cliquée ou couleur libre : onChange en #RRGGBB majuscules', () => {
    const onChange = vi.fn();
    const { container } = render(
      <CompetitionColorField id="c" value="#3B82F6" onChange={onChange} />
    );
    fireEvent.click(screen.getByTitle('#10B981'));
    expect(onChange).toHaveBeenLastCalledWith('#10B981');
    const input = container.querySelector('input[type="color"]') as HTMLInputElement;
    expect(input.value).toBe('#3b82f6');
    fireEvent.change(input, { target: { value: '#abcdef' } });
    expect(onChange).toHaveBeenLastCalledWith('#ABCDEF');
  });
});
