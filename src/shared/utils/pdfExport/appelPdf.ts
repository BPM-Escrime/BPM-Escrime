/**
 * BPM - Escrime - PDF Export Service
 * Export PDF de la liste d'appel
 * Licensed under GPL-3.0
 */

import { categoryShortLabel } from '../../domain/fencers/fencerCategory';
import { levelLabel } from '../../domain/fencers/teamEntry';
import { Fencer } from '../../types';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import {
  savePDF,
  printHTML,
  buildCssOverrides,
  assembleBody,
  templateFor,
  BASE_CSS,
  pdfLang,
  pdfT,
} from './core';
import { escapeHtml } from '../escapeHtml';
import { getActiveLocale } from '../localeFormat';
import { formatNationality } from '../countries';
import { departmentLabel } from '../departments';
import { birthYearOf } from '../birthDate';

// ─── Export Liste d'Appel ──────────────────────────────────────────────────────

const APPEL_COL_HEADERS = (): Record<string, string> => ({
  ref: pdfT('col_ref', 'N°'),
  lastName: pdfT('col_last_name', 'Nom'),
  firstName: pdfT('col_first_name', 'Prénom'),
  birthDate: pdfT('col_born', 'Né(e)'),
  level: pdfT('col_level', 'Niveau'),
  club: pdfT('col_club', 'Club'),
  nationality: pdfT('col_nation', 'Nation'),
  region: pdfT('col_region', 'Région'),
  department: pdfT('col_department', 'Département'),
  handedness: pdfT('col_handedness', 'Latéralité'),
  ranking: pdfT('col_ranking', 'Classement'),
  license: pdfT('col_license', 'Licence'),
  status: pdfT('col_status', 'Statut'),
});

const APPEL_STATUS_LABELS = (): Record<string, string> => ({
  Q: pdfT('status_qualified', 'Qualifié'),
  E: pdfT('status_eliminated', 'Éliminé'),
  A: pdfT('status_abandoned', 'Médical'),
  X: pdfT('status_excluded', 'Exclu'),
  N: pdfT('status_not_checked_in', 'Non pointé'),
  P: pdfT('status_checked_in', 'Pointé'),
  F: pdfT('status_forfait', 'Forfait'),
});

function getFencerCellValue(fencer: Fencer, col: string, levels: readonly string[]): string {
  switch (col) {
    case 'ref':
      return String(fencer.ref);
    case 'lastName':
      return fencer.lastName.toUpperCase();
    case 'firstName':
      return fencer.firstName ?? '';
    case 'birthDate':
      return birthYearOf(fencer.birthDate) ?? '-';
    case 'category':
      return (
        (categoryShortLabel(fencer.category) || '-') +
        (fencer.handicap ? ` · ${pdfT('handicap', 'HANDI')}` : '')
      );
    case 'level':
      return levelLabel(fencer.level, levels) || '-';
    case 'club':
      return fencer.club || '-';
    case 'nationality':
      return formatNationality(fencer.nationality) || '-';
    case 'region':
      return fencer.region || '-';
    case 'department':
      return departmentLabel(fencer.department) || '-';
    case 'handedness':
      return fencer.handedness === 'L'
        ? pdfT('handedness_left', 'Gaucher')
        : pdfT('handedness_right', 'Droitier');
    case 'ranking':
      return fencer.ranking ? `#${fencer.ranking}` : '-';
    case 'license':
      return fencer.license?.trim() || '-';
    case 'status':
      return APPEL_STATUS_LABELS()[fencer.status] ?? fencer.status;
    default:
      return '';
  }
}

export function generateAppelHTML(
  fencers: Fencer[],
  visibleColumns: string[],
  title: string,
  competitionName?: string,
  logoBase64?: string,
  rawTemplate?: PdfTemplate,
  /** Entrée en équipes : libellés des niveaux de la formule (docs/adr/0043) */
  levels: readonly string[] = []
): string {
  // Modèle « Appel » seulement (#2718) : un modèle d'un autre document est ignoré
  const template = templateFor(rawTemplate, 'appel');
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const effectiveTitle = escapeHtml(template?.customTitle?.trim() || title);
  const cssOverrides = template ? buildCssOverrides(template) : '';

  const colHeaders = APPEL_COL_HEADERS();
  const headers = visibleColumns
    .map(col => `<th>${escapeHtml(colHeaders[col] ?? col)}</th>`)
    .join('');

  const rows = fencers
    .map(fencer => {
      const cells = visibleColumns
        .map(col => `<td>${escapeHtml(getFencerCellValue(fencer, col, levels))}</td>`)
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const count = fencers.length;
  const fencersLabel = pdfT('fencers_count', count > 1 ? '{{count}} tireurs' : '{{count}} tireur', {
    count,
  });
  // Titre de l'épreuve dans l'en-tête (#2718) : une feuille affichée dit de quelle épreuve elle est
  const subtitle = escapeHtml(
    competitionName ? `${competitionName} — ${fencersLabel}` : fencersLabel
  );

  const sections: Record<string, string> = {
    header: `
  <div class="doc-header">
    ${logoBase64 ? `<img class="doc-header-logo" src="${escapeHtml(logoBase64)}" alt="Logo" />` : ''}
    <div class="doc-header-left">
      <h1>${effectiveTitle}</h1>
      <div class="subtitle">${subtitle}</div>
    </div>
    <div class="doc-header-badge" style="font-size:11pt">AP</div>
  </div>`,
    'gold-bar': `  <div class="gold-bar"></div>`,
    'appel-table': `
  <table class="appel-list">
    <thead><tr>${headers}</tr></thead>
    <tbody>${rows}</tbody>
  </table>`,
    footer: `
  <div class="doc-footer">
    <span>BPM - Escrime</span>
    <span>${now}</span>
  </div>`,
  };

  const defaultOrder = ['header', 'gold-bar', 'appel-table', 'footer'];
  const body = assembleBody(sections, template, defaultOrder);

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${effectiveTitle}</title>
  <style>
    ${BASE_CSS}
    ${cssOverrides}
    table.appel-list { width: 100%; border-collapse: collapse; font-size: 9pt; }
    .appel-list th {
      background: var(--navy); color: var(--white);
      font-size: 8pt; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.8px; padding: 2.5mm 3mm; text-align: left;
    }
    .appel-list td { padding: 2mm 3mm; border-bottom: 1px solid var(--gray-light); vertical-align: middle; }
    .appel-list tr:nth-child(even) td { background: var(--gray-xlight); }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

export async function exportAppelToPDF(
  fencers: Fencer[],
  visibleColumns: string[] = [
    'ref',
    'lastName',
    'firstName',
    'birthDate',
    'club',
    'ranking',
    'status',
  ],
  title: string = pdfT('appel_title', "Liste d'appel"),
  competitionName?: string,
  logoBase64?: string,
  template?: PdfTemplate,
  levels: readonly string[] = [],
  /** Épreuve dans le nom du fichier (#2635), sans l'afficher sur la feuille */
  eventTitle: string | undefined = competitionName
): Promise<void> {
  if (fencers.length === 0)
    throw new Error(pdfT('appel_empty', "Aucun tireur dans la liste d'appel"));
  const html = generateAppelHTML(
    fencers,
    visibleColumns,
    title,
    competitionName,
    logoBase64,
    template,
    levels
  );
  await savePDF(html, exportFileName([fileLabel.rollCall(), eventTitle], 'pdf'));
}

/** Impression directe depuis l'écran Appel (#2718) : boîte d'impression intégrée, avec aperçu. */
export async function printAppelHTML(
  fencers: Fencer[],
  visibleColumns: string[],
  competitionName?: string,
  logoBase64?: string,
  template?: PdfTemplate,
  levels: readonly string[] = []
): Promise<void> {
  if (fencers.length === 0)
    throw new Error(pdfT('appel_empty', "Aucun tireur dans la liste d'appel"));
  await printHTML(
    generateAppelHTML(
      fencers,
      visibleColumns,
      pdfT('appel_title', "Liste d'appel"),
      competitionName,
      logoBase64,
      template,
      levels
    )
  );
}
