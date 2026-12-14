// @vitest-environment jsdom
/**
 * Classement de la consolante sous le classement officiel (docs/adr/0078)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import PlateRankingPanel from '../results/PlateRankingPanel';
import type { Fencer } from '../../../shared/types';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

const f = (i: number) =>
  ({ id: `f${i}`, firstName: `P${i}`, lastName: `NOM${i}`, club: 'Club' }) as Fencer;

describe('PlateRankingPanel', () => {
  it('rien sans classement', () => {
    const { container } = render(<PlateRankingPanel ranking={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('rangs de la consolante et PDF', () => {
    const onExportPdf = vi.fn();
    render(
      <PlateRankingPanel
        ranking={[
          { rank: 1, fencer: f(9) },
          { rank: 2, fencer: f(10) },
        ]}
        onExportPdf={onExportPdf}
      />
    );
    const panel = screen.getByTestId('plate-ranking');
    expect(panel).toHaveTextContent('NOM9');
    expect(panel).toHaveTextContent('NOM10');
    fireEvent.click(screen.getByTestId('plate-ranking-pdf'));
    expect(onExportPdf).toHaveBeenCalledOnce();
  });
});
