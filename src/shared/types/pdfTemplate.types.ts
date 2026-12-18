/** `appel` : feuille d'appel, imprimée ou exportée depuis l'écran Appel (#2718) */
export type PdfDocType = 'pool' | 'tableau' | 'ranking' | 'appel';

/** Types de document des modèles, dans l'ordre de « Personnaliser les PDF » */
export const PDF_DOC_TYPES: readonly PdfDocType[] = ['pool', 'tableau', 'ranking', 'appel'];

export interface PdfElementConfig {
  id: string;
  visible: boolean;
  order: number;
  /** Colonnes seulement : largeur imposée en millimètres (#2475) ; absente = automatique */
  width?: number;
}

export interface PdfColorScheme {
  navy: string;
  gold: string;
  green: string;
}

export interface PdfTemplate {
  id: string;
  name: string;
  docType: PdfDocType;
  customTitle: string;
  colors: PdfColorScheme;
  elements: PdfElementConfig[];
  /**
   * Colonnes des feuilles de poule et de match et des classements (#2475) : choix et ordre.
   * Absent = colonnes par défaut (poule : tireur, matrice, colonnes affichées à l'écran, puis
   * signature, statistiques retirées tant qu'aucun match n'est fini ;
   * tableau : feuille actuelle ; classement général : colonnes de l'écran ; classement final :
   * rang, nom, prénom, club, éliminé en).
   */
  columns?: PdfElementConfig[];
  updatedAt: string;
}

/** Types de document dont les colonnes se choisissent dans le modèle (#2475). */
export type PdfColumnDocType = 'pool' | 'tableau' | 'ranking';

export const isPdfColumnDocType = (d: PdfDocType): d is PdfColumnDocType =>
  d === 'pool' || d === 'tableau' || d === 'ranking';

/**
 * Colonnes proposées, dans l'ordre et avec la visibilité par défaut de l'éditeur.
 * `touches` : touches de 1 au score maximum en face de chaque tireur, feuille de match de
 * tableau uniquement (#2536) ; une colonne `touches` d'un ancien modèle de poule est ignorée.
 */
export const PDF_COLUMN_DEFAULTS: Record<PdfColumnDocType, ReadonlyArray<[string, boolean]>> = {
  // Feuille d'arbitre (#2726) : tireur et matrice toujours imprimés, statistiques masquées
  pool: [
    ['name', true],
    ['matrix', true],
    ['victories', false],
    ['ratio', false],
    ['td', false],
    ['tr', false],
    ['index', false],
    ['rank', false],
    ['quest', false],
    ['club', false],
    ['nation', false],
    ['region', false],
    ['signature', true],
    // Score cible de chaque relais, feuilles de rencontre d'équipes seulement (#2475)
    ['target', false],
  ],
  tableau: [
    ['letter', true],
    // Rang d'entrée dans le tableau (#1996), comme BellePoule
    ['seed', true],
    ['name', true],
    ['club', true],
    ['score', true],
    ['touches', false],
    ['cards', true],
    ['signature', true],
    // QR de saisie distante de la piste du match (#2537) ; position = ordre de la colonne
    ['qr', false],
    // Score cible de chaque relais, feuilles de rencontre d'équipes seulement (#2475)
    ['target', false],
  ],
  // Un modèle pour trois documents : le classement général n'imprime pas « Éliminé en », le
  // classement final n'imprime pas les statistiques de poule (V, M, V/M, TD, TR, Quest, indice),
  // le classement d'équipes n'imprime que rang, nom (de l'équipe), club et tireurs
  ranking: [
    ['rank', true],
    ['lastName', true],
    ['firstName', true],
    ['club', true],
    ['nation', false],
    ['region', false],
    ['license', false],
    // Sexe en toutes lettres (Homme / Dame), épreuves mixtes
    ['gender', false],
    ['victories', true],
    ['matches', false],
    ['ratio', true],
    ['td', true],
    ['tr', true],
    ['quest', true],
    ['index', true],
    ['eliminatedAt', true],
    ['fencers', true],
  ],
};

/** Colonnes non masquables (ordre seul). `matrix` : matrice des scores de la poule (#2726). */
export const PDF_REQUIRED_COLUMNS: ReadonlySet<string> = new Set(['name', 'lastName', 'matrix']);

/** Colonnes sans largeur imposée : la matrice prend une colonne par tireur (#2726). */
export const PDF_WIDTHLESS_COLUMNS: ReadonlySet<string> = new Set(['matrix']);

export function buildDefaultColumns(docType: PdfColumnDocType): PdfElementConfig[] {
  return PDF_COLUMN_DEFAULTS[docType].map(([id, visible], i) => ({ id, visible, order: i * 10 }));
}

/**
 * Colonnes du modèle complétées : une colonne inconnue du modèle (ajoutée depuis) est ajoutée
 * masquée à la fin ; une colonne retirée du logiciel est ignorée. Une colonne obligatoire
 * absente (tireur et matrice d'un modèle de poule antérieur, #2726) est ajoutée en tête, à sa
 * place par défaut : la feuille garde « tireur, matrice, colonnes choisies ».
 */
export function completeColumns(
  docType: PdfColumnDocType,
  columns: PdfElementConfig[]
): PdfElementConfig[] {
  const known = new Set(PDF_COLUMN_DEFAULTS[docType].map(([id]) => id));
  const kept = columns.filter(c => known.has(c.id));
  const present = new Set(kept.map(c => c.id));
  const maxOrder = Math.max(...kept.map(c => c.order), 0);
  const minOrder = Math.min(...kept.map(c => c.order), 0);
  const absent = PDF_COLUMN_DEFAULTS[docType].filter(([id]) => !present.has(id));
  const required = absent.filter(([id]) => PDF_REQUIRED_COLUMNS.has(id));
  const head = required.map(([id], i) => ({
    id,
    visible: true,
    order: minOrder - (required.length - i) * 10,
  }));
  const missing = absent
    .filter(([id]) => !PDF_REQUIRED_COLUMNS.has(id))
    .map(([id], i) => ({ id, visible: false, order: maxOrder + (i + 1) * 10 }));
  return [...head, ...kept, ...missing];
}

/**
 * Colonnes visibles du modèle, dans l'ordre choisi ; `undefined` sans choix (défaut actuel).
 */
export function templateColumns(
  t: PdfTemplate | undefined,
  docType: PdfColumnDocType
): string[] | undefined {
  if (!t || t.docType !== docType || !Array.isArray(t.columns)) return undefined;
  return [...completeColumns(docType, t.columns)]
    .sort((a, b) => a.order - b.order)
    .filter(c => c.visible || PDF_REQUIRED_COLUMNS.has(c.id))
    .map(c => c.id);
}

/** Bornes de la largeur d'une colonne (mm) */
export const PDF_COLUMN_WIDTH_MIN = 5;
export const PDF_COLUMN_WIDTH_MAX = 120;

/** Largeur valide (entier de 5 à 120 mm), sinon `undefined` (automatique). */
export function columnWidth(width: unknown): number | undefined {
  return typeof width === 'number' &&
    Number.isInteger(width) &&
    width >= PDF_COLUMN_WIDTH_MIN &&
    width <= PDF_COLUMN_WIDTH_MAX
    ? width
    : undefined;
}

/** Largeurs imposées par le modèle (#2475), par colonne ; vide sans choix de colonnes. */
export function templateColumnWidths(
  t: PdfTemplate | undefined,
  docType: PdfColumnDocType
): Record<string, number> {
  if (!t || t.docType !== docType || !Array.isArray(t.columns)) return {};
  const out: Record<string, number> = {};
  for (const c of t.columns) {
    const w = columnWidth(c.width);
    if (w !== undefined) out[c.id] = w;
  }
  return out;
}

/** Score maximum imprimable en touches à cocher (1 … N) ; sinon rien. */
export function touchMarksCount(maxScore: number | undefined): number {
  return maxScore != null && Number.isInteger(maxScore) && maxScore > 0 && maxScore <= 45
    ? maxScore
    : 0;
}

export const PDF_ELEMENT_IDS: Record<PdfDocType, string[]> = {
  pool: [
    'header',
    'competition-name',
    'gold-bar',
    'meta-chips',
    'score-grid',
    'pending-matches',
    'finished-matches',
    'cards',
    'footer',
  ],
  tableau: ['header', 'gold-bar', 'match-cards', 'footer'],
  // « ranking-origin » : origine du classement tirée de la formule, classement final (#2740)
  ranking: ['header', 'gold-bar', 'ranking-table', 'ranking-origin', 'footer'],
  appel: ['header', 'gold-bar', 'appel-table', 'footer'],
};

export const DEFAULT_COLORS: PdfColorScheme = {
  navy: '#1a2e4a',
  gold: '#c9a227',
  green: '#166534',
};

export function buildDefaultTemplate(docType: PdfDocType): PdfTemplate {
  return {
    id: `default-${docType}`,
    name: '',
    docType,
    customTitle: '',
    colors: { ...DEFAULT_COLORS },
    elements: PDF_ELEMENT_IDS[docType].map((id, i) => ({ id, visible: true, order: i * 10 })),
    updatedAt: new Date().toISOString(),
  };
}
