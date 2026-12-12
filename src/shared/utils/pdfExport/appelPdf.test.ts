// @vitest-environment jsdom
/**
 * Feuille d'appel : titre de l'épreuve en en-tête, modèle « Appel », impression directe (#2718)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateAppelHTML, printAppelHTML } from './appelPdf';
import { buildDefaultTemplate, PDF_ELEMENT_IDS } from '../../types/pdfTemplate.types';
import { Fencer, FencerStatus, Gender } from '../../types';

const fencer = (over: Partial<Fencer> = {}): Fencer => ({
  id: 'f1',
  ref: 1,
  lastName: 'Dupont',
  firstName: 'Léa',
  gender: Gender.FEMALE,
  nationality: 'FRA',
  club: 'CE Lille',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const COLS = ['ref', 'lastName', 'firstName', 'club', 'status'];

describe("feuille d'appel (#2718)", () => {
  it("affiche le titre de l'épreuve dans l'en-tête", () => {
    const html = generateAppelHTML([fencer()], COLS, "Liste d'appel", 'Épée Dames M20');
    const body = html.slice(html.indexOf('<body>'));
    const header = body.slice(body.indexOf('class="doc-header"'), body.indexOf('class="gold-bar"'));
    expect(header).toContain('Épée Dames M20');
    expect(header).toContain('1 tireur');
  });

  it('applique le modèle « Appel » : titre, couleurs, éléments masqués', () => {
    const template = buildDefaultTemplate('appel');
    template.customTitle = 'Appel du matin';
    template.colors.navy = '#112233';
    template.elements = template.elements.map(e =>
      e.id === 'footer' ? { ...e, visible: false } : e
    );
    const html = generateAppelHTML([fencer()], COLS, "Liste d'appel", 'Coupe', undefined, template);
    expect(html).toContain('<h1>Appel du matin</h1>');
    expect(html).toContain('--navy: #112233');
    expect(html).not.toContain('class="doc-footer"');
  });

  it("ignore le modèle d'un autre document", () => {
    const template = { ...buildDefaultTemplate('ranking'), customTitle: 'Classement perso' };
    const html = generateAppelHTML([fencer()], COLS, "Liste d'appel", 'Coupe', undefined, template);
    expect(html).toContain('<h1>Liste d&#39;appel</h1>');
    expect(html).not.toContain('Classement perso');
    expect(html).toContain('class="doc-footer"');
  });

  it("l'ordre du modèle range les éléments", () => {
    const template = buildDefaultTemplate('appel');
    template.elements = template.elements.map(e => (e.id === 'footer' ? { ...e, order: -1 } : e));
    const html = generateAppelHTML([fencer()], COLS, 'Appel', 'Coupe', undefined, template);
    const body = html.slice(html.indexOf('<body>'));
    expect(body.indexOf('class="doc-footer"')).toBeLessThan(body.indexOf('class="doc-header"'));
  });

  it('échappe le titre et les données des tireurs', () => {
    const html = generateAppelHTML(
      [fencer({ lastName: '<b>x</b>', club: 'A & B' })],
      COLS,
      'Appel',
      '<script>alert(1)</script>'
    );
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;B&gt;X&lt;/B&gt;');
    expect(html).toContain('A &amp; B');
  });

  it('colonne Niveau : libellé de la formule selon le niveau du tireur (ADR-0043)', () => {
    const html = generateAppelHTML(
      [fencer({ level: 1 }), fencer({ id: 'f2', lastName: 'Martin', level: 2 })],
      ['lastName', 'level'],
      'Appel',
      'Coupe',
      undefined,
      undefined,
      ['Débutant', 'Confirmé']
    );
    expect(html).toContain('<td>Débutant</td>');
    expect(html).toContain('<td>Confirmé</td>');
  });

  it('modèle « Appel » : en-tête, séparateur, liste, pied de page', () => {
    expect(PDF_ELEMENT_IDS.appel).toEqual(['header', 'gold-bar', 'appel-table', 'footer']);
  });
});

describe("impression directe de l'appel (#2718)", () => {
  let printHtml: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    printHtml = vi.fn().mockResolvedValue({ success: true });
    (window as any).electronAPI = { file: { printHtml } };
  });
  afterEach(() => {
    delete (window as any).electronAPI;
  });

  it("imprime la feuille avec le titre de l'épreuve", async () => {
    await printAppelHTML([fencer()], COLS, 'Sabre Hommes U17');
    const html = printHtml.mock.calls[0][0] as string;
    expect(html).toContain('Sabre Hommes U17');
    expect(html).toContain('DUPONT');
  });

  it('refuse une liste vide', async () => {
    await expect(printAppelHTML([], COLS, 'Coupe')).rejects.toThrow();
    expect(printHtml).not.toHaveBeenCalled();
  });
});
