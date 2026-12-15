/**
 * BPM - Escrime - Éditeur de formule : entrées directes et effectif cible d'un tour de poules ou
 * d'un tableau (docs/adr/0048, mode expert). Une entrée désigne une plage du rang d'entrée de
 * l'épreuve ou un intervalle de numéros de série (au plus N, docs/adr/0082), ou une plage du
 * classement d'une phase antérieure, bornée ou qui complète l'effectif cible (docs/adr/0082) ;
 * l'effectif cible fixe le nombre de qualifiés pris dans la phase précédente (cible − entrées
 * directes présentes).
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
  /** Entrée remplacée en entier (changement de source ou de désignation) */
  const putEntry = (k: number, next: DirectEntry) =>
    setEntries(entries.map((e, i) => (i === k ? next : e)));
  const DEFAULT_RANKS: NonNullable<DirectEntry['ranks']> = { from: 1, to: 16 };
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
              onChange={e =>
                // Nouvelle source : plage de places par défaut (numéros de série et complément de
                // l'effectif propres à une source, docs/adr/0082)
                putEntry(k, {
                  from: e.target.value,
                  ranks: entry.ranks?.fill || !entry.ranks ? DEFAULT_RANKS : entry.ranks,
                })
              }
            >
              <option value={ENTRY_FROM_INITIAL}>{t('formulaEditor.entries_initial')}</option>
              {sources.map(s => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            {entry.from === ENTRY_FROM_INITIAL && (
              <select
                className="form-input form-select"
                aria-label={t('formulaEditor.entries_kind')}
                data-testid={`${id}-entry-${k}-kind`}
                value={entry.serials ? 'serials' : 'places'}
                onChange={e =>
                  putEntry(
                    k,
                    e.target.value === 'serials'
                      ? { from: ENTRY_FROM_INITIAL, serials: { to: 1000 }, count: 16 }
                      : { from: ENTRY_FROM_INITIAL, ranks: DEFAULT_RANKS }
                  )
                }
              >
                <option value="places">{t('formulaEditor.entries_kind_places')}</option>
                <option value="serials">{t('formulaEditor.entries_kind_serials')}</option>
              </select>
            )}
            {entry.serials ? (
              <>
                <input
                  type="number"
                  className="form-input"
                  min={1}
                  aria-label={t('formulaEditor.entries_serials_from')}
                  placeholder={t('formulaEditor.entries_first')}
                  data-testid={`${id}-entry-${k}-serials-from`}
                  value={entry.serials.from ?? ''}
                  onChange={e => {
                    const from = toInt(e.target.value);
                    const { from: _old, ...rest } = entry.serials ?? {};
                    setEntry(k, { serials: from === undefined ? rest : { ...rest, from } });
                  }}
                />
                <input
                  type="number"
                  className="form-input"
                  min={entry.serials.from ?? 1}
                  aria-label={t('formulaEditor.entries_serials_to')}
                  placeholder={t('formulaEditor.entries_to_last')}
                  data-testid={`${id}-entry-${k}-serials-to`}
                  value={entry.serials.to ?? ''}
                  onChange={e => {
                    const to = toInt(e.target.value);
                    const { to: _old, ...rest } = entry.serials ?? {};
                    setEntry(k, { serials: to === undefined ? rest : { ...rest, to } });
                  }}
                />
                <input
                  type="number"
                  className="form-input"
                  min={1}
                  aria-label={t('formulaEditor.entries_count')}
                  placeholder={t('formulaEditor.entries_count_all')}
                  data-testid={`${id}-entry-${k}-count`}
                  value={entry.count ?? ''}
                  onChange={e => {
                    const count = toInt(e.target.value);
                    const { count: _old, ...rest } = entry;
                    putEntry(k, count === undefined ? rest : { ...rest, count });
                  }}
                />
              </>
            ) : (
              <>
                <input
                  type="number"
                  className="form-input"
                  min={1}
                  aria-label={t('formulaEditor.entries_from')}
                  value={entry.ranks?.from ?? 1}
                  onChange={e =>
                    setEntry(k, {
                      ranks: {
                        ...(entry.ranks ?? DEFAULT_RANKS),
                        from: Math.max(1, toInt(e.target.value) ?? 1),
                      },
                    })
                  }
                />
                {!entry.ranks?.fill && (
                  <input
                    type="number"
                    className="form-input"
                    min={entry.ranks?.from ?? 1}
                    aria-label={t('formulaEditor.entries_to')}
                    placeholder={t('formulaEditor.entries_to_last')}
                    value={entry.ranks?.to ?? ''}
                    onChange={e => {
                      const to = toInt(e.target.value);
                      const { to: _old, ...ranks } = entry.ranks ?? DEFAULT_RANKS;
                      setEntry(k, { ranks: to === undefined ? ranks : { ...ranks, to } });
                    }}
                  />
                )}
                {entry.from !== ENTRY_FROM_INITIAL && (
                  <label className="formula-entries__fill">
                    <input
                      type="checkbox"
                      data-testid={`${id}-entry-${k}-fill`}
                      checked={!!entry.ranks?.fill}
                      onChange={e => {
                        const { to: _to, fill: _fill, ...ranks } = entry.ranks ?? DEFAULT_RANKS;
                        setEntry(k, {
                          ranks: e.target.checked
                            ? { ...ranks, fill: true }
                            : { ...ranks, to: DEFAULT_RANKS.to },
                        });
                      }}
                    />{' '}
                    {t('formulaEditor.entries_fill')}
                  </label>
                )}
              </>
            )}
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
