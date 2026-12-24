/**
 * BPM - Escrime - Chorégraphie (#2164, docs/adr/0027) : page de garde (informations,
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
import { BASE_CSS, pdfLang, pdfT } from './core';
import { savePDF } from './output';

const disciplineLabel = (d: Choreography['discipline']): string =>
  ({
    artistic: pdfT('choreo_discipline_artistic', 'Escrime artistique'),
    laserTechnical: pdfT('choreo_discipline_laser_technical', 'Sabre laser technique'),
    laserChoreography: pdfT('choreo_discipline_laser_choreography', 'Sabre laser chorégraphié'),
  })[d];

const typeLabel = (type: SequenceType): string =>
  ({
    phrase: pdfT('choreo_type_phrase', 'Phrase d’armes'),
    cell: pdfT('choreo_type_cell', 'Cellule (forme)'),
    connection: pdfT('choreo_type_connection', 'Connexion'),
    stage: pdfT('choreo_type_stage', 'Jeu'),
    salute: pdfT('choreo_type_salute', 'Salut'),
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
`;

export function generateChoreographyHTML(doc: Choreography): string {
  const name = (f: ChoreographyFighter): string =>
    [f.firstName, f.lastName].filter(Boolean).join(' ') ||
    `${pdfT('choreo_fighter', 'Combattant')} ${f.id}`;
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
    `${hand(pdfT('choreo_right_hand', 'MD'), m.rightHand)}${hand(
      pdfT('choreo_left_hand', 'MG'),
      m.leftHand
    )}${m.footwork ? `<div>${esc(m.footwork)}</div>` : ''}${
      m.comment ? `<div class="choreo-comment">${esc(m.comment)}</div>` : ''
    }`;

  const meta = (label: string, value: string): string =>
    value ? `<div class="choreo-meta"><b>${esc(label)}</b> ${esc(value)}</div>` : '';

  const people = (title: string, rows: string[][]): string =>
    rows.length
      ? `<h2>${esc(title)}</h2><table><tbody>${rows
          .map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      : '';

  const sequences = doc.sequences
    .map(
      (s, i) => `<section class="choreo-page">
    <h2>${i + 1}. ${esc(typeLabel(s.type))}</h2>
    ${s.description ? `<p class="choreo-plot">${esc(s.description)}</p>` : ''}
    <table><thead><tr><th class="choreo-num">#</th>${doc.fighters
      .map(f => `<th>${esc(name(f))}</th>`)
      .join('')}</tr></thead><tbody>${s.actions
      .map(
        (_, a) =>
          `<tr><td class="choreo-num">${a + 1}</td>${doc.fighters
            .map(f => `<td>${cell(moveOf(s, a, f.id))}</td>`)
            .join('')}</tr>`
      )
      .join('')}</tbody></table></section>`
    )
    .join('');

  return `<!DOCTYPE html><html lang="${esc(pdfLang())}"><head><meta charset="utf-8">
  <title>${esc(doc.title)}</title><style>${BASE_CSS}${CSS}</style></head><body>
  <section>
    <h1>${esc(doc.title)}</h1>
    ${meta(pdfT('choreo_discipline', 'Discipline'), disciplineLabel(doc.discipline))}
    ${meta(pdfT('choreo_club', 'Club'), doc.club)}
    ${meta(pdfT('choreo_duration', 'Durée'), doc.duration)}
    ${meta(pdfT('choreo_opposition', 'Durée d’opposition'), doc.opposition)}
    ${doc.plot ? `<p class="choreo-plot">${esc(doc.plot)}</p>` : ''}
    ${people(
      pdfT('choreo_fighters', 'Combattants'),
      doc.fighters.map(f => [
        name(f),
        f.license,
        f.captain ? pdfT('choreo_captain', 'Capitaine') : '',
      ])
    )}
    ${people(
      pdfT('choreo_assistants', 'Assistants plateau'),
      doc.assistants.map(a => [`${a.firstName} ${a.lastName}`.trim(), a.license, a.role])
    )}
  </section>
  ${sequences}
  </body></html>`;
}

export async function exportChoreographyToPDF(doc: Choreography): Promise<void> {
  await savePDF(generateChoreographyHTML(doc), exportFileName([doc.title], 'pdf'));
}
