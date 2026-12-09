/**
 * BPM - Escrime - Ouverture de la saisie du prochain match d'une poule à la demande du champ
 * « Poule (P3…) » (usePoolCodeSearch). `onDone` : saisie refermée (enchaînement compris) ou
 * impossible (poule verrouillée, aucun match en attente).
 * Licensed under GPL-3.0
 */
import { useEffect, useRef } from 'react';
import type { PoolOpenNext } from '../../components/pool/poolViewTypes';

interface Options {
  openNext?: PoolOpenNext;
  editingMatch: number | null;
  isLocked: boolean;
  firstPendingIndex: number | undefined;
  openScoreModal: (matchIndex: number) => void;
  focusFirstScore: () => void;
}

export function usePoolOpenNext({
  openNext,
  editingMatch,
  isLocked,
  firstPendingIndex,
  openScoreModal,
  focusFirstScore,
}: Options) {
  const handledToken = useRef(0);
  const opened = useRef(false);
  const prevEditing = useRef<number | null>(editingMatch);

  useEffect(() => {
    // Demande traitée une seule fois, à son jeton
    if (!openNext || openNext.token === handledToken.current) return;
    handledToken.current = openNext.token;
    if (isLocked || firstPendingIndex === undefined) {
      openNext.onDone();
      return;
    }
    opened.current = true;
    openScoreModal(firstPendingIndex);
    focusFirstScore();
  }, [openNext, isLocked, firstPendingIndex, openScoreModal, focusFirstScore]);

  useEffect(() => {
    const prev = prevEditing.current;
    prevEditing.current = editingMatch;
    if (!opened.current || prev === null || editingMatch !== null) return;
    opened.current = false;
    openNext?.onDone();
  }, [editingMatch, openNext]);
}
