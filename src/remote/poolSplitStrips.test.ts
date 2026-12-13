/**
 * Feuille de poule distante (`/poule`) d'une poule dédoublée (docs/adr/0074 §8) : « Pistes 4-5 »
 * en tête, piste de chaque match ; poule ordinaire : piste de l'arène, pas d'étiquette.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { JSDOM } from 'jsdom';

const html = readFileSync(join(__dirname, 'pool.html'), 'utf8');
const LABELS: Record<string, string> = { 'pool.strips': 'Pistes', 'pool.match_strip': 'P{{n}}' };

function load() {
  const dom = new JSDOM(html, { url: 'http://localhost/arene4/poule', runScripts: 'outside-only' });
  const w = dom.window as unknown as Record<string, unknown> & Window;
  Object.assign(w, {
    initRemoteI18n: () => Promise.resolve(),
    T: (key: string, vars?: { n?: number }) =>
      (LABELS[key] ?? key).replace('{{n}}', String(vars?.n ?? '')),
    getArenaLabel: () => 'Piste',
    errorText: (_e: unknown, fallback: string) => fallback,
    bpSocket: () => ({ on: () => {}, emit: () => {} }),
    BPArenaUtils: { applyScreenTheme: () => {} },
  });
  const inline = [...dom.window.document.querySelectorAll('script:not([src])')]
    .map(s => s.textContent)
    .join('\n');
  dom.window.eval(inline);
  return w as unknown as Window & {
    renderAll: (data: unknown) => void;
    switchTab: (tab: string) => void;
  };
}

const f = (id: string) => ({ id, lastName: id, firstName: id });
const data = (split: boolean) => ({
  poolName: 'Poule 1',
  fencers: [f('a'), f('b'), f('c'), f('d')],
  matches: [
    {
      id: 'm1',
      number: 1,
      fencerA: f('a'),
      fencerB: f('b'),
      status: 'not_started',
      ...(split ? { strip: 4 } : {}),
    },
    {
      id: 'm2',
      number: 2,
      fencerA: f('c'),
      fencerB: f('d'),
      status: 'not_started',
      ...(split ? { strip: 5 } : {}),
    },
  ],
  ...(split ? { strips: [4, 5] } : {}),
});

describe('/poule : poule dédoublée (docs/adr/0074 §8)', () => {
  it('« Pistes 4-5 » en tête et piste de chaque match', () => {
    const w = load();
    w.switchTab('matches');
    w.renderAll(data(true));
    expect(w.document.getElementById('pool-title')?.textContent).toBe('Poule 1 — Pistes 4-5');
    const tags = [...w.document.querySelectorAll('.match-strip')].map(e => e.textContent);
    expect(tags).toEqual(['P4', 'P5']);
  });

  it('poule ordinaire : piste de l’arène, pas d’étiquette par match', () => {
    const w = load();
    w.switchTab('matches');
    w.renderAll(data(false));
    expect(w.document.getElementById('pool-title')?.textContent).toBe('Poule 1 — Piste 4');
    expect(w.document.querySelectorAll('.match-strip')).toHaveLength(0);
  });
});
