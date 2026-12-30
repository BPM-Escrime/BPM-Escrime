/**
 * BPM - Escrime - Libellé d'un élément annoncé : type et cellules (docs/adr/0124).
 * Licensed under GPL-3.0
 */
import type { DeclaredElement } from '../../../shared/domain/artistic/artistic.types';

export const elementLabel = (
  t: (key: string, params?: Record<string, string | number>) => string,
  el: Pick<DeclaredElement, 'type' | 'cells'>
): string =>
  [t(`artistic.element_${el.type}`), el.cells.map(n => t('artistic.cell', { n })).join(' + ')]
    .filter(Boolean)
    .join(' — ');
