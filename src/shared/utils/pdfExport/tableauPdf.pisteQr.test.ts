// @vitest-environment jsdom
/**
 * QR d'arbitrage de la piste sur les feuilles de match du tableau (#2495) : imprimé dans
 * l'en-tête de chaque groupe de piste dès que la saisie distante est active (QR fournis),
 * sans réglage du modèle ; jamais pour les matchs non assignés ni sans serveur ; pas de doublon
 * avec la colonne `qr` par match (#2537). Contenu relu par DOMParser (jsdom), pas de regex.
 */
import { describe, it, expect } from 'vitest';
import { generateTableauHTML, buildTableauStripQrs, type TableauMatchForPDF } from './tableauPdf';
import {
  buildDefaultColumns,
  buildDefaultTemplate,
  type PdfTemplate,
} from '../../types/pdfTemplate.types';

const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

const match = (
  id: string,
  arena: number | null,
  extra: Partial<TableauMatchForPDF> = {}
): TableauMatchForPDF => ({
  id,
  round: 8,
  position: 1,
  fencerA: { id: `${id}-a`, lastName: 'Alpha', firstName: 'A' },
  fencerB: { id: `${id}-b`, lastName: 'Beta', firstName: 'B' },
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
  arena,
  ...extra,
});

const QR2 = 'data:image/png;base64,PISTE2';
const QR3 = 'data:image/png;base64,PISTE3';

const headerQrs = (html: string) =>
  [...doc(html).querySelectorAll('.piste-section-header')].map(h => ({
    text: h.textContent ?? '',
    qr: h.querySelector('img.piste-section-qr')?.getAttribute('src') ?? null,
  }));

const render = (
  matches: TableauMatchForPDF[],
  qrs: Record<string, string> | undefined,
  opts: { perPage?: number; template?: PdfTemplate; stripPageBreak?: boolean } = {}
) =>
  generateTableauHTML(matches, opts.perPage ?? 4, 'T', undefined, opts.template, false, undefined, {
    ...(qrs ? { stripQrDataUrls: qrs } : {}),
    ...(opts.stripPageBreak != null ? { stripPageBreak: opts.stripPageBreak } : {}),
  });

describe('feuilles de match : QR d’arbitrage de la piste (#2495)', () => {
  it('saisie distante active : QR de chaque piste dans son en-tête, sans réglage du modèle', () => {
    const h = headerQrs(
      render([match('m1', 2), match('m2', 3)], { m1: QR2, m2: QR3 }, { stripPageBreak: false })
    );
    expect(h.map(x => x.qr)).toEqual([QR2, QR3]);
  });

  it('serveur arrêté : aucun QR', () => {
    const h = headerQrs(render([match('m1', 2)], undefined));
    expect(h).toHaveLength(1);
    expect(h[0].qr).toBeNull();
  });

  it('matchs non assignés : pas de QR, même avec d’autres pistes', () => {
    const h = headerQrs(
      render([match('m1', 2), match('m2', null)], { m1: QR2 }, { stripPageBreak: false })
    );
    expect(h.map(x => x.qr)).toEqual([QR2, null]);
  });

  it('piste sur plusieurs pages : QR répété sur l’en-tête « suite »', () => {
    const h = headerQrs(
      render(
        [match('m1', 2), match('m2', 2, { position: 2 })],
        { m1: QR2, m2: QR2 },
        {
          perPage: 1,
        }
      )
    );
    expect(h).toHaveLength(2);
    expect(h.map(x => x.qr)).toEqual([QR2, QR2]);
  });

  it('matchs de placement : QR de leur piste', () => {
    const h = headerQrs(
      render([match('p1', 3, { label: 'Places 5 à 8 — Demi-finales' })], { p1: QR3 })
    );
    expect(h[0].qr).toBe(QR3);
  });

  it('colonne `qr` du modèle imprimée (#2537) : pas de QR en double dans l’en-tête', () => {
    const columns = buildDefaultColumns('tableau').map(c =>
      c.id === 'qr' ? { ...c, visible: true } : c
    );
    const template = { ...buildDefaultTemplate('tableau'), columns };
    const html = render([match('m1', 2)], { m1: QR2 }, { template });
    expect(headerQrs(html)[0].qr).toBeNull();
    expect(doc(html).querySelector('.qr-cell img')?.getAttribute('src')).toBe(QR2);
  });

  it('URL du QR : accès arbitre de la piste sur l’adresse configurée, sans secret', async () => {
    const QRCode = (await import('qrcode')).default;
    const url = 'http://192.168.1.10:8066';
    const out = await buildTableauStripQrs([match('m1', 4)], url);
    const expected = await QRCode.toDataURL(`${url}/arene4/arbitre`, {
      width: 140,
      margin: 1,
      color: { dark: '#000', light: '#fff' },
    });
    expect(out.m1).toBe(expected);
  });
});
