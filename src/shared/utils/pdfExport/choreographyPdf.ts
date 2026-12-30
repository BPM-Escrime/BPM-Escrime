/**
 * BPM - Escrime - Chorégraphie (#2164) : page de garde (informations,
 * combattants, assistants), puis une page par séquence (tableau des actions).
 * Licensed under GPL-3.0
 */
import {
  fighterColor,
  moveOf,
  type Choreography,
  type ChoreographyFighter,
  type ChoreographyMove,
  type SequenceType,
} from '../../domain/choreography';
import { exportFileName } from '../fileNames';
import { escHtml as esc } from './bookToc';
import { BASE_CSS, pdfLang, pdfT, uiT } from './core';
import { keyInstant, timeline } from '../../domain/choreography/scene';
import { FFE_CSS, ffeCover, ffeSequenceTable, imposedMark, speechBox, thumb } from './ffeSheet';
import { savePDF } from './output';

const disciplineLabel = (d: Choreography['discipline']): string =>
  ({
    artistic: uiT('choreo.discipline_artistic', 'Escrime artistique'),
    laserTechnical: uiT('choreo.discipline_laserTechnical', 'Sabre laser technique'),
    laserChoreography: uiT('choreo.discipline_laserChoreography', 'Sabre laser chorégraphié'),
  })[d];

const typeLabel = (type: SequenceType): string =>
  ({
    phrase: uiT('choreo.type_phrase', 'Phrase d’armes'),
    cell: uiT('choreo.type_cell', 'Cellule (forme)'),
    connection: uiT('choreo.type_connection', 'Connexion'),
    stage: uiT('choreo.type_stage', 'Jeu'),
    salute: uiT('choreo.type_salute', 'Salut'),
  })[type];

/** Comme l'éditeur ASL-FFE : au-delà, la phrase continue sur un autre tableau */
const ACTIONS_PER_TABLE = 8;

interface Cell {
  html: string;
  style?: string;
}

const CSS = `
  h1 { color: var(--navy); font-size: 20pt; }
  h2 { color: var(--navy); font-size: 13pt; margin: 5mm 0 2mm; }
  .choreo-meta { margin: 2mm 0; color: var(--gray-dark); }
  .choreo-plot { white-space: pre-wrap; margin-top: 3mm; }
  table { width: 100%; border-collapse: collapse; }
  th { background: var(--navy); color: var(--white); text-align: left; padding: 2mm; font-size: 9pt; }
  td { border-bottom: 0.2mm solid var(--border); padding: 2mm; vertical-align: top; font-size: 9pt; }
  tr { page-break-inside: avoid; }
  .choreo-page { page-break-before: always; }
  .choreo-num { width: 8mm; font-weight: 700; }
  .choreo-sheet { table-layout: fixed; margin-bottom: 4mm; }
  .choreo-sheet th, .choreo-sheet td { border: 0.2mm solid var(--border); overflow-wrap: anywhere; }
  .choreo-sheet thead th:first-child { width: 30mm; }
  .choreo-sheet th.choreo-fighter { color: #fff; }
  .choreo-imposed { font-weight: 700; border: 1.5px solid currentColor; padding: 0 4px; margin-bottom: 2px; display: inline-block; }
  .choreo-speech { border: 0.3mm solid var(--border); border-radius: 3mm; padding: 1mm 2mm; margin-top: 1mm; }
  .choreo-thumb svg { width: 100%; height: 22mm; }
`;

export function generateChoreographyHTML(doc: Choreography): string {
  const name = (f: ChoreographyFighter): string =>
    [f.firstName, f.lastName].filter(Boolean).join(' ') ||
    `${uiT('choreo.fighter', 'Combattant')} ${f.id}`;
  const nameOf = (id: number): string => {
    const f = doc.fighters.find(x => x.id === id);
    return f ? name(f) : '';
  };

  const meta = (label: string, value: string): string =>
    value ? `<div class="choreo-meta"><b>${esc(label)}</b> ${esc(value)}</div>` : '';

  const people = (title: string, rows: string[][]): string =>
    rows.length
      ? `<h2>${esc(title)}</h2><table><tbody>${rows
          .map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      : '';

  // Planche : la vue de dessus au moment de la touche, sinon au milieu de chaque action (docs/adr/0123)
  const picture = (sequence: number, action: number): string => {
    const step = timeline(doc).find(s => s.sequence === sequence && s.action === action);
    return step ? thumb(doc, keyInstant(doc, step)) : '';
  };

  /** Case d'une cible : nom et couleur du combattant visé */
  const aimed = (target: number): Cell => {
    const c = fighterColor(doc.fighters, target);
    return c
      ? { html: esc(nameOf(target)), style: `background:${c.soft};color:${c.text};font-weight:700` }
      : { html: '' };
  };
  const plain = (value: string): Cell => ({ html: esc(value) });

  // Lignes d'un combattant, dans l'ordre du tableau de l'éditeur ASL-FFE
  const rows = (): [string, (m: ChoreographyMove) => Cell][] => {
    const hand = (
      side: 'rightHand' | 'leftHand',
      title: string,
      short: string
    ): [string, (m: ChoreographyMove) => Cell][] => [
      [title, m => plain(m[side].technique)],
      [`${uiT('choreo.zone', 'Zone')} ${short}`, m => plain(m[side].zone)],
      [`${uiT('choreo.target', 'Cible')} ${short}`, m => aimed(m[side].target)],
    ];
    return [
      [uiT('choreo.imposed', 'Imposé'), m => ({ html: imposedMark(m) })],
      ...hand('rightHand', uiT('choreo.rightHand', 'Main droite'), pdfT('choreo_right_hand', 'MD')),
      ...hand('leftHand', uiT('choreo.leftHand', 'Main gauche'), pdfT('choreo_left_hand', 'MG')),
      [uiT('choreo.footwork', 'Déplacement'), m => plain(m.footwork)],
      [uiT('choreo.comment', 'Commentaire'), m => plain(m.comment)],
      [uiT('choreo.speech', 'Réplique'), m => ({ html: speechBox(m) })],
    ];
  };

  // Une colonne par action, un bloc de lignes par combattant ; les lignes vides sont omises
  const grid = (s: (typeof doc.sequences)[number], i: number): string => {
    const tables: string[] = [];
    for (let from = 0; from < s.actions.length; from += ACTIONS_PER_TABLE) {
      const actions = s.actions.slice(from, from + ACTIONS_PER_TABLE).map((_, k) => from + k);
      const blocks = doc.fighters.map(f => {
        const c = fighterColor(doc.fighters, f.id)!;
        const lines = rows()
          .map(([title, pick]) => ({
            title,
            cells: actions.map(a => pick(moveOf(s, a, f.id))),
          }))
          .filter(line => line.cells.some(x => x.html))
          .map(
            line =>
              `<tr><th scope="row" style="background:${c.soft};color:${c.text}">${esc(line.title)}</th>${line.cells
                .map(x => `<td${x.style ? ` style="${x.style}"` : ''}>${x.html}</td>`)
                .join('')}</tr>`
          )
          .join('');
        return `<tbody><tr><th class="choreo-fighter" colspan="${actions.length + 1}" style="background:${c.main}">${esc(name(f))} (${f.id})</th></tr>${lines}</tbody>`;
      });
      tables.push(
        `<table class="choreo-sheet"><thead><tr><th></th>${actions
          .map(a => `<th>${a + 1}</th>`)
          .join('')}</tr><tr><th></th>${actions
          .map(a => `<td class="choreo-thumb">${picture(i, a)}</td>`)
          .join('')}</tr></thead>${blocks.join('')}</table>`
      );
    }
    return tables.join('');
  };

  // Escrime artistique : modèle FFE (docs/adr/0027 § 6)
  const artistic = doc.discipline === 'artistic';
  const sequences = doc.sequences
    .map(
      (s, i) => `<section class="choreo-page">
    <h2>${i + 1}. ${esc(typeLabel(s.type))}</h2>
    ${s.description ? `<p class="choreo-plot">${esc(s.description)}</p>` : ''}
    ${artistic ? ffeSequenceTable(doc, s, i, name) : grid(s, i)}</section>`
    )
    .join('');

  return `<!DOCTYPE html><html lang="${esc(pdfLang())}"><head><meta charset="utf-8">
  <title>${esc(doc.title)}</title><style>${BASE_CSS}${CSS}${artistic ? FFE_CSS : ''}@page { size: A4 landscape; }</style></head><body>
  <section>
    <h1>${esc(doc.title)}</h1>
    ${meta(uiT('choreo.discipline', 'Discipline'), disciplineLabel(doc.discipline))}
    ${meta(uiT('choreo.club', 'Club'), doc.club)}
    ${meta(uiT('choreo.duration', 'Durée'), doc.duration)}
    ${meta(uiT('choreo.opposition', 'Durée d’opposition'), doc.opposition)}
    ${doc.plot ? `<p class="choreo-plot">${esc(doc.plot)}</p>` : ''}
    ${artistic ? ffeCover(doc, name) : ''}
    ${people(
      uiT('choreo.fighters', 'Combattants'),
      doc.fighters.map(f => [
        name(f),
        f.license,
        f.captain ? uiT('choreo.captain', 'Capitaine') : '',
      ])
    )}
    ${people(
      uiT('choreo.assistants', 'Assistants plateau'),
      doc.assistants.map(a => [`${a.firstName} ${a.lastName}`.trim(), a.license, a.role])
    )}
  </section>
  ${sequences}
  </body></html>`;
}

export async function exportChoreographyToPDF(doc: Choreography): Promise<void> {
  await savePDF(generateChoreographyHTML(doc), exportFileName([doc.title], 'pdf'));
}
