/**
 * BPM - Escrime - Onglet « Ordres de passage » (docs/adr/0127 §§ 5 et 6) : monter, descendre ou tirer
 * au sort les prestations prévues ; une prestation appelée garde son numéro. À deux programmes, l'ordre
 * vaut pour les deux, ou pour le programme choisi. Le moteur vérifie et tire.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Dices, ListOrdered } from 'lucide-react';
import type { ArtisticStateDTO, useArtisticState } from '../../hooks/useArtisticState';
import { inProgram } from '../../../shared/domain/artistic/passages';
import { applyRunningOrder, plannedIdsOf } from '../../../shared/domain/artistic/runningOrder';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import { statusBadge } from './statusBadge';

interface Props {
  competitionId: string;
  performances: ArtisticStateDTO['performances'];
  /** Tireurs affichés à côté du titre */
  names: (performance: ArtisticStateDTO['performances'][number]) => React.ReactNode;
  run: ReturnType<typeof useArtisticState>['run'];
}

type Program = ArtisticStateDTO['performances'][number]['passages'][number]['program'];

const RunningOrder: React.FC<
  Props & {
    planned: readonly string[];
    /** Programme dont on pose l'ordre ; absent : ordre des prestations */
    program?: Program;
    children?: React.ReactNode;
  }
> = ({ competitionId, performances, names, run, planned, program, children }) => {
  const { t } = useTranslation();
  const target = { competitionId, ...(program ? { program } : {}) };
  const [order, setOrder] = useState([...planned]);
  const swap = (i: number, j: number) =>
    setOrder(prev => prev.map((id, k) => (k === i ? prev[j] : k === j ? prev[i] : id)));
  return (
    <section className="artistic-card" aria-labelledby="artistic-order">
      <div className="artistic-card-head">
        <h3 id="artistic-order">
          <Icon icon={ListOrdered} size={20} />
          {t('artistic.tab_order')}
        </h3>
      </div>
      <p className="artistic-hint">{t('artistic.order_hint')}</p>
      {children}
      <div className="artistic-table-wrap">
        <table className="table artistic-table">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t('artistic.performance_title')}</th>
              <th scope="col">{t('artistic.status')}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {applyRunningOrder(performances, order).map(p => {
              const i = order.indexOf(p.performanceId);
              return (
                <tr key={p.performanceId}>
                  <td className="artistic-num">{p.order}</td>
                  <td>
                    {p.title}
                    {names(p)}
                  </td>
                  <td>
                    <span className={`badge ${statusBadge(p.status)}`}>
                      {t(`artistic.status_${p.status}`)}
                    </span>
                  </td>
                  <td className="artistic-actions">
                    {i >= 0 && (
                      <>
                        <Button
                          size="sm"
                          icon={<Icon icon={ArrowUp} />}
                          aria-label={`${t('artistic.tie_up')} ${p.title}`}
                          disabled={i === 0}
                          onClick={() => swap(i, i - 1)}
                        />{' '}
                        <Button
                          size="sm"
                          icon={<Icon icon={ArrowDown} />}
                          aria-label={`${t('artistic.tie_down')} ${p.title}`}
                          disabled={i === order.length - 1}
                          onClick={() => swap(i, i + 1)}
                        />
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="artistic-toolbar">
        <Button
          variant="primary"
          disabled={order.every((id, i) => id === planned[i])}
          onClick={() => void run('setArtisticRunningOrder', { ...target, performanceIds: order })}
        >
          {t('artistic.order_save')}
        </Button>
        <Button
          icon={<Icon icon={Dices} />}
          disabled={planned.length < 2}
          onClick={() => void run('drawArtisticRunningOrder', target)}
        >
          {t('artistic.order_draw')}
        </Button>
      </div>
    </section>
  );
};

/** Un ordre relu (enregistré, tiré, prestation appelée ou inscrite) repart de l'ordre du moteur */
const ArtisticRunningOrder: React.FC<Props> = props => {
  const { t } = useTranslation();
  const [program, setProgram] = useState<Program | undefined>();
  const performances = program ? inProgram(props.performances, program) : props.performances;
  const planned = plannedIdsOf(performances);
  const passages = props.performances[0]?.passages ?? [];
  return (
    <RunningOrder
      key={[program, ...planned].join(' ')}
      {...props}
      performances={performances}
      planned={planned}
      program={program}
    >
      {passages.length > 0 && (
        <div className="artistic-toolbar">
          <div className="artistic-field">
            <span className="artistic-field-label" aria-hidden="true">
              {t('artistic.program')}
            </span>
            <select
              aria-label={t('artistic.program')}
              value={program ?? ''}
              onChange={e => setProgram((e.target.value || undefined) as Program | undefined)}
            >
              <option value="">{t('artistic.order_both_programs')}</option>
              {passages.map(x => (
                <option key={x.program} value={x.program}>
                  {t(`artistic.program_${x.program}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </RunningOrder>
  );
};

export default ArtisticRunningOrder;
