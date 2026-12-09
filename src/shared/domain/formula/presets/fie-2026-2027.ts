/**
 * BPM - Escrime - Modèles fédéraux FIE, saison 2026-2027 (docs/adr/0047), lecture seule
 * Source : FIE, Règlement d'organisation, août 2026 (chapitre « Formules », o.66 à o.104 ;
 * vétérans, o.118 et o.119 ; annexe B). Tous « à valider » : relecture par un arbitre ou un DT
 * attendue avant le statut « validé ».
 * - Touches et chronos : valeurs par défaut de BPM (règles du jeu, non fournies) ;
 * - séparation des nations dans les poules (o.68.2, o.118.3) : critère « Nation » à activer au
 *   tirage des poules, il n'est pas porté par la formule ;
 * - motifs de championnat : à confirmer sur des XML réels de l'extranet.
 * Formule mixte A (o.83-o.88) : entrées directes et tableau préliminaire (docs/adr/0048) ;
 * barrage en 5 touches pour la 16e place après les poules (o.86.2, docs/adr/0049).
 * Non livré : équipes de zone (o.102.2), Jeux olympiques (o.95, o.104).
 * Licensed under GPL-3.0
 */

import { Category, Weapon } from '../../../types';
import type { FormulaTemplate } from '../formulaTemplate';
import {
  fieRelay,
  formulaV2,
  poolRound,
  RELAY_TARGET,
  tableau,
  TO_VALIDATE,
} from './presetBuilders';

const SEASON = '2026-2027';
const SOURCE = 'FIE, Règlement d’organisation, août 2026';
const WEAPONS = [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE];
const VETERANS = [Category.V1, Category.V2, Category.V3, Category.V4];
const WORLDS = 'Championnats du monde|Championnat du monde';

/**
 * Tour de poules des épreuves individuelles (o.67.1) : poules de 7, sinon de 7 et de 6, jamais
 * moins de 6 tireurs
 */
const fiePools = (
  maxScore: number,
  qualification: Parameters<typeof poolRound>[0]['qualification']
) => poolRound({ sizeMin: 6, sizeMax: 7, maxScore, qualification });

/**
 * Formule mixte B (o.89-o.94) : un tour de poules éliminatoire, tous les présents (o.92) ; le
 * nombre d'éliminés est annoncé par le DT avant l'épreuve (o.72) : 20 % par défaut, **à régler
 * par le DT** ; ex aequo à la barre tous qualifiés (o.73.3) ; tableau intégral jusqu'à la finale
 * (o.93.1), sans match pour la 3e place (o.94)
 */
const mixteB = () =>
  formulaV2([fiePools(5, { mode: 'percentage', percentage: 80 }), tableau({ maxScore: 15 })]);

/**
 * Équipes, Championnats du monde (o.97-o.99, annexe B) : 3 tireurs et un remplaçant (o.97),
 * élimination directe intégrale sans poule (o.98.1), formule-relais en 9 relais, ordre FIE
 * (o.99.2-o.99.3), toutes les places jusqu'à la 16e (o.98.3) ; places du tableau au classement
 * FIE par équipes, les non classées tirées au sort (o.98.2 : `entered`)
 */
const worldsTeams = (draw?: { draw: 'pairs'; drawHeads: number }) =>
  formulaV2(
    [
      tableau({
        maxScore: RELAY_TARGET,
        thirdPlace: true,
        allPlaces: true,
        placesUpTo: 16,
        ...(draw ?? {}),
      }),
    ],
    { teamMatch: fieRelay(1), teamEntryRanking: 'entered' }
  );

/**
 * Formule mixte A (o.83-o.88, docs/adr/0048) : tour de poules éliminatoire sans les 16 exemptés
 * FIE (o.85.2), 20 à 30 % d'éliminés (o.86.1) : 30 % par défaut, **à régler par le DT** ; tableau
 * préliminaire intégral, placé à l'indice, jusqu'à 32 restants (o.86.3), sans les 16 premiers des
 * poules (o.86.2) ; tableau principal de 64 en trois blocs (o.87) : exemptés FIE tirés par
 * tranches de 2 (places 1 à 16, o.87.2, `drawUpTo: 16`), 16 premiers des poules à l'indice (17 à
 * 32, o.87.4), 32 issus du préliminaire à leur indice (33 à 64, o.87.5) ; pas de 3e place (o.88)
 */
const mixteA = () =>
  formulaV2([
    { ...fiePools(5, { mode: 'percentage', percentage: 70 }), id: 'poules' },
    tableau({ id: 'preliminaire', maxScore: 15, stopAt: 32 }),
    tableau({
      id: 'principal',
      maxScore: 15,
      draw: 'pairs',
      drawUpTo: 16,
      entries: [
        { from: 'initial', ranks: { from: 1, to: 16 } },
        // Égalité à la 16e place : barrage en 5 touches (o.86.2, docs/adr/0049)
        { from: 'poules', ranks: { from: 1, to: 16 }, ties: 'barrage' },
      ],
    }),
  ]);

export const FIE_2026_2027: readonly FormulaTemplate[] = [
  {
    id: 'fie-2026-2027/ind-mixte-a-seniors',
    source: 'provided',
    name: 'FIE · Mixte A · Championnats du monde, Coupe du monde et Grand Prix seniors',
    applies: {
      weapons: WEAPONS,
      categories: [Category.SENIOR],
      team: false,
      domains: ['I'],
      championship: `${WORLDS}|Coupe du monde|Grand Prix`,
    },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : o.67, o.68, o.72, o.73, o.83-o.88 (p. 23-28). Exemptés : les 16 premiers du rang d’entrée (classement FIE, o.85.2) ; éliminés après les poules (o.86.1) : 30 % par défaut, à régler par le DT (20 à 30 %, 30 % pour un Grand Prix) ; barrage en 5 touches pour la 16e place après les poules (o.86.2, ADR-0049)`,
    body: { kind: 'formula', formula: mixteA() },
  },
  {
    id: 'fie-2026-2027/ind-mixte-b-mondiaux-cdm-jeunes',
    source: 'provided',
    name: 'FIE · Mixte B · Mondiaux et Coupe du monde M17 / M20',
    applies: {
      weapons: WEAPONS,
      categories: [Category.U17, Category.U20],
      team: false,
      domains: ['I'],
      championship: `${WORLDS}|Coupe du monde`,
    },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : o.67, o.68, o.72, o.73, o.76, o.89-o.94 (p. 23-29). Éliminés après les poules (o.72) : 20 % par défaut, à régler par le DT`,
    body: { kind: 'formula', formula: mixteB() },
  },
  {
    id: 'fie-2026-2027/ind-mixte-b-zone',
    source: 'provided',
    name: 'FIE · Mixte B · Championnats de zone',
    applies: {
      weapons: WEAPONS,
      categories: [Category.U17, Category.U20, Category.SENIOR],
      team: false,
      domains: ['I'],
      championship:
        'Championnats de zone|Championnat de zone|Championnats d’Europe|Championnat d’Europe',
    },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : o.67, o.68, o.72, o.73, o.76, o.89-o.94 (p. 23-29). Éliminés après les poules (o.72) : 20 % par défaut, à régler par le DT ; ordre de force des zones cadets fixé par la confédération (o.89)`,
    body: { kind: 'formula', formula: mixteB() },
  },
  {
    id: 'fie-2026-2027/ind-veterans',
    source: 'provided',
    name: 'FIE · Vétérans individuel · poules sans éliminé, tableau',
    applies: {
      weapons: WEAPONS,
      categories: VETERANS,
      team: false,
      domains: ['I'],
      championship: WORLDS,
    },
    validation: TO_VALIDATE,
    season: SEASON,
    // o.118.4 : moins de 10 concurrents, poule unique (la répartition 6-7 n'en fait qu'une)
    reference: `${SOURCE} : o.67, o.118 (p. 23, 40-41). Aucun éliminé après les poules (o.118.7) ; moins de 10 concurrents : poule unique (o.118.4)`,
    body: {
      kind: 'formula',
      formula: formulaV2([fiePools(5, { mode: 'all' }), tableau({ maxScore: 10 })]),
    },
  },
  {
    id: 'fie-2026-2027/eq-championnats-du-monde',
    source: 'provided',
    name: 'FIE · Équipes · Championnats du monde',
    applies: {
      weapons: WEAPONS,
      categories: [Category.U20, Category.SENIOR],
      team: true,
      domains: ['I'],
      championship: WORLDS,
    },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : o.97-o.99, annexe B (p. 30-31, 44). Tirage strict au classement FIE par équipes, non classées tirées au sort (o.98.2) ; toutes les places jusqu’à la 16e (o.98.3)`,
    body: { kind: 'formula', formula: worldsTeams() },
  },
  {
    id: 'fie-2026-2027/eq-coupe-du-monde',
    source: 'provided',
    name: 'FIE · Équipes · Coupe du monde',
    applies: {
      weapons: WEAPONS,
      categories: [Category.U20, Category.SENIOR],
      team: true,
      domains: ['I'],
      championship: 'Coupe du monde',
    },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : o.97-o.102.1, annexe B (p. 30-32, 44). 4 premières équipes placées, les autres classées tirées au sort par groupes de 2 (o.102.1) ; règles des Championnats du monde pour le reste (o.100)`,
    body: { kind: 'formula', formula: worldsTeams({ draw: 'pairs', drawHeads: 4 }) },
  },
  {
    id: 'fie-2026-2027/eq-veterans',
    source: 'provided',
    name: 'FIE · Équipes vétérans',
    applies: {
      weapons: WEAPONS,
      categories: VETERANS,
      team: true,
      domains: ['I'],
      championship: WORLDS,
    },
    validation: TO_VALIDATE,
    season: SEASON,
    reference: `${SOURCE} : o.119.2 (p. 41), annexe B (p. 44). 3 tireurs et jusqu’à 2 remplaçants, relais à 45 touches, tableaux B et C pour les places 9-16 et 5-8, 3e place ; placement au rang saisi (deux meilleurs tireurs de l’épreuve individuelle, o.119.2.b)`,
    body: {
      kind: 'formula',
      formula: formulaV2(
        [
          tableau({
            maxScore: RELAY_TARGET,
            thirdPlace: true,
            allPlaces: true,
            placesUpTo: 16,
          }),
        ],
        { teamMatch: fieRelay(2), teamEntryRanking: 'entered' }
      ),
    },
  },
];
