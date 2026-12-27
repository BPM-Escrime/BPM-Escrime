/** Appuis des déplacements : chaque famille se distingue (docs/adr/0123) */
import { describe, expect, it } from 'vitest';
import { addAction, addFighter, addSequence, emptyChoreography, emptyMove, setMove } from '../edit';
import { feetAt } from './feet';
import { sceneAt } from './scene';
import { footworkAt, footworkGesture, GUARD_STRIDE } from './footwork';

/** Places des pieds sur le sol, depuis le départ, à la fraction `t` */
const ground = (label: string, t: number) => {
  const gesture = footworkGesture(label)!;
  const k = footworkAt(gesture, t);
  const feet = feetAt(gesture, t);
  const stride = feet.stride ?? k.stride;
  return {
    right: k.ahead + stride / 2 + feet.right.ahead,
    left: k.ahead - stride / 2 + feet.left.ahead,
    up: { right: feet.right.up, left: feet.left.up },
  };
};
const guard = GUARD_STRIDE / 2;

describe('appuis', () => {
  it.each([
    'Marche',
    'Retraite',
    'Passe avant',
    'Passe arrière',
    'Fente',
    'Bond avant',
    'Appel',
    'Pas chassé',
    'Volte avant',
  ])('%s : part et finit en garde', label => {
    for (const t of [0, 1]) {
      const feet = feetAt(footworkGesture(label)!, t);
      for (const foot of [feet.right, feet.left]) {
        expect(Math.hypot(foot.ahead, foot.left, foot.up)).toBeCloseTo(0);
      }
    }
  });

  it('marche : le pied avant part, l’arrière attend ; retraite : l’inverse', () => {
    const marche = ground('Marche', 0.3);
    expect(marche.left).toBeCloseTo(-guard);
    expect(marche.right).toBeGreaterThan(guard + 10);
    expect(marche.up.right).toBeGreaterThan(5);
    const retraite = ground('Retraite', 0.3);
    expect(retraite.right).toBeCloseTo(guard);
    expect(retraite.left).toBeLessThan(-guard - 10);
    expect(retraite.up.left).toBeGreaterThan(5);
  });

  it('passe : un pied dépasse l’autre', () => {
    const forward = ground('Passe avant', 0.5);
    expect(forward.left).toBeGreaterThan(forward.right);
    const back = ground('Passe arrière', 0.5);
    expect(back.right).toBeLessThan(back.left);
  });

  it('fente : le pied arrière ne bouge pas, l’avant va loin', () => {
    for (const t of [0.25, 0.5, 0.75]) expect(ground('Fente', t).left).toBeCloseTo(-guard);
    expect(ground('Fente', 0.5).right).toBeGreaterThan(90);
  });

  it('passe : le pied qui attend ne glisse pas', () => {
    for (const t of [0.1, 0.25, 0.4]) expect(ground('Passe avant', t).right).toBeCloseTo(guard);
  });

  it('passe composée : l’écart écrit est gardé', () => {
    const base = footworkGesture('Passe avant')!;
    const wide = { at: 1, ahead: 60, left: 0, turn: 0, lift: 0, stride: 100 };
    const composed = { ...base, composed: true, keys: [{ ...wide, at: 0, ahead: 0 }, wide] };
    expect(feetAt(composed, 0.3).stride).toBeUndefined();
  });

  it('passe vers une place lointaine : en plusieurs passes, pieds près du corps', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const feet = feetAt(footworkGesture('Passe avant')!, t, { ahead: 300, left: 0 });
      expect(Math.abs(30 + feet.right.ahead)).toBeLessThan(80);
      expect(Math.abs(-30 + feet.left.ahead)).toBeLessThan(80);
    }
  });

  it('passe : jamais les deux pieds en l’air en reprenant la garde', () => {
    for (let t = 0; t <= 1; t += 0.02) {
      const { up } = ground('Passe avant', t);
      expect(Math.min(up.right, up.left)).toBeLessThan(5);
    }
  });

  it('fente écrite à la main : le pied arrière reste posé', () => {
    const base = footworkGesture('Fente')!;
    const start = { at: 0, ahead: 0, left: 0, turn: 0, lift: 0, stride: GUARD_STRIDE };
    // Bassin en avant de la moitié de l'écart gagné : seul le pied avant a un trajet
    const out = { ...start, at: 1, ahead: 35, stride: 130 };
    const composed = { ...base, composed: true, keys: [start, out] };
    for (const u of [0.25, 0.5, 0.75]) {
      const feet = feetAt(composed, u);
      const stride = GUARD_STRIDE + 70 * u;
      expect(35 * u - stride / 2 + feet.left.ahead).toBeCloseTo(-guard);
      expect(feet.left.up).toBe(0);
    }
    expect(feetAt(composed, 0.4).right.up).toBeGreaterThan(5);
  });

  it('place et demi-tour écrits : les pieds se replacent levés, l’un après l’autre', () => {
    const drift = { ahead: 0, left: 0, turn: 180 };
    const gesture = footworkGesture('Marche')!;
    expect(feetAt(gesture, 0.25, drift).right.up).toBeGreaterThan(5);
    expect(feetAt(gesture, 0.75, drift).left.up).toBeGreaterThan(5);
  });

  it.each([
    ['Marche', 40, 180],
    ['Marche', 140, 180],
    ['Retraite', 100, 120],
    ['Grande avancée', 100, 120],
    ['Pas chassé', 40, 180],
    ['Passe avant', 100, 180],
    ['Fente', 100, 120],
  ])('%s, place et cap écrits (%i cm, %i°) : aucun pied ne saute', (label, x, facingDeg) => {
    let doc = addFighter(emptyChoreography('t', 'laserChoreography'));
    doc = addSequence(doc, 'phrase');
    const phrase = setMove(addAction(doc.sequences[0]), 0, {
      ...emptyMove(1),
      footwork: label,
      position: { xCm: x, yCm: 0, facingDeg },
    });
    doc = {
      ...doc,
      fighters: [{ ...doc.fighters[0], start: { xCm: 0, yCm: 0, facingDeg: 0 } }],
      sequences: [phrase],
    };
    let before = sceneAt(doc, 0)[0].skeleton;
    for (let ms = 1; ms <= 1000; ms++) {
      const now = sceneAt(doc, ms)[0].skeleton;
      for (const foot of ['rightFoot', 'leftFoot'] as const) {
        const jump = Math.hypot(now[foot].x - before[foot].x, now[foot].y - before[foot].y);
        expect(jump).toBeLessThan(3);
      }
      before = now;
    }
  });

  it.each(['Passe avant', 'Fente'])('%s écrite de côté : un pied posé ne glisse pas', label => {
    const base = footworkGesture(label)!;
    const start = { at: 0, ahead: 0, left: 0, turn: 0, lift: 0, stride: GUARD_STRIDE };
    const end = { ...start, at: 1, ahead: 40, left: 40 };
    const composed = { ...base, composed: true, keys: [start, end] };
    let before = feetAt(composed, 0);
    for (let t = 0.01; t <= 1; t += 0.01) {
      const now = feetAt(composed, t);
      for (const foot of ['right', 'left'] as const) {
        const moved = 40 * 0.01 + now[foot].left - before[foot].left;
        if (now[foot].up === 0 && before[foot].up === 0) expect(Math.abs(moved)).toBeLessThan(0.1);
      }
      before = now;
    }
  });

  it('mouvement composé fini accroupi, écarté et en l’air : l’action suivante sans saut', () => {
    let doc = addFighter(emptyChoreography('t', 'laserChoreography'));
    const held = { at: 100, advance: 'none', side: 'none', turn: 'none' } as const;
    doc = {
      ...doc,
      gestures: [
        {
          kind: 'footwork',
          label: 'Tenue',
          gesture: {
            base: 'Marche',
            height: 0,
            side: 1,
            sense: 1,
            amplitude: 1,
            steps: [{ ...held, level: 'jump', stance: 'wide' }],
          },
        },
      ],
    };
    doc = addSequence(doc, 'phrase');
    let phrase = addAction(addAction(doc.sequences[0]));
    phrase = setMove(phrase, 0, { ...emptyMove(1), footwork: 'Tenue' });
    doc = { ...doc, sequences: [phrase] };
    let before = sceneAt(doc, 0)[0].skeleton;
    for (let ms = 1; ms <= 2000; ms++) {
      const now = sceneAt(doc, ms)[0].skeleton;
      expect(Math.abs(now.pelvis.z - before.pelvis.z)).toBeLessThan(2);
      expect(Math.abs(now.rightFoot.x - before.rightFoot.x)).toBeLessThan(2);
      expect(Math.abs(now.rightFoot.z - before.rightFoot.z)).toBeLessThan(2);
      before = now;
    }
  });

  it.each([
    ['wide', ''],
    ['wide', 'Fente'],
    ['wide', 'Demi fente'],
    ['wide', 'Glissade avant'],
    ['narrow', ''],
    ['narrow', 'Fente'],
  ] as const)('écart tenu %s puis « %s » : ni saut ni, sur place, glissade', (stance, next) => {
    let doc = addFighter(emptyChoreography('t', 'laserChoreography'));
    const wide = { at: 100, advance: 'none', side: 'none', turn: 'none', level: 'none' } as const;
    doc = {
      ...doc,
      gestures: [
        {
          kind: 'footwork',
          label: 'Large',
          gesture: {
            base: 'Marche',
            height: 0,
            side: 1,
            sense: 1,
            amplitude: 1,
            steps: [{ ...wide, stance }],
          },
        },
      ],
    };
    doc = addSequence(doc, 'phrase');
    let phrase = addAction(addAction(doc.sequences[0]));
    phrase = setMove(phrase, 0, { ...emptyMove(1), footwork: 'Large' });
    if (next) phrase = setMove(phrase, 1, { ...emptyMove(1), footwork: next });
    doc = { ...doc, sequences: [phrase] };
    let before = sceneAt(doc, 1000)[0].skeleton;
    for (let ms = 1001; ms <= 1300; ms++) {
      const now = sceneAt(doc, ms)[0].skeleton;
      for (const foot of ['rightFoot', 'leftFoot'] as const) {
        const moved = Math.hypot(now[foot].x - before[foot].x, now[foot].y - before[foot].y);
        expect(moved).toBeLessThan(2.5);
        expect(Math.abs(now[foot].z - before[foot].z)).toBeLessThan(1.5);
        if (!next && now[foot].z < 0.01 && before[foot].z < 0.01) expect(moved).toBeLessThan(0.1);
      }
      before = now;
    }
  });

  it('grande avancée : plusieurs pas, jamais les deux pieds en l’air', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const { up } = ground('Grande avancée', t);
      expect(Math.min(up.right, up.left)).toBeLessThan(4);
    }
  });

  it('place écrite en arrière : la marche part du pied arrière', () => {
    const feet = feetAt(footworkGesture('Marche')!, 0.2, { ahead: -140, left: 0 });
    expect(feet.left.up).toBeGreaterThan(feet.right.up);
  });

  it('avancée après un quart de tour : les pieds marchent sur le côté, sans s’écarter', () => {
    const marche = footworkGesture('Marche')!;
    const step = { at: 0.5, ahead: 0, left: 0, turn: 90, lift: 0, stride: GUARD_STRIDE };
    const composed = {
      ...marche,
      composed: true,
      keys: [marche.keys[0], step, { ...step, at: 1, ahead: 40 }],
    };
    const feet = feetAt(composed, 0.65);
    // Devant au départ = à droite d'un corps tourné vers la gauche : le pied droit mène
    expect(feet.right.left).toBeLessThan(0);
    expect(feet.right.ahead).toBeCloseTo(0);
  });

  it('bond : les deux pieds en l’air ; appel : le pied avant seul', () => {
    const bond = ground('Bond avant', 0.5).up;
    expect(Math.min(bond.right, bond.left)).toBeGreaterThan(10);
    const appel = ground('Appel', 0.42).up;
    expect(appel.right).toBeGreaterThan(15);
    expect(appel.left).toBe(0);
  });
});
