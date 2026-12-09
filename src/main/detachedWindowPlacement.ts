/**
 * BPM - Escrime - Multi-écrans (ADR-0061) : place des fenêtres de compétition détachées.
 * Mémorisée par épreuve à la fermeture (écran, position, taille, agrandie, plein écran), dans
 * <userData>/detached-windows.json : réglage du poste, pas une donnée de l'épreuve. Rendue au
 * détachement suivant, ramenée sur un écran présent si elle n'est plus atteignable.
 * Licensed under GPL-3.0
 */
import * as fs from 'fs';
import * as path from 'path';

const FILE = 'detached-windows.json';
/** Épreuves mémorisées au plus : les plus anciennes sont oubliées */
export const MAX_PLACEMENTS = 100;
/** Décalage d'une fenêtre qui tomberait sur une fenêtre détachée déjà ouverte */
export const CASCADE_OFFSET = 32;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowPlacement {
  /** Position et taille hors agrandissement (getNormalBounds) */
  bounds: Rect;
  /** Écran de la fenêtre à la fermeture */
  displayId?: number;
  maximized: boolean;
  fullScreen: boolean;
}

export interface DisplayArea {
  id: number;
  workArea: Rect;
}

/** Place à donner à la fenêtre : toujours entière dans la zone de travail de `display` */
export interface FittedPlacement {
  bounds: Rect;
  display: DisplayArea;
  maximized: boolean;
  fullScreen: boolean;
}

const overlap = (a: Rect, b: Rect): number => {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

/** Fenêtre ramenée entière dans une zone de travail (taille bornée, puis position) */
export function clampToArea(bounds: Rect, area: Rect): Rect {
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  return {
    x: clamp(bounds.x, area.x, area.x + area.width - width),
    y: clamp(bounds.y, area.y, area.y + area.height - height),
    width,
    height,
  };
}

/** Centrée dans la zone, taille bornée */
const centerIn = (bounds: Rect, area: Rect): Rect => {
  const width = Math.min(bounds.width, area.width);
  const height = Math.min(bounds.height, area.height);
  return {
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
  };
};

/**
 * Place mémorisée → place atteignable. Écran qui recouvre le plus la fenêtre : elle y est
 * ramenée entière. Aucun écran ne la recouvre (écran débranché) : centrée sur `fallback`
 * (l'écran de la fenêtre principale). Agrandie / plein écran : sur l'écran retenu.
 */
export function fitPlacement(
  saved: WindowPlacement,
  displays: readonly DisplayArea[],
  fallback: DisplayArea
): FittedPlacement {
  let best: DisplayArea | null = null;
  let bestArea = 0;
  for (const d of displays) {
    const area = overlap(saved.bounds, d.workArea);
    // À recouvrement égal, l'écran mémorisé l'emporte
    if (area > bestArea || (area === bestArea && area > 0 && d.id === saved.displayId)) {
      best = d;
      bestArea = area;
    }
  }
  const display = best ?? fallback;
  const bounds = best
    ? clampToArea(saved.bounds, best.workArea)
    : centerIn(saved.bounds, fallback.workArea);
  return { bounds, display, maximized: saved.maximized, fullScreen: saved.fullScreen };
}

/** Décale la fenêtre tant qu'une fenêtre détachée ouverte a le même coin (restée dans la zone) */
export function cascade(bounds: Rect, area: Rect, occupied: readonly Rect[]): Rect {
  let next = bounds;
  for (let i = 0; i < 20; i++) {
    const taken = occupied.some(o => o.x === next.x && o.y === next.y);
    if (!taken) return next;
    const moved = clampToArea(
      { ...next, x: next.x + CASCADE_OFFSET, y: next.y + CASCADE_OFFSET },
      area
    );
    // Bord de l'écran atteint : on repart du coin de la zone
    next = moved.x === next.x && moved.y === next.y ? { ...next, x: area.x, y: area.y } : moved;
  }
  return next;
}

const isRect = (v: unknown): v is Rect => {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    [r.x, r.y, r.width, r.height].every(n => typeof n === 'number' && Number.isFinite(n)) &&
    (r.width as number) > 0 &&
    (r.height as number) > 0
  );
};

/** Place relue du fichier ; null si elle est invalide */
export function sanitizePlacement(v: unknown): WindowPlacement | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  if (!isRect(p.bounds)) return null;
  const { x, y, width, height } = p.bounds;
  return {
    bounds: { x, y, width, height },
    displayId: typeof p.displayId === 'number' ? p.displayId : undefined,
    maximized: p.maximized === true,
    fullScreen: p.fullScreen === true,
  };
}

interface StoredPlacements {
  /** Par épreuve, de la plus ancienne à la plus récente */
  windows: Record<string, WindowPlacement>;
  /** Dernière fenêtre fermée : place d'une épreuve jamais détachée */
  last?: WindowPlacement;
}

export interface PlacementStore {
  /** Place de l'épreuve, sinon celle de la dernière fenêtre détachée */
  get(competitionId: string): WindowPlacement | undefined;
  set(competitionId: string, placement: WindowPlacement): void;
}

function readStored(file: string): StoredPlacements {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    const windows: Record<string, WindowPlacement> = {};
    const entries = raw.windows && typeof raw.windows === 'object' ? raw.windows : {};
    for (const [id, v] of Object.entries(entries)) {
      const p = sanitizePlacement(v);
      if (p) windows[id] = p;
    }
    return { windows, last: sanitizePlacement(raw.last) ?? undefined };
  } catch {
    return { windows: {} };
  }
}

/** Places mémorisées dans `<userData>/detached-windows.json` (lu une fois, écrit à chaque fermeture) */
export function createPlacementStore(userDataDir: string): PlacementStore {
  const file = path.join(userDataDir, FILE);
  const stored = readStored(file);
  return {
    get: id => stored.windows[id] ?? stored.last,
    set: (id, placement) => {
      delete stored.windows[id];
      stored.windows[id] = placement;
      const ids = Object.keys(stored.windows);
      for (const old of ids.slice(0, Math.max(0, ids.length - MAX_PLACEMENTS))) {
        delete stored.windows[old];
      }
      stored.last = placement;
      try {
        fs.mkdirSync(userDataDir, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(stored, null, 2));
      } catch {
        // Place perdue : la fenêtre s'ouvrira à la place par défaut
      }
    },
  };
}
