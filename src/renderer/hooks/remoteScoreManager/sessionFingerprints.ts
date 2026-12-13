/**
 * BPM - Escrime - Empreintes des poules envoyées au serveur distant : une empreinte qui change
 * déclenche le renvoi (répartition des poules, matchs).
 * Licensed under GPL-3.0
 */
import type { Match, Pool } from '../../../shared/types';

/** Pistes des poules ; poule dédoublée : toutes ses pistes (docs/adr/0074 §8) */
export const poolsLayoutKey = (pools: ReadonlyArray<Pick<Pool, 'id' | 'strip' | 'strips'>>) =>
  pools
    .map(
      p => `${p.id}@${p.strip ?? ''}${(p.strips?.length ?? 0) > 1 ? `+${p.strips!.join(',')}` : ''}`
    )
    .join('|');

/**
 * Matchs des poules : statut, score, arbitre, piste et numéro. Le serveur déduit les pistes d'une
 * poule dédoublée de celles de ses matchs : une piste changée se renvoie (docs/adr/0074 §8).
 */
export const poolMatchesKey = (pools: ReadonlyArray<Pick<Pool, 'id' | 'matches'>>) =>
  pools
    .map(
      p =>
        `${p.id}:${(p.matches ?? [])
          .map(
            (m: Match & { refereeId?: string }) =>
              `${m.id}=${m.status}|${m.scoreA ?? ''}-${m.scoreB ?? ''}|${m.refereeId ?? ''}|${m.strip ?? ''}#${m.number ?? ''}`
          )
          .join(',')}`
    )
    .join('|');
