// @vitest-environment jsdom
/**
 * QR de saisie distante sur la feuille de match de tableau (#2537) : colonne `qr` du modèle,
 * désactivée par défaut, un seul QR par match (cellule fusionnée), jamais de QR sans piste.
 * Contenu relu par DOMParser (jsdom) : pas d'analyse du HTML par regex.
 */
import { describe, it, expect } from 'vitest';
import { generateTableauHTML, buildTableauStripQrs, type TableauMatchForPDF } from './tableauPdf';
import {
  buildDefaultColumns,
  buildDefaultTemplate,
  type PdfTemplate,
} from '../../types/pdfTemplate.types';

const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

const match = (id: string, arena: number | null): TableauMatchForPDF => ({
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
});

/** Modèle tableau avec la colonne `qr` visible, à la position `order` (fin par défaut) */
const templateWithQr = (qrVisible: boolean, order?: number): PdfTemplate => {
  const columns = buildDefaultColumns('tableau').map(c =>
    c.id === 'qr' ? { ...c, visible: qrVisible, order: order ?? c.order } : c
  );
  return { ...buildDefaultTemplate('tableau'), columns };
};

const QR = 'data:image/png;base64,QRQR';

describe('feuille de match de tableau : colonne « QR de saisie » (#2537)', () => {
  it('absente par défaut : aucune cellule QR', () => {
    const d = doc(
      generateTableauHTML([match('m1', 2)], 4, 'T', undefined, undefined, false, undefined, {
        stripQrDataUrls: { m1: QR },
      })
    );
    expect(d.querySelector('.qr-cell')).toBeNull();
  });

  it('visible : un QR par match, fusionné sur les deux lignes de tireurs', () => {
    const d = doc(
      generateTableauHTML(
        [match('m1', 2)],
        4,
        'T',
        undefined,
        templateWithQr(true),
        false,
        undefined,
        {
          stripQrDataUrls: { m1: QR },
        }
      )
    );
    const cells = d.querySelectorAll('.qr-cell');
    expect(cells).toHaveLength(1);
    expect(cells[0].getAttribute('rowspan')).toBe('2');
    expect(cells[0].querySelector('img')?.getAttribute('src')).toBe(QR);
  });

  it('match sans piste : cellule vide, jamais de QR factice', () => {
    const d = doc(
      generateTableauHTML(
        [match('m1', null)],
        4,
        'T',
        undefined,
        templateWithQr(true),
        false,
        undefined,
        {
          stripQrDataUrls: { m1: QR },
        }
      )
    );
    expect(d.querySelector('.qr-cell')?.querySelector('img')).toBeNull();
  });

  it('la position suit l’ordre de la colonne (avant le nom)', () => {
    const d = doc(
      generateTableauHTML(
        [match('m1', 2)],
        4,
        'T',
        undefined,
        templateWithQr(true, -5),
        false,
        undefined,
        {
          stripQrDataUrls: { m1: QR },
        }
      )
    );
    const headers = [...d.querySelectorAll('.match-table thead th')];
    expect(headers[0].classList.length).toBe(0);
    expect(headers[0].textContent).toBe('');
    expect(
      d.querySelector('.match-table tbody tr')?.firstElementChild?.classList.contains('qr-cell')
    ).toBe(true);
  });
});

describe('buildTableauStripQrs (#2537)', () => {
  it('sans serveur distant : aucun QR', async () => {
    expect(await buildTableauStripQrs([match('m1', 2)], null)).toEqual({});
  });

  it('un QR par match assigné à une piste, rien pour les matchs sans piste', async () => {
    const out = await buildTableauStripQrs(
      [match('m1', 2), match('m2', 2), match('m3', null)],
      'https://192.168.1.10:8066'
    );
    expect(Object.keys(out).sort()).toEqual(['m1', 'm2']);
    expect(out.m1).toMatch(/^data:image\/png;base64,/);
    expect(out.m1).toBe(out.m2);
  });
});
