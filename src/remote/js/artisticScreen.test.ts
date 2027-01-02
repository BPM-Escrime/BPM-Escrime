// @vitest-environment jsdom
/**
 * Écran de projecteur artistique (docs/adr/0128 § 9 à § 11) : script et page réels, avec le vrai
 * bpPoll de common.js ; route publique simulée, horloge simulée.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { REMOTE_HTML_FILES } from '../../main/remote/htmlLoader';

const read = (name: string) => readFileSync(join(__dirname, '..', name), 'utf8');
const page = read('ecran.html');
const script = read('js/artisticScreen.js');

const people = [{ lastName: 'Dupont', firstName: 'Jean', club: 'ASL' }];
const result = (n: number, over: object = {}) => ({
  order: n,
  title: `T-${n}`,
  participants: people,
  category: null,
  rank: n,
  final: 20 - n / 3,
  provisional: false,
  ...over,
});
const view = (over: object = {}) => ({
  artistic: true,
  title: 'Chorégraphies',
  current: { order: 3, title: 'Duel', participants: people, category: 'duel' },
  next: { order: 4, title: 'Suite', participants: [], category: null },
  results: [] as object[],
  revealed: null as object | null,
  max: 30 as number | null,
  ...over,
});

let answer: { status: number; body: unknown } | 'down' | 'hang';
let reduced: boolean;
const fetchMock = vi.fn(async (_url: string, init: { signal: AbortSignal }) => {
  if (answer === 'down') throw new Error('réseau');
  if (answer === 'hang')
    return new Promise<never>((_r, reject) =>
      init.signal.addEventListener('abort', () => reject(new Error('abort')))
    );
  const { status, body } = answer;
  return { ok: status === 200, status, json: async () => body };
});
const show = (body: unknown) => (answer = { status: 200, body });
const text = (selector: string) => document.querySelector(selector)?.textContent ?? '';
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const rows = () =>
  Array.from(document.querySelectorAll('tbody tr'), r => r.children[1].textContent);

async function open() {
  const body = new DOMParser().parseFromString(page, 'text/html').body;
  body.querySelectorAll('script').forEach(s => s.remove());
  document.body.replaceChildren(...Array.from(body.childNodes));
  new Function(read('common.js')).call(window);
  new Function(script).call(window);
  await wait(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockClear();
  reduced = false;
  window.history.pushState({}, '', '/competition/c1/ecran');
  Object.assign(window, {
    fetch: fetchMock,
    T: (k: string) => k,
    initRemoteI18n: () => Promise.resolve(),
    matchMedia: () => ({ matches: reduced }),
  });
});
afterEach(() => vi.useRealTimers());

describe('écran de projecteur', () => {
  it('une seule source, la route publique, relue toutes les 5 s, même après des échecs', async () => {
    show(view());
    await open();
    await wait(5000);
    answer = 'down';
    await wait(15000);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(new Set(fetchMock.mock.calls.map(c => c[0]))).toEqual(
      new Set(['/api/competitions/c1/artistic-public'])
    );
    // Lecture seule : aucune méthode, aucun corps
    for (const [, init] of fetchMock.mock.calls)
      expect(Object.keys(init).sort()).toEqual(['cache', 'signal']);
  });
  it('page chargée par le serveur, textes et cadence partagés', () => {
    expect(REMOTE_HTML_FILES as readonly string[]).toContain('ecran.html');
    for (const src of ['/i18n.js', '/common.js', '/js/artisticScreen.js'])
      expect(page).toContain(`<script src="${src}"></script>`);
  });
  it('aucun socket, aucune commande, aucun HTML interprété', () => {
    for (const source of [page, script])
      expect(source).not.toMatch(
        /socket\.io|\bio\(|\.emit\(|innerHTML|insertAdjacentHTML|<button|<form/
      );
  });
  it('en haut la prestation en cours, sa catégorie, et la suivante', async () => {
    show(view());
    await open();
    expect(text('#title')).toBe('Chorégraphies');
    expect(text('#top h2')).toBe('results.artistic_current');
    expect(text('#top .title')).toBe('3. Duel');
    expect(text('#top .people')).toBe('DUPONT Jean (ASL)');
    expect(text('#top .category')).toBe('results.artistic_category_duel');
    expect(document.querySelector('#top .note')).toBeNull();
    expect(text('#next')).toContain('4. Suite');
  });
  it('en bas le classement publié, par pages de 10 lignes, 8 s chacune', async () => {
    show(view({ results: Array.from({ length: 21 }, (_, i) => result(i + 1)) }));
    await open();
    expect(rows()).toHaveLength(10);
    expect(rows()[0]).toBe('T-1');
    expect(text('.head span')).toBe('1 / 3');
    await wait(7999);
    expect(rows()[0]).toBe('T-1');
    await wait(1);
    expect(rows()[0]).toBe('T-11');
    await wait(8000);
    expect(rows()).toEqual(['T-21']);
    await wait(8000);
    expect(rows()[0]).toBe('T-1');
  });
  it('dix lignes : une seule page', async () => {
    show(view({ results: Array.from({ length: 10 }, (_, i) => result(i + 1)) }));
    await open();
    await wait(8000);
    expect(rows()).toHaveLength(10);
    expect(document.querySelector('.head span')).toBeNull();
  });
  it('état de la connexion : celui de la dernière réponse ; l’affichage reste', async () => {
    show(view());
    await open();
    expect(text('#link')).toBe('results.artistic_online');
    answer = { status: 500, body: {} };
    await wait(5000);
    expect(text('#link')).toBe('results.artistic_offline');
    expect(text('#top .title')).toBe('3. Duel');
    show(view());
    await wait(5000);
    expect(text('#link')).toBe('results.artistic_online');
    // Aucune réponse en 5 s : coupure
    answer = 'hang';
    await wait(10000);
    expect(text('#link')).toBe('results.artistic_offline');
  });
  it('titres et noms posés en texte', async () => {
    const title = '<img src=x onerror=alert(1)>';
    const participants = [{ lastName: '<b>x</b>', firstName: '', club: '<i>y</i>' }];
    const bad = result(1, { title, participants });
    show(view({ title, current: bad, next: bad, revealed: bad, results: [bad] }));
    await open();
    expect(document.querySelector('img, b b, i')).toBeNull();
    expect(text('#title')).toBe(title);
    expect(rows()).toEqual([title]);
  });
  it('épreuve inconnue ou sportive : message, sans donnée', async () => {
    for (const reply of [
      { status: 404, body: { error: 'competition_not_found' } },
      { status: 200, body: { artistic: false } },
    ]) {
      answer = reply;
      await open();
      expect(text('#title')).toBe('results.artistic_unavailable');
      expect(text('#top') + text('#next') + text('#board')).toBe('');
    }
  });
});

describe('dernière note', () => {
  const revealed = result(1, { final: 17.456 });
  const animated = () => document.getElementById('top')!.classList.contains('reveal');

  it('prend la place de la prestation en cours, avec la note maximale', async () => {
    show(view({ revealed }));
    await open();
    expect(text('#top h2')).toBe('results.artistic_last');
    expect(text('#top .title')).toBe('1. T-1');
    expect(text('#top .note')).toBe('17.46 / 30');
  });
  it('sans note maximale : la note seule', async () => {
    show(view({ revealed, max: null }));
    await open();
    expect(text('#top .note')).toBe('17.46');
  });
  it('provisoire : la mention, sans chiffre ni rang', async () => {
    const prov = result(1, { title: 'Prov', rank: null, final: null, provisional: true });
    show(view({ revealed: prov, results: [prov] }));
    await open();
    expect(text('#top .note')).toBe('results.artistic_provisional');
    const cells = Array.from(document.querySelectorAll('tbody td'), c => c.textContent);
    expect(cells[0]).toBe('-');
    expect(cells[3]).toBe('results.artistic_provisional');
  });
  it('nouvelle note : animée une seule fois', async () => {
    show(view());
    await open();
    show(view({ revealed }));
    await wait(5000);
    expect(animated()).toBe(true);
    await wait(5000);
    expect(animated()).toBe(false);
    show(view({ revealed: result(2) }));
    await wait(5000);
    expect(animated()).toBe(true);
    // Départ suivant : la note s'efface, sans animation
    show(view());
    await wait(5000);
    expect(animated()).toBe(false);
  });
  it('premier chargement : pas d’animation, même après des échecs', async () => {
    answer = 'down';
    await open();
    show(view({ revealed }));
    await wait(5000);
    expect(text('#top h2')).toBe('results.artistic_last');
    expect(animated()).toBe(false);
  });
  it('jamais sous prefers-reduced-motion', async () => {
    reduced = true;
    show(view());
    await open();
    show(view({ revealed }));
    await wait(5000);
    expect(text('#top h2')).toBe('results.artistic_last');
    expect(animated()).toBe(false);
    // L'animation n'est posée que par cette classe
    expect(page.match(/animation:/g)).toHaveLength(1);
    expect(page).toMatch(/#top\.reveal \.note \{\s*animation: reveal/);
  });
});

describe('libellés', () => {
  it('results.artistic_* présents dans les dix langues', () => {
    const langs = ['br', 'ca', 'de', 'en', 'es', 'fr', 'it', 'pt', 'ru', 'zh-HK'];
    const keys = 'last online offline unavailable category_duel category_battle category_ensemble';
    for (const lang of langs)
      for (const key of keys.split(' '))
        expect(read(`i18n/${lang}.js`)).toContain(`'results.artistic_${key}': '`);
  });
});
