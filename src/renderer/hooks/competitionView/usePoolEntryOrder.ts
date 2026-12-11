/**
 * BPM - Escrime - Ordre d'entrée du premier tour de poules à l'écran (ADR-0048 amendée le
 * 2026-12-11) : un seul ordre, figé par le moteur, relu par l'écran. Tant qu'il n'est pas figé,
 * l'écran tire un ordre provisoire (même fonction du domaine que le gel, hasard injecté), le garde
 * pour le poste tant qu'il vaut pour les tireurs présents (`entryOrderIssue`), prépare les poules
 * dessus et l'envoie au lancement (generatePools, `entryOrder`), où le moteur le fige.
 * Licensed under GPL-3.0
 */
import { useCallback, useMemo, useRef } from 'react';
import type { Fencer } from '../../../shared/types';
import { entryOrderIssue, initialEntryOrder } from '../../../shared/domain/formula/directEntries';
import { readEntryOrderDraft, writeEntryOrderDraft } from '../posteUiState';

export interface PoolEntryOrder {
  /** Ordre d'entrée courant : figé (état de l'épreuve), sinon provisoire du poste */
  current: () => string[];
  /**
   * Ordre envoyé au lancement du tour `round` (generatePools, `entryOrder`) : premier tour
   * seulement, ordre non vide ; le moteur le fige s'il ne l'est pas, ou vérifie l'identité
   */
  forLaunch: (round: number) => string[] | undefined;
}

export function usePoolEntryOrder(
  competitionId: string,
  fencers: Fencer[],
  /** Ordre figé relu dans l'état de l'épreuve ; undefined : pas encore figé */
  entryOrder: string[] | undefined,
  random: () => number = Math.random
): PoolEntryOrder {
  const drawn = useRef<string[] | null>(null);
  const current = useCallback((): string[] => {
    if (entryOrder) return entryOrder;
    if (fencers.length === 0) return [];
    const valid = (o: string[] | null): o is string[] =>
      !!o && entryOrderIssue(o, fencers) === null;
    if (!valid(drawn.current)) {
      const stored = readEntryOrderDraft(competitionId);
      drawn.current = valid(stored) ? stored : initialEntryOrder(fencers, undefined, random);
      writeEntryOrderDraft(competitionId, drawn.current);
    }
    return drawn.current;
  }, [competitionId, fencers, entryOrder, random]);
  const forLaunch = useCallback(
    (round: number): string[] | undefined =>
      round > 1 ? undefined : [current()].find(o => o.length > 0),
    [current]
  );
  return useMemo(() => ({ current, forLaunch }), [current, forLaunch]);
}
