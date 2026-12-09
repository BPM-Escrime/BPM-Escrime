/**
 * BPM - Escrime - Bandeau d'une fenêtre de compétition détachée (multi-écrans) : titre de
 * l'épreuve et « Rattacher », qui la rend à la fenêtre principale sous forme d'onglet.
 * Licensed under GPL-3.0
 */

import React, { useLayoutEffect, useRef } from 'react';
import { SquareArrowDownLeft } from 'lucide-react';
import type { Competition } from '../../../shared/types';
import { Button } from '../common/Button';
import { useTranslation } from '../../hooks/useTranslation';

interface DetachedBarProps {
  competition: Competition | null;
  onAttach: () => void;
}

export const DetachedBar: React.FC<DetachedBarProps> = ({ competition, onAttach }) => {
  const { t } = useTranslation();
  const bar = useRef<HTMLDivElement>(null);
  // Couleur de l'épreuve par variable CSS (pas de style en ligne)
  useLayoutEffect(() => {
    if (competition?.color) bar.current?.style.setProperty('--detached-color', competition.color);
  }, [competition?.color]);

  return (
    <div className="detached-bar" ref={bar}>
      <span className="detached-bar__dot" aria-hidden="true" />
      <span className="detached-bar__title">{competition?.title ?? ''}</span>
      <Button
        variant="secondary"
        size="sm"
        icon={<SquareArrowDownLeft size={14} aria-hidden="true" />}
        onClick={onAttach}
      >
        {t('app.attach_window')}
      </Button>
    </div>
  );
};

export default DetachedBar;
