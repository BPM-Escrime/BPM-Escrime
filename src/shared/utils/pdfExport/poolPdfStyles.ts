/**
 * BPM - Escrime - Styles de la feuille de poule (grille, en-tête, matchs à jouer)
 * Extraits de poolPdf.ts (#2726)
 * Licensed under GPL-3.0
 */

import { TOUCH_MARKS_CSS } from './core';

export const POOL_SHEET_CSS = `
    /* Grille scores */
    .score-grid {
      border-collapse: collapse;
      width: 100%;
      font-size: 8.5pt;
      margin-bottom: 5mm;
    }
    .score-grid thead tr th {
      background: var(--navy);
      color: var(--white);
      font-weight: 600;
      padding: 2mm 1.5mm;
      text-align: center;
      border: 1px solid var(--navy-light);
      font-size: 8pt;
    }
    .score-grid thead .name-header { text-align: left; padding-left: 3mm; min-width: 28mm; }
    .score-grid thead .num-header { min-width: 8mm; }
    .score-grid thead .stat-header { min-width: 10mm; background: #243858; }
    .score-grid thead .rank-header { min-width: 10mm; background: var(--gold); color: var(--navy); }
    .score-grid tbody tr:nth-child(odd)  td { background: var(--white); }
    .score-grid tbody tr:nth-child(even) td { background: var(--gray-xlight); }
    .score-grid tbody td {
      border: 1px solid var(--border);
      padding: 1.8mm 1.5mm;
      text-align: center;
      vertical-align: middle;
    }
    .score-grid .num-cell {
      font-weight: 700;
      color: var(--gold);
      background: var(--navy) !important;
      font-size: 9pt;
    }
    .score-grid .name-cell {
      text-align: left;
      padding-left: 3mm;
      font-weight: 600;
      white-space: nowrap;
      font-size: 9pt;
    }
    /* Matrice : cases carrées, à remplir à la main (#2726) ; côté --mx selon la poule */
    .score-grid .mx {
      width: var(--mx, 10mm);
      min-width: var(--mx, 10mm);
      max-width: var(--mx, 10mm);
      padding: 0 !important;
    }
    .score-grid tbody .mx { height: var(--mx, 10mm); font-size: 11pt; }
    .score-grid .diagonal { background: var(--navy) !important; }
    .score-grid .cell-victory {
      background: var(--green-bg) !important;
      color: var(--green);
      font-weight: 700;
    }
    .score-grid .cell-defeat { color: var(--gray-dark); }
    .score-grid .cell-pending { background: var(--gold-bg) !important; }
    .score-grid .stat-cell {
      background: #f0f4f8 !important;
      font-weight: 500;
      font-size: 8.5pt;
    }
    .score-grid .rank-cell {
      background: var(--gold) !important;
      color: var(--navy);
      font-weight: 900;
      font-size: 10pt;
    }
    .score-grid .sig-cell {
      min-width: 32mm;
      border-left: 2px solid var(--border) !important;
      text-align: center;
      vertical-align: middle;
      padding: 1mm !important;
    }
    .score-grid thead .sig-header {
      min-width: 32mm;
      background: #1f3a5a;
      border-left: 2px solid var(--navy-light) !important;
    }

    /* Paysage (boîte d'impression ou option de la poule) : grille sur toute la largeur,
       texte et cellules agrandis (#1653) */
    @media print and (orientation: landscape) {
      .score-grid { font-size: 10.5pt; }
      .score-grid thead tr th { font-size: 9.5pt; padding: 2.4mm 2mm; }
      .score-grid tbody td { padding: 2.6mm 2mm; }
      .score-grid .num-cell { font-size: 9.5pt; }
      .score-grid .name-cell { font-size: 11pt; }
      .score-grid .stat-cell { font-size: 10pt; }
      .score-grid .rank-cell { font-size: 12pt; }
    }

    /* En-tête (#2726) : épreuve, tour et poule au centre ; poule, piste, date, arbitres à droite */
    .pool-sheet-header { gap: 4mm; padding: 3mm 5mm; align-items: stretch; }
    .pool-sheet-header .doc-header-logo { align-self: center; margin-right: 0; }
    .pool-sheet-title {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      text-align: center;
      min-width: 0;
    }
    .pool-sheet-title h1 { font-size: 15pt; font-weight: 700; line-height: 1.2; }
    .pool-sheet-title .subtitle {
      font-size: 11pt;
      font-weight: 600;
      color: var(--gold-light);
      margin-top: 1.5mm;
    }
    .pool-info {
      display: flex;
      align-items: center;
      gap: 3mm;
      flex-shrink: 0;
      max-width: 78mm;
      padding-left: 4mm;
      border-left: 1px solid var(--navy-light);
    }
    .pool-info-lines { display: flex; flex-direction: column; gap: 1mm; min-width: 45mm; }
    /* Poule et piste en même taille, ferrées à droite du bloc (#2726) */
    .pool-info-big {
      font-size: 14pt;
      font-weight: 900;
      color: var(--gold);
      line-height: 1.15;
      text-align: right;
    }
    .pool-info-line { display: flex; gap: 2mm; font-size: 8.5pt; align-items: baseline; }
    .pool-info-line:has(.pool-info-blank) { align-items: center; }
    .pool-info-label {
      color: var(--gold-light);
      font-size: 7pt;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      flex-shrink: 0;
      min-width: 17mm;
    }
    .pool-info-value { font-weight: 600; display: flex; flex-direction: column; }
    /* Case blanche à remplir à la main : fond blanc imposé, même sur le bandeau (#2726) */
    .pool-info-blank {
      display: inline-block;
      width: 40mm;
      height: 6mm;
      background: #fff;
      border: 1px solid var(--gold-light);
      border-radius: 1mm;
      vertical-align: middle;
    }
    .pool-info-blank-strip { width: 16mm; height: 6.5mm; }
    .pool-info-blank-tall { width: 46mm; height: 8.5mm; }
    /* QR de saisie distante, à gauche (#2943) : marge blanche pour la lecture au téléphone */
    .pool-info-qr {
      width: 30mm;
      height: 30mm;
      background: #fff;
      border-radius: 1mm;
      align-self: center;
      flex-shrink: 0;
    }
    /* Poule dédoublée (docs/adr/0074 §7) : un QR par piste, piste de chaque match */
    .pool-info-split { max-width: none; }
    .pool-info-qrs { display: flex; gap: 2mm; flex-shrink: 0; align-self: center; }
    .pool-info-qrs .pool-info-qr { width: 24mm; height: 24mm; }
    /* Trois pistes et plus : le titre garde sa place */
    .pool-info-qrs:has(> :nth-child(3)) .pool-info-qr { width: 17mm; height: 17mm; }
    .pool-info-qr-strip {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5mm;
      font-size: 7pt;
      font-weight: 700;
      color: var(--gold-light);
      white-space: nowrap;
    }
    .match-strip { font-weight: 600; }
    .bout-num .match-strip { display: block; font-size: 6.5pt; white-space: nowrap; }

    /* Marqueurs OCR (imprimés uniquement) */
    @media print {
      .ocr-corner {
        position: fixed;
        z-index: 9999;
        width: 6mm;
        height: 6mm;
        background: #000;
        box-sizing: border-box;
      }
      /* Repères aux coins : en-tête rentré, sinon ils mordent sur le QR (#2943) */
      .ocr-tl ~ .pool-sheet-header { padding-left: 9mm; padding-right: 9mm; }
      .ocr-corner.ocr-tl { top: 1mm; left: 1mm; }
      .ocr-corner.ocr-tr { top: 1mm; right: 1mm; }
      .ocr-corner.ocr-bl { bottom: 1mm; left: 1mm; }
      .ocr-corner.ocr-br {
        bottom: 1mm; right: 1mm;
        width: 18mm; height: 18mm;
        background: #fff;
        border: 1.5mm solid #000;
        padding: 0.5mm;
      }
    }

    /* Matchs à jouer (#2726) : 2 colonnes en portrait, 3 en paysage ; un match jamais coupé */
    ${TOUCH_MARKS_CSS}
    .bout-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 2.5mm 6mm;
      margin-bottom: 4mm;
    }
    .bout-grid-landscape { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    @media print and (orientation: landscape) {
      .bout-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    }
    .bout {
      display: flex;
      align-items: center;
      gap: 2mm;
      padding: 1.2mm 2mm;
      border: 1px solid var(--border);
      border-radius: 2mm;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .bout-num {
      font-size: 15pt;
      font-weight: 900;
      color: var(--navy);
      min-width: 10mm;
      text-align: center;
      flex-shrink: 0;
    }
    .bout-lines { display: flex; flex-direction: column; gap: 1.5mm; flex: 1; min-width: 0; }
    .bout-line { display: flex; align-items: center; gap: 2mm; line-height: 1.2; }
    .bout-fencer-num {
      font-weight: 700;
      font-size: 9pt;
      min-width: 5mm;
      text-align: center;
      border: 1px solid var(--navy);
      border-radius: 1mm;
      flex-shrink: 0;
    }
    .bout-fencer-name {
      flex: 1;
      min-width: 0;
      font-size: 8.5pt;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .bout-grid-dense { gap: 1mm 5mm; }
    .bout-grid-dense .bout { padding: 0.5mm 2mm; }
    .bout-grid-dense .bout-num { font-size: 13pt; }
    .bout-grid-dense .bout-lines { gap: 0.5mm; }
    .bout-grid-dense .bout-fencer-name { font-size: 8pt; }
    .score-grid-dense tbody td { padding: 1mm 1.5mm; }
    .bout .touch-marks { flex-shrink: 0; gap: 0.8mm; }
    .bout .touch-mark {
      min-width: 4.6mm;
      line-height: 4.6mm;
      font-size: 7pt;
      border-color: var(--gray-mid);
    }
    .bout-grid-dense .bout .touch-mark { min-width: 3.8mm; line-height: 3.8mm; }
    /* Poules de 9 et plus : 3 colonnes, case et nom réduits (numéro du tireur prioritaire) */
    .bout-grid-compact { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1mm 3mm; }
    .bout-grid-compact .bout { gap: 1.5mm; padding: 0.5mm 1.5mm; }
    .bout-grid-compact .bout-num { font-size: 11pt; min-width: 8.5mm; }
    .bout-grid-compact .bout-line { gap: 1mm; }
    .bout-grid-compact .bout-fencer-num { font-size: 8pt; min-width: 4mm; }
    .bout-grid-compact .bout-fencer-name { font-size: 7.5pt; }
    .bout-grid-compact .bout .touch-marks { gap: 0.5mm; }
    .bout-grid-compact .bout .touch-mark { min-width: 3.4mm; line-height: 3.4mm; font-size: 6pt; }
    /* Poules de 7 et plus : marges resserrées, feuille sur une page */
    .pool-sheet-dense .gold-bar { margin-bottom: 3mm; }
    .pool-sheet-dense .doc-footer { margin-top: 2mm; }
    .pool-sheet-dense .score-grid { margin-bottom: 3mm; }

    /* Matchs */
    .match-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 1.5mm 4mm;
      margin-bottom: 3mm;
    }
    .match-grid-2col { grid-template-columns: repeat(2, 1fr); }
    .match-item {
      font-size: 7.5pt;
      padding: 1mm 2.5mm;
      border-radius: 3px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .match-pending { background: var(--gold-bg); color: #92400e; border-left: 2px solid var(--gold); }
    .match-done    { background: var(--green-bg); color: var(--green); border-left: 2px solid #4ade80; }

    /* Cartons (#1829) : cartons P en colonne séparée (t.124.3.e) */
    .pool-cards-table { width: 100%; border-collapse: collapse; font-size: 7.5pt; margin-bottom: 3mm; }
    .pool-cards-table th, .pool-cards-table td { border: 1px solid #d1d5db; padding: 1mm 2mm; text-align: left; }
    .pool-cards-table th { background: #f3f4f6; }
`;
