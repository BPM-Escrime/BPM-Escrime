// @vitest-environment jsdom
/**
 * BPM - Escrime - Bouton d'impression (#2602) et pastille d'état (#2603, docs/adr/0064)
 * Licensed under GPL-3.0
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k}:${Object.values(p).join(',')}` : k),
  }),
}));

import PrintButton from './PrintButton';
import type { PrintSummary } from '../../../shared/domain/printing/printStatus';

const summary = (over: Partial<PrintSummary>): PrintSummary => ({
  state: 'new',
  total: 3,
  printed: 0,
  modified: 0,
  fresh: 3,
  ...over,
});

describe('PrintButton', () => {
  it('un clic ouvre l’impression ; raccourci annoncé', () => {
    const onClick = vi.fn();
    render(<PrintButton label="Imprimer" onClick={onClick} shortcut="Control+P" />);
    const btn = screen.getByRole('button', { name: /Imprimer/ });
    expect(btn).toHaveAttribute('aria-keyshortcuts', 'Control+P');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('pastille hors du bouton : nouveau, modifié, aucune sans suivi', () => {
    const { rerender, container } = render(
      <PrintButton label="Imprimer" onClick={() => {}} status={summary({})} />
    );
    const badge = container.querySelector('[data-print-state="new"]');
    expect(badge).toHaveTextContent('printTracking.badge_new');
    expect(badge?.closest('button')).toBeNull();
    rerender(
      <PrintButton
        label="Imprimer"
        onClick={() => {}}
        status={summary({ state: 'modified', printed: 2, modified: 1, fresh: 0 })}
      />
    );
    expect(container.querySelector('[data-print-state="modified"]')).toBeInTheDocument();
    rerender(<PrintButton label="Imprimer" onClick={() => {}} status={null} />);
    expect(container.querySelector('[data-print-state]')).toBeNull();
  });
});
