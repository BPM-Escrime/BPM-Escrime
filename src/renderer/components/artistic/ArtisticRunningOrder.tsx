/**
 * BPM - Escrime - Onglet « Ordres de passage » (docs/adr/0127 § 5) : monter, descendre ou tirer au
 * sort les prestations prévues ; une prestation appelée garde son numéro. Le moteur vérifie et tire.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Dices, ListOrdered } from 'lucide-react';
import type { ArtisticStateDTO, useArtisticState } from '../../hooks/useArtisticState';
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

const RunningOrder: React.FC<Props & { planned: readonly string[] }> = ({
  competitionId,
  performances,
  names,
  run,
  planned,
}) => {
  const { t } = useTranslation();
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
          onClick={() =>
            void run('setArtisticRunningOrder', { competitionId, performanceIds: order })
          }
        >
          {t('artistic.order_save')}
        </Button>
        <Button
          icon={<Icon icon={Dices} />}
          disabled={planned.length < 2}
          onClick={() => void run('drawArtisticRunningOrder', { competitionId })}
        >
          {t('artistic.order_draw')}
        </Button>
      </div>
    </section>
  );
};

/** Un ordre relu (enregistré, tiré, prestation appelée ou inscrite) repart de l'ordre du moteur */
const ArtisticRunningOrder: React.FC<Props> = props => {
  const planned = plannedIdsOf(props.performances);
  return <RunningOrder key={planned.join(' ')} {...props} planned={planned} />;
};

export default ArtisticRunningOrder;
