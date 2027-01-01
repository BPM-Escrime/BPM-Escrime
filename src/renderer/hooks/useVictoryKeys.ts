/**
 * BPM - Escrime - « V » et « W4 » tapés dans les champs des fenêtres de score (#3098)
 * Licensed under GPL-3.0
 */
import { useRef } from 'react';
import type React from 'react';
import { winMarkError, type WinMark } from '../../shared/utils/inlineScoreInput';

type Side = 'A' | 'B';

export interface VictoryKeyTarget {
  side: Side;
  setScore: (value: string) => void;
  /** Désigne le vainqueur d'une égalité (null : retire) ; absent : pas de départage par V */
  setVictory?: (side: Side | null) => void;
}

/**
 * `matchKey` : match en cours de saisie (la marque ne passe pas au suivant).
 * `onKeyDown` renvoie true quand la touche est consommée.
 */
export function useVictoryKeys(matchKey: string | number | null) {
  /** Chiffres tapés après « W » ; null hors saisie « W » */
  const pending = useRef<{ side: Side; digits: string } | null>(null);
  const mark = useRef<(WinMark & { matchKey: string | number | null }) | null>(null);

  const currentMark = () => (mark.current?.matchKey === matchKey ? mark.current : null);

  const onKeyDown = (e: React.KeyboardEvent, target: VictoryKeyTarget): boolean => {
    const { side, setScore, setVictory } = target;
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Shift') return false;
    if (e.key === 'w' || e.key === 'W') {
      e.preventDefault();
      pending.current = { side, digits: '' };
      setScore('');
      return true;
    }
    const isDigit = /^\d$/.test(e.key);
    if (isDigit && pending.current?.side === side) {
      e.preventDefault();
      const digits = (pending.current.digits + e.key).slice(-2);
      pending.current.digits = digits;
      mark.current = { side, value: parseInt(digits, 10), matchKey };
      setScore(digits);
      setVictory?.(side);
      return true;
    }
    pending.current = null;
    // Score retapé ou effacé : le « W » ne vaut plus
    const retyped = isDigit || e.key === 'Backspace' || e.key === 'Delete';
    if (retyped && currentMark()?.side === side) {
      mark.current = null;
      setVictory?.(null);
    }
    return false;
  };

  /** Clé du message de refus, ou null */
  const check = (scoreA: number, scoreB: number, isLaserSabre: boolean) =>
    winMarkError(scoreA, scoreB, currentMark(), isLaserSabre);

  return { onKeyDown, check };
}
