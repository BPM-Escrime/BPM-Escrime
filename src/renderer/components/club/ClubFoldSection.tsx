/**
 * BPM - Escrime - Mode Club (#1872) : section de carte pliable / dépliable.
 * L'état plié est retenu sur le poste (localStorage, par section).
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

const STORAGE_PREFIX = 'bp_club_fold_';

const readFolded = (id: string): boolean => {
  try {
    return localStorage.getItem(STORAGE_PREFIX + id) === '1';
  } catch {
    return false;
  }
};

const writeFolded = (id: string, folded: boolean): void => {
  try {
    if (folded) localStorage.setItem(STORAGE_PREFIX + id, '1');
    else localStorage.removeItem(STORAGE_PREFIX + id);
  } catch {
    // Stockage indisponible : l'état reste en mémoire
  }
};

interface ClubFoldSectionProps {
  /** Identifiant de la section : ids HTML (`<id>-title`, `<id>-body`) et clé de l'état plié */
  id: string;
  /** Couleur d'accent (`club-card--<tone>`) */
  tone: string;
  title: React.ReactNode;
  /** Boutons de l'en-tête, visibles même pliée */
  actions?: React.ReactNode;
  /** Classes en plus sur la ligne d'en-tête */
  headerClassName?: string;
  children: React.ReactNode;
}

export function ClubFoldSection({
  id,
  tone,
  title,
  actions,
  headerClassName,
  children,
}: ClubFoldSectionProps) {
  const [folded, setFolded] = useState(() => readFolded(id));
  const toggle = () => {
    setFolded(f => {
      writeFolded(id, !f);
      return !f;
    });
  };
  const Chevron = folded ? ChevronRight : ChevronDown;
  return (
    <section
      className={`club-card club-card--${tone}${folded ? ' club-card--folded' : ''}`}
      aria-labelledby={`${id}-title`}
    >
      <div className={`club-row club-row--between${headerClassName ? ` ${headerClassName}` : ''}`}>
        <h2 id={`${id}-title`} className="club-card-title">
          <button
            type="button"
            className="club-fold-toggle"
            aria-expanded={!folded}
            aria-controls={`${id}-body`}
            onClick={toggle}
          >
            <Chevron size={18} aria-hidden="true" />
            {title}
          </button>
        </h2>
        {actions}
      </div>
      <div id={`${id}-body`} className="club-fold-body" hidden={folded}>
        {children}
      </div>
    </section>
  );
}
