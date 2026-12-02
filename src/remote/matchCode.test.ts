/**
 * Code court du match de tableau sur les pages distantes (#2476) : arène, tablette arbitre,
 * affichage public. `bpApplyMatchCode` (common.js) écrit `matchCode` dans les `[data-match-code]`.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { JSDOM } from 'jsdom';

const common = readFileSync(join(__dirname, 'common.js'), 'utf8');

function load(page: string) {
  const html = readFileSync(join(__dirname, `${page}.html`), 'utf8');
  const dom = new JSDOM(html, { url: `http://localhost/${page}`, runScripts: 'outside-only' });
  dom.window.eval(common);
  return dom.window as unknown as Window & {
    bpApplyMatchCode: (doc: Document, data: unknown) => string | null;
  };
}

describe('code court du match sur les pages distantes (#2476)', () => {
  it.each(['arena', 'referee', 'public'])('%s : pastille masquée, puis code du match', page => {
    const w = load(page);
    const chips = [...w.document.querySelectorAll<HTMLElement>('[data-match-code]')];
    expect(chips.length).toBeGreaterThan(0);
    expect(chips.every(c => c.hidden)).toBe(true);
    expect(w.bpApplyMatchCode(w.document, { match: { id: 'm' }, matchCode: 'Q3' })).toBe('Q3');
    expect(chips.every(c => !c.hidden && c.textContent === 'Q3')).toBe(true);
  });

  it('match sans code (poule) ou plus de match : masquée ; événement sans match : inchangée', () => {
    const w = load('arena');
    const chip = w.document.querySelector<HTMLElement>('[data-match-code]')!;
    w.bpApplyMatchCode(w.document, { match: { id: 'm' }, matchCode: 'CD1' });
    expect(w.bpApplyMatchCode(w.document, { theme: 'dark' })).toBeNull();
    expect(chip.textContent).toBe('CD1');
    w.bpApplyMatchCode(w.document, { match: { id: 'p' } });
    expect(chip.hidden).toBe(true);
    w.bpApplyMatchCode(w.document, { match: null, matchCode: 'F' });
    expect(chip.hidden).toBe(true);
  });

  it.each(['teamArena', 'teamReferee'])('%s : emplacement du code de la rencontre', page => {
    const html = readFileSync(join(__dirname, `${page}.html`), 'utf8');
    const doc = new JSDOM(html).window.document;
    expect(doc.getElementById('match-code')?.hasAttribute('hidden')).toBe(true);
  });
});
