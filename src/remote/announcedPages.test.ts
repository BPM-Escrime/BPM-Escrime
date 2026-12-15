// @vitest-environment jsdom
/**
 * Heure annoncée sur les pages distantes (docs/adr/0079 §9) : emplacement de la ligne sur l'écran
 * de l'arène (TV), l'écran public d'arène et la tablette d'arbitre, poule du tireur, tableau de bord sans fin estimée.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { JSDOM } from 'jsdom';

const read = (f: string) => readFileSync(join(__dirname, f), 'utf8');
const common = read('common.js');
const announced = read('js/announced.js');

function load(page: string) {
  const dom = new JSDOM(read(`${page}.html`), {
    url: `http://localhost/${page}`,
    runScripts: 'outside-only',
  });
  dom.window.eval(common);
  dom.window.eval(announced);
  return dom.window as unknown as Window & {
    bpApplyAnnounced: (doc: Document, data: unknown, T: (k: string) => string) => string | null;
  };
}

describe('ligne « annoncée » de la piste', () => {
  it.each(['arena', 'public', 'referee'])(
    '%s : ligne masquée, puis bloc annoncé, puis masquée',
    page => {
      const w = load(page);
      const line = [...w.document.querySelectorAll<HTMLElement>('[data-announced]')];
      expect(line.length).toBe(1);
      expect(line[0].hidden).toBe(true);
      const T = (k: string) => k;
      const start = new Date(2026, 11, 15, 10, 30).toISOString();
      w.bpApplyAnnounced(w.document, { announced: { kind: 'pool', index: 3, start } }, T);
      expect(line[0].hidden).toBe(false);
      w.bpApplyAnnounced(w.document, { announced: null }, T);
      expect(line[0].hidden).toBe(true);
    }
  );

  it('les trois écrans appliquent la ligne à chaque mise à jour d’arène', () => {
    expect(read('js/arenaDisplay.js')).toContain('bpApplyArenaHeader?.(document, data');
    expect(read('js/publicDisplay.js')).toContain('bpApplyArenaHeader?.(document, data');
    expect(read('js/refereeAppBase.js')).toContain('bpApplyArenaHeader?.(document, data');
  });
});

describe('page du tireur : poule annoncée', () => {
  const html = read('tireur.html');
  it('emplacement masqué, script partagé, rendu par le libellé commun', () => {
    expect(html).toContain('<script src="/js/announced.js"></script>');
    expect(html).toMatch(/id="announced-pool" hidden/);
    expect(html).toContain('BPAnnounced.fencerScheduleLine(T, data)');
  });
});

describe('tableau de bord : plus de fin estimée', () => {
  const html = read('dashboard.html');
  it('ni cadre, ni écoute eta:update, ni libellés de fin estimée', () => {
    expect(html).not.toMatch(/eta:update|id="eta|eta-time|etaPhaseLabel|updateEta|dashboard\.eta/);
  });
});
