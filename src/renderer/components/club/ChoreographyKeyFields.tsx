/**
 * BPM - Escrime - Temps d'un geste placés à la main (docs/adr/0123) : main et pointe sur des repères
 * nommés, buste.
 * Licensed under GPL-3.0
 */
import React from 'react';
import {
  MARK_HEIGHTS,
  MARK_REACHES,
  MARK_SIDES,
  MAX_GESTURE_KEYS,
  TORSO_CROUCHES,
  TORSO_LEANS,
  TORSO_TWISTS,
  type GestureKey,
  type NamedMark,
} from '../../../shared/domain/choreography';
import { keysOf, techniqueGesture } from '../../../shared/domain/choreography/scene';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';

const START: NamedMark = { height: 'chest', side: 'center', reach: 'front' };

export const Choice: React.FC<{
  label: string;
  group: string;
  values: readonly string[];
  value: string;
  onChange: (value: string) => void;
}> = ({ label, group, values, value, onChange }) => {
  const { t } = useTranslation();
  return (
    <select
      className="form-input"
      aria-label={label}
      title={label}
      value={value}
      onChange={e => onChange(e.target.value)}
    >
      {values.map(v => (
        <option key={v} value={v}>
          {t(`choreo.gesture_${group}_${v}`)}
        </option>
      ))}
    </select>
  );
};

export const ChoreographyKeyFields: React.FC<{
  name: string;
  base: string;
  keys?: GestureKey[];
  onChange: (keys: GestureKey[] | undefined) => void;
}> = ({ name, base, keys, onChange }) => {
  const { t } = useTranslation();
  const gesture = techniqueGesture(base);
  if (!keys)
    return (
      <Button
        variant="secondary"
        disabled={!gesture}
        onClick={() => gesture && onChange(keysOf(gesture))}
      >
        {t('choreo.gesture_keys')}
      </Button>
    );

  // Une seule pointe « zone visée » par geste : la cocher libère l'ancienne
  const set = (i: number, patch: Partial<GestureKey>) =>
    onChange(
      keys.map((k, j) => {
        if (j === i) return { ...k, ...patch };
        return patch.tip === 'target' && k.tip === 'target' ? { ...k, tip: START } : k;
      })
    );
  const last = keys[keys.length - 1];
  const mark = (label: string, value: NamedMark, change: (mark: NamedMark) => void) => (
    <span className="club-row">
      <span>{label.split(' · ').pop()}</span>
      {(
        [
          ['height', MARK_HEIGHTS],
          ['side', MARK_SIDES],
          ['reach', MARK_REACHES],
        ] as const
      ).map(([field, values]) => (
        <Choice
          key={field}
          label={`${label} · ${t(`choreo.gesture_mark_${field}`)}`}
          group={field}
          values={values}
          value={value[field]}
          onChange={v => change({ ...value, [field]: v } as NamedMark)}
        />
      ))}
    </span>
  );

  return (
    <div className="choreo-keys">
      {keys.map((k, i) => {
        const id = `${name} · ${i + 1}`;
        const min = (keys[i - 1]?.at ?? 0) + 1;
        const max = (keys[i + 1]?.at ?? 100) - 1;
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
                key={k.at}
                defaultValue={k.at}
                onBlur={e => {
                  const typed = Math.round(Number(e.target.value)) || k.at;
                  const at = Math.max(min, Math.min(max, typed));
                  e.target.value = String(at);
                  if (at !== k.at) set(i, { at });
                }}
              />
            </label>
            {mark(`${id} · ${t('choreo.gesture_key_hand')}`, k.hand, hand => set(i, { hand }))}
            <label>
              <input
                type="checkbox"
                aria-label={`${id} · ${t('choreo.gesture_key_target')}`}
                checked={k.tip === 'target'}
                onChange={e => set(i, { tip: e.target.checked ? 'target' : START })}
              />
              {t('choreo.gesture_key_target')}
            </label>
            {k.tip !== 'target' &&
              mark(`${id} · ${t('choreo.gesture_key_tip')}`, k.tip, tip => set(i, { tip }))}
            {(
              [
                ['lean', TORSO_LEANS],
                ['crouch', TORSO_CROUCHES],
                ['twist', TORSO_TWISTS],
              ] as const
            ).map(([field, values]) => (
              <label key={field}>
                {t(`choreo.gesture_torso_${field}`)}
                <Choice
                  label={`${id} · ${t(`choreo.gesture_torso_${field}`)}`}
                  group={field}
                  values={values}
                  value={k[field] ?? 'none'}
                  onChange={v => set(i, { [field]: v })}
                />
              </label>
            ))}
            <Button
              variant="secondary"
              aria-label={`${id} · ${t('choreo.gesture_key_remove')}`}
              disabled={keys.length === 1}
              onClick={() => onChange(keys.filter((_, j) => j !== i))}
            >
              {t('choreo.gesture_key_remove')}
            </Button>
          </fieldset>
        );
      })}
      <Button
        variant="secondary"
        disabled={keys.length >= MAX_GESTURE_KEYS || last.at >= 99}
        onClick={() =>
          onChange([
            ...keys,
            {
              ...last,
              tip: last.tip === 'target' ? START : last.tip,
              at: Math.ceil((last.at + 100) / 2),
            },
          ])
        }
      >
        {t('choreo.gesture_key_add')}
      </Button>
      <Button variant="secondary" onClick={() => onChange(undefined)}>
        {t('choreo.gesture_keys_reset')}
      </Button>
    </div>
  );
};
