/**
 * BPM - Escrime - Sélection ordonnée des arbitres d'une poule, par piste (docs/adr/0084 §1)
 * État de la modale de désignation (poule lancée et poule en préparation) : règles pures dans
 * shared/domain/referees/refereeSelection.
 * Licensed under GPL-3.0
 */
import { useCallback, useState } from 'react';
import {
  emptySelection,
  toggleInSelection,
  type RefereeSelection,
} from '../../../shared/domain/referees/refereeSelection';

export function useRefereeSelection(initial?: () => RefereeSelection) {
  const [selection, setSelection] = useState<RefereeSelection>(
    initial ?? (() => emptySelection(1))
  );
  const [activeStrip, setActiveStrip] = useState(0);
  const toggle = useCallback(
    (refereeId: string) => setSelection(prev => toggleInSelection(prev, activeStrip, refereeId)),
    [activeStrip]
  );
  const reset = useCallback((next: RefereeSelection) => {
    setSelection(next);
    setActiveStrip(0);
  }, []);
  return { selection, activeStrip, setActiveStrip, toggle, reset };
}
