// @vitest-environment jsdom
/**
 * RankingCriteriaInfo : bouton ⓘ du classement après les poules (#2363).
 * Le contenu vient du domaine (rankingCriteria) : l'ordre suit l'arme.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { RankingCriteriaInfo } from '../RankingCriteriaInfo';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

describe('RankingCriteriaInfo (#2363)', () => {
  it('est fermé par défaut, puis s’ouvre au clic', () => {
    render(<RankingCriteriaInfo quest={false} />);
    const button = screen.getByRole('button', { name: 'Critères de classement' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('épée / fleuret / sabre : V/M, indice, touches données, sans Quest', () => {
    render(<RankingCriteriaInfo quest={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Critères de classement' }));
    const items = within(screen.getByRole('dialog'))
      .getAllByRole('listitem')
      .map(li => li.textContent);
    expect(items[0]).toContain('Ratio');
    expect(items[1]).toContain('TD − TR');
    expect(items[2]).toContain('Touches données');
    expect(items.join(' ')).not.toContain('Quest');
  });

  it('sabre laser : points Quest/match et victoires par cotation', () => {
    render(<RankingCriteriaInfo quest />);
    fireEvent.click(screen.getByRole('button', { name: 'Critères de classement' }));
    const text = screen.getByRole('dialog').textContent ?? '';
    expect(text).toContain('Points Quest / matchs');
    expect(text).toContain('Victoires par cotation');
  });

  it('se ferme avec Échap et rend le focus au bouton', () => {
    render(<RankingCriteriaInfo quest={false} />);
    const button = screen.getByRole('button', { name: 'Critères de classement' });
    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('se ferme avec le bouton Fermer', () => {
    render(<RankingCriteriaInfo quest={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Critères de classement' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
