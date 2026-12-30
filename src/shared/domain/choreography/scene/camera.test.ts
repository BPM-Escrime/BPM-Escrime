/** Projection en perspective et « ma partie » (docs/adr/0123, lot 4) */
import { describe, expect, it } from 'vitest';
import { WEAPON_KINDS } from '../choreography.types';
import { addFighter, addSequence, emptyChoreography, emptyMove } from '../edit';
import {
  eyeCamera,
  orbitCamera,
  projectPoint,
  fitDistance,
  projectScene,
  sceneCenter,
  viewPresets,
  type Shape,
} from './camera';
import { DEFAULT_STAGE, sceneAt } from './scene';

const base = addSequence(addFighter(addFighter(emptyChoreography('t'))), 'phrase');
const doc = {
  ...base,
  sequences: [{ ...base.sequences[0], actions: [{ moves: [emptyMove(1)] }] }],
};
const poses = sceneAt(doc, 0);
const heads = (shapes: Shape[]) =>
  shapes.flatMap(s => (s.kind === 'disc' && s.part === 'head' ? [s] : []));

describe('projection', () => {
  it('vue de face : le combattant 1 à gauche, la tête au-dessus des pieds, triés par profondeur', () => {
    const shapes = projectScene(poses, DEFAULT_STAGE, orbitCamera(0, 15, 700));
    const [a, b] = [1, 2].map(id => heads(shapes).find(h => h.fighterId === id)!);
    expect(a.at.x).toBeLessThan(0);
    expect(b.at.x).toBeGreaterThan(0);
    const foot = shapes.find(s => s.kind === 'disc' && s.part === 'foot' && s.fighterId === 1);
    expect(foot?.kind === 'disc' && foot.at.y > a.at.y).toBe(true);
    const depths = shapes.map(s => s.depth);
    expect(depths).toEqual([...depths].sort((x, y) => y - x));
  });

  it('tourner la caméra de 180° inverse la gauche et la droite ; loin = petit', () => {
    const back = heads(projectScene(poses, DEFAULT_STAGE, orbitCamera(180, 15, 700)));
    expect(back.find(h => h.fighterId === 1)!.at.x).toBeGreaterThan(0);
    const near = heads(projectScene(poses, DEFAULT_STAGE, orbitCamera(0, 15, 500)));
    const far = heads(projectScene(poses, DEFAULT_STAGE, orbitCamera(0, 15, 1500)));
    expect(far[0].radius).toBeLessThan(near[0].radius);
  });

  it('terme sans geste : translucide, avec ou sans place écrite', () => {
    for (const extra of [{}, { position: { xCm: 0, yCm: 0, facingDeg: 0 } }]) {
      const unknown = {
        ...doc,
        sequences: [
          {
            ...doc.sequences[0],
            actions: [{ moves: [{ ...emptyMove(1), footwork: 'Pas inventé', ...extra }] }],
          },
        ],
      };
      const shapes = projectScene(sceneAt(unknown, 500), DEFAULT_STAGE, orbitCamera(0, 15, 700));
      const of = (id: number) => shapes.filter(s => s.fighterId === id);
      expect(of(1).every(s => s.faded)).toBe(true);
      expect(of(2).some(s => s.faded)).toBe(false);
    }
  });

  it('lames, contact, plateau et bord du public : les points de la scène', () => {
    const contact = { x: 0, y: 0, z: 120 };
    const marked = [{ ...poses[0], contact }, poses[1]];
    const shapes = projectScene(marked, DEFAULT_STAGE, orbitCamera(0, 15, 900));
    const part = (name: string) => shapes.filter(s => s.part === name);
    expect(part('blade')).toHaveLength(poses.flatMap(p => p.blades).length);
    expect(part('contact')).toHaveLength(1);
    expect(part('floor')).toHaveLength(3);
    // Public devant : le bord le plus bas à l'écran
    const y = (s: Shape) =>
      s.kind === 'line' ? (s.from.y + s.to.y) / 2 : s.kind === 'disc' ? s.at.y : 0;
    expect(part('audience')).toHaveLength(1);
    expect(y(part('audience')[0])).toBeGreaterThan(Math.max(...part('floor').map(y)) - 0.1);
  });

  it('ombre portée : la silhouette couchée au sol, tirée du squelette', () => {
    const camera = orbitCamera(0, 30, 900);
    const shadows = projectScene(poses, DEFAULT_STAGE, camera).filter(s => s.part === 'shadow');
    // Douze membres par combattant, toujours sous les corps
    expect(shadows).toHaveLength(12 * poses.length);
    expect(shadows.every(s => s.depth === Infinity)).toBe(true);
    // Bassin → cou : chaque point glisse au sol selon sa hauteur
    const { pelvis } = poses[0].skeleton;
    const ground = projectPoint(camera, {
      x: pelvis.x + pelvis.z * 0.3,
      y: pelvis.y + pelvis.z * 0.2,
      z: 0,
    })!;
    const first = shadows[0];
    expect(first.kind === 'line' && first.from.x).toBeCloseTo(ground.x);
    expect(first.kind === 'line' && first.from.y).toBeCloseTo(ground.y);
  });

  it('apparence choisie : lame, masque, halo et aplat du sol', () => {
    const look = { bladeRight: '#ff0000', mask: '#00ff00', glow: true };
    const styled = [{ ...poses[0], look }, poses[1]];
    const stage = { ...DEFAULT_STAGE, floor: '#0000ff' };
    const shapes = projectScene(styled, stage, orbitCamera(0, 30, 900));
    const of = (part: string) => shapes.filter(s => s.part === part && s.fighterId === 1);
    expect(of('blade')[0]).toMatchObject({ color: '#ff0000', glow: true });
    expect(of('head')[0]).toMatchObject({ color: '#00ff00' });
    expect(shapes[0]).toMatchObject({ kind: 'area', color: '#0000ff', depth: Infinity });
    const plain = projectScene(poses, DEFAULT_STAGE, orbitCamera(0, 30, 900));
    expect(plain.some(s => s.kind === 'area' || ('color' in s && s.color))).toBe(false);
  });

  it('chaque arme a son dessin : lame, garde, quillons, seconde lame', () => {
    const drawn = WEAPON_KINDS.map(kind => {
      const armed = {
        ...doc,
        fighters: doc.fighters.map(f => ({
          ...f,
          weapons: { right: kind, left: 'none' as const },
        })),
      };
      const camera = orbitCamera(30, 30, 900);
      const shapes = projectScene(sceneAt(armed, 0).slice(0, 1), DEFAULT_STAGE, camera);
      const of = (part: string) => shapes.filter(s => s.part === part);
      const [blade] = of('blade');
      return {
        kind,
        blades: of('blade').length,
        guards: of('guard').length,
        length: blade?.kind === 'line' ? sceneAt(armed, 0)[0].blades[0].tip : undefined,
        width: blade?.kind === 'line' ? Math.round((blade.width * blade.depth) / 70) / 10 : 0,
      };
    });
    // Aucun dessin n'est le même qu'un autre
    expect(new Set(drawn.map(d => JSON.stringify({ ...d, kind: '' }))).size).toBe(
      WEAPON_KINDS.length
    );
    expect(Object.fromEntries(drawn.map(d => [d.kind, [d.blades, d.guards]]))).toEqual({
      none: [0, 0],
      saber: [1, 1],
      staffSaber: [2, 0],
      sword: [1, 2],
      dagger: [1, 2],
      staff: [2, 0],
      other: [1, 1],
    });
  });

  it('membres lisses, pouce, ceinture et bavette', () => {
    const shapes = projectScene(poses, DEFAULT_STAGE, orbitCamera(0, 15, 700));
    const of = (part: string) => shapes.filter(s => s.part === part && s.fighterId === 1);
    expect(of('thumb')).toHaveLength(2);
    expect(of('belt')).toHaveLength(4);
    expect(of('bib')).toHaveLength(1);
    // Onze membres et barres, dix segments chacun
    expect(of('body')).toHaveLength(11 * 10);
    // Translucide : un seul segment par membre, l'opacité ne se cumule pas
    const ghost = [{ ...poses[0], unknownLabel: 'Pas inventé' }, poses[1]];
    const faded = projectScene(ghost, DEFAULT_STAGE, orbitCamera(0, 15, 700));
    expect(faded.filter(s => s.part === 'body' && s.fighterId === 1)).toHaveLength(11);
  });

  it('traînée : le chemin des pointes, de plus en plus net ; rien sans mouvement', () => {
    const moved = (dz: number) =>
      poses.map(p => ({
        ...p,
        blades: p.blades.map(b => ({ ...b, tip: { ...b.tip, z: b.tip.z + dz } })),
      }));
    const camera = orbitCamera(0, 15, 700);
    const trail = (past: (typeof poses)[]) =>
      projectScene(poses, DEFAULT_STAGE, camera, undefined, undefined, past).flatMap(s =>
        s.kind === 'line' && s.part === 'trail' && s.fighterId === 1 ? [s.fade!] : []
      );
    const fades = trail([moved(40), moved(20)]).sort();
    expect(fades).toEqual([0.3, 0.6]);
    expect(trail([poses, poses])).toEqual([]);
    // Terme sans geste : la traînée reste plus pâle que le mannequin
    const ghost = moved(20).map(p => ({ ...p, unknownLabel: 'Pas inventé' }));
    const now = poses.map(p => ({ ...p, unknownLabel: 'Pas inventé' }));
    const faded = projectScene(now, DEFAULT_STAGE, camera, undefined, undefined, [ghost]).flatMap(
      s => (s.kind === 'line' && s.part === 'trail' ? [s.fade!] : [])
    );
    expect(Math.max(...faded)).toBeLessThan(0.4);
  });

  it('vues prêtes selon le côté du public ; la caméra suit les combattants', () => {
    expect(viewPresets('front').audience.yaw).toBe(0);
    expect(viewPresets('back').audience.yaw).toBe(180);
    expect(viewPresets('left').audience.yaw).toBe(-90);
    for (const side of ['front', 'back', 'left', 'right'] as const) {
      const { audience, side: profile } = viewPresets(side);
      expect(Math.abs(profile.yaw - audience.yaw) % 180).toBe(90);
    }
    const far = poses.map(p => ({
      ...p,
      skeleton: { ...p.skeleton, pelvis: { ...p.skeleton.pelvis, x: p.skeleton.pelvis.x + 300 } },
    }));
    expect(sceneCenter(far).x).toBeCloseTo(sceneCenter(poses).x + 300);
    const seen = projectPoint(orbitCamera(0, 15, 700, sceneCenter(far)), {
      ...sceneCenter(far),
      z: 100,
    })!;
    expect(seen.x).toBeCloseTo(0);
    expect(seen.y).toBeCloseTo(0);
  });

  it('la bavette prend la couleur du masque, la traînée celle de la lame', () => {
    const look = { bladeRight: '#ff0000', mask: '#00ff00' };
    const styled = [{ ...poses[0], look }, poses[1]];
    const earlier = styled.map(p => ({
      ...p,
      blades: p.blades.map(b => ({ ...b, tip: { ...b.tip, z: b.tip.z + 20 } })),
    }));
    const camera = orbitCamera(0, 15, 700);
    const shapes = projectScene(styled, DEFAULT_STAGE, camera, undefined, undefined, [earlier]);
    const of = (part: string) => shapes.find(s => s.part === part && s.fighterId === 1);
    expect(of('bib')).toMatchObject({ color: '#00ff00' });
    expect(of('trail')).toMatchObject({ color: '#ff0000' });
  });

  it('recul de départ : serré sur un duel, élargi si les combattants sont étalés', () => {
    const at = (x: number) =>
      poses.map((p, i) => ({
        ...p,
        skeleton: { ...p.skeleton, pelvis: { ...p.skeleton.pelvis, x: i ? x : -x, y: 0 } },
      }));
    expect(fitDistance(at(50))).toBe(550);
    expect(fitDistance(at(300))).toBe(970);
    expect(fitDistance(at(2000))).toBe(1400);
    expect(fitDistance([])).toBe(550);
    // Un duel serré loin du centre du plateau reste dans le cadre
    const aside = at(50).map(p => ({
      ...p,
      skeleton: { ...p.skeleton, pelvis: { ...p.skeleton.pelvis, x: p.skeleton.pelvis.x + 350 } },
    }));
    expect(fitDistance(aside)).toBe(1170);
  });

  it('ma partie : mes yeux, l’adversaire au centre, ma tête absente, rien derrière moi', () => {
    for (const [me, other] of [
      [0, 2],
      [1, 1],
    ]) {
      const shapes = projectScene(poses, DEFAULT_STAGE, eyeCamera(poses[me]), poses[me].fighterId);
      const seen = heads(shapes);
      expect(seen.map(h => h.fighterId)).toEqual([other]);
      expect(Math.abs(seen[0].at.x)).toBeLessThan(30);
      expect(shapes.every(s => s.depth > 0)).toBe(true);
    }
  });
});
