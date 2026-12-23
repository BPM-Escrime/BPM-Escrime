/**
 * BPM - Escrime - Préparation des poules : préférences d’affichage (#2200)
 * Licensed under GPL-3.0
 */
import { useState } from 'react';
import { HINT_DISMISSED_KEY, NAMES_SWAPPED_KEY } from './poolPrepHelpers';

export function usePrepPreferences() {
  // Inversion nom / prénom : présentation uniquement, sans effet sur la répartition
  const [namesSwapped, setNamesSwapped] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NAMES_SWAPPED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleNamesSwapped = () => {
    setNamesSwapped(prev => {
      const next = !prev;
      try {
        localStorage.setItem(NAMES_SWAPPED_KEY, next ? '1' : '0');
      } catch {
        // stockage indisponible : inversion conservée pour la session seulement
      }
      return next;
    });
  };
  const [hintDismissed, setHintDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HINT_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const dismissHint = () => {
    setHintDismissed(true);
    try {
      localStorage.setItem(HINT_DISMISSED_KEY, '1');
    } catch {
      // stockage indisponible : masqué pour la session seulement
    }
  };

  return { namesSwapped, toggleNamesSwapped, hintDismissed, dismissHint };
}
