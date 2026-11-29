/**
 * BPM - Escrime - Éditeur de formule : entrées directes et effectif cible d'un tour de poules ou
 * d'un tableau (docs/adr/0048, mode expert). Une entrée désigne une plage du rang d'entrée de
 * l'épreuve, ou du classement d'une phase antérieure ; l'effectif cible fixe le nombre de
 * qualifiés pris dans la phase précédente (cible − entrées directes présentes).
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { ENTRY_FROM_INITIAL, type DirectEntry } from '../../../shared/domain/formula/formulaV2';

/** Phase antérieure proposée comme source d'une entrée directe */
export interface DirectEntrySource {
  id: string;
  label: string;
}

interface FormulaDirectEntryFieldsProps {
  /** Préfixe des identifiants (clé de la phase) */
  id: string;
  entries: DirectEntry[];
  target?: number;
  /** Tours de poules et tableaux qui précèdent la phase */
  sources: DirectEntrySource[];
  onChange: (patch: { entries?: DirectEntry[]; target?: number }) => void;
}

const toInt = (value: string): number | undefined => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : undefined;
};

const FormulaDirectEntryFields: React.FC<FormulaDirectEntryFieldsProps> = ({
  id,
  entries,
  target,
  sources,
  onChange,
}) => {
  const { t } = useTranslation();
  const setEntries = (next: DirectEntry[]) => onChange({ entries: next.length ? next : undefined });
  const setEntry = (k: number, patch: Partial<DirectEntry>) =>
    setEntries(entries.map((e, i) => (i === k ? { ...e, ...patch } : e)));
  return (
    <>
      <div className="form-group" data-testid={`${id}-entries`}>
        <span className="form-label">{t('formulaEditor.entries')}</span>
        {entries.map((entry, k) => (
          <div className="formula-entries__row" key={k} data-testid={`${id}-entry-${k}`}>
            <select
              className="form-input form-select"
              aria-label={t('formulaEditor.entries_source')}
              value={entry.from}
              onChange={e => setEntry(k, { from: e.target.value })}
            >
              <option value={ENTRY_FROM_INITIAL}>{t('formulaEditor.entries_initial')}</option>
              {sources.map(s => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              className="form-input"
              min={1}
              aria-label={t('formulaEditor.entries_from')}
              value={entry.ranks.from}
              onChange={e =>
                setEntry(k, {
                  ranks: { ...entry.ranks, from: Math.max(1, toInt(e.target.value) ?? 1) },
                })
              }
            />
            <input
              type="number"
              className="form-input"
              min={entry.ranks.from}
              aria-label={t('formulaEditor.entries_to')}
              placeholder={t('formulaEditor.entries_to_last')}
              value={entry.ranks.to ?? ''}
              onChange={e => {
                const to = toInt(e.target.value);
                const { to: _old, ...ranks } = entry.ranks;
                setEntry(k, { ranks: to === undefined ? ranks : { ...ranks, to } });
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={<X size={14} aria-hidden="true" />}
              aria-label={t('formulaEditor.entries_remove')}
              title={t('formulaEditor.entries_remove')}
              onClick={() => setEntries(entries.filter((_, i) => i !== k))}
            />
          </div>
        ))}
        <Button
          size="sm"
          icon={<Plus size={14} aria-hidden="true" />}
          data-testid={`${id}-entries-add`}
          onClick={() =>
            setEntries([...entries, { from: ENTRY_FROM_INITIAL, ranks: { from: 1, to: 16 } }])
          }
        >
          {t('formulaEditor.entries_add')}
        </Button>
        <small className="u-hint">{t('formulaEditor.entries_hint')}</small>
      </div>
      <div className="form-group">
        <label htmlFor={`${id}-target`}>{t('formulaEditor.target')}</label>
        <input
          id={`${id}-target`}
          type="number"
          className="form-input"
          min={2}
          value={target ?? ''}
          onChange={e => onChange({ target: toInt(e.target.value) })}
        />
        <small className="u-hint">{t('formulaEditor.target_hint')}</small>
      </div>
    </>
  );
};

export default FormulaDirectEntryFields;
