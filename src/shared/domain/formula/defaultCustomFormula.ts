/**
 * BPM - Escrime - Formule « à la carte » par défaut
 * Licensed under GPL-3.0
 */

import type { CustomFormulaConfig } from '../../types';

/**
 * Formule par défaut : 1 tour de poules (top 80%) → DE → Classification. Identifiants de phase
 * fixes : le domaine ne lit pas l’heure (docs/adr/0002)
 */
export function createDefaultCustomFormula(): CustomFormulaConfig {
  return {
    version: 1,
    formulaName: 'Formule personnalisée',
    phases: [
      {
        id: 'bpm-phase-1',
        type: 'pool_round',
        label: 'Tour de poules',
        config: {
          roundIndex: 0,
          minPoolSize: 5,
          maxPoolSize: 8,
          balanced: true,
          seeding: 'serpentine',
          separation: { byClub: true, byRegion: false, byNation: false },
          maxScore: 5,
          timerSeconds: 180,
          scoring: { type: 'standard', maxScore: 5 },
          rankingCriteria: [
            { id: 'vm_ratio', direction: 'desc', enabled: true },
            { id: 'index', direction: 'desc', enabled: true },
            { id: 'direct_bout', direction: 'desc', enabled: true },
            { id: 'initial_ranking', direction: 'asc', enabled: true },
          ],
          advancementRule: { mode: 'percentage', percentage: 80 },
        },
      },
      {
        id: 'bpm-phase-2',
        type: 'direct_elimination',
        label: 'Élimination directe',
        config: {
          maxScore: 15,
          timerSeconds: 180,
          thirdPlaceMatch: true,
          placesToFence: [1, 3],
          scoring: { type: 'standard', maxScore: 15 },
        },
      },
      {
        id: 'bpm-phase-3',
        type: 'classification',
        label: 'Classement final',
        config: {
          maxScore: 15,
          timerSeconds: 180,
          thirdPlaceMatch: false,
          placesToFence: [],
          scoring: { type: 'standard', maxScore: 15 },
        },
      },
    ],
  };
}
