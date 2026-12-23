/**
 * BPM - Escrime - Port d'affichage public HTTP en lecture seule (ADR-0065, #2642)
 * Règles pures : port dérivé, routes servies, projection des données d'affichage.
 * Licensed under GPL-3.0
 */
import { liveInterruption } from '../../shared/domain/arena/interruption';

/** Port d'affichage = port de saisie + 1000 (8066 → 9066, 8067 → 9067). */
export const PUBLIC_DISPLAY_PORT_OFFSET = 1000;

export function publicDisplayPort(remotePort: number): number {
  return remotePort + PUBLIC_DISPLAY_PORT_OFFSET;
}

/** Fichiers statiques nécessaires à la page overlay (rien d'autre n'est servi). */
export const PUBLIC_DISPLAY_ASSETS: ReadonlySet<string> = new Set([
  '/common.js',
  '/i18n.js',
  '/tokens.css',
  '/socket.io.min.js',
  '/fonts/DSEG7Classic-Bold.woff2',
  '/fonts/DSEG7Classic-Regular.woff2',
]);

/** Fichiers de police 7 segments (src/remote/fonts) servis hors `express.static` (#2869). */
export const DISPLAY_FONTS: readonly string[] = [
  'DSEG7Classic-Bold.woff2',
  'DSEG7Classic-Regular.woff2',
];

/**
 * Scripts externalisés des pages (`/_a/<hash>.js`, hash base64url, pageStore.ts) : le script inline de l'overlay
 * en fait partie. Du code seul, jamais de donnée.
 */
const EXTERNAL_PAGE_SCRIPT = /^\/_a\/[A-Za-z0-9_-]+\.js$/;

/** Fichier statique servi sur le port d'affichage (page overlay et ses scripts). */
export function isPublicDisplayAsset(path: string): boolean {
  return PUBLIC_DISPLAY_ASSETS.has(path) || EXTERNAL_PAGE_SCRIPT.test(path);
}

export type PublicDisplayRoute =
  { kind: 'overlay' } | { kind: 'asset' } | { kind: 'arena' | 'obsJson'; arenaId: string };

const OVERLAY_PATH = /^\/(?:arene|arena)[^/]+\/overlay$/;
const ARENA_API_PATH = /^\/api\/arenas\/([^/]+)$/;
const OBS_JSON_PATH = /^\/api\/arenas\/([^/]+)\/obs-json$/;

/**
 * Route servie sur le port d'affichage, ou null (404). Seules les lectures GET/HEAD passent :
 * la page overlay, ses statiques et l'état d'une arène pour l'overlay.
 */
export function publicDisplayRoute(method: string, path: string): PublicDisplayRoute | null {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (OVERLAY_PATH.test(path)) return { kind: 'overlay' };
  if (isPublicDisplayAsset(path)) return { kind: 'asset' };
  const api = ARENA_API_PATH.exec(path);
  if (api) return { kind: 'arena', arenaId: decodeURIComponent(api[1]) };
  const obs = OBS_JSON_PATH.exec(path);
  if (obs) return { kind: 'obsJson', arenaId: decodeURIComponent(obs[1]) };
  return null;
}

type Loose = Record<string, unknown>;

/** Champs d'un tireur utiles à l'overlay (nom, club, nation). Pas de licence, date, photo. */
const FENCER_KEYS = ['id', 'lastName', 'firstName', 'club', 'nationality'] as const;

/** Champs retirés des mises à jour : tablettes arbitres, prochain match, appareils de piste. */
const DROPPED_UPDATE_KEYS = ['referees', 'nextMatch', 'cyrano'] as const;

function pick(source: Loose, keys: readonly string[]): Loose {
  const out: Loose = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

export function displayFencer(fencer: unknown): Loose | null {
  return fencer && typeof fencer === 'object' ? pick(fencer as Loose, FENCER_KEYS) : null;
}

function displayMatch(match: unknown): Loose | null | undefined {
  if (match === undefined) return undefined;
  if (!match || typeof match !== 'object') return null;
  const m = match as Loose;
  return {
    ...m,
    fencerA: displayFencer(m.fencerA),
    fencerB: displayFencer(m.fencerB),
  };
}

/** Mise à jour d'arène projetée pour le port d'affichage (sans champs de saisie ni d'arbitrage). */
export function projectDisplayUpdate<T extends object>(update: T): Loose {
  const source = update as Loose;
  const out: Loose = { ...source };
  for (const key of DROPPED_UPDATE_KEYS) delete out[key];
  if (source.fencerA !== undefined) out.fencerA = displayFencer(source.fencerA);
  if (source.fencerB !== undefined) out.fencerB = displayFencer(source.fencerB);
  if (source.match !== undefined) out.match = displayMatch(source.match);
  return out;
}

/** Arène pour GET /api/arenas/:id sur le port d'affichage (pas de mot de passe ni de réglages). */
export function displayArena(arena: object): Loose {
  const a = arena as Loose;
  return {
    ...pick(a, ['id', 'name', 'number', 'status', 'swapped', 'leftHanded', 'resting']),
    interrupted: !!liveInterruption(a as unknown as Parameters<typeof liveInterruption>[0]),
    currentMatch: displayMatch(a.currentMatch) ?? null,
  };
}
