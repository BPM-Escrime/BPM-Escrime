// @vitest-environment jsdom
/** Portail public des épreuves de la journée (#2499) : scripts réels des pages */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const scriptOf = (name: string) => {
  const html = readFileSync(join(__dirname, name), 'utf8');
  return html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
};
const escHtml = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const settle = () => new Promise(r => setTimeout(r, 20));

async function run(page: string, url: string, body: (u: string) => unknown) {
  window.history.pushState({}, '', url);
  Object.assign(window, {
    fetch: vi.fn(async (u: string) => ({ ok: true, json: async () => body(u) })),
    T: (k: string) => k,
    escHtml,
    initRemoteI18n: () => Promise.resolve(),
    bpPoll: (load: () => Promise<unknown>) => {
      void load();
      return { now: vi.fn() };
    },
  });
  new Function(scriptOf(page)).call(window);
  await settle();
}

describe('portail de la journée', () => {
  it('chaque épreuve : lien vers ses résultats et avancement ; titre en texte', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    await run('journee.html', '/journee', () => ({
      day: { name: 'Samedi', date: '2026-12-12' },
      competitions: [{ id: 'c1', title: '<b>Épée</b>', weapon: 'E', stage: 'pools' }],
      strips: [],
    }));
    const link = document.querySelector('a.competition-row')!;
    expect(link.getAttribute('href')).toBe('/competition/c1/results?from=journee');
    expect(link.textContent).toContain('journee.stage_pools');
    expect(link.textContent).toContain('<b>Épée</b>');
    expect(link.querySelector('b')).toBeNull();
  });

  it('résultats : retour au portail, recherche par nom sans accent', async () => {
    document.body.innerHTML = '<div id="app"></div><button id="refresh-btn"></button>';
    const fencer = (id: string, lastName: string) => ({ id, lastName, firstName: 'A', club: '' });
    await run('results.html', '/competition/c1/results?from=journee', u =>
      u.endsWith('/artistic-public')
        ? {}
        : {
            competition: { id: 'c1', title: 'Épée', day: '' },
            pools: [],
            overallRanking: [],
            tableau: [],
            finalResults: [
              { rank: 1, fencer: fencer('f1', 'Lefèvre') },
              { rank: 2, fencer: fencer('f2', 'Durand') },
            ],
          }
    );
    expect(document.querySelector('a[href="/journee"]')).not.toBeNull();
    const input = document.getElementById('fencer-search') as HTMLInputElement;
    input.value = 'lefev';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const select = document.getElementById('fencer-select') as HTMLSelectElement;
    expect(select.value).toBe('f1');
    expect(Array.from(select.options).filter(o => !o.hidden)).toHaveLength(2);
    expect(document.querySelector('.fencer-card')!.textContent).toContain('LEFÈVRE');
  });

  it('résultats ouverts hors de la journée : pas de retour', async () => {
    document.body.innerHTML = '<div id="app"></div><button id="refresh-btn"></button>';
    await run('results.html', '/competition/c1/results', u =>
      u.endsWith('/artistic-public')
        ? {}
        : { competition: { id: 'c1', title: 'x', day: '' }, pools: [], finalResults: [] }
    );
    expect(document.querySelector('a[href="/journee"]')).toBeNull();
  });
});
