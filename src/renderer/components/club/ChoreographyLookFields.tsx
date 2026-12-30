/**
 * BPM - Escrime - Armes et couleurs d'un combattant d'une chorégraphie (docs/adr/0123
 * § « Apparence ») : saisie seulement, le rendu est dans la scène.
 * Licensed under GPL-3.0
 */
import React from 'react';
import {
  LOOK_COLORS,
  suitColor,
  WEAPON_KINDS,
  type Choreography,
  type ChoreographyFighter,
  type FighterLook,
} from '../../../shared/domain/choreography';
import { ColorField } from './ChoreographyColorField';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  doc: Choreography;
  fighter: ChoreographyFighter;
  name: string;
  onChange: (patch: Partial<ChoreographyFighter>) => void;
}

const LABELS = {
  suit: 'choreo.look_suit',
  mask: 'choreo.look_mask',
  bladeRight: 'choreo.look_blade_right',
  bladeLeft: 'choreo.look_blade_left',
} as const;

export const ChoreographyLookFields: React.FC<Props> = ({ doc, fighter, name, onChange }) => {
  const { t } = useTranslation();
  // Sans choix : l'arme de la discipline, comme la scène
  const weapons = fighter.weapons ?? {
    right: doc.discipline === 'artistic' ? ('sword' as const) : ('saber' as const),
    left: 'none' as const,
  };
  const look: FighterLook = fighter.look ?? {};
  const set = (patch: FighterLook) => {
    const next = Object.fromEntries(
      Object.entries({ ...look, ...patch }).filter(([, v]) => v !== undefined && v !== false)
    );
    onChange({ look: Object.keys(next).length ? next : undefined });
  };
  const suit = suitColor(doc.fighters, fighter.id)!.toLowerCase();
  const defaults = { suit, mask: suit, bladeRight: '#94a3b8', bladeLeft: '#94a3b8' };

  return (
    <div className="choreo-grid">
      {(['right', 'left'] as const).map(hand => (
        <label key={hand} className="choreo-field">
          <span>{t(`choreo.weapon_${hand}`)}</span>
          <select
            className="form-input"
            aria-label={`${name} · ${t(`choreo.weapon_${hand}`)}`}
            value={weapons[hand]}
            onChange={e => {
              const kind = WEAPON_KINDS.find(k => k === e.target.value) ?? 'none';
              onChange({ weapons: { ...weapons, [hand]: kind } });
            }}
          >
            {WEAPON_KINDS.map(kind => (
              <option key={kind} value={kind}>
                {t(`choreo.weapon_${kind}`)}
              </option>
            ))}
          </select>
        </label>
      ))}
      {LOOK_COLORS.map(key => (
        <ColorField
          key={key}
          label={t(LABELS[key])}
          context={name}
          value={look[key]}
          fallback={defaults[key]}
          onChange={color => set({ [key]: color })}
        />
      ))}
      <label className="choreo-field">
        <span>{t('choreo.look_glow')}</span>
        <input
          type="checkbox"
          aria-label={`${name} · ${t('choreo.look_glow')}`}
          checked={!!look.glow}
          onChange={e => set({ glow: e.target.checked })}
        />
      </label>
    </div>
  );
};
