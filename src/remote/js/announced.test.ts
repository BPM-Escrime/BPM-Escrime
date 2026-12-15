// @vitest-environment jsdom
/**
 * Heure annoncée sur les pages distantes (docs/adr/0079 §9) : HH:MM locale tronquée à la minute,
 * libellés de la piste, de la poule du tireur et du panneau du kiosque. Jamais « ≈ ».
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const req = createRequire(import.meta.url);
const { formatTime, arenaText, fencerPoolText, fencerScheduleLine, kioskRows, applyArena } =
  req('./announced.js');

const T = (k: string, p?: Record<string, unknown>) => (p ? `${k}:${JSON.stringify(p)}` : k);
const iso = (h: number, m: number, s = 0) => new Date(2026, 11, 15, h, m, s, 999).toISOString();

describe('formatTime', () => {
  it('HH:MM locale, tronquée à la minute (pas d’arrondi), sans « ≈ »', () => {
    expect(formatTime(iso(9, 5, 59))).toBe('09:05');
    expect(formatTime(iso(14, 0))).toBe('14:00');
    expect(formatTime(iso(9, 5))).not.toContain('≈');
  });
  it('instant illisible : chaîne vide', () => {
    expect(formatTime('pas une date')).toBe('');
  });
});

describe('arenaText : bloc annoncé de la piste', () => {
  it('poule, tableau de N, finale', () => {
    expect(arenaText(T, { kind: 'pool', index: 3, start: iso(10, 30) })).toBe(
      'announced.arena_pool:{"n":3,"time":"10:30"}'
    );
    expect(arenaText(T, { kind: 'tableau', index: 16, start: iso(14, 0) })).toBe(
      'announced.arena_tableau:{"n":16,"time":"14:00"}'
    );
    expect(arenaText(T, { kind: 'tableau', index: 2, start: iso(14, 0) })).toBe(
      'announced.arena_final:{"time":"14:00"}'
    );
  });
  it('rien sans bloc', () => {
    expect(arenaText(T, null)).toBe('');
    expect(arenaText(T, { kind: 'pool', index: 1, start: 'x' })).toBe('');
  });
});

describe('fencerPoolText : poule du tireur', () => {
  it('une piste, plusieurs pistes, aucune', () => {
    const start = iso(9, 0);
    expect(fencerPoolText(T, { number: 2, strips: [4], start })).toBe(
      'announced.fencer_pool_one:{"n":2,"strips":"4","time":"09:00"}'
    );
    expect(fencerPoolText(T, { number: 2, strips: [4, 5], start })).toBe(
      'announced.fencer_pool_many:{"n":2,"strips":"4, 5","time":"09:00"}'
    );
    expect(fencerPoolText(T, { number: 2, strips: [], start })).toBe(
      'announced.fencer_pool_nostrip:{"n":2,"time":"09:00"}'
    );
    expect(fencerPoolText(T, null)).toBe('');
  });
});

describe('fencerScheduleLine : ligne de la page du tireur (docs/adr/0079 §9)', () => {
  const announcedPool = { number: 3, strips: [2], start: iso(10, 30) };
  it('poule annoncée tant qu’un match de poule reste à jouer', () => {
    const data = {
      announcedPool,
      matches: [
        { phase: 'pool', status: 'finished' },
        { phase: 'pool', status: 'pending' },
      ],
    };
    expect(fencerScheduleLine(T, data)).toBe(
      'announced.fencer_pool_one:{"n":3,"strips":"2","time":"10:30"}'
    );
  });
  it('poules jouées, sans version ou sans données : rien', () => {
    expect(
      fencerScheduleLine(T, {
        announcedPool,
        matches: [
          { phase: 'pool', status: 'finished' },
          { phase: 'tableau', status: 'pending' },
        ],
      })
    ).toBe('');
    expect(fencerScheduleLine(T, { announcedPool: null, matches: [{ phase: 'pool' }] })).toBe('');
    expect(fencerScheduleLine(T, null)).toBe('');
  });
});

describe('kioskRows : panneau du kiosque', () => {
  const schedule = {
    competitionId: 'c1',
    version: 4,
    publishedAt: iso(8, 0),
    blocks: [
      { id: 'a', kind: 'pool', index: 1, strips: [1], start: iso(9, 0), end: iso(10, 0) },
      { id: 'b', kind: 'pool', index: 2, strips: [2, 3], start: iso(9, 15), end: iso(10, 0) },
      { id: 'c', kind: 'tableau', index: 2, strips: [1], start: iso(14, 0), end: iso(14, 30) },
      { id: 'd', kind: 'tableau', index: 16, strips: [1, 2], start: iso(11, 0), end: iso(12, 0) },
    ],
    event: {
      start: iso(9, 0),
      poolsEnd: iso(10, 0),
      tableauStart: iso(11, 0),
      finalAt: iso(14, 0),
      end: iso(14, 30),
    },
  };
  it('poules, tours du plus grand à la finale, fin, version', () => {
    expect(kioskRows(T, schedule)).toEqual({
      pools: [
        'announced.pool_one:{"n":1,"strips":"1","time":"09:00"}',
        'announced.pool_many:{"n":2,"strips":"2, 3","time":"09:15"}',
      ],
      rounds: ['announced.tableau:{"n":16,"time":"11:00"}', 'announced.final:{"time":"14:00"}'],
      end: 'announced.end:{"time":"14:30"}',
      version: 'announced.version:{"n":4}',
    });
  });
  it('null sans horaire ; pas de fin si l’épreuve est absente de la version', () => {
    expect(kioskRows(T, null)).toBeNull();
    expect(kioskRows(T, { ...schedule, event: null })!.end).toBeNull();
  });
});

describe('applyArena : [data-announced]', () => {
  const dom = () => {
    document.body.innerHTML = '<div data-announced hidden></div>';
    return document.querySelector<HTMLElement>('[data-announced]')!;
  };
  it('affiche le bloc, le masque sans bloc, ignore un événement sans `announced`', () => {
    const el = dom();
    applyArena(document, { announced: { kind: 'pool', index: 3, start: iso(10, 30) } }, T);
    expect(el.hidden).toBe(false);
    expect(el.textContent).toBe('announced.arena_pool:{"n":3,"time":"10:30"}');
    applyArena(document, { theme: 'dark' }, T);
    expect(el.textContent).toContain('arena_pool');
    expect(applyArena(document, { announced: null }, T)).toBeNull();
    expect(el.hidden).toBe(true);
    expect(el.textContent).toBe('');
  });
});
