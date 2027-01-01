/**
 * BPM - Escrime - Une épreuve est artistique quand son journal porte un profil de notation
 * (docs/adr/0088) : ni l'arme ni un champ de l'épreuve ne le disent.
 * Licensed under GPL-3.0
 */
import { ARTISTIC_EVENT } from './performanceStatus';

export const isArtisticJournal = (events: ReadonlyArray<{ readonly type: string }>): boolean =>
  events.some(e => e.type === ARTISTIC_EVENT.profileSet);
