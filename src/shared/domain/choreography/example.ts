/**
 * BPM - Escrime - Chorégraphie d'exemple, pour donner des idées : un duel tiré au hasard (salut,
 * phrases d'attaques et de parades, déplacements qui gardent la distance). Hasard injecté
 * (docs/adr/0002) ; les termes viennent du vocabulaire FFE et ont tous un geste.
 * Licensed under GPL-3.0
 */
import type { Choreography, ChoreographyMove, ChoreographySequence } from './choreography.types';
import { addFighter, emptyChoreography, emptyMove } from './edit';

/** Attaques et leur zone, avec la parade qui répond à chacune */
const EXCHANGES: readonly [attack: string, zone: string, parry: string][] = [
  ['Coup de pointe', 'Poitrine', 'Parade directe'],
  ['Tranché', 'Flanc', 'Parade en cédant'],
  ['Couronné', 'Tête', 'Parade en croix'],
  ['Tranché extérieur', 'Flanc', 'Parade semi-circulaire'],
  ['Banderole', 'Poitrine', 'Parade circulaire'],
  ['Brisé intérieur', 'Tête', 'Parade en double'],
];

/** Déplacements de l'attaquant et du défenseur : ce que l'un avance, l'autre le recule */
const STEPS: readonly [attacker: string, defender: string][] = [
  ['Marche', 'Retraite'],
  ['Passe avant', 'Passe arrière'],
  ['Demi-Marche', 'Demi-Retraite'],
  ['', ''],
];

/** Tours complets vers l'avant : le combattant finit face à son adversaire, à portée */
const FINALES = ['Volte avant', 'Contre-Volte avant'];

export function exampleChoreography(title: string, random: () => number): Choreography {
  const pick = <T>(list: readonly T[]): T =>
    list[Math.min(list.length - 1, Math.floor(random() * list.length))];
  const doc = addFighter(addFighter(emptyChoreography(title, 'artistic')));
  const hit = (
    id: number,
    technique: string,
    zone: string,
    footwork: string
  ): ChoreographyMove => ({
    ...emptyMove(id),
    rightHand: { technique, zone, target: 0 },
    footwork,
  });

  /** Échanges où l'initiative alterne : la parade d'une action prépare l'attaque de la suivante */
  const phrase = (description: string): ChoreographySequence => {
    const first = random() < 0.5 ? 1 : 2;
    const length = 3 + Math.floor(random() * 3);
    return {
      type: 'phrase',
      description,
      actions: Array.from({ length }, (_, i) => {
        const attacker = i % 2 === 0 ? first : 3 - first;
        const [attack, zone, parry] = pick(EXCHANGES);
        const [forward, back] = pick(STEPS);
        return {
          moves: [
            { ...hit(attacker, attack, zone, forward), role: 'action' },
            { ...hit(3 - attacker, parry, '', back), role: 'reaction' },
          ],
        };
      }),
    };
  };

  const finale: ChoreographySequence = {
    type: 'phrase',
    description: 'Final',
    actions: [
      { moves: [{ ...emptyMove(1), footwork: pick(FINALES) }, emptyMove(2)] },
      { moves: [hit(1, 'Dégagement par …', 'Tête', ''), hit(2, 'Parade en croix', '', '')] },
      { moves: [hit(1, 'Coup de pointe', 'Flanc', ''), hit(2, 'Esquive arrière', '', '')] },
    ],
  };

  return {
    ...doc,
    plot: 'Deux adversaires se jaugent, l’échange s’emballe, une feinte décide.',
    fighters: doc.fighters.map((f, i) => ({
      ...f,
      start: { xCm: i === 0 ? -100 : 100, yCm: 0, facingDeg: i === 0 ? 0 : 180 },
      weapons: { right: 'sword', left: 'none' },
    })),
    sequences: [
      { type: 'salute', description: 'Salut', actions: [{ moves: [] }] },
      phrase('Ouverture'),
      phrase('L’échange s’emballe'),
      finale,
    ],
  };
}
