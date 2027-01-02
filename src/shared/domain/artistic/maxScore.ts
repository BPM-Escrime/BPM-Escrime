/**
 * BPM - Escrime - Note maximale d'un règlement (docs/adr/0128 § 11). Pur : déduite du barème, sur
 * l'échelle de la note finale.
 * Licensed under GPL-3.0
 */

import type { ArtisticConfig, ArtisticProfile } from './artistic.types';
import { getArtisticProfile } from './profiles';
import { rulesOf } from './rules/rulesScoring';

/** Un profil publié ne porte pas son maximum : il suit de sa formule (docs/adr/0087, 0124). */
function publishedMaxOf(p: ArtisticProfile): number | null {
  switch (p.scoreFormulaId) {
    case 'laser_nfj_2n1_n2':
      return 2 * p.phraseMax + p.artisticCriterionMax;
    case 'laser_elements_art20':
      return p.technicalMax === undefined
        ? null
        : p.technicalMax + p.artisticCriteria.length * p.artisticCriterionMax;
    case 'classical_two_programs':
      // Moyenne du Programme Technique et du Programme Libre, lui-même moyenne de deux notes
      return (p.phraseMax + (p.phraseMax + p.artisticCriterionMax) / 2) / 2;
    default:
      return null;
  }
}

/** null : aucun règlement, ou règlement qui n'en fixe pas. */
export function maxScoreOf(config: ArtisticConfig | null): number | null {
  if (!config) return null;
  const combination = rulesOf(config)?.combination;
  if (combination) return combination.combinedScaleMax / (combination.finalDivisor ?? 1);
  const profile = config.rules ? undefined : getArtisticProfile(config.profileId);
  return profile ? publishedMaxOf(profile) : null;
}
