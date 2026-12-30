/**
 * BPM - Escrime - Ambiance d'un plateau (docs/adr/0123 § « Apparence ») : fond choisi, et traits
 * lisibles dessus quel que soit le thème de l'interface.
 * Licensed under GPL-3.0
 */
import type React from 'react';
import type { ChoreographyStage } from '../../../shared/domain/choreography';

function ink(surface: string): string {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(surface.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 128 ? '#e2e8f0' : '#1f2937';
}

export function surfaceStyle({ backdrop, floor }: ChoreographyStage): React.CSSProperties {
  const surface = floor ?? backdrop;
  return { ...(backdrop && { background: backdrop }), ...(surface && { color: ink(surface) }) };
}
