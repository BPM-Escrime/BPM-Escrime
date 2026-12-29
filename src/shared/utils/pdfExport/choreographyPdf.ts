/**
 * BPM - Escrime - Chorégraphie (#2164) : page de garde (informations,
 * combattants, assistants), puis une page par séquence (tableau des actions).
 * Licensed under GPL-3.0
 */
import {
  moveOf,
  type Choreography,
  type ChoreographyFighter,
  type ChoreographyMove,
  type HandMove,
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
  .choreo-comment { color: var(--gray-dark); font-style: italic; }
  .choreo-imposed { font-weight: 700; border: 1.5px solid currentColor; padding: 0 4px; margin-bottom: 2px; display: inline-block; }
  .choreo-speech { border: 0.3mm solid var(--border); border-radius: 3mm; padding: 1mm 2mm; margin-top: 1mm; }
  .choreo-thumb { width: 38mm; }
  .choreo-thumb svg { width: 36mm; }
`;

export function generateChoreographyHTML(doc: Choreography): string {
  const name = (f: ChoreographyFighter): string =>
    [f.firstName, f.lastName].filter(Boolean).join(' ') ||
    `${uiT('choreo.fighter', 'Combattant')} ${f.id}`;
  const nameOf = (id: number): string => {
    const f = doc.fighters.find(x => x.id === id);
    return f ? name(f) : '';
  };

  const hand = (label: string, h: HandMove): string => {
    const target = nameOf(h.target);
    if (!h.technique && !h.zone && !target) return '';
    return `<div><b>${esc(label)}</b> ${esc(h.technique)}${h.zone ? ` (${esc(h.zone)})` : ''}${
      target ? ` → ${esc(target)}` : ''
    }</div>`;
  };
  const cell = (m: ChoreographyMove): string =>
    `${imposedMark(m)}${hand(pdfT('choreo_right_hand', 'MD'), m.rightHand)}${hand(
      pdfT('choreo_left_hand', 'MG'),
      m.leftHand
    )}${m.footwork ? `<div>${esc(m.footwork)}</div>` : ''}${
      m.comment ? `<div class="choreo-comment">${esc(m.comment)}</div>` : ''
    }${speechBox(m)}`;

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

  const grid = (s: (typeof doc.sequences)[number], i: number): string =>
    `<table><thead><tr><th class="choreo-num">#</th><th class="choreo-thumb"></th>${doc.fighters
      .map(f => `<th>${esc(name(f))}</th>`)
      .join('')}</tr></thead><tbody>${s.actions
      .map(
        (_, a) =>
          `<tr><td class="choreo-num">${a + 1}</td><td class="choreo-thumb">${picture(i, a)}</td>${doc.fighters
            .map(f => `<td>${cell(moveOf(s, a, f.id))}</td>`)
            .join('')}</tr>`
      )
      .join('')}</tbody></table>`;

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
  <title>${esc(doc.title)}</title><style>${BASE_CSS}${CSS}${artistic ? `${FFE_CSS}@page { size: A4 landscape; }` : ''}</style></head><body>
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
