import { describe, it, expect } from 'vitest';
import { generateTableauHTML, TableauMatchForPDF } from './tableauPdf';

const match = (id: string, round: number, label?: string): TableauMatchForPDF => ({
  id,
  round,
  position: 1,
  label,
  fencerA: { id: `${id}a`, lastName: 'Alpha', firstName: 'A' },
  fencerB: { id: `${id}b`, lastName: 'Beta', firstName: 'B' },
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
});

describe('generateTableauHTML – heure annoncée du tour (docs/adr/0079 §9, docs/adr/0064)', () => {
  const timeSpan = (html: string) => html.match(/<span>Heure ([^<]*)<\/span>/)?.[1];

  it('heure annoncée du tour : HH:MM locale à la place de la case blanche', () => {
    const announcedStart = new Date(2026, 11, 15, 14, 5, 30).toISOString();
    const html = generateTableauHTML([{ ...match('m1', 8), announcedStart }], 4, 'Test');
    expect(timeSpan(html)).toBe('14:05');
    expect(html).not.toContain('≈');
  });

  it('sans version publiée (null ou absent) : case blanche à remplir, comme avant', () => {
    for (const m of [{ ...match('m1', 8), announcedStart: null }, match('m1', 8)]) {
      expect(timeSpan(generateTableauHTML([m], 4, 'Test'))).toBe('___:___');
    }
  });

  it('une heure par tour : chaque feuille porte celle de son tour', () => {
    const t8 = new Date(2026, 11, 15, 10, 0).toISOString();
    const t4 = new Date(2026, 11, 15, 11, 30).toISOString();
    const html = generateTableauHTML(
      [
        { ...match('m1', 8), announcedStart: t8 },
        { ...match('m2', 4), announcedStart: t4 },
      ],
      4,
      'Test'
    );
    expect(html).toContain('<span>Heure 10:00</span>');
    expect(html).toContain('<span>Heure 11:30</span>');
  });
});

describe('generateTableauHTML – feuilles d’arbitrage', () => {
  it('par défaut : sous-titre et pastille de l’élimination directe', () => {
    const html = generateTableauHTML([match('m1', 8)], 4, 'Test');
    expect(html).toContain("Feuilles d'arbitrage — Élimination directe");
    expect(html).toContain('<div class="doc-header-badge">ED</div>');
    expect(html).toContain('Quarts de finale');
  });

  it('options : sous-titre, pastille et libellé de tour personnalisés (feuilles de vague)', () => {
    const html = generateTableauHTML(
      [match('m1', 0, 'Vague 2 — Poule 1')],
      4,
      'Test',
      undefined,
      undefined,
      false,
      undefined,
      {
        subtitle: "Feuilles d'arbitrage — Vague 2",
        badge: 'V2',
      }
    );
    expect(html).toContain("Feuilles d'arbitrage — Vague 2");
    expect(html).toContain('<div class="doc-header-badge">V2</div>');
    expect(html).toContain('Vague 2 — Poule 1');
    expect(html).not.toContain('Élimination directe');
  });

  it('flux continu (feuilles de vague, #1441) : pas de saut de page forcé entre pages de feuilles', () => {
    const matches = [1, 2, 3, 4].map(i => match(`m${i}`, 0, 'Vague 1 — Poule 1'));
    const forced = generateTableauHTML(matches, 2, 'Test');
    const flow = generateTableauHTML(matches, 2, 'Test', undefined, undefined, false, undefined, {
      continuous: true,
    });
    expect(forced).toContain('class="page page-break"');
    expect(flow).not.toContain('class="page page-break"');
  });

  it('feuilles seules (vagues rapières, #1441) : ni bandeau titre ni pied de page', () => {
    const matches = [1, 2].map(i => match(`m${i}`, 0, 'Vague 1 — Poule 1'));
    const html = generateTableauHTML(
      matches,
      2,
      'Coupe X',
      undefined,
      undefined,
      false,
      undefined,
      {
        continuous: true,
        sheetsOnly: true,
      }
    );
    expect(html).not.toContain('Coupe X</h1>');
    expect(html).not.toContain('<div class="doc-header ');
    expect(html).not.toContain('<div class="doc-footer">');
    expect(html).toContain('Vague 1 — Poule 1');
  });

  it('#2491 : catégorie et sexe de l’épreuve dans l’en-tête de chaque page', () => {
    const html = generateTableauHTML(
      [match('m1', 8)],
      1,
      'Test',
      undefined,
      undefined,
      false,
      undefined,
      {
        epreuveTag: 'M11 F',
      }
    );
    expect(html).toContain('<div class="doc-header-epreuve">M11 F</div>');
  });

  it('#2491 : sans étiquette, pas d’élément d’épreuve', () => {
    const html = generateTableauHTML([match('m1', 8)], 1, 'Test');
    expect(html).not.toContain('doc-header-epreuve">');
  });
});
