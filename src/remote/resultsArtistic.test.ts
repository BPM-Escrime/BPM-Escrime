// @vitest-environment jsdom
/**
 * Page publique des résultats, épreuve artistique (docs/adr/0093) : le script réel de results.html
 * est exécuté ; données affichées en texte (jamais interprétées), « provisoire » visible, rafraîchi
 * par la même interrogation (bpPoll 30 s) que les autres épreuves.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const html = readFileSync(join(__dirname, 'results.html'), 'utf8');
const script = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));

async function run(artistic: unknown) {
  document.body.innerHTML = '<div id="app"></div><button id="refresh-btn"></button>';
  window.history.pushState({}, '', '/competition/c1/results');
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () => (url.endsWith('/artistic-public') ? artistic : {}),
  }));
  const poll = vi.fn((load: () => Promise<unknown>) => {
    void load();
    return { now: vi.fn() };
  });
  Object.assign(window, {
    fetch: fetchMock,
    T: (k: string) => k,
    escHtml: (s: unknown) => String(s),
    initRemoteI18n: () => Promise.resolve(),
    bpPoll: poll,
  });
  new Function(script).call(window);
  await new Promise(r => setTimeout(r, 20));
  return { fetchMock, poll };
}

const view = (over: object = {}) => ({
  artistic: true,
  title: 'Chorégraphies <b>x</b>',
  current: { order: 1, title: 'Duel', participants: [{ lastName: 'Dupont', firstName: 'Jean' }] },
  next: null,
  results: [
    {
      order: 2,
      title: '<img src=x onerror=alert(1)>',
      participants: [],
      rank: 1,
      final: 17.456,
      provisional: false,
    },
    { order: 3, title: 'Prov', participants: [], rank: null, final: null, provisional: true },
  ],
  ...over,
});

describe('results.html : épreuve artistique', () => {
  it('affiche en cours, prochaine, résultats ; titres en texte, jamais en HTML', async () => {
    const { fetchMock, poll } = await run(view());
    const app = document.getElementById('app')!;
    expect(fetchMock.mock.calls[0][0]).toBe('/api/competitions/c1/artistic-public');
    expect(app.querySelector('img')).toBeNull();
    expect(app.querySelector('b')).toBeNull();
    expect(app.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(app.textContent).toContain('1. Duel — DUPONT Jean');
    expect(app.textContent).toContain('results.artistic_none');
    expect(app.textContent).toContain('17.46');
    expect(poll).toHaveBeenCalledWith(expect.any(Function), { base: 30000, max: 120000 });
  });
  it('résultat provisoire : mention à la place de la note', async () => {
    await run(view());
    expect(document.getElementById('app')!.textContent).toContain('results.artistic_provisional');
  });
  it('épreuve non artistique : la page habituelle (results-data) est interrogée', async () => {
    const { fetchMock } = await run({ artistic: false });
    expect(fetchMock.mock.calls.map(c => c[0])).toContain('/api/competitions/c1/results-data');
  });
});
