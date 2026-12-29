/**
 * BPM - Escrime - Déclaration des éléments techniques avant la prestation (docs/adr/0124).
 * Les bornes viennent du domaine ; le moteur refuse ce qui ne les respecte pas.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { ArtisticStateDTO } from '../../hooks/useArtisticState';
import { ELEMENT_BASE_RANGES, FORMAT_GUIDES } from '../../../shared/domain/artistic/elements';
import type { ArtisticFormat, ElementType } from '../../../shared/domain/artistic/artistic.types';
import { Button } from '../common/Button';

type Performance = ArtisticStateDTO['performances'][number];
type Row = { type: ElementType; cells: number[]; baseValue: number };

const TYPES = Object.keys(ELEMENT_BASE_RANGES) as ElementType[];
const FORMATS = Object.keys(FORMAT_GUIDES) as ArtisticFormat[];
const CELLS = [1, 2, 3, 4, 5, 6];
const valuesOf = (type: ElementType) => {
  const [min, max] = ELEMENT_BASE_RANGES[type];
  return Array.from({ length: (max - min) * 2 + 1 }, (_, i) => min + i / 2);
};
const range = ([min, max]: readonly [number, number]) => (min === max ? `${min}` : `${min}–${max}`);

interface Props {
  competitionId: string;
  performance: Performance;
  technicalMax: number;
  run: (command: 'declareArtisticElements', input: Record<string, unknown>) => Promise<unknown>;
}

const ElementDeclaration: React.FC<Props> = ({ competitionId, performance, technicalMax, run }) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[]>(() =>
    performance.elements.map(e => ({ type: e.type, cells: [...e.cells], baseValue: e.baseValue }))
  );
  const [format, setFormat] = useState<ArtisticFormat | ''>(performance.format ?? '');
  const locked =
    performance.ballots.length > 0 || !['planned', 'called', 'ready'].includes(performance.status);
  const patch = (i: number, next: Partial<Row>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...next } : r)));
  const setCell = (i: number, slot: number, value: string) => {
    const cells = [...rows[i].cells];
    cells[slot] = Number(value);
    patch(i, { cells: cells.filter(Boolean) });
  };
  const guide = format ? FORMAT_GUIDES[format] : null;

  return (
    <section className="artistic-card" aria-labelledby="artistic-elements">
      <div className="artistic-card-head">
        <h3 id="artistic-elements">
          {t('artistic.elements')} — {performance.title}
        </h3>
      </div>
      <p className="artistic-hint">{t('artistic.elements_hint', { max: technicalMax })}</p>
      <label className="artistic-field">
        <span className="artistic-field-label">{t('artistic.element_format')}</span>
        <select
          value={format}
          disabled={locked}
          onChange={e => setFormat(e.target.value as ArtisticFormat | '')}
        >
          <option value="">—</option>
          {FORMATS.map(f => (
            <option key={f} value={f}>
              {t(`artistic.element_format_${f}`)}
            </option>
          ))}
        </select>
      </label>
      {guide && (
        <p className="artistic-hint">
          {t('artistic.element_guide', {
            duration: range(guide.durationS),
            martial: range(guide.martialS),
            phrases: range(guide.phrases),
          })}
        </p>
      )}
      {rows.map((row, i) => (
        <div key={i} className="artistic-toolbar">
          <span className="artistic-num">e{i + 1}</span>
          <select
            aria-label={`${t('artistic.element_type')} ${i + 1}`}
            value={row.type}
            disabled={locked}
            onChange={e => {
              const type = e.target.value as ElementType;
              patch(i, { type, baseValue: ELEMENT_BASE_RANGES[type][1] });
            }}
          >
            {TYPES.map(type => (
              <option key={type} value={type}>
                {t(`artistic.element_${type}`)}
              </option>
            ))}
          </select>
          {(row.type === 'chained_cells' ? [0, 1] : [0]).map(slot => (
            <select
              key={slot}
              aria-label={`${t('artistic.element_cell')} ${i + 1}.${slot + 1}`}
              value={row.cells[slot] ?? ''}
              disabled={locked}
              onChange={e => setCell(i, slot, e.target.value)}
            >
              <option value="">—</option>
              {CELLS.map(n => (
                <option key={n} value={n}>
                  {t('artistic.cell', { n })}
                </option>
              ))}
            </select>
          ))}
          <select
            aria-label={`${t('artistic.base_value')} ${i + 1}`}
            value={row.baseValue}
            disabled={locked}
            onChange={e => patch(i, { baseValue: Number(e.target.value) })}
          >
            {valuesOf(row.type).map(v => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          {!locked && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setRows(rows.filter((_, j) => j !== i))}
            >
              {t('artistic.remove_element')}
            </Button>
          )}
        </div>
      ))}
      {locked ? (
        <p className="artistic-hint" role="status">
          {t('artistic.elements_locked')}
        </p>
      ) : (
        <div className="artistic-toolbar">
          <Button
            onClick={() => setRows([...rows, { type: 'full_cell', cells: [], baseValue: 2 }])}
          >
            {t('artistic.add_element')}
          </Button>
          <Button
            variant="primary"
            onClick={() =>
              void run('declareArtisticElements', {
                competitionId,
                performanceId: performance.performanceId,
                elements: rows,
                ...(format ? { format } : {}),
              })
            }
          >
            {t('artistic.declare_elements')}
          </Button>
        </div>
      )}
    </section>
  );
};

export default ElementDeclaration;
