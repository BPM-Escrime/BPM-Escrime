/**
 * BPM - Escrime - État d'interface du poste, par épreuve (#1980, docs/adr/0017)
 * Onglet affiché, groupe du tableau affiché (tableaux séparés), bornes de taille de la préparation des poules, pistes de la saisie distante :
 * propres à ce poste, gardés dans le navigateur (localStorage), plus dans l'état partagé de
 * l'épreuve. Lecture tolérante : stockage absent, illisible ou bloqué → rien.
 * Licensed under GPL-3.0
 */
import type { Phase } from './useCompetitionSession';

export interface PosteUiState {
  tab?: Phase;
  minFencersPerPool?: number;
  maxFencersPerPool?: number;
  remoteArenaCount?: number;
  /** Tableaux séparés après les poules : groupe affiché (docs/adr/0024) */
  splitGroup?: string;
}

const key = (competitionId: string) => `bellepoule-ui-${competitionId}`;

export function readPosteUiState(competitionId: string): PosteUiState {
  try {
    const raw = localStorage.getItem(key(competitionId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === 'object' ? (parsed as PosteUiState) : {};
  } catch {
    return {};
  }
}

export function writePosteUiState(competitionId: string, patch: PosteUiState): void {
  try {
    const next = { ...readPosteUiState(competitionId), ...patch };
    localStorage.setItem(key(competitionId), JSON.stringify(next));
  } catch {
    /* stockage indisponible : l'état partagé sert de repli */
  }
}

/**
 * Onglets toujours accessibles, quelle que soit la phase de l'épreuve : onglets latéraux, et
 * onglets d'une épreuve par équipes (jamais verrouillés, useCompetitionPhases)
 */
const SIDE_TABS = new Set<Phase>([
  'remote',
  'logs',
  'referees',
  'teams',
  'teampool',
  'teamtableau',
  'teamranking',
]);

/**
 * Onglet à rouvrir : celui du poste s'il ne devance pas la phase de l'épreuve (un poste ne
 * rouvre pas le tableau d'une épreuve encore en poules), sinon la phase de l'épreuve. Épreuve
 * terminée (phase relue « résultats ») : un onglet antérieur au classement (appel, préparation,
 * poules) cède la place au classement (docs/adr/0073).
 */
export function tabToRestore(
  stored: Phase | undefined,
  competitionPhase: Phase | undefined,
  order: (phase: Phase) => number
): Phase | undefined {
  if (!stored) return competitionPhase;
  if (SIDE_TABS.has(stored)) return stored;
  if (!competitionPhase) return stored;
  if (competitionPhase === 'results' && order(stored) < order('ranking')) return 'ranking';
  return order(stored) <= order(competitionPhase) ? stored : competitionPhase;
}

const stripCountKey = (competitionId: string) => `bellepoule-remote-strips-${competitionId}`;

/**
 * Dernière piste retenue par l'opérateur (« Enregistrer » ou séance distante) ; undefined : aucun
 * choix, le nombre de poules sert de repli (#2929)
 */
export function readStripChoice(competitionId: string): number | undefined {
  try {
    const n = parseInt(localStorage.getItem(stripCountKey(competitionId)) ?? '', 10);
    return n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

export function writeStripChoice(competitionId: string, count: number): void {
  try {
    localStorage.setItem(stripCountKey(competitionId), String(count));
  } catch {
    /* stockage indisponible : le nombre de poules servira de repli */
  }
}

const legacyDraftKey = (competitionId: string) => `bellepoule-pooldraft-${competitionId}`;
const draftKey = (competitionId: string, round: number) =>
  `bellepoule-pooldraft-${competitionId}-r${round}`;

/** Critère de séparation du brouillon, dans l'ordre de priorité du DT */
export interface PoolDraftCriterion {
  key: 'byRanking' | 'byClub' | 'byRegion' | 'byNation' | 'byLevel';
  enabled: boolean;
}

/**
 * Préparation des poules non lancée, gardée par le poste (docs/adr/0066) : poules (arbitres prévus
 * compris), nombre de poules, critères de séparation et leur ordre. Les tailles min / max sont
 * dans PosteUiState.
 */
export interface PoolPrepPosteDraft<T> {
  pools: T[];
  poolCount?: number;
  criteria?: PoolDraftCriterion[];
}

const CRITERION_KEYS: ReadonlySet<string> = new Set([
  'byRanking',
  'byClub',
  'byRegion',
  'byNation',
  'byLevel',
]);
const isCriterion = (c: unknown): c is PoolDraftCriterion =>
  !!c &&
  typeof c === 'object' &&
  CRITERION_KEYS.has((c as PoolDraftCriterion).key) &&
  typeof (c as PoolDraftCriterion).enabled === 'boolean';

function parseDraft<T>(raw: string | null): PoolPrepPosteDraft<T> | null {
  const parsed = raw ? (JSON.parse(raw) as unknown) : null;
  // Ancien format : poules seules
  if (Array.isArray(parsed)) return parsed.length > 0 ? { pools: parsed as T[] } : null;
  if (!parsed || typeof parsed !== 'object') return null;
  const d = parsed as Record<string, unknown>;
  if (!Array.isArray(d.pools) || d.pools.length === 0) return null;
  return {
    pools: d.pools as T[],
    ...(typeof d.poolCount === 'number' ? { poolCount: d.poolCount } : {}),
    ...(Array.isArray(d.criteria) && d.criteria.every(isCriterion) ? { criteria: d.criteria } : {}),
  };
}

/**
 * Préparation des poules du tour, pas encore lancée : travail du poste, relu au rechargement
 * avant « Lancer ». Le lancement (generatePools) en fait un fait de l'épreuve ; avant, rien
 * n'est écrit en base (docs/adr/0024, lot N ; docs/adr/0066). Clé par épreuve et par tour ;
 * repli sur l'ancienne clé de l'épreuve (poules seules). Lecture tolérante, comme l'onglet.
 */
export function readPoolDraft<T>(competitionId: string, round = 1): PoolPrepPosteDraft<T> | null {
  try {
    return (
      parseDraft<T>(localStorage.getItem(draftKey(competitionId, round))) ??
      parseDraft<T>(localStorage.getItem(legacyDraftKey(competitionId)))
    );
  } catch {
    return null;
  }
}

/** Garde (ou efface, avec null) la préparation non lancée du tour sur ce poste */
export function writePoolDraft<T>(
  competitionId: string,
  round: number,
  draft: PoolPrepPosteDraft<T> | null
): void {
  try {
    localStorage.removeItem(legacyDraftKey(competitionId));
    if (draft && draft.pools.length > 0)
      localStorage.setItem(draftKey(competitionId, round), JSON.stringify(draft));
    else localStorage.removeItem(draftKey(competitionId, round));
  } catch {
    /* stockage indisponible : le tirage sera refait */
  }
}

const entryOrderKey = (competitionId: string) => `bellepoule-entryorder-${competitionId}`;

/**
 * Ordre d'entrée provisoire tiré par l'écran pour la préparation du premier tour (ADR-0048 amendée
 * le 2026-12-11) : gardé par le poste avec le tirage non lancé, envoyé au lancement, où le moteur
 * le fige. Lecture tolérante ; null : à tirer
 */
export function readEntryOrderDraft(competitionId: string): string[] | null {
  try {
    const raw = localStorage.getItem(entryOrderKey(competitionId));
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed) && parsed.every(id => typeof id === 'string')
      ? (parsed as string[])
      : null;
  } catch {
    return null;
  }
}

/** Garde (ou efface, avec null) l'ordre d'entrée provisoire de ce poste */
export function writeEntryOrderDraft(competitionId: string, order: string[] | null): void {
  try {
    if (order) localStorage.setItem(entryOrderKey(competitionId), JSON.stringify(order));
    else localStorage.removeItem(entryOrderKey(competitionId));
  } catch {
    /* stockage indisponible : l'ordre sera tiré de nouveau */
  }
}
