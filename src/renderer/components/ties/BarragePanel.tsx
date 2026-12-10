/**
 * BPM - Escrime - Poule de barrage des ex aequo à l'écran (docs/adr/0049)
 * Affiche le barrage en cours, sinon le dernier barrage clos dont la coupe n'est pas encore
 * appliquée (un barrage par coupe dans l'état, `barrages`), comme une poule : grille (PoolScoreMatrix, lecture
 * seule) et matchs en 5 touches, saisie par
 * recordScore (comme un match de poule), classement une fois clos ; la coupe se relance ensuite
 * (Tour suivant, Générer le tableau, Scinder). Lit l'état par getCompetitionState. Barrage ouvert :
 * « Relancer le barrage » (confirmé dans la page) le recrée sur les ex aequo restants après le
 * retrait d'un tireur (generateBarrage avec replace, docs/adr/0049 amendée le 2026-11-29).
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { MatchStatus, type Fencer } from '../../../shared/types';
import type { BarrageState } from '../../../shared/domain/ranking/barrage';
import { useBpmClient } from '../../api/BpmClientContext';
import { useCompetitionEvent } from '../../hooks/useCompetitionEvent';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import PoolScoreMatrix from '../pool/PoolScoreMatrix';

interface Props {
  competitionId: string;
  /** Message d'erreur de la commande (toast de l'écran) */
  onError?: (message: string) => void;
}

const noop = () => undefined;

/** Barrage montré : celui en cours, sinon le dernier clos non appliqué ; null : aucun */
export function shownBarrage(list: readonly BarrageState[]): BarrageState | null {
  return list.find(b => !b.order) ?? [...list].reverse().find(b => !b.applied) ?? null;
}
const name = (f: Fencer | null) => (f ? `${f.lastName} ${f.firstName}`.trim() : '—');

export const BarragePanel: React.FC<Props> = ({ competitionId, onError }) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const [barrage, setBarrage] = useState<BarrageState | null>(null);
  const [draft, setDraft] = useState<Record<string, { a: string; b: string }>>({});
  const [confirmRelaunch, setConfirmRelaunch] = useState(false);

  const reload = useCallback(() => {
    void client
      .query('getCompetitionState', { competitionId })
      .then(r => setBarrage(shownBarrage(r.state?.barrages ?? [])))
      .catch(() => setBarrage(null));
  }, [client, competitionId]);
  useEffect(reload, [reload]);
  useCompetitionEvent('session:changed', competitionId, reload);

  if (!barrage) return null;
  const save = async (matchId: string) => {
    const d = draft[matchId];
    if (!d) return;
    try {
      await client.call('recordScore', {
        competitionId,
        matchId,
        scoreA: Number(d.a),
        scoreB: Number(d.b),
      });
      setDraft(({ [matchId]: _done, ...rest }) => rest);
      reload();
    } catch (e) {
      onError?.((e as Error).message);
    }
  };
  const byId = new Map(barrage.pool.fencers.map(f => [f.id, f]));
  const relaunch = async () => {
    setConfirmRelaunch(false);
    try {
      await client.call('generateBarrage', {
        competitionId,
        at: { phase: barrage.phase, bar: barrage.bar },
        replace: true,
      });
      setDraft({});
      reload();
    } catch (e) {
      onError?.((e as Error).message);
    }
  };

  return (
    <section className="barrage-panel" data-testid="barrage-panel">
      <h3>{t('barrage.title')}</h3>
      <p>
        {t('barrage.places', {
          n: barrage.fencerIds.length,
          places: barrage.places,
          max: barrage.maxScore,
        })}
      </p>
      <div className="barrage-panel__grid" data-testid="barrage-grid">
        <PoolScoreMatrix
          pool={barrage.pool}
          isLaserSabre={false}
          isVisible={() => true}
          toggleColumn={noop}
          onCellClick={noop}
          isLocked
          maxScore={barrage.maxScore}
        />
      </div>
      <table className="barrage-panel__matches">
        <tbody>
          {barrage.pool.matches.map(m => {
            const done = m.status === MatchStatus.FINISHED;
            const d = draft[m.id] ?? { a: '', b: '' };
            return (
              <tr key={m.id} data-testid="barrage-match">
                <td>{name(m.fencerA)}</td>
                <td>
                  {done ? (
                    `${m.scoreA?.value ?? 0} – ${m.scoreB?.value ?? 0}`
                  ) : (
                    <>
                      <input
                        type="number"
                        min={0}
                        max={barrage.maxScore}
                        className="form-input barrage-panel__score"
                        aria-label={t('barrage.score_of', { name: name(m.fencerA) })}
                        value={d.a}
                        onChange={e =>
                          setDraft(x => ({ ...x, [m.id]: { ...d, a: e.target.value } }))
                        }
                      />
                      <input
                        type="number"
                        min={0}
                        max={barrage.maxScore}
                        className="form-input barrage-panel__score"
                        aria-label={t('barrage.score_of', { name: name(m.fencerB) })}
                        value={d.b}
                        onChange={e =>
                          setDraft(x => ({ ...x, [m.id]: { ...d, b: e.target.value } }))
                        }
                      />
                    </>
                  )}
                </td>
                <td>{name(m.fencerB)}</td>
                <td>
                  {!done && (
                    <Button
                      type="button"
                      variant="primary"
                      disabledReason={
                        (d.a === '' || d.b === '') && t('disabledReason.scores_required')
                      }
                      onClick={() => void save(m.id)}
                    >
                      {t('barrage.save')}
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!barrage.order && (
        <div className="barrage-panel__relaunch">
          {confirmRelaunch ? (
            <>
              <span role="alert">{t('barrage.relaunch_confirm')}</span>
              <Button
                type="button"
                variant="danger"
                data-testid="barrage-relaunch-confirm"
                onClick={() => void relaunch()}
              >
                {t('barrage.relaunch')}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setConfirmRelaunch(false)}>
                {t('actions.cancel')}
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="ghost"
              data-testid="barrage-relaunch"
              onClick={() => setConfirmRelaunch(true)}
            >
              {t('barrage.relaunch')}
            </Button>
          )}
        </div>
      )}
      {barrage.order && (
        <div data-testid="barrage-result">
          <p>{t(barrage.drawn ? 'barrage.closed_drawn' : 'barrage.closed')}</p>
          <ol>
            {barrage.order.map(id => (
              <li key={id}>{name(byId.get(id) ?? null)}</li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
};

export default BarragePanel;
