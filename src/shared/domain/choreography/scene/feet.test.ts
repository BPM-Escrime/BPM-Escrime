/** Appuis des déplacements : chaque famille se distingue (docs/adr/0123) */
import { describe, expect, it } from 'vitest';
import { feetAt } from './feet';
import { footworkAt, footworkGesture, GUARD_STRIDE } from './footwork';

/** Places des pieds sur le sol, depuis le départ, à la fraction `t` */
const ground = (label: string, t: number) => {
  const gesture = footworkGesture(label)!;
  const k = footworkAt(gesture, t);
  const feet = feetAt(gesture, t);
  return {
    right: k.ahead + k.stride / 2 + feet.right.ahead,
    left: k.ahead - k.stride / 2 + feet.left.ahead,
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

  it('bond : les deux pieds en l’air ; appel : le pied avant seul', () => {
    const bond = ground('Bond avant', 0.5).up;
    expect(Math.min(bond.right, bond.left)).toBeGreaterThan(10);
    const appel = ground('Appel', 0.42).up;
    expect(appel.right).toBeGreaterThan(15);
    expect(appel.left).toBe(0);
  });
});
