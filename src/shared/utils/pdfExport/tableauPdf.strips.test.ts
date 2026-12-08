// @vitest-environment jsdom
/**
 * Saut de page au changement de piste réglable (#2494) : par défaut une page par piste ;
 * option désactivée, les pistes s'enchaînent (N matchs par page), chaque groupe garde son
 * en-tête de piste et chaque feuille son numéro de piste. Relu par DOMParser (jsdom).
 */
import { describe, it, expect } from 'vitest';
import { generateTableauHTML, type TableauMatchForPDF } from './tableauPdf';

const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

const match = (id: string, arena: number | null, position = 1): TableauMatchForPDF => ({
  id,
  round: 32,
  position,
  fencerA: { id: `${id}-a`, lastName: 'Alpha', firstName: 'A' },
  fencerB: { id: `${id}-b`, lastName: 'Beta', firstName: 'B' },
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
  arena,
});

const render = (matches: TableauMatchForPDF[], perPage: number, stripPageBreak?: boolean) =>
  doc(
    generateTableauHTML(matches, perPage, 'T', undefined, undefined, false, undefined, {
      ...(stripPageBreak === undefined ? {} : { stripPageBreak }),
    })
  );

const pages = (d: Document) => [...d.querySelectorAll('.page')];
const headers = (el: ParentNode) =>
  [...el.querySelectorAll('.piste-section-header')].map(h => h.textContent ?? '');
const pisteOfCards = (el: ParentNode) =>
  [...el.querySelectorAll('.match-card-footer span:first-child')].map(s => s.textContent);

// Seizièmes : 3 matchs piste 5, 2 matchs piste 6
const SAMPLE = [
  match('a', 5, 1),
  match('b', 5, 2),
  match('c', 5, 3),
  match('d', 6, 4),
  match('e', 6, 5),
];

describe('generateTableauHTML – saut de page au changement de piste (#2494)', () => {
  it('par défaut : une page par piste (comportement historique)', () => {
    const d = render(SAMPLE, 4);
    const p = pages(d);
    expect(p).toHaveLength(2);
    expect(headers(p[0])).toEqual(['Piste 5 — 3 combats']);
    expect(headers(p[1])).toEqual(['Piste 6 — 2 combats']);
    expect(p[0].classList.contains('page-break')).toBe(true);
  });

  it('option cochée explicitement : identique au défaut', () => {
    expect(render(SAMPLE, 4, true).body.innerHTML).toBe(render(SAMPLE, 4).body.innerHTML);
  });

  it('option décochée : la piste 6 suit la piste 5 sur la même page', () => {
    const d = render(SAMPLE, 4, false);
    const p = pages(d);
    expect(p).toHaveLength(2);
    expect(headers(p[0])).toEqual(['Piste 5 — 3 combats', 'Piste 6 — 1 combat']);
    expect(pisteOfCards(p[0])).toEqual(['Piste 5', 'Piste 5', 'Piste 5', 'Piste 6']);
    expect(headers(p[1])).toEqual(['Piste 6 (suite) — 1 combat']);
    expect(pisteOfCards(p[1])).toEqual(['Piste 6']);
    expect(p[1].classList.contains('page-break')).toBe(false);
  });

  it('option décochée : pas de page vide quand la frontière tombe sur un changement de piste', () => {
    const d = render(SAMPLE, 3, false);
    const p = pages(d);
    expect(p).toHaveLength(2);
    expect(headers(p[0])).toEqual(['Piste 5 — 3 combats']);
    expect(headers(p[1])).toEqual(['Piste 6 — 2 combats']);
    expect(p.every(page => page.querySelectorAll('.match-card').length > 0)).toBe(true);
  });

  it('option décochée : ordre par piste conservé, non assignés à la fin', () => {
    const d = render([match('x', null), match('y', 2), match('z', 1)], 4, false);
    expect(headers(d)).toEqual([
      'Piste 1 — 1 combat',
      'Piste 2 — 1 combat',
      'Non assignés — 1 combat',
    ]);
    expect(pages(d)).toHaveLength(1);
  });

  it('sans piste (mono-flux) : option sans effet', () => {
    const noArena = [1, 2, 3]
      .map(i => match(`m${i}`, null, i))
      .map(m => ({ ...m, arena: undefined }));
    expect(render(noArena, 2, false).body.innerHTML).toBe(render(noArena, 2).body.innerHTML);
  });

  it('feuille jamais coupée, en-tête de piste lié à sa première feuille', () => {
    const html = generateTableauHTML(SAMPLE, 4, 'T', undefined, undefined, false, undefined, {
      stripPageBreak: false,
    });
    const css = doc(html).querySelector('style')?.textContent ?? '';
    expect(css).toMatch(/\.match-card \{[^}]*break-inside: avoid/);
    expect(css).toMatch(/\.piste-section-header \{[^}]*break-after: avoid/);
  });
});
