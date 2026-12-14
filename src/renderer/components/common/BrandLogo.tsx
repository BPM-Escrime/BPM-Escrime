/**
 * BPM - Escrime - Logo : l'icône de l'application (resources/icons), sabre laser
 * et épée croisés sur l'écusson. Dessin simplifié à 32 px et moins, comme l'icône.
 * Licensed under GPL-3.0
 */

import React from 'react';
import iconUrl from '../../../../resources/icons/icon.svg';
import iconSmallUrl from '../../../../resources/icons/icon-small.svg';

/** Nom de marque : identique dans toutes les langues. */
const BRAND_NAME = 'BPM - Escrime';

/** Au-delà, le dessin complet (écusson) reste lisible ; même seuil que npm run icons. */
const SMALL_MAX = 32;

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 64, className }) => (
  <img
    className={className}
    src={size <= SMALL_MAX ? iconSmallUrl : iconUrl}
    width={size}
    height={size}
    alt={BRAND_NAME}
    data-testid="brand-logo"
    draggable={false}
  />
);
