/**
 * BPM - Escrime - Fenêtre de compétition détachée (multi-écrans) : adresse de la fenêtre et
 * messages échangés avec la fenêtre principale. Partagé par le main (autorisation de
 * window.open) et l'interface (ouverture, rattachement).
 * Licensed under GPL-3.0
 */

const HASH_KEY = 'detached';
/** Épreuve modifiée dans l'onglet détaché : la croix de la fenêtre demande confirmation */
const DIRTY_KEY = 'dirty';
/** Identifiant d'épreuve accepté dans l'adresse : pas d'URL arbitraire ouverte en fenêtre */
const ID_PATTERN = /^[\w-]{1,100}$/;

/** Épreuve affichée par une fenêtre détachée, d'après son adresse ; null : fenêtre principale */
export function detachedCompetitionId(href: string): string | null {
  let hash: string;
  try {
    hash = new URL(href).hash;
  } catch {
    return null;
  }
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const id = params.get(HASH_KEY);
  return id && ID_PATTERN.test(id) ? id : null;
}

/** Épreuve modifiée au détachement (même confirmation que la croix de l'onglet) */
export function detachedCompetitionDirty(href: string): boolean {
  try {
    return new URLSearchParams(new URL(href).hash.replace(/^#/, '')).get(DIRTY_KEY) === '1';
  } catch {
    return false;
  }
}

/** Adresse de la fenêtre détachée d'une épreuve : même page que la fenêtre principale */
export function detachedCompetitionUrl(
  appHref: string,
  competitionId: string,
  dirty = false
): string {
  if (!ID_PATTERN.test(competitionId)) throw new Error('identifiant d’épreuve invalide');
  const url = new URL(appHref);
  url.search = '';
  url.hash = `${HASH_KEY}=${encodeURIComponent(competitionId)}${dirty ? `&${DIRTY_KEY}=1` : ''}`;
  return url.href;
}

/** Nom de la fenêtre (window.open) : une seule fenêtre par épreuve */
export const detachedWindowName = (competitionId: string): string =>
  `bpm-competition-${competitionId}`;

/**
 * Option de window.open : sans elle, un navigateur (mode serveur, ADR-0060) ouvre un onglet, pas
 * une fenêtre à placer sur un autre écran. Ni taille ni position : le navigateur les décide
 * (ADR-0061) ; dans Electron, le main les impose (place mémorisée).
 */
export const DETACHED_WINDOW_FEATURES = 'popup';

/**
 * Messages entre fenêtres (postMessage). Détachée → principale : rattacher (avec l'état
 * « modifiée »), ouvrir une autre épreuve. Principale → détachée : fermer sans confirmation
 * (rattachement, suppression, principale fermée ou rechargée).
 */
export type DetachedMessage =
  | { type: 'bpm:attach-competition'; competitionId: string; dirty?: boolean }
  | { type: 'bpm:open-competition'; competitionId: string }
  | { type: 'bpm:close-window'; competitionId: string };

const MESSAGE_TYPES: ReadonlySet<unknown> = new Set([
  'bpm:attach-competition',
  'bpm:open-competition',
  'bpm:close-window',
]);

export function isDetachedMessage(data: unknown): data is DetachedMessage {
  if (!data || typeof data !== 'object') return false;
  const { type, competitionId, dirty } = data as Record<string, unknown>;
  return (
    MESSAGE_TYPES.has(type) &&
    typeof competitionId === 'string' &&
    ID_PATTERN.test(competitionId) &&
    (dirty === undefined || typeof dirty === 'boolean')
  );
}

// ── Onglet Salle d'une journée détaché (ADR-0067 §6, amendement de l'ADR-0061) ──

/** Clé distincte : `#detached=<id>` des épreuves reste inchangé */
const DAY_HASH_KEY = 'detached-day';

/** Journée affichée par une fenêtre détachée, d'après son adresse ; null : autre fenêtre */
export function detachedDayId(href: string): string | null {
  try {
    const id = new URLSearchParams(new URL(href).hash.replace(/^#/, '')).get(DAY_HASH_KEY);
    return id && ID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Adresse de la fenêtre détachée de l'onglet Salle d'une journée */
export function detachedDayUrl(appHref: string, dayId: string): string {
  if (!ID_PATTERN.test(dayId)) throw new Error('identifiant de journée invalide');
  const url = new URL(appHref);
  url.search = '';
  url.hash = `${DAY_HASH_KEY}=${encodeURIComponent(dayId)}`;
  return url.href;
}

/** Nom de la fenêtre (window.open) : une seule fenêtre par journée */
export const detachedDayWindowName = (dayId: string): string => `bpm-day-${dayId}`;

/**
 * Fenêtre détachée autorisée par le main et clé de sa place mémorisée : identifiant de l'épreuve,
 * ou `day:<id>` pour l'onglet Salle ; null : pas une fenêtre détachée.
 */
export function detachedWindowKey(href: string): string | null {
  const competitionId = detachedCompetitionId(href);
  if (competitionId) return competitionId;
  const dayId = detachedDayId(href);
  return dayId ? `day:${dayId}` : null;
}

/** Messages de la fenêtre Salle : rattacher (détachée → principale), fermer (principale → détachée) */
export type DayWindowMessage =
  { type: 'bpm:attach-day'; dayId: string } | { type: 'bpm:close-day-window'; dayId: string };

export function isDayWindowMessage(data: unknown): data is DayWindowMessage {
  if (!data || typeof data !== 'object') return false;
  const { type, dayId } = data as Record<string, unknown>;
  return (
    (type === 'bpm:attach-day' || type === 'bpm:close-day-window') &&
    typeof dayId === 'string' &&
    ID_PATTERN.test(dayId)
  );
}

/**
 * Origine cible de postMessage. En production la page est en file:// : Chromium lui donne une
 * origine opaque (« null ») qu'aucune cible ne peut nommer ; on vise alors « * » et le
 * destinataire vérifie la fenêtre émettrice (event.source), pas l'origine.
 */
export function postMessageTarget(origin: string): string {
  return !origin || origin === 'null' || origin.startsWith('file:') ? '*' : origin;
}
