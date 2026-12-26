/**
 * BPM - Escrime - Geste d'un terme du vocabulaire (docs/adr/0123) : reprendre un geste existant, le
 * régler, le voir.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import {
  defaultTuning,
  defaultVocabulary,
  GESTURE_LIMITS,
  previewChoreography,
  type GestureKind,
  type GestureTuning,
} from '../../../shared/domain/choreography';
import { footworkGesture, techniqueGesture } from '../../../shared/domain/choreography/scene';
import { useTranslation } from '../../hooks/useTranslation';
import { ChoreographyKeyFields } from './ChoreographyKeyFields';
import { ChoreographyStageView } from './ChoreographyStageView';
import { ChoreographyStepFields } from './ChoreographyStepFields';

/** Libellés par défaut qui ont un geste */
const bases = (kind: GestureKind): string[] => {
  const gesture = kind === 'technique' ? techniqueGesture : footworkGesture;
  const all = (['laserChoreography', 'artistic'] as const).flatMap(d => defaultVocabulary(d)[kind]);
  return [...new Set(all)].filter(label => gesture(label));
};

const withBase = (value: GestureTuning | undefined, base: string): GestureTuning => {
  const { keys: _keys, steps: _steps, ...tuning } = value ?? defaultTuning(base);
  return { ...tuning, base };
};

export const ChoreographyGestureFields: React.FC<{
  kind: GestureKind;
  label: string;
  name: string;
  value?: GestureTuning;
  onChange: (gesture: GestureTuning | undefined) => void;
}> = ({ kind, label, name, value, onChange }) => {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const set = (patch: Partial<GestureTuning>) => value && onChange({ ...value, ...patch });
  const flag = (key: 'side' | 'sense') => (
    <label>
      <input
        type="checkbox"
        aria-label={`${name} · ${t(`choreo.gesture_${key}`)}`}
        checked={value?.[key] === -1}
        onChange={e => set({ [key]: e.target.checked ? -1 : 1 })}
      />
      {t(`choreo.gesture_${key}`)}
    </label>
  );

  return (
    <div className="choreo-gesture club-row">
      <select
        className="form-input"
        aria-label={`${name} · ${t('choreo.gesture')}`}
        value={value?.base ?? ''}
        onChange={e => onChange(e.target.value ? withBase(value, e.target.value) : undefined)}
      >
        <option value="">{t('choreo.gesture_none')}</option>
        {bases(kind).map(b => (
          <option key={b} value={b}>
            {b}
          </option>
        ))}
      </select>
      {value && (
        <>
          <label>
            {t('choreo.gesture_height')}
            <input
              type="number"
              className="form-input"
              aria-label={`${name} · ${t('choreo.gesture_height')}`}
              min={-GESTURE_LIMITS.heightCm}
              max={GESTURE_LIMITS.heightCm}
              value={value.height}
              onChange={e => {
                const n = Math.round(Number(e.target.value) || 0);
                const max = GESTURE_LIMITS.heightCm;
                set({ height: Math.max(-max, Math.min(max, n)) });
              }}
            />
          </label>
          <label>
            {t('choreo.gesture_amplitude')}
            <input
              type="range"
              aria-label={`${name} · ${t('choreo.gesture_amplitude')}`}
              min={GESTURE_LIMITS.minAmplitude * 100}
              max={GESTURE_LIMITS.maxAmplitude * 100}
              value={Math.round(value.amplitude * 100)}
              onChange={e => set({ amplitude: Number(e.target.value) / 100 })}
            />
          </label>
          {flag('side')}
          {flag('sense')}
          <label>
            <input type="checkbox" checked={preview} onChange={e => setPreview(e.target.checked)} />
            {t('choreo.gesture_preview')}
          </label>
          {/* Saisie à gauche, aperçu à côté : l'effet d'un réglage se voit sans défiler */}
          <div className="choreo-gesture-body">
            <div>
              {kind === 'technique' && (
                <ChoreographyKeyFields
                  name={name}
                  base={value.base}
                  keys={value.keys}
                  onChange={keys => {
                    const { keys: _old, ...rest } = value;
                    onChange(keys ? { ...rest, keys } : rest);
                  }}
                />
              )}
              {kind === 'footwork' && (
                <ChoreographyStepFields
                  name={name}
                  base={value.base}
                  steps={value.steps}
                  onChange={steps => {
                    const { steps: _old, ...rest } = value;
                    onChange(steps ? { ...rest, steps } : rest);
                  }}
                />
              )}
            </div>
            {preview && (
              <div className="choreo-gesture-preview">
                <ChoreographyStageView doc={previewChoreography(kind, label, value)} />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
