/**
 * Multi-écrans (ADR-0061) : place des fenêtres détachées, mémorisée par épreuve et ramenée sur
 * un écran présent quand elle n'est plus atteignable (écran débranché, résolution changée).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  cascade,
  clampToArea,
  createPlacementStore,
  fitPlacement,
  MAX_PLACEMENTS,
  type DisplayArea,
  type WindowPlacement,
} from './detachedWindowPlacement';

const primary: DisplayArea = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const second: DisplayArea = { id: 2, workArea: { x: 1920, y: 0, width: 1280, height: 984 } };
const onSecond: WindowPlacement = {
  bounds: { x: 2000, y: 50, width: 1100, height: 800 },
  displayId: 2,
  maximized: false,
  fullScreen: false,
};

describe('fitPlacement', () => {
  it('écran toujours là : place rendue telle quelle', () => {
    const fitted = fitPlacement(onSecond, [primary, second], primary);
    expect(fitted.bounds).toEqual(onSecond.bounds);
    expect(fitted.display.id).toBe(2);
  });

  it('second écran débranché : centrée sur l’écran de la fenêtre principale', () => {
    const fitted = fitPlacement(onSecond, [primary], primary);
    expect(fitted.display.id).toBe(1);
    expect(fitted.bounds).toEqual({ x: 410, y: 120, width: 1100, height: 800 });
  });

  it('écran débranché, fenêtre plus grande que l’écran restant : taille bornée à cet écran', () => {
    const big = { ...onSecond, bounds: { x: 2000, y: 0, width: 2560, height: 1400 } };
    const fitted = fitPlacement(big, [primary], primary);
    expect(fitted.bounds).toEqual({ x: 0, y: 0, width: 1920, height: 1040 });
  });

  it('écran plus petit (résolution changée) : taille bornée, fenêtre entière', () => {
    const small: DisplayArea = { id: 2, workArea: { x: 1920, y: 0, width: 1024, height: 720 } };
    const fitted = fitPlacement(onSecond, [primary, small], primary);
    expect(fitted.display.id).toBe(2);
    expect(fitted.bounds).toEqual({ x: 1920, y: 0, width: 1024, height: 720 });
  });

  it('fenêtre à cheval : ramenée entière sur l’écran qui la recouvre le plus', () => {
    const straddle = { ...onSecond, bounds: { x: 1200, y: 100, width: 1000, height: 600 } };
    const fitted = fitPlacement(straddle, [primary, second], primary);
    expect(fitted.display.id).toBe(1);
    expect(fitted.bounds).toEqual({ x: 920, y: 100, width: 1000, height: 600 });
  });

  it('agrandie ou plein écran : sur l’écran retenu, même s’il a changé', () => {
    const maxi = { ...onSecond, maximized: true, fullScreen: true };
    const fitted = fitPlacement(maxi, [primary], primary);
    expect(fitted).toMatchObject({ maximized: true, fullScreen: true, display: { id: 1 } });
  });
});

describe('clampToArea / cascade', () => {
  it('borne la taille puis la position', () => {
    expect(clampToArea({ x: -50, y: 2000, width: 3000, height: 500 }, primary.workArea)).toEqual({
      x: 0,
      y: 540,
      width: 1920,
      height: 500,
    });
  });

  it('décale une fenêtre qui tomberait sur une fenêtre détachée ouverte', () => {
    const b = { x: 100, y: 100, width: 800, height: 600 };
    expect(cascade(b, primary.workArea, [])).toEqual(b);
    expect(cascade(b, primary.workArea, [b])).toEqual({ ...b, x: 132, y: 132 });
    // Bord de l'écran : repart du coin de la zone
    const corner = { x: 1120, y: 440, width: 800, height: 600 };
    expect(cascade(corner, primary.workArea, [corner])).toEqual({ ...corner, x: 0, y: 0 });
  });
});

describe('createPlacementStore', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-placement-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('mémorise par épreuve, relu au démarrage suivant', () => {
    createPlacementStore(dir).set('c1', onSecond);
    expect(createPlacementStore(dir).get('c1')).toEqual(onSecond);
  });

  it('épreuve jamais détachée : place de la dernière fenêtre détachée', () => {
    const store = createPlacementStore(dir);
    expect(store.get('c9')).toBeUndefined();
    store.set('c1', onSecond);
    expect(store.get('c9')).toEqual(onSecond);
  });

  it(`${MAX_PLACEMENTS} épreuves au plus : les plus anciennes oubliées`, () => {
    const store = createPlacementStore(dir);
    for (let i = 0; i <= MAX_PLACEMENTS; i++) store.set(`c${i}`, onSecond);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'detached-windows.json'), 'utf8'));
    expect(Object.keys(saved.windows)).toHaveLength(MAX_PLACEMENTS);
    expect(saved.windows.c0).toBeUndefined();
  });

  it('fichier illisible ou place invalide : place par défaut', () => {
    fs.writeFileSync(
      path.join(dir, 'detached-windows.json'),
      JSON.stringify({ windows: { c1: { bounds: { x: 0, y: 0, width: -1, height: 1 } } } })
    );
    expect(createPlacementStore(dir).get('c1')).toBeUndefined();
    fs.writeFileSync(path.join(dir, 'detached-windows.json'), '{');
    expect(createPlacementStore(dir).get('c1')).toBeUndefined();
  });
});
