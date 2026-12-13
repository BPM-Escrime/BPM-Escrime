// @vitest-environment jsdom
/**
 * Ligne d'avancement de la carte d'accueil (#2533, docs/adr/0062) : phase en texte, compte et
 * barre annoncée (role progressbar), rien tant que l'avancement n'est pas lu.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { CompetitionProgressLine } from './CompetitionProgressLine';

// Traduction factice : clé suivie des valeurs d'interpolation, pour tester la structure
vi.mock('../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${Object.values(opts).join(' ')}` : key,
  }),
}));

afterEach(cleanup);

describe('CompetitionProgressLine', () => {
  it('rien tant que l’avancement n’est pas lu', () => {
    const { container } = render(<CompetitionProgressLine progress={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('poules : tour, matchs saisis / total et barre annoncée', () => {
    render(
      <CompetitionProgressLine
        progress={{
          competitionId: 'c1',
          phase: { kind: 'pools', round: 2 },
          matchesEntered: 42,
          matchesTotal: 60,
        }}
      />
    );
    const bar = screen.getByRole('progressbar');
    expect((bar as HTMLProgressElement).value).toBe(42);
    expect((bar as HTMLProgressElement).max).toBe(60);
    expect(bar.getAttribute('aria-label')).toContain('42');
  });

  it('phase sans matchs décomptés : pas de barre', () => {
    render(
      <CompetitionProgressLine
        progress={{
          competitionId: 'c1',
          phase: { kind: 'check_in' },
          matchesEntered: null,
          matchesTotal: null,
        }}
      />
    );
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('appel : numéro du tour à partir du tour 2', () => {
    const line = (round?: number) =>
      render(
        <CompetitionProgressLine
          progress={{
            competitionId: 'c1',
            phase: round ? { kind: 'check_in', round } : { kind: 'check_in' },
            matchesEntered: null,
            matchesTotal: null,
          }}
        />
      );
    line(2);
    expect(screen.getByText('competitionList.progress_checkin_round 2')).toBeInTheDocument();
    cleanup();
    line();
    expect(screen.getByText('phases.checkin')).toBeInTheDocument();
  });
});
