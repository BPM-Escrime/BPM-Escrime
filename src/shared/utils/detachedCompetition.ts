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

/** Taille par défaut d'une fenêtre détachée (celle de la fenêtre principale) */
const DETACHED_SIZE = { width: 1400, height: 900 };

/**
 * Options de window.open : sans elles, un navigateur (mode serveur, ADR-0060) ouvre un onglet,
 * pas une fenêtre à placer sur un autre écran. Taille bornée à l'écran disponible. Dans
 * Electron, la place mémorisée (main) l'emporte sur ces options.
 */
export function detachedWindowFeatures(availWidth: number, availHeight: number): string {
  const fit = (avail: number, max: number) =>
    Math.floor(avail) > 0 ? Math.min(max, Math.floor(avail)) : max;
  return `popup,width=${fit(availWidth, DETACHED_SIZE.width)},height=${fit(availHeight, DETACHED_SIZE.height)}`;
}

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

/**
 * Origine cible de postMessage. En production la page est en file:// : Chromium lui donne une
 * origine opaque (« null ») qu'aucune cible ne peut nommer ; on vise alors « * » et le
 * destinataire vérifie la fenêtre émettrice (event.source), pas l'origine.
 */
export function postMessageTarget(origin: string): string {
  return !origin || origin === 'null' || origin.startsWith('file:') ? '*' : origin;
}
