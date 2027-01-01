/**
 * BPM - Escrime - Étape d'une barre d'onglets (phases sportives et onglets artistiques,
 * docs/adr/0127 § 1)
 * Licensed under GPL-3.0
 */
import React, { useId } from 'react';
import { Check, Lock } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Icon } from '../common/Icon';
import { useTooltip } from '../useTooltip';
import type { PhaseStepState } from './phaseStepper';

export interface PhaseItem {
  id: string;
  label: string;
  icon: LucideIcon;
  disabled: boolean;
  title?: string;
  isSupplementary?: boolean;
}

export type Translate = (key: string, params?: { [key: string]: string | number }) => string;

/**
 * Étape de la barre des phases. Bloquée, elle reste atteignable au clavier et dit pourquoi :
 * le motif est sa description (lecteur d'écran) et s'affiche en infobulle au survol comme au
 * focus (#2638).
 */
export const PhaseStep: React.FC<{
  phase: PhaseItem;
  state: PhaseStepState;
  active: boolean;
  highlighted: boolean;
  shortcut?: string;
  onSelect: () => void;
  t: Translate;
}> = ({ phase, state, active, highlighted, shortcut, onSelect, t }) => {
  const reasonId = useId();
  const reason = phase.disabled ? (phase.title ?? t('phases.unavailable')) : undefined;
  const tip = useTooltip<HTMLDivElement>(reason, 'bottom');
  return (
    <>
      <div
        ref={tip.triggerRef}
        data-state={state}
        className={`phase-step ${active ? 'phase-step-active' : ''} ${phase.disabled ? 'phase-step-disabled' : ''}${state === 'done' ? ' phase-step-completed' : ''}${highlighted ? ' tour-highlight' : ''}`}
        role="button"
        tabIndex={0}
        aria-current={active ? 'step' : undefined}
        aria-keyshortcuts={shortcut}
        aria-disabled={phase.disabled || undefined}
        aria-describedby={reason ? reasonId : undefined}
        onClick={() => !phase.disabled && onSelect()}
        onKeyDown={e => {
          tip.triggerProps.onKeyDown(e);
          if (!phase.disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSelect();
          }
        }}
        onMouseEnter={tip.triggerProps.onMouseEnter}
        onMouseLeave={tip.triggerProps.onMouseLeave}
        onFocus={tip.triggerProps.onFocus}
        onBlur={tip.triggerProps.onBlur}
        title={reason ? undefined : (phase.title ?? phase.label)}
      >
        <span className="phase-step-number" aria-hidden="true">
          {state === 'done' ? (
            <Check size={12} />
          ) : state === 'blocked' ? (
            <Lock size={12} />
          ) : (
            <Icon icon={phase.icon} />
          )}
        </span>
        <span className="phase-step-label">{phase.label}</span>
        <span className="sr-only">{t(`phases.state_${state}`)}</span>
      </div>
      {/* Masqué, hors de l'étape : son texte reste son nom, le motif est lu comme description */}
      {reason && (
        <span id={reasonId} hidden>
          {reason}
        </span>
      )}
      {tip.portal}
    </>
  );
};
