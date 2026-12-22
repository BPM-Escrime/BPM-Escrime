// @vitest-environment jsdom
/**
 * Tests de composant - Mode Club (#1872) : frise d'un membre (forme + assiduité)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
import { ClubMemberTimeline } from './ClubMemberTimeline';
import type { ClubMemberTimeline as Timeline } from '../../../shared/types/club';

const timeline: Timeline = {
  window: 5,
  sessions: [
    {
      sessionId: 's1',
      date: '2026-11-05',
      present: false,
      bouts: 0,
      victories: 0,
      defeats: 0,
      draws: 0,
      indice: 0,
    },
    {
      sessionId: 's2',
      date: '2026-11-12',
      present: true,
      bouts: 2,
      victories: 1,
      defeats: 1,
      draws: 0,
      indice: 1,
      remark: 'Bras tendu',
    },
  ],
  form: [
    {
      boutId: 'b1',
      sessionId: 's2',
      date: '2026-11-12',
      opponentId: 'x',
      result: 'V',
      touchesScored: 5,
      touchesReceived: 2,
      rollingWinRate: 1,
      rollingIndice: 3,
    },
    {
      boutId: 'b2',
      sessionId: 's2',
      date: '2026-11-12',
      opponentId: 'y',
      result: 'D',
      touchesScored: 3,
      touchesReceived: 5,
      rollingWinRate: 0.5,
      rollingIndice: 0.5,
    },
  ],
};

describe('ClubMemberTimeline', () => {
  it('un point par combat, un par séance, courbe, remarque en infobulle', () => {
    const { container } = render(
      <ClubMemberTimeline timeline={timeline} opponentName={id => `Adv ${id}`} />
    );
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(container.querySelectorAll('circle')).toHaveLength(4);
    expect(container.querySelector('path')).not.toBeNull();
    const titles = [...container.querySelectorAll('title')].map(t => t.textContent ?? '');
    expect(titles.some(t => t.includes('Adv x') && t.includes('5-2'))).toBe(true);
    expect(titles.some(t => t.includes('Bras tendu'))).toBe(true);
  });

  it('rien à montrer → rien', () => {
    const { container } = render(
      <ClubMemberTimeline
        timeline={{ window: 5, sessions: [], form: [] }}
        opponentName={id => id}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ClubMemberTimeline : combat de compétition (ADR-0100)', () => {
  it('l’info-bulle du point porte la marque « Compétition »', () => {
    const t: Timeline = {
      ...timeline,
      form: [{ ...timeline.form[0], competition: true }],
    };
    const { container } = render(<ClubMemberTimeline timeline={t} opponentName={() => 'Zoé'} />);
    const titles = [...container.querySelectorAll('circle title')].map(n => n.textContent);
    expect(titles.some(x => x?.startsWith('[Compétition]'))).toBe(true);
  });
});
