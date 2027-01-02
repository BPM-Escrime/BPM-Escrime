/**
 * BPM - Escrime - Dossier de compétition : page de garde avec sommaire (#1325)
 * Licensed under GPL-3.0
 */

import { escapeHtml as escHtml } from '../escapeHtml';

/** Échappement HTML commun (#2204) : réexporté pour les générateurs PDF */
export { escHtml };

/** Pages occupées par la page de garde (sommaire compris), avant la première section */
export const BOOK_FRONT_PAGES = 1;

/** Première page de chaque section, à partir du nombre de pages de chacune. */
export function computeStartPages(pageCounts: number[], frontPages = BOOK_FRONT_PAGES): number[] {
  const starts: number[] = [];
  let next = frontPages + 1;
  for (const n of pageCounts) {
    starts.push(next);
    next += Math.max(1, n);
  }
  return starts;
}

/** Ligne de la page de garde : date, lieu, organisateur, horaires */
export interface BookCoverLine {
  label: string;
  value: string;
}

export interface BookFrontInput {
  competitionTitle: string;
  toc: { title: string }[];
  /** Pages de chaque section ; absent → sommaire sans numéros */
  pageCounts?: number[];
  /** Pages de la page de garde, si le sommaire déborde ; défaut BOOK_FRONT_PAGES */
  frontPages?: number;
  labels: { contents: string; page: string };
  logo?: string;
  /** Informations de l'épreuve sous le titre */
  cover?: BookCoverLine[];
}

/** HTML de la page de garde : titre, informations de l'épreuve, puis sommaire, sur une page. */
export function buildBookFrontHTML(input: BookFrontInput): string {
  const { competitionTitle, toc, pageCounts, frontPages, labels, logo, cover = [] } = input;
  const starts =
    pageCounts && pageCounts.length === toc.length
      ? computeStartPages(pageCounts, frontPages)
      : null;
  const logoTag =
    logo && logo.startsWith('data:image/')
      ? `<img class="book-logo" src="${escHtml(logo)}" alt="">`
      : '';
  const infos = cover.length
    ? `<table class="book-cover-info">${cover
        .map(l => `<tr><th>${escHtml(l.label)}</th><td>${escHtml(l.value)}</td></tr>`)
        .join('')}</table>`
    : '';
  const rows = toc
    .map(
      (e, i) =>
        `<li><span class="book-toc-title">${escHtml(e.title)}</span>${
          starts ? `<span class="book-toc-page">${labels.page} ${starts[i]}</span>` : ''
        }</li>`
    )
    .join('\n');
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><style>
.book-cover { display: flex; flex-direction: column; align-items: center; text-align: center; font-family: sans-serif; padding-top: 10mm; }
.book-cover h1 { font-size: 26pt; margin: 6mm 0 4mm; }
.book-logo { max-height: 35mm; max-width: 100mm; }
.book-cover .book-cover-info { width: auto; border-collapse: collapse; font-size: 11pt; margin: 2mm auto 0; }
.book-cover .book-cover-info th { background: none; color: #555; font-size: 11pt; font-weight: 600; text-transform: none; letter-spacing: normal; text-align: right; padding: 1mm 4mm 1mm 0; }
.book-cover .book-cover-info td { background: none; border: none; font-size: 11pt; text-align: left; padding: 1mm 0; }
.book-toc { font-family: sans-serif; padding: 8mm 15mm 0; }
.book-toc h2 { font-size: 14pt; margin: 0 0 2mm; }
.book-toc ol { list-style: none; padding: 0; margin: 0; }
.book-toc li { display: flex; justify-content: space-between; border-bottom: 1px dotted #888; padding: 1.5mm 0; font-size: 10pt; break-inside: avoid; }
</style></head><body>
<div class="book-cover">${logoTag}<h1>${escHtml(competitionTitle)}</h1>${infos}</div>
<div class="book-toc"><h2>${escHtml(labels.contents)}</h2><ol>
${rows}
</ol></div>
</body></html>`;
}

/** Types de sections du dossier, dans l'ordre par défaut (#1325) */
export const BOOK_SECTION_KINDS = [
  'appel',
  'pools',
  'ranking',
  'tableau',
  'consolation',
  'results',
] as const;
/** Sections du dossier équipes (Sabre Laser / relais) */
export const TEAM_BOOK_SECTION_KINDS = ['teamPools', 'teamTableau', 'teamRanking'] as const;
/** Sections du dossier d'une épreuve artistique (docs/adr/0092 § 3) */
export const ARTISTIC_BOOK_SECTION_KINDS = ['order', 'ranking', 'detail', 'deliberation'] as const;
export type BookSectionKind =
  | (typeof BOOK_SECTION_KINDS)[number]
  | (typeof TEAM_BOOK_SECTION_KINDS)[number]
  | (typeof ARTISTIC_BOOK_SECTION_KINDS)[number];

/**
 * Applique le choix de l'utilisateur : `order` liste les types inclus, dans l'ordre voulu.
 * Les sections d'un même type gardent leur ordre relatif. Sans `order` : tout, ordre d'origine.
 */
export function orderBookSections<T extends { kind: BookSectionKind }>(
  items: T[],
  order?: BookSectionKind[]
): T[] {
  if (!order) return items;
  const out: T[] = [];
  for (const kind of order) out.push(...items.filter(i => i.kind === kind));
  return out;
}
