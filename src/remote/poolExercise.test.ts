/**
 * Feuille de poule distante : exercice de l'arbitre en formation (#2500, docs/adr/0115)
 */
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { JSDOM } from 'jsdom';

const html = readFileSync(join(__dirname, 'pool.html'), 'utf8');

function load(wrong: string[]) {
  const dom = new JSDOM(html, { url: 'http://localhost/arene1/poule', runScripts: 'outside-only' });
  const w = dom.window as unknown as Record<string, unknown> & Window;
  const fetch = vi.fn(async (_url: string, _init?: { body: string }) => ({
    ok: true,
    json: async () => ({ wrong }),
  }));
  const handlers = new Map<string, (d: unknown) => void>();
  Object.assign(w, {
    initRemoteI18n: () => Promise.resolve(),
    T: (key: string) => key,
    getArenaLabel: () => 'Piste',
    bpIcon: () => '',
    errorText: (_e: unknown, fallback: string) => fallback,
    bpSocket: () => ({
      on: (event: string, h: (d: unknown) => void) => handlers.set(event, h),
      emit: () => {},
    }),
    BPArenaUtils: { applyScreenTheme: () => {} },
    fetch,
  });
  const inline = [...dom.window.document.querySelectorAll('script:not([src])')]
    .map(s => s.textContent)
    .join('\n');
  dom.window.eval(
    `${inline}\n;window.setData = d => { poolData = d; renderAll(d); };
     window.openExercise = openExercise; window.checkExercise = checkExercise;`
  );
  return {
    fetch,
    handlers,
    w: w as unknown as Window & {
      setData: (d: unknown) => void;
      openExercise: () => void;
      checkExercise: () => Promise<void>;
    },
  };
}

const f = (id: string) => ({ id, lastName: id, firstName: id });
const data = (exercise: boolean) => ({
  poolId: 'p1',
  fencers: [f('a'), f('b')],
  matches: [],
  isComplete: true,
  ...(exercise ? { exercise: true } : {}),
});

describe('/poule : exercice de feuille de poule', () => {
  it('bouton seulement si l’exercice est proposé', () => {
    const { w } = load([]);
    w.setData(data(false));
    expect(w.document.getElementById('exercise-open')?.hidden).toBe(true);
    w.setData(data(true));
    expect(w.document.getElementById('exercise-open')?.hidden).toBe(false);
  });

  it('cases vierges ; les fausses marquées avec ✗ accessible, puis corrigeables', async () => {
    const { w, fetch } = load(['c:a:b']);
    w.setData(data(true));
    w.openExercise();
    const inputs = [...w.document.querySelectorAll<HTMLInputElement>('#exercise-grid input')];
    expect(inputs.every(i => i.value === '')).toBe(true);
    const cell = w.document.querySelector('[data-key="c:a:b"]')!;
    const input = cell.querySelector('input')!;
    input.value = 'W3';
    input.dispatchEvent(new (w as any).Event('input'));
    await w.checkExercise();
    expect(JSON.parse(fetch.mock.calls[0][1]!.body)).toEqual({
      poolId: 'p1',
      answers: { cells: { 'a:b': 'W3' }, stats: {} },
    });
    expect(cell.classList.contains('wrong')).toBe(true);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    input.dispatchEvent(new (w as any).Event('input'));
    expect(cell.classList.contains('wrong')).toBe(false);
  });

  it('correction officielle reçue : signalements effacés', async () => {
    const { w, handlers } = load(['c:a:b']);
    w.setData(data(true));
    w.openExercise();
    await w.checkExercise();
    const cell = w.document.querySelector('[data-key="c:a:b"]')!;
    expect(cell.classList.contains('wrong')).toBe(true);
    handlers.get('pool:arena1:update')!({ ...data(false), isComplete: false });
    expect(cell.classList.contains('wrong')).toBe(false);
    expect(w.document.getElementById('exercise-result')?.textContent).toBe('');
  });

  it('signatures inchangées avec ou sans l’exercice', () => {
    const played = [{ id: 'm', fencerA: f('a'), fencerB: f('b'), status: 'finished' }];
    const sigs = (exercise: boolean) => {
      const { w } = load([]);
      w.setData({ ...data(exercise), matches: played });
      return [...w.document.querySelectorAll<HTMLButtonElement>('.sig-btn')].map(b => b.disabled);
    };
    expect(sigs(true)).toEqual([false, false]);
    expect(sigs(false)).toEqual([false, false]);
  });
});
