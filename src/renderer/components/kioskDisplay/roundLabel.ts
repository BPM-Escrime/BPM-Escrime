/**
 * BPM - Escrime - Libellé des tours du tableau (kiosque)
 * Licensed under GPL-3.0
 */

// Rounds sans contexte de rendu : t() est reçu en paramètre (cf. useColumnVisibility.ts / XiaomiRemotePanel.tsx)
export type TFunction = (key: string, params?: { [key: string]: string | number }) => string;

const ROUND_LABEL_KEYS: Record<number, string> = {
  2: 'tableau.round_final',
  3: 'tableau.round_third_place',
  4: 'tableau.round_semifinals',
  8: 'tableau.round_quarterfinals',
  16: 'tableau.round_of_16',
  32: 'tableau.round_of_32',
  64: 'tableau.round_of_64',
};

export const getRoundLabel = (round: number, t: TFunction): string => {
  const key = ROUND_LABEL_KEYS[round];
  return key ? t(key) : t('tableau.round_of_n', { round });
};
