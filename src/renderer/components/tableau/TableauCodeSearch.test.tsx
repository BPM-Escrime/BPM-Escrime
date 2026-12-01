// @vitest-environment jsdom
/**
 * Recherche d'un match par son code court dans l'écran du tableau (#2476) : match jouable →
 * saisie du score ; en attente → carte mise en évidence et message ; code inconnu ou mal formé
 * → message sous le champ ; codes affichés sur les cartes.
 */
import '@testing-library/jest-dom';
import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../Toast', () => ({
  useToast: () => ({ showToast: vi.fn() }),
  ToastProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import TableauView from '../TableauView';
import { ConfirmProvider } from '../ConfirmDialog';
import { FencerStatus, Gender, type Fencer, type PoolRanking } from '../../../shared/types';
import { planTableau } from '../../../shared/domain/tableau/tableauCalculations';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';

const fencer = (n: number): Fencer =>
  ({
    id: `f${n}`,
    ref: n,
    lastName: `Nom${n}`,
    firstName: 'P',
    gender: Gender.MALE,
    status: FencerStatus.CHECKED_IN,
  }) as Fencer;
const ranking = Array.from({ length: 8 }, (_, i) => ({
  fencer: fencer(i + 1),
  rank: i + 1,
  victories: 0,
  defeats: 0,
  touchesScored: 0,
  touchesReceived: 0,
  index: 0,
  ratio: 0,
})) as unknown as PoolRanking[];

const Host: React.FC<{ initial: TableauMatch[] }> = ({ initial }) => {
  const [matches, setMatches] = useState<TableauMatch[]>(initial);
  return (
    <ConfirmProvider>
      <TableauView
        ranking={ranking}
        matches={matches}
        onMatchesChange={setMatches}
        onGenerateTableau={async () => 'recorded' as const}
        engineDraw
        maxScore={15}
      />
    </ConfirmProvider>
  );
};

const setup = () => {
  const drawn = planTableau(ranking, { playAllPositions: false, thirdPlaceMatch: true });
  const utils = render(<Host initial={drawn.matches} />);
  const field = screen.getByRole('textbox', { name: 'tableauToolbar.code_search_label' });
  const search = (code: string) => {
    fireEvent.change(field, { target: { value: code } });
    fireEvent.submit(field.closest('form')!);
  };
  return { ...utils, field, search };
};

describe('TableauView : recherche par code court (#2476)', () => {
  it('codes sur les cartes : Q1…Q4, D1, D2, F', () => {
    const { container } = setup();
    const codes = [...container.querySelectorAll('.match-code')].map(e => e.textContent);
    expect(codes).toEqual(expect.arrayContaining(['Q1', 'Q4', 'D1', 'D2', 'F']));
  });

  it('match jouable (q3, casse indifférente) : la saisie du score s’ouvre, titrée par le code', () => {
    const { search } = setup();
    search('q3');
    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('.modal-title')).toHaveTextContent('Q3');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('match en attente : pas de saisie, carte mise en évidence, en attente des quarts', () => {
    const { search, container } = setup();
    search('D1');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('tableauView.code_waiting');
    const found = container.querySelector('.match-card--found');
    expect(found?.querySelector('.match-code')).toHaveTextContent('D1');
  });

  it('code inconnu ou mal formé : message sous le champ', () => {
    const { search } = setup();
    search('H1');
    expect(screen.getByRole('status')).toHaveTextContent('tableauView.code_unknown');
    search('zz');
    expect(screen.getByRole('status')).toHaveTextContent('tableauView.code_malformed');
  });
});
