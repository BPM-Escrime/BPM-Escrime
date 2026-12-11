/**
 * BPM - Escrime - Mode Club (#2681) : petit gâteau d'anniversaire signalant un anniversaire
 * dans la fenêtre de ± 3 jours (en-tête du club, annuaire des membres). Animation arc-en-ciel,
 * désactivée si la réduction des animations est demandée.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Cake } from 'lucide-react';

interface ClubBirthdayCakeProps {
  /** Texte du survol et de l'accessibilité (noms concernés) */
  title: string;
  className?: string;
}

export const ClubBirthdayCake: React.FC<ClubBirthdayCakeProps> = ({ title, className }) => (
  <span
    className={`club-birthday-cake${className ? ` ${className}` : ''}`}
    title={title}
    role="img"
    aria-label={title}
  >
    <Cake size={14} aria-hidden="true" />
  </span>
);
