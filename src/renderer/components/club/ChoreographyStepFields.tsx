/**
 * BPM - Escrime - Temps d'un déplacement placés à la main (docs/adr/0123) : bassin, orientation et
 * pieds en repères nommés, depuis le départ.
 * Licensed under GPL-3.0
 */
import React from 'react';
import {
  MAX_GESTURE_KEYS,
  STEP_ADVANCES,
  STEP_LEVELS,
  STEP_SIDES,
  STEP_STANCES,
  STEP_TURNS,
  type FootworkStep,
} from '../../../shared/domain/choreography';
import { footworkGesture, stepsOf } from '../../../shared/domain/choreography/scene';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Choice } from './ChoreographyKeyFields';

/** Champ, groupe de libellés et valeurs ; l'écart latéral reprend les libellés de rotation */
const FIELDS = [
  ['advance', 'advance', STEP_ADVANCES],
  ['side', 'twist', STEP_SIDES],
  ['turn', 'turn', STEP_TURNS],
  ['level', 'level', STEP_LEVELS],
  ['stance', 'stance', STEP_STANCES],
] as const;

export const ChoreographyStepFields: React.FC<{
  name: string;
  base: string;
  steps?: FootworkStep[];
  onChange: (steps: FootworkStep[] | undefined) => void;
}> = ({ name, base, steps, onChange }) => {
  const { t } = useTranslation();
  const gesture = footworkGesture(base);
  if (!steps)
    return (
      <Button
        variant="secondary"
        disabled={!gesture}
        onClick={() => gesture && onChange(stepsOf(gesture))}
      >
        {t('choreo.gesture_keys')}
      </Button>
    );

  const set = (i: number, patch: Partial<FootworkStep>) =>
    onChange(steps.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const last = steps[steps.length - 1];
  // Après le dernier temps ; s'il finit le geste, juste avant lui
  const atEnd = last.at >= 100;
  const before = atEnd ? steps[steps.length - 2] : last;
  const free = atEnd ? Math.floor(((before?.at ?? 0) + 100) / 2) : Math.ceil((last.at + 100) / 2);
  const canAdd = steps.length < MAX_GESTURE_KEYS && free > (atEnd ? (before?.at ?? 0) : last.at);
  const add = () => {
    const added = { ...(before ?? last), at: free };
    onChange(atEnd ? [...steps.slice(0, -1), added, last] : [...steps, added]);
  };

  return (
    <div className="choreo-keys">
      {steps.map((s, i) => {
        const id = `${name} · ${i + 1}`;
        const min = (steps[i - 1]?.at ?? 0) + 1;
        const max = (steps[i + 1]?.at ?? 101) - 1;
        return (
          <fieldset key={i} className="club-row">
            <legend>{i + 1}</legend>
            <label>
              {t('choreo.gesture_key_at')}
              <input
                type="number"
                className="form-input"
                aria-label={`${id} · ${t('choreo.gesture_key_at')}`}
                min={min}
                max={max}
                key={s.at}
                defaultValue={s.at}
                onBlur={e => {
                  const typed = Math.round(Number(e.target.value)) || s.at;
                  const at = Math.max(min, Math.min(max, typed));
                  e.target.value = String(at);
                  if (at !== s.at) set(i, { at });
                }}
              />
            </label>
            {FIELDS.map(([field, group, values]) => (
              <label key={field}>
                {t(`choreo.gesture_step_${field}`)}
                <Choice
                  label={`${id} · ${t(`choreo.gesture_step_${field}`)}`}
                  group={group}
                  values={values}
                  value={s[field]}
                  onChange={v => set(i, { [field]: v })}
                />
              </label>
            ))}
            <Button
              variant="secondary"
              aria-label={`${id} · ${t('choreo.gesture_key_remove')}`}
              disabled={steps.length === 1}
              onClick={() => onChange(steps.filter((_, j) => j !== i))}
            >
              {t('choreo.gesture_key_remove')}
            </Button>
          </fieldset>
        );
      })}
      <Button variant="secondary" disabled={!canAdd} onClick={add}>
        {t('choreo.gesture_key_add')}
      </Button>
      <Button variant="secondary" onClick={() => onChange(undefined)}>
        {t('choreo.gesture_keys_reset')}
      </Button>
    </div>
  );
};
