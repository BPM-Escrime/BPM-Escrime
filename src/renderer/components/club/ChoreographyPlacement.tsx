/**
 * BPM - Escrime - Saisie des figurants placés et du décor d'une chorégraphie (docs/adr/0123).
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  STAGE_LIMITS,
  type Choreography,
  type ChoreographyAssistant,
  type ChoreographyDecor,
} from '../../../shared/domain/choreography';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';

interface NumberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

/** Entier borné : la frappe en cours (« - », vide) n'est pas réécrite */
const Whole: React.FC<NumberProps> = ({ label, value, min, max, onChange }) => {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className="choreo-field">
      <span>{label}</span>
      <input
        type="number"
        className="form-input"
        min={min}
        max={max}
        value={text}
        onChange={e => {
          setText(e.target.value);
          const n = Math.round(Number(e.target.value));
          if (e.target.value !== '' && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setText(String(value))}
      />
    </label>
  );
};

const LIMIT = STAGE_LIMITS.coordinateCm;

export const AssistantPlacement: React.FC<{
  assistant: ChoreographyAssistant;
  onChange: (patch: Partial<ChoreographyAssistant>) => void;
}> = ({ assistant, onChange }) => {
  const { t } = useTranslation();
  const at = assistant.position;
  return (
    <>
      <label className="choreo-field">
        <span>{t('choreo.extra_placed')}</span>
        <input
          type="checkbox"
          checked={!!at}
          onChange={e =>
            onChange({
              position: e.target.checked ? { xCm: 0, yCm: 0, facingDeg: 270 } : undefined,
            })
          }
        />
      </label>
      {at && (
        <>
          <Whole
            label={t('choreo.stage_x')}
            value={at.xCm}
            min={-LIMIT}
            max={LIMIT}
            onChange={xCm => onChange({ position: { ...at, xCm } })}
          />
          <Whole
            label={t('choreo.stage_y')}
            value={at.yCm}
            min={-LIMIT}
            max={LIMIT}
            onChange={yCm => onChange({ position: { ...at, yCm } })}
          />
        </>
      )}
    </>
  );
};

export const DecorFields: React.FC<{
  doc: Choreography;
  onChange: (doc: Choreography) => void;
}> = ({ doc, onChange }) => {
  const { t } = useTranslation();
  const decor = doc.decor ?? [];
  const set = (next: ChoreographyDecor[]) => {
    const { decor: _, ...rest } = doc;
    onChange(next.length ? { ...rest, decor: next } : rest);
  };
  return (
    <div>
      {decor.map((item, index) => {
        const update = (patch: Partial<ChoreographyDecor>) =>
          set(decor.map((x, i) => (i === index ? { ...x, ...patch } : x)));
        const number = (key: 'xCm' | 'yCm' | 'widthCm' | 'depthCm', label: string) => {
          const size = key === 'widthCm' || key === 'depthCm';
          return (
            <Whole
              label={t(label)}
              value={item[key]}
              min={size ? 1 : -LIMIT}
              max={size ? STAGE_LIMITS.sizeCm : LIMIT}
              onChange={v => update({ [key]: v })}
            />
          );
        };
        return (
          <div key={index} className="choreo-grid">
            <label className="choreo-field">
              <span>{t('choreo.decor_label')}</span>
              <input
                className="form-input"
                maxLength={STAGE_LIMITS.decorChars}
                value={item.label}
                onChange={e => update({ label: e.target.value })}
              />
            </label>
            {number('xCm', 'choreo.stage_x')}
            {number('yCm', 'choreo.stage_y')}
            {number('widthCm', 'choreo.stage_width')}
            {number('depthCm', 'choreo.stage_depth')}
            <Button
              icon={<Trash2 size={15} aria-hidden="true" />}
              aria-label={`${t('actions.delete')} ${item.label}`}
              onClick={() => set(decor.filter((_, i) => i !== index))}
            />
          </div>
        );
      })}
      <Button
        icon={<Plus size={15} aria-hidden="true" />}
        disabled={decor.length >= STAGE_LIMITS.decorItems}
        onClick={() => set([...decor, { label: '', xCm: 0, yCm: 0, widthCm: 100, depthCm: 100 }])}
      >
        {t('choreo.add_decor')}
      </Button>
    </div>
  );
};
