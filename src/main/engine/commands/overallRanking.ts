/**
 * BPM - Escrime - Classement général des poules d'une épreuve, pour les commandes du moteur
 * (#1051, #2735) : classement de clôture de chaque tour (tour seul ou cumul, formule
 * enregistrée), éliminés des tours précédents derrière. Règle : overallPoolRanking (domaine).
 * Licensed under GPL-3.0
 */
import { overallPoolRanking } from '../../../shared/domain/pools/roundSeeding';
import { Weapon, type Competition, type Pool, type PoolRanking } from '../../../shared/types';

export const overallRankingOf = (
  comp: Competition,
  current: Pool[],
  history: Pool[][]
): PoolRanking[] =>
  overallPoolRanking({
    formula: comp.settings?.formula,
    current,
    history,
    isLaserSabre: comp.weapon === Weapon.LASER,
  });
