/**
 * BPM - Escrime - Bouton standard (#1157, #1529)
 * Variantes et tailles des classes .btn-* (design.css) ; type="button" par défaut.
 * État `loading` : bouton désactivé, aria-busy, libellé conservé (pas de saut de mise en page).
 * Icône seule (sans enfants) : classe .btn-icon-only ; un aria-label est alors requis par le type,
 * et repris en infobulle (title) si aucune n'est donnée : le nom se voit au survol (RGAA 11.9, #2471).
 * `disabledReason` : bouton inactif qui dit pourquoi, au clavier comme au lecteur d'écran
 * (ReasonButton, #2638) ; `disabled` seul reste réservé à une action en cours.
 * Licensed under GPL-3.0
 */

import React, { ButtonHTMLAttributes, ReactNode, forwardRef } from 'react';
import { ReasonButton, type DisabledReasonProps } from './ReasonButton';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'success' | 'warning' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonBaseProps extends ButtonHTMLAttributes<HTMLButtonElement>, DisabledReasonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icône placée avant le libellé */
  icon?: ReactNode;
  /** Action en cours : bouton désactivé, spinner, libellé conservé */
  loading?: boolean;
}

/** Bouton avec libellé : aria-label optionnel */
interface ButtonWithLabelProps extends ButtonBaseProps {
  children: ReactNode;
}

/** Bouton icône seule : aria-label obligatoire (nom accessible) */
interface ButtonIconOnlyProps extends ButtonBaseProps {
  children?: undefined;
  'aria-label': string;
}

export type ButtonProps = ButtonWithLabelProps | ButtonIconOnlyProps;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size,
    icon,
    loading = false,
    className,
    type = 'button',
    children,
    disabled,
    disabledReason,
    title,
    ...rest
  },
  ref
) {
  const iconOnly = !children && !!icon;
  const classes = [
    'btn',
    `btn-${variant}`,
    size && `btn-${size}`,
    icon && children && 'btn-icon-label',
    iconOnly && 'btn-icon-only',
    loading && 'btn-loading',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <ReasonButton
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      title={title ?? (iconOnly ? rest['aria-label'] : undefined)}
      {...rest}
      // Action en cours : l'attente prime, pas de raison à lire
      disabledReason={loading ? undefined : disabledReason}
    >
      {loading && <span className="btn-spinner" aria-hidden="true" />}
      {!loading && icon}
      {children}
    </ReasonButton>
  );
});

export default Button;
