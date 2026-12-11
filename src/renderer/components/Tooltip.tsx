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

// Icon Button with Tooltip
interface IconButtonProps {
  icon: string;
  tooltip: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}

export const IconButtonWithTooltip: React.FC<IconButtonProps> = ({
  icon,
  tooltip,
  onClick,
  variant = 'secondary',
  disabled = false,
}) => {
  const getColors = () => {
    switch (variant) {
      case 'primary':
        return { bg: '#3b82f6', hover: '#2563eb', text: 'white' };
      case 'danger':
        return { bg: '#ef4444', hover: '#dc2626', text: 'white' };
      default:
        return { bg: '#f3f4f6', hover: '#e5e7eb', text: '#374151' };
    }
  };

  const colors = getColors();

  return (
    <Tooltip content={tooltip}>
      <button
        onClick={onClick}
        disabled={disabled}
        style={{
          width: '36px',
          height: '36px',
          borderRadius: '8px',
          border: 'none',
          backgroundColor: colors.bg,
          color: colors.text,
          fontSize: '1.125rem',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
          transition: 'all 0.2s',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        onMouseEnter={e => !disabled && (e.currentTarget.style.backgroundColor = colors.hover)}
        onMouseLeave={e => (e.currentTarget.style.backgroundColor = colors.bg)}
      >
        {icon}
      </button>
    </Tooltip>
  );
};

// Help Tooltip - For form inputs
interface HelpTooltipProps {
  text: string;
}

export const HelpTooltip: React.FC<HelpTooltipProps> = ({ text }) => {
  return (
    <Tooltip content={text} position="right">
      <span className="tooltip-2">?</span>
    </Tooltip>
  );
};

export default React.memo(Tooltip);
