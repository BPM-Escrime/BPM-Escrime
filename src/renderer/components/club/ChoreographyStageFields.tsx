/**
 * BPM - Escrime - Plateau d'une chorégraphie (docs/adr/0123) : largeur, profondeur et côté du
 * public. L'alerte « touche cachée » et les vues en découlent, aucune règle ici.
 * Licensed under GPL-3.0
 */
import React from 'react';
import {
  AUDIENCE_SIDES,
  STAGE_LIMITS,
  type Choreography,
  type ChoreographyStage,
} from '../../../shared/domain/choreography';
import { DEFAULT_STAGE } from '../../../shared/domain/choreography/scene';
import { ColorField } from './ChoreographyColorField';
import { DecorFields } from './ChoreographyPlacement';
import { useTranslation } from '../../hooks/useTranslation';

/** En dessous d'un mètre, la saisie est en cours, pas un plateau */
const MIN_CM = 100;

interface Props {
  doc: Choreography;
  onChange: (doc: Choreography) => void;
}

export const ChoreographyStageFields: React.FC<Props> = ({ doc, onChange }) => {
  const { t } = useTranslation();
  const stage = doc.stage ?? DEFAULT_STAGE;
  const set = (patch: Partial<ChoreographyStage>) =>
    onChange({ ...doc, stage: { ...stage, ...patch } });

  const size = (key: 'widthCm' | 'depthCm', label: string) => (
    <label className="choreo-field">
      <span>{t(label)}</span>
      {/* Non contrôlé : la frappe n'est pas réécrite, seule une taille plausible est retenue */}
      <input
        type="number"
        className="form-input"
        min={MIN_CM}
        max={STAGE_LIMITS.sizeCm}
        step={50}
        defaultValue={stage[key]}
        onChange={e => {
          const cm = Math.round(Number(e.target.value));
          if (cm >= MIN_CM && cm <= STAGE_LIMITS.sizeCm) set({ [key]: cm });
        }}
        onBlur={e => (e.target.value = String(stage[key]))}
      />
    </label>
  );

  return (
    <>
      <div className="choreo-grid">
        {size('widthCm', 'choreo.stage_width')}
        {size('depthCm', 'choreo.stage_depth')}
        <label className="choreo-field">
          <span>{t('choreo.stage_audience')}</span>
          <select
            className="form-input"
            value={stage.audience}
            onChange={e =>
              set({ audience: AUDIENCE_SIDES.find(s => s === e.target.value) ?? 'front' })
            }
          >
            {AUDIENCE_SIDES.map(side => (
              <option key={side} value={side}>
                {t(`choreo.audience_${side}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="choreo-grid">
        <ColorField
          label={t('choreo.stage_backdrop')}
          value={stage.backdrop}
          fallback="#f1f5f9"
          onChange={backdrop => set({ backdrop })}
        />
        <ColorField
          label={t('choreo.stage_floor')}
          value={stage.floor}
          fallback="#e2e8f0"
          onChange={floor => set({ floor })}
        />
      </div>
      <DecorFields doc={doc} onChange={onChange} />
    </>
  );
};
