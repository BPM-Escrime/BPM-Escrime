/**
 * BPM - Escrime - Tooltip Component
 * UX Improvement: Contextual help without clutter
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTooltip, placeTooltip, type Side } from './useTooltip';
import { ReasonButton, type DisabledReasonProps } from './common/ReasonButton';

export { placeTooltip };

interface TooltipProps {
  content: string;
  children: React.ReactNode;
  position?: Side;
  delay?: number;
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  position = 'top',
  delay = 300,
}) => {
  const tip = useTooltip<HTMLDivElement>(content, position, delay);
  return (
    <>
      <div
        ref={tip.triggerRef}
        {...tip.triggerProps}
        aria-describedby={tip.isVisible ? tip.tooltipId : undefined}
        className="tooltip-1"
      >
        {children}
      </div>
      {tip.portal}
    </>
  );
};

/**
 * Bouton icône : infobulle accessible (survol + focus clavier) et aria-label par défaut.
 * `disabledReason` : bouton inactif mais atteignable au clavier, la raison remplace l'infobulle
 * et décrit le bouton (ReasonButton, #2638).
 */
export const TipButton: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & DisabledReasonProps & { tip: string }
> = ({ tip, disabledReason, ...rest }) => (
  // Une seule bulle : inactif, celle de la raison (portée par le bouton) prend la place du nom
  <Tooltip content={disabledReason ? '' : tip}>
    <ReasonButton aria-label={tip} disabledReason={disabledReason} {...rest} />
  </Tooltip>
);

export default React.memo(Tooltip);
