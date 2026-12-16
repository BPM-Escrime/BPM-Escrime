/**
 * BPM - Escrime - Mode Club (#1872) : choix de l'arme (club, séance, maître d'armes).
 * L'arme de la séance fixe les règles de la saisie distante (score, durée, cartons) ;
 * l'escrime artistique (« A ») n'a pas de saisie distante.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Weapon } from '../../../shared/types';
import { weaponLabel } from '../../../shared/utils/categoryLabel';
import { ARTISTIC_CODE, type ClubWeaponCode } from '../../../shared/utils/clubWeapon';
import type { ClubSession } from '../../../shared/types/club';
import { useTranslation } from '../../hooks/useTranslation';
import { ToggleChip, ToggleChipGroup } from '../common/ToggleChip';

/** Armes de compétition (saisie distante possible) */
export const CLUB_WEAPONS: Weapon[] = [Weapon.FOIL, Weapon.EPEE, Weapon.SABRE, Weapon.LASER];

/** Choix proposés pour une séance, un club ou un maître d'armes : compétition + escrime artistique */
export const CLUB_WEAPON_CHOICES: ClubWeaponCode[] = [...CLUB_WEAPONS, ARTISTIC_CODE];

/** Armes enseignées par un maître d'armes */
export const COACH_WEAPONS = CLUB_WEAPON_CHOICES;

/** Libellé d'une arme de club (« A » = escrime artistique) */
export const clubWeaponLabel = (w: ClubWeaponCode, t: (key: string) => string): string =>
  w === ARTISTIC_CODE ? t('clubExercises.weapon_artistic') : weaponLabel(w, t);

/** Armes d'une séance, séparées par « + » (liste, sinon arme seule d'une séance ancienne) */
export const sessionWeaponsLabel = (
  s: Pick<ClubSession, 'weapon' | 'weapons'>,
  t: (key: string) => string
): string => {
  const list = s.weapons?.length ? s.weapons : s.weapon ? [s.weapon] : [];
  return list.map(w => clubWeaponLabel(w, t)).join(' + ');
};

/** Armes d'une séance (ADR-0086) : cartes activables, plusieurs armes possibles */
export const ClubWeaponChips: React.FC<{
  value: readonly ClubWeaponCode[];
  onChange: (next: ClubWeaponCode[]) => void;
}> = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <ToggleChipGroup legend={t('clubWeapon.session_weapons')} className="club-weapon-checks">
      {CLUB_WEAPON_CHOICES.map(w => (
        <ToggleChip
          key={w}
          pressed={value.includes(w)}
          onToggle={on =>
            onChange(CLUB_WEAPON_CHOICES.filter(x => (x === w ? on : value.includes(x))))
          }
        >
          {clubWeaponLabel(w, t)}
        </ToggleChip>
      ))}
    </ToggleChipGroup>
  );
};

interface ClubWeaponSelectProps {
  value: ClubWeaponCode | undefined;
  onChange: (w: ClubWeaponCode) => void;
  label?: string;
  className?: string;
}

export const ClubWeaponSelect: React.FC<ClubWeaponSelectProps> = ({
  value,
  onChange,
  label,
  className,
}) => {
  const { t } = useTranslation();
  const labelOf = (w: ClubWeaponCode): string => clubWeaponLabel(w, t);
  return (
    <label className={`form-label ${className ?? ''}`.trim()}>
      {label ?? t('clubWeapon.label')}
      <select
        className="form-input"
        value={value ?? ''}
        onChange={e => onChange(e.target.value as ClubWeaponCode)}
      >
        {!value && <option value="">{t('clubWeapon.choose')}</option>}
        {CLUB_WEAPON_CHOICES.map(w => (
          <option key={w} value={w}>
            {labelOf(w)}
          </option>
        ))}
      </select>
    </label>
  );
};
