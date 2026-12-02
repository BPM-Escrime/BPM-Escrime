// @vitest-environment jsdom
/**
 * Tests de composant - MatchCard (#1542) : clavier + actions secondaires
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import MatchCard from './MatchCard';

const match = {
  id: 'm1',
  round: 8,
  position: 0,
  fencerA: { id: 'a', lastName: 'Dupont', firstName: 'Jean' },
  fencerB: { id: 'b', lastName: 'Martin', firstName: 'Marie' },
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
} as any;

const setup = (over: Record<string, unknown> = {}) => {
  const onMatchClick = vi.fn();
  const onArenaClick = vi.fn();
  const utils = render(
    <MatchCard
      match={match}
      viewMode="full"
      baseMatchHeight={100}
      onMatchClick={onMatchClick}
      onArenaClick={onArenaClick}
      {...over}
    />
  );
  return { onMatchClick, onArenaClick, ...utils };
};

describe('MatchCard clavier', () => {
  it('la carte porte un vrai bouton de saisie (Entrée / Espace natifs)', () => {
    const { onMatchClick, container } = setup();
    const hit = container.querySelector('.match-card .match-card-hit') as HTMLButtonElement;
    expect(hit.tagName).toBe('BUTTON');
    expect(hit).toHaveAttribute('type', 'button');
    fireEvent.click(hit);
    expect(onMatchClick).toHaveBeenCalledWith(match);
  });

  it('aucun contrôle imbriqué : les badges sont hors de la carte (#2471)', () => {
    const { container } = setup();
    const card = container.querySelector('.match-card') as HTMLElement;
    expect(card.querySelectorAll('button')).toHaveLength(1);
    expect(card).not.toHaveAttribute('role');
  });

  it("Entrée sur le bouton piste n'ouvre pas la saisie", () => {
    const { onMatchClick } = setup();
    fireEvent.keyDown(screen.getByText('Piste'), { key: 'Enter' });
    expect(onMatchClick).not.toHaveBeenCalled();
  });

  it('lecture seule : carte non focusable', () => {
    const { container } = setup({ readOnly: true });
    expect(container.querySelector('.match-card-hit')).toBeNull();
  });
});

describe('MatchCard accessibilité (RGAA, #2471)', () => {
  const done = {
    ...match,
    fencerA: { ...match.fencerA, ranking: 5 },
    scoreA: 15,
    scoreB: 9,
  };

  it('état du match : forme dédiée et nom accessible, pas la couleur seule', () => {
    const { container, rerender } = setup();
    const dot = container.querySelector('.match-status-dot') as HTMLElement;
    expect(dot).toHaveClass('match-status-dot--ready');
    expect(dot).toHaveAttribute('role', 'img');
    expect(dot).toHaveAccessibleName('À jouer');
    rerender(<MatchCard match={done} viewMode="full" baseMatchHeight={100} />);
    expect(container.querySelector('.match-status-dot')).toHaveClass('match-status-dot--done');
  });

  it('vainqueur et battu annoncés en texte, coche masquée aux lecteurs d’écran', () => {
    const { container } = render(<MatchCard match={done} viewMode="full" baseMatchHeight={100} />);
    const names = container.querySelectorAll('.match-fencer-name');
    expect(names[0]).toHaveTextContent('Dupont J., vainqueur');
    expect(names[1]).toHaveTextContent('Martin M., battu');
    expect(container.querySelector('.match-winner-mark')).toHaveAttribute('aria-hidden', 'true');
  });

  it('carte cliquable : état et vainqueur dans le nom accessible', () => {
    const { container } = setup({ match: done });
    expect(container.querySelector('.match-card-hit')).toHaveAccessibleName(
      'Terminé, vainqueur : Dupont J. — Dupont J. contre Martin M. : 15-9'
    );
  });

  it('tête de série lue en clair, place vide « à déterminer »', () => {
    const { container } = render(
      <MatchCard match={{ ...done, fencerB: null }} viewMode="full" baseMatchHeight={100} />
    );
    expect(screen.getByLabelText('Tête de série n° 5')).toHaveTextContent('#5');
    expect(container.querySelectorAll('.match-fencer-name')[1]).toHaveTextContent('—à déterminer');
  });
});

describe('MatchCard code court (#2476)', () => {
  it('pastille en haut à gauche, lue en tête du nom du bouton', () => {
    const { container } = setup({ code: 'Q1' });
    expect(container.querySelector('.match-card-head .match-code')).toHaveTextContent('Q1');
    expect(container.querySelector('.match-card-hit')!.getAttribute('aria-label')).toMatch(/Q1/);
    expect(container.querySelector('.match-card-slot')).toHaveAttribute('data-match-id', 'm1');
  });

  it('sans code : pas de pastille ; trouvé par la recherche : mis en évidence', () => {
    const { container, rerender } = setup();
    expect(container.querySelector('.match-code')).toBeNull();
    rerender(
      <MatchCard match={match} viewMode="full" baseMatchHeight={100} code="Q1" highlighted />
    );
    expect(container.querySelector('.match-card')).toHaveClass('match-card--found');
  });
});
