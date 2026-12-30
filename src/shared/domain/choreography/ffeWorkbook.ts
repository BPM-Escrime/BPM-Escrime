/**
 * BPM - Escrime - Document chorégraphie ↔ feuilles du classeur FFE « Rédaction des combats »
 * (docs/adr/0027 § 5). Pur : le classeur lui-même est lu et écrit côté moteur.
 * Une feuille par phrase, une ligne par action, sept colonnes par tireur.
 * Licensed under GPL-3.0
 */
import {
  ATTACK_KINDS,
  CHOREOGRAPHY_SCHEMA_VERSION,
  LINE_HEIGHTS,
  MAX_LINE,
  type AttackKind,
  type Choreography,
  type ChoreographyFighter,
  type ChoreographyMove,
  type LineHeight,
} from './choreography.types';
import { isDefensive } from './vocabulary';

/** Cases d'un tireur sur une ligne, dans l'ordre des colonnes du modèle */
export interface FfeCell {
  offensive: string;
  action: string;
  target: string;
  defensive: string;
  position: string;
  height: string;
  footwork: string;
}

export const FFE_COLUMNS: readonly (keyof FfeCell)[] = [
  'offensive',
  'action',
  'target',
  'defensive',
  'position',
  'height',
  'footwork',
];

export interface FfeSheet {
  /** En-tête de chaque tireur : « Nom, Prénom », vide sans nom */
  fighters: string[];
  /** `rows[action][tireur]` */
  rows: FfeCell[][];
}

export const FFE_ATTACK_LABELS: Readonly<Record<AttackKind, string>> = {
  attack: 'Attaque',
  feint: 'Feinte',
};
export const FFE_HEIGHT_LABELS: Readonly<Record<LineHeight, string>> = {
  high: 'Haute',
  low: 'Basse',
};

/** Deux mains dans une même case */
const BOTH_HANDS = ' + ';
const DEFAULT_HEADER = /^(tireur|t)\s*\d*$/i;

const emptyCell = (): FfeCell => ({
  offensive: '',
  action: '',
  target: '',
  defensive: '',
  position: '',
  height: '',
  footwork: '',
});

function cellOfMove(move: ChoreographyMove | undefined): FfeCell {
  if (!move) return emptyCell();
  const hands = [move.rightHand, move.leftHand];
  const defence = hands.filter(h => isDefensive(h.technique));
  const offence = hands.filter(h => h.technique && !defence.includes(h));
  const join = (list: typeof hands): string => list.map(h => h.technique).join(BOTH_HANDS);
  return {
    offensive: move.attack ? FFE_ATTACK_LABELS[move.attack] : '',
    action: join(offence),
    target: (offence.find(h => h.zone) ?? hands.find(h => h.zone))?.zone ?? '',
    defensive: join(defence),
    position: move.line ? String(move.line) : '',
    height: move.lineHeight ? FFE_HEIGHT_LABELS[move.lineHeight] : '',
    footwork: move.footwork,
  };
}

/** Une feuille par phrase d'armes, même sans action ; au moins une feuille, vide s'il le faut */
export function ffeSheetsOf(doc: Choreography): FfeSheet[] {
  const fighters = doc.fighters.length
    ? doc.fighters.map(f =>
        f.lastName && f.firstName ? `${f.lastName}, ${f.firstName}` : f.lastName || f.firstName
      )
    : [''];
  const sheets = doc.sequences
    .filter(s => s.type === 'phrase')
    .map(s => ({
      fighters,
      rows: s.actions.map(a =>
        fighters.map((_, i) => cellOfMove(a.moves.find(m => m.fighterId === doc.fighters[i]?.id)))
      ),
    }));
  return sheets.length ? sheets : [{ fighters, rows: [] }];
}

function fighterOfHeader(header: string, id: number): ChoreographyFighter {
  const text = header.trim();
  const [last, ...first] = DEFAULT_HEADER.test(text) ? [''] : text.split(',');
  return {
    id,
    lastName: last.trim(),
    firstName: first.join(',').trim(),
    license: '',
    captain: false,
  };
}

const isEmpty = (c: FfeCell): boolean => FFE_COLUMNS.every(k => !c[k].trim());

function moveOfCell(cell: FfeCell, fighterId: number, target: number): ChoreographyMove {
  const techniques = [cell.action, cell.defensive]
    .flatMap(v => v.split(BOTH_HANDS))
    .map(v => v.trim())
    .filter(Boolean);
  const hand = (i: number, zone: string) => ({
    technique: techniques[i] ?? '',
    zone,
    target: techniques[i] || zone ? target : 0,
  });
  const zone = cell.target.trim();
  const attack = ATTACK_KINDS.find(
    k => FFE_ATTACK_LABELS[k].toLowerCase() === cell.offensive.trim().toLowerCase()
  );
  const line = Number(cell.position);
  const lineHeight = LINE_HEIGHTS.find(
    k => FFE_HEIGHT_LABELS[k].toLowerCase() === cell.height.trim().toLowerCase()
  );
  return {
    fighterId,
    rightHand: hand(0, zone),
    leftHand: hand(1, ''),
    footwork: cell.footwork.trim(),
    force: '',
    comment: '',
    ...(attack && { attack }),
    ...(Number.isInteger(line) && line >= 1 && line <= MAX_LINE && { line }),
    ...(lineHeight && { lineHeight }),
  };
}

/** Visé : l'autre tireur à deux, sinon le seul qui se défend sur la ligne */
function targetOf(row: readonly FfeCell[], index: number, fighters: number): number {
  if (fighters === 2) return 2 - index;
  const defenders = row.flatMap((c, i) => (i !== index && c.defensive.trim() ? [i + 1] : []));
  return defenders.length === 1 ? defenders[0] : 0;
}

/** Feuilles lues → document d'escrime artistique ; les lignes vides sont ignorées */
export function choreographyFromFfeSheets(
  sheets: readonly FfeSheet[],
  title: string
): Choreography {
  const count = Math.max(0, ...sheets.map(s => s.fighters.length));
  const headers = Array.from({ length: count }, (_, i) => {
    const named = sheets
      .map(s => s.fighters[i] ?? '')
      .find(h => h.trim() && !DEFAULT_HEADER.test(h.trim()));
    return named ?? '';
  });
  return {
    schemaVersion: CHOREOGRAPHY_SCHEMA_VERSION,
    discipline: 'artistic',
    title,
    plot: '',
    club: '',
    duration: '',
    opposition: '',
    ensemble: false,
    fighters: headers.map((h, i) => fighterOfHeader(h, i + 1)),
    assistants: [],
    sequences: sheets.map(sheet => ({
      type: 'phrase' as const,
      description: '',
      actions: sheet.rows
        .filter(row => !row.every(isEmpty))
        .map(row => ({
          moves: row.flatMap((cell, i) =>
            isEmpty(cell) ? [] : [moveOfCell(cell, i + 1, targetOf(row, i, sheet.fighters.length))]
          ),
        })),
    })),
  };
}
