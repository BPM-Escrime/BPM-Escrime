/** Gestes de main, mesure, parade et contact (docs/adr/0123, lot 3) */
import { describe, expect, it } from 'vitest';
import { addFighter, addSequence, emptyChoreography, emptyMove } from '../edit';
import type { Choreography, ChoreographyMove } from '../choreography.types';
import { distance, type Vec3 } from './geometry';
import { sceneAt, type FighterPose } from './scene';
import { DEFAULT_TECHNIQUE_LABELS, techniqueGesture } from './techniques';
import { zonePoint } from './zones';

const move = (id: number, technique: string, zone = '', extra = {}): ChoreographyMove => ({
  ...emptyMove(id),
  rightHand: { technique, zone, target: 0 },
  ...extra,
});
/** Duel à 2 × `gap` cm */
const duel = (moves: ChoreographyMove[], gap = 100): Choreography => {
  const base = addSequence(addFighter(addFighter(emptyChoreography('t'))), 'phrase');
  return {
    ...base,
    fighters: [
      { ...base.fighters[0], start: { xCm: -gap, yCm: 0, facingDeg: 0 } },
      { ...base.fighters[1], start: { xCm: gap, yCm: 0, facingDeg: 180 } },
    ],
    sequences: [{ ...base.sequences[0], actions: [{ moves }] }],
  };
};
/** Distance d'un point au segment de lame */
const offBlade = (p: Vec3, pose: FighterPose): number => {
  const { base, tip } = pose.blades[0];
  const d = { x: tip.x - base.x, y: tip.y - base.y, z: tip.z - base.z };
  const t =
    ((p.x - base.x) * d.x + (p.y - base.y) * d.y + (p.z - base.z) * d.z) /
    (d.x ** 2 + d.y ** 2 + d.z ** 2);
  const k = Math.max(0, Math.min(1, t));
  return distance(p, { x: base.x + d.x * k, y: base.y + d.y * k, z: base.z + d.z * k });
};

describe('table des techniques', () => {
  it('couvre les libellés par défaut, 2 à 12 temps, paramètres réglés', () => {
    for (const label of DEFAULT_TECHNIQUE_LABELS) {
      const gesture = techniqueGesture(label);
      expect(gesture, label).toBeDefined();
      expect(gesture!.keys.length).toBeGreaterThanOrEqual(2);
      expect(gesture!.keys.length).toBeLessThanOrEqual(12);
    }
    expect(techniqueGesture('Couronné')!.params.height).toBe(30);
    expect(techniqueGesture('Moulinet intérieur')!.params.sense).toBe(-1);
    expect(techniqueGesture('Botte maison')).toBeUndefined();
  });
});

describe('mesure et contact', () => {
  it('à mi-action la pointe atteint la zone visée, avec un pas si besoin', () => {
    for (const gap of [95, 110]) {
      const doc = duel([move(1, 'Estoc', 'Poitrine')], gap);
      const [one, two] = sceneAt(doc, 500);
      const target = zonePoint('Poitrine', two.skeleton).point;
      expect(distance(one.blades[0].tip, target), `gap ${gap}`).toBeLessThan(8);
      expect(one.outOfMeasure).toBeUndefined();
      expect(one.attacks).toBe(2);
    }
  });

  it('trop loin : pas borné, « hors de mesure », pas de triche', () => {
    const doc = duel([move(1, 'Estoc', 'Poitrine')], 300);
    const [one, two] = sceneAt(doc, 500);
    expect(one.outOfMeasure).toBe(true);
    expect(one.at.xCm).toBeCloseTo(-230);
    expect(distance(one.blades[0].tip, two.skeleton.neck)).toBeGreaterThan(100);
    // Hors contact, le combattant n'a pas avancé
    expect(sceneAt(doc, 0)[0].at.xCm).toBe(-300);
  });

  it('la parade place sa lame sur la lame qu’elle arrête : contact', () => {
    const doc = duel([move(1, 'Estoc', 'Poitrine'), move(2, 'Parade directe')]);
    const [one, two] = sceneAt(doc, 500);
    expect(two.contact).toBeDefined();
    expect(offBlade(two.contact!, one)).toBeLessThan(1);
    expect(offBlade(two.contact!, two)).toBeLessThan(1);
    expect(sceneAt(doc, 0)[1].contact).toBeUndefined();
  });

  it('mesure : le buste complète le pas ; le bras ne s’étire jamais', () => {
    const [one] = sceneAt(duel([move(1, 'Estoc', 'Poitrine')], 130), 500);
    expect(one.skeleton.neck.x - one.skeleton.pelvis.x).toBeGreaterThan(20);
    for (const label of DEFAULT_TECHNIQUE_LABELS) {
      for (let ms = 0; ms <= 1000; ms += 125) {
        const s = sceneAt(duel([move(1, label)], 300), ms)[0].skeleton;
        expect(distance(s.rightShoulder, s.rightHand), label).toBeLessThanOrEqual(58.6);
      }
    }
  });

  it('parade hors de mesure : pas de contact ; contact tenu autour de la mi-action', () => {
    const far = duel([move(1, 'Estoc', 'Poitrine'), move(2, 'Parade directe')], 300);
    expect(sceneAt(far, 500)[1].contact).toBeUndefined();
    const near = duel([move(1, 'Estoc', 'Poitrine'), move(2, 'Parade directe')]);
    for (const ms of [450, 500, 550]) expect(sceneAt(near, ms)[1].contact).toBeDefined();
  });

  it('la parade répond à la main qui frappe', () => {
    const doc = duel([
      { ...emptyMove(1), leftHand: { technique: 'Estoc', zone: 'Poitrine', target: 0 } },
      move(2, 'Parade directe'),
    ]);
    doc.fighters[0] = { ...doc.fighters[0], weapons: { right: 'sword', left: 'sword' } };
    const [one, two] = sceneAt(doc, 500);
    expect(one.attackHand).toBe('left');
    const left = one.blades.find(b => b.hand === 'left')!;
    expect(offBlade(two.contact!, { ...one, blades: [left] })).toBeLessThan(1);
  });

  it('feinte : la pointe s’arrête avant la zone', () => {
    const [one, two] = sceneAt(duel([move(1, 'Feinte', 'Poitrine')]), 500);
    const target = zonePoint('Poitrine', two.skeleton).point;
    expect(distance(one.blades[0].tip, target)).toBeGreaterThan(15);
  });

  it('coups de pied, de genou, de tête : le corps bouge', () => {
    const at = (label: string) => sceneAt(duel([move(1, label)]), 500)[0].skeleton;
    const guard = sceneAt(duel([move(1, '')]), 500)[0].skeleton;
    for (const kick of ['Coup de pied', 'Coup de pied latéral', 'Coup de genou'])
      expect(at(kick).rightFoot.z, kick).toBeGreaterThan(30);
    expect(at('Coup de tête').head.x - guard.head.x).toBeGreaterThan(20);
    expect(sceneAt(duel([move(1, 'Estoc')]), 500)[0].origin).toBe('deduced');
  });

  it('hors de mesure jugé sur la pointe, orientation comprise', () => {
    const doc = duel([move(1, 'Estoc', 'Poitrine', { footwork: 'Volte' })], 110);
    expect(sceneAt(doc, 500)[0].outOfMeasure).toBe(true);
  });

  it('frappes simultanées : les deux pointes restent à portée', () => {
    const doc = duel([move(1, 'Estoc', 'Poitrine'), move(2, 'Estoc', 'Poitrine')], 110);
    const [one, two] = sceneAt(doc, 500);
    for (const [from, to] of [
      [one, two],
      [two, one],
    ])
      expect(distance(from.blades[0].tip, zonePoint('Poitrine', to.skeleton).point)).toBeLessThan(
        8
      );
  });

  it('les tailles et actions sur la lame atteignent aussi la zone', () => {
    for (const label of ['Tranché', 'Coulé', 'Froissement']) {
      const [one] = sceneAt(duel([move(1, label, 'Poitrine')]), 500);
      expect(one.outOfMeasure, label).toBeUndefined();
    }
  });

  it('frapper et parer des deux mains : la frappe compte, l’adversaire y répond', () => {
    const doc = duel([
      {
        ...emptyMove(1),
        rightHand: { technique: 'Estoc', zone: 'Poitrine', target: 0 },
        leftHand: { technique: 'Parade dague directe', zone: '', target: 0 },
      },
      move(2, 'Parade directe'),
    ]);
    doc.fighters[0] = { ...doc.fighters[0], weapons: { right: 'sword', left: 'dagger' } };
    const [one, two] = sceneAt(doc, 500);
    expect(one.attacks).toBe(2);
    expect(two.contact).toBeDefined();
  });

  it('trois combattants : la cible écrite est visée, la parade répond à l’attaquant désigné', () => {
    let doc = duel([]);
    doc = addFighter(doc);
    doc.fighters[2] = { ...doc.fighters[2], start: { xCm: 0, yCm: 120, facingDeg: 270 } };
    const strike = (id: number, target: number): ChoreographyMove => ({
      ...emptyMove(id),
      rightHand: { technique: 'Estoc', zone: 'Poitrine', target },
    });
    const parry: ChoreographyMove = {
      ...emptyMove(2),
      rightHand: { technique: 'Parade directe', zone: '', target: 3 },
    };
    doc.sequences = [
      { ...doc.sequences[0], actions: [{ moves: [strike(1, 2), parry, strike(3, 2)] }] },
    ];
    const [one, two, three] = sceneAt(doc, 500);
    expect([one.attacks, three.attacks]).toEqual([2, 2]);
    expect(offBlade(two.contact!, three)).toBeLessThan(1);
  });

  it('parade à main nue : la main va à la lame ; frappe d’une main sans arme : points finis', () => {
    const doc = duel([
      move(1, 'Estoc', 'Poitrine'),
      {
        ...emptyMove(2),
        leftHand: { technique: 'Parade de main', zone: '', target: 0 },
      },
    ]);
    const [one, two] = sceneAt(doc, 500);
    expect(offBlade(two.skeleton.leftHand, one)).toBeLessThan(60);
    const bare = duel([{ ...emptyMove(1), leftHand: { technique: 'Estoc', zone: '', target: 0 } }]);
    expect(Object.values(sceneAt(bare, 500)[0].skeleton.leftHand).every(Number.isFinite)).toBe(
      true
    );
  });

  it('bras et jambe hors de portée : ramenés et signalés ; côté du geste', () => {
    let trio = duel([move(1, 'Coup de poing')]);
    trio = addFighter(trio);
    expect(sceneAt(trio, 500)[0].limited).toBe(true);
    const jump = duel([move(1, 'Coup de pied', '', { footwork: 'Esquive sautée' })]);
    for (let ms = 0; ms <= 1000; ms += 90) {
      const s = sceneAt(jump, ms)[0].skeleton;
      expect(distance(s.rightHip, s.rightFoot)).toBeLessThanOrEqual(92.6);
    }
    expect(techniqueGesture('Tranché intérieur')!.params.side).toBe(1);
    const y = (label: string) => sceneAt(duel([move(1, label)]), 250)[0].blades[0].tip.y;
    expect(y('Tranché intérieur')).toBeGreaterThan(y('Tranché extérieur'));
  });

  it('zones ASL : visées mais signalées non confirmées', () => {
    const [one] = sceneAt(duel([move(1, 'Estoc', 'Zone 1-2')]), 500);
    expect(one.zoneUnconfirmed).toBe(true);
    expect(sceneAt(duel([move(1, 'Estoc', 'Tête')]), 500)[0].zoneUnconfirmed).toBeUndefined();
  });

  it('technique sans geste : libellé gardé, main en garde, pas de frappe', () => {
    const [one] = sceneAt(duel([move(1, 'Botte maison', 'Tête')]), 500);
    expect(one).toMatchObject({ origin: 'unknown', unknownLabel: 'Botte maison' });
    expect(one.attacks).toBeUndefined();
    expect(one.blades[0].tip.x).toBeGreaterThan(one.blades[0].base.x);
  });

  it('une orbite fait tourner la lame et le même instant rend les mêmes points', () => {
    const doc = duel([move(1, 'Orbite')]);
    const early = sceneAt(doc, 250)[0].blades[0];
    const late = sceneAt(doc, 750)[0].blades[0];
    expect((early.tip.y - early.base.y) * (late.tip.y - late.base.y)).toBeLessThan(0);
    expect(sceneAt(doc, 250)).toEqual(sceneAt(doc, 250));
  });
});
