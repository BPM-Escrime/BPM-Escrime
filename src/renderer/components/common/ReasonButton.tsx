/**
 * BPM - Escrime - Bouton dont la désactivation est expliquée (RGAA, #2638)
 * `disabledReason` renseigné : le bouton est inactif mais reste atteignable au clavier
 * (`aria-disabled`, pas l'attribut `disabled` qui le sortirait de la tabulation) ; la raison est
 * sa description (`aria-describedby`, lue par un lecteur d'écran) et s'affiche en infobulle au
 * survol comme au focus. Le clic est absorbé, y compris l'envoi d'un formulaire.
 * Sans raison, c'est un `<button>` ordinaire : `disabled` garde son sens natif (action en cours).
 * Licensed under GPL-3.0
 */

import React, { ButtonHTMLAttributes, forwardRef, useId } from 'react';
import { useTooltip } from '../useTooltip';

export interface DisabledReasonProps {
  /** Raison de la désactivation, affichée et annoncée ; vide ou absente : bouton actif */
  disabledReason?: string | false | null;
}

export type ReasonButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & DisabledReasonProps;

function setRef<T>(ref: React.Ref<T> | undefined, value: T | null): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) (ref as React.MutableRefObject<T | null>).current = value;
}

export const ReasonButton = forwardRef<HTMLButtonElement, ReasonButtonProps>(function ReasonButton(
  { disabledReason, disabled, className, title, onClick, children, type = 'button', ...rest },
  ref
) {
  const reasonId = useId();
  const reason = disabledReason || undefined;
  const tip = useTooltip<HTMLButtonElement>(reason);
  const blocked = !!reason;
  const { onMouseEnter, onMouseLeave, onFocus, onBlur, onKeyDown, ...others } = rest;

  // Même arbre actif ou inactif : le bouton n'est pas remonté (focus conservé) quand l'état bascule
  return (
    <>
      <button
        {...others}
        ref={node => {
          tip.triggerRef.current = node;
          setRef(ref, node);
        }}
        type={type}
        className={
          [className, blocked && 'is-reason-disabled'].filter(Boolean).join(' ') || undefined
        }
        disabled={blocked ? undefined : disabled}
        title={blocked ? undefined : title}
        aria-disabled={blocked ? 'true' : others['aria-disabled']}
        aria-describedby={blocked ? reasonId : others['aria-describedby']}
        onClick={
          blocked
            ? e => {
                // Inactif : ni action, ni envoi du formulaire, ni clic remonté au parent
                e.preventDefault();
                e.stopPropagation();
              }
            : onClick
        }
        onMouseEnter={e => {
          tip.triggerProps.onMouseEnter();
          onMouseEnter?.(e);
        }}
        onMouseLeave={e => {
          tip.triggerProps.onMouseLeave();
          onMouseLeave?.(e);
        }}
        onFocus={e => {
          tip.triggerProps.onFocus();
          onFocus?.(e);
        }}
        onBlur={e => {
          tip.triggerProps.onBlur();
          onBlur?.(e);
        }}
        onKeyDown={e => {
          tip.triggerProps.onKeyDown(e);
          onKeyDown?.(e);
        }}
      >
        {children}
        {/* Masqué : hors du nom du bouton, mais lu comme description (aria-describedby) */}
        {blocked && (
          <span id={reasonId} hidden>
            {reason}
          </span>
        )}
      </button>
      {tip.portal}
    </>
  );
});

export default ReasonButton;
