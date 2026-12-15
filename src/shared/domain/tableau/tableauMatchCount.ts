/**
 * BPM - Escrime - Nombre de matchs réellement tirés d'un tableau (simulation de formule)
 * Tableau principal, petite finale et tableaux de classement de « toutes les places »
 * (docs/adr/0046), bornés par `placesUpTo`. Seules les rencontres jouées comptent : un exempt
 * avance sans match, une petite finale à un seul perdant de demi-finale ne se tire pas.
 * Règle des tableaux de classement : celle de syncConsolationBrackets / consolationFirstPlace
 * (individuel) et de teamClassificationTables (équipes) : les perdants d'un tour de k
 * rencontres jouent les places « première place + k » et suivantes. Pur : ni heure ni hasard.
 * Licensed under GPL-3.0
 */
import { takesFirstRoundLosers, takesPoolEliminated, type PlateSettings } from './plateSettings';

/** Places tirées d'un tableau (formule v2) */
export interface TableauPlacesOptions {
  /** Petite finale entre les perdants des demi-finales */
  thirdPlace?: boolean;
  /** « Toutes les places » : tableaux de classement (et petite finale) */
  allPlaces?: boolean;
  /** Dernière place tirée en « toutes les places » ; absente : toutes */
  placesUpTo?: number;
}

/**
 * Places tirées d'un tableau portées par la formule de simulation (simulationFormulaOf) en plus
 * de la configuration v1 ; absentes de la formule enregistrée
 */
export type SimulationTableauPlaces = Pick<TableauPlacesOptions, 'allPlaces' | 'placesUpTo'> & {
  /** Consolante (docs/adr/0078) : ses matchs comptent dans le décompte et la durée */
  plate?: PlateSettings;
};

/** Plus petite puissance de 2 ≥ n (1 pour n ≤ 1) */
const nextPow2 = (n: number): number => {
  let p = 1;
  while (p < n) p *= 2;
  return p;
};

/**
 * Rencontres jouées au tour de k rencontres d'un tableau où entrent les `entrants` premières
 * têtes de série (table de placement FIE) : tours pleins sous le premier tour effectif, exempts
 * au premier tour effectif, aucun au-delà
 */
const realMatchesAt = (entrants: number, k: number): number => {
  const p = nextPow2(entrants);
  if (2 * k > p) return 0;
  if (2 * k === p) return entrants - p / 2;
  return k;
};

/**
 * Matchs d'un tableau de classement de `entrants` tireurs ou équipes, première place
 * `firstPlace` : élimination directe (entrants − 1), puis, pour chaque tour de k ≥ 2
 * rencontres, le tableau des perdants (places firstPlace + k…), s'il est tiré. Les perdants
 * des demi-finales (k = 2) : petite finale en individuel, tableau de 2 en équipes, même compte.
 */
function bracketMatches(entrants: number, firstPlace: number, placesUpTo?: number): number {
  if (entrants < 2) return 0;
  let total = entrants - 1;
  for (let k = nextPow2(entrants) / 2; k >= 2; k /= 2) {
    const childFirst = firstPlace + k;
    if (placesUpTo !== undefined && childFirst > placesUpTo) continue;
    total += bracketMatches(realMatchesAt(entrants, k), childFirst, placesUpTo);
  }
  return total;
}

/**
 * Matchs réellement tirés d'un tableau de `entrants` qualifiés : élimination directe, petite
 * finale (`thirdPlace`, ou forcée par « toutes les places ») et, en « toutes les places »,
 * tableaux de classement jusqu'à `placesUpTo`.
 */
export function tableauMatchCount(entrants: number, options: TableauPlacesOptions = {}): number {
  if (entrants < 2) return 0;
  if (options.allPlaces) return bracketMatches(entrants, 1, options.placesUpTo);
  const third = options.thirdPlace && realMatchesAt(entrants, 2) === 2 ? 1 : 0;
  return entrants - 1 + third;
}

/**
 * Matchs de la consolante pour la simulation (docs/adr/0078) : perdants du premier tour effectif
 * (tireurs − moitié du tableau), éliminés de la poule juste avant, ou les deux ; une rencontre
 * par entrant moins une, petite finale si elle se tire
 */
export function plateMatchCount(
  plate: PlateSettings,
  fencers: number,
  bracketSize: number,
  poolEliminated: number
): number {
  const losers = Math.max(0, fencers - bracketSize / 2);
  const entrants =
    (takesFirstRoundLosers(plate) ? losers : 0) +
    (takesPoolEliminated(plate) ? Math.max(0, poolEliminated) : 0);
  return tableauMatchCount(entrants, { thirdPlace: plate.thirdPlace });
}
