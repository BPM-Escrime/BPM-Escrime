/**
 * BPM - Escrime - Départage du jury, onglet Résultats (docs/adr/0127 § 12) : ordre voulu entre les
 * prestations qu'aucun critère du règlement ne sépare. Le moteur vérifie et classe.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { ArtisticStateDTO, useArtisticState } from '../../hooks/useArtisticState';
import { isTieOpen, tieGroupsOf } from '../../../shared/domain/artistic/tieDecision';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';

type Performances = ArtisticStateDTO['performances'];
type Run = ReturnType<typeof useArtisticState>['run'];

const TieGroup: React.FC<{
  ids: readonly string[];
  /** Encore à égalité : l'ordre affiché peut être retenu tel quel */
  undecided: boolean;
  performances: Performances;
  onSave: (performanceIds: string[]) => void;
}> = ({ ids, undecided, performances, onSave }) => {
  const { t } = useTranslation();
  const [order, setOrder] = useState([...ids]);
  const perfOf = (id: string) => performances.find(p => p.performanceId === id);
  const open = isTieOpen(ids.map(id => perfOf(id)?.status));
  const swap = (i: number, j: number) =>
    setOrder(prev => prev.map((id, k) => (k === i ? prev[j] : k === j ? prev[i] : id)));
  return (
    <div className="artistic-group" role="group" aria-label={t('artistic.tie_title')}>
      <h4>{t('artistic.tie_title')}</h4>
      <p className="artistic-hint">{t(open ? 'artistic.tie_hint' : 'artistic.tie_wait')}</p>
      <ol className="artistic-tie-order">
        {order.map((id, i) => {
          const title = perfOf(id)?.title ?? id;
          return (
            <li key={id}>
              <span>{title}</span>
              {open && (
                <>
                  <Button
                    size="sm"
                    icon={<Icon icon={ArrowUp} />}
                    aria-label={`${t('artistic.tie_up')} ${title}`}
                    disabled={i === 0}
                    onClick={() => swap(i, i - 1)}
                  />
                  <Button
                    size="sm"
                    icon={<Icon icon={ArrowDown} />}
                    aria-label={`${t('artistic.tie_down')} ${title}`}
                    disabled={i === order.length - 1}
                    onClick={() => swap(i, i + 1)}
                  />
                </>
              )}
            </li>
          );
        })}
      </ol>
      {open && (
        <Button
          variant="primary"
          disabled={!undecided && order.every((id, i) => id === ids[i])}
          onClick={() => onSave(order)}
        >
          {t('artistic.tie_save')}
        </Button>
      )}
    </div>
  );
};

const ArtisticTieBreak: React.FC<{
  competitionId: string;
  ranking: ArtisticStateDTO['ranking'];
  performances: Performances;
  run: Run;
  authorityId?: string;
}> = ({ competitionId, ranking, performances, run, authorityId = 'dt' }) => (
  <>
    {tieGroupsOf(ranking).map(group => {
      const ids = group.map(r => r.id);
      const undecided = group[0].juryRequired;
      return (
        // Un classement relu (ordre tranché, groupe changé) repart de l'ordre du moteur
        <TieGroup
          key={`${undecided}:${ids.join(' ')}`}
          ids={ids}
          undecided={undecided}
          performances={performances}
          onSave={performanceIds =>
            void run('decideArtisticTie', { competitionId, performanceIds, authorityId })
          }
        />
      );
    })}
  </>
);

export default ArtisticTieBreak;
