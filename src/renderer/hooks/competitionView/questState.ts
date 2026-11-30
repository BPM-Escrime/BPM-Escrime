/**
 * BPM - Escrime - Tour Quest de l'écran (ADR-0036, amendée le 2026-11-30, PR 2) : lancé par la
 * brique `quest` de la formule, sans regarder l'arme ; sans poules préliminaires, l'épreuve
 * commence par lui.
 * Licensed under GPL-3.0
 */
import type { Competition, QuestPhaseConfig } from '../../../shared/types';
import { questConfigOf } from '../../../shared/domain/formula/formulaV2';

export interface QuestState {
  questConfig: QuestPhaseConfig | undefined;
  questEnabled: boolean;
  questNoPool: boolean;
}

export function questStateOf(
  competition: Pick<Competition, 'weapon' | 'category' | 'settings'>
): QuestState {
  const questConfig = questConfigOf({
    weapon: competition.weapon,
    category: competition.category,
    settings: competition.settings,
  });
  const questEnabled = !!questConfig;
  return {
    questConfig,
    questEnabled,
    questNoPool: questEnabled && !questConfig?.hasPreliminaryPools,
  };
}
