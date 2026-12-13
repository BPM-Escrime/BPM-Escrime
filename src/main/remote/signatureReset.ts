/**
 * BPM - Escrime - Remise à zéro d'une feuille de poule signée (ADR-0072) : quand le poste efface
 * les signatures d'une poule (commande resetPoolSignatures), le serveur distant vide son cache de
 * signatures pour cette poule, pour que les tablettes redeviennent signables.
 * Licensed under GPL-3.0
 */
import { onCompetitionEvent } from '../engine/api/events';

/** Abonne le cache de signatures du serveur distant à l'avis pool:signatures_reset (renvoie le désabonnement) */
export function onPoolSignaturesReset<V>(cache: Map<string, V>): () => void {
  return onCompetitionEvent(event => {
    if (event.type === 'pool:signatures_reset' && event.poolId) {
      cache.delete(event.poolId);
    }
  });
}
