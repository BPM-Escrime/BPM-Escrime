/**
 * BPM - Escrime - Panneau du chronométreur (laser, EA-10 #2313, docs/adr/0088) : relevés par
 * chronométreur sur l'horloge du moteur, écarts de règle, propositions de pénalité. Aucune règle
 * ici : durées, taux d'opposition et propositions viennent de `getArtisticTiming`.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { useArtisticTiming, type ArtisticStateDTO } from '../../hooks/useArtisticState';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import { Timer } from 'lucide-react';

type Performance = ArtisticStateDTO['performances'][number];
type Kind = 'performance_start' | 'performance_end' | 'opposition_start' | 'opposition_stop';
type Run = (name: string, input: Record<string, unknown>) => Promise<unknown>;

export const fmtClock = (ms: number | null | undefined): string => {
  if (ms == null) return '—';
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** « 3:00 », « 3:00,45 » ou « 180 » (secondes) en millisecondes ; null : illisible. */
export const parseClock = (text: string): number | null => {
  const m = /^(?:(\d{1,2}):([0-5]\d)|(\d{1,4}))(?:[.,](\d{1,3}))?$/.exec(text.trim());
  if (!m) return null;
  const seconds = m[3] === undefined ? Number(m[1]) * 60 + Number(m[2]) : Number(m[3]);
  return seconds * 1000 + Number((m[4] ?? '').padEnd(3, '0'));
};

const TimekeeperPanel: React.FC<{
  competitionId: string;
  performance: Performance;
  timekeeperCount?: number;
  run: Run;
}> = ({ competitionId, performance, timekeeperCount = 2, run }) => {
  const { t } = useTranslation();
  const { timing, clockOffset } = useArtisticTiming(competitionId, performance.performanceId);
  const [keeper, setKeeper] = useState('T1');
  const [fighters, setFighters] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [manualDuration, setManualDuration] = useState('');
  const [manualOpposition, setManualOpposition] = useState('');
  const [resetArmed, setResetArmed] = useState('');

  const running = timing?.timekeepers.some(k => k.state === 'running') ?? false;
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);

  if (!timing || !timing.limits) return null;
  const limits = timing.limits;
  const mine = timing.timekeepers.find(k => k.timekeeperId === keeper);
  const state = mine?.state ?? 'idle';
  const inOpposition = mine?.inOpposition ?? false;
  const mark = (kind: Kind) => {
    const n = Number(fighters);
    void run('markArtisticTime', {
      competitionId,
      performanceId: performance.performanceId,
      timekeeperId: keeper,
      kind,
      ...(kind === 'opposition_start' && Number.isInteger(n) && n > 0 ? { fighters: n } : {}),
    });
  };
  const target = { competitionId, performanceId: performance.performanceId, timekeeperId: keeper };
  const durationInput = parseClock(manualDuration);
  const oppositionInput = parseClock(manualOpposition);
  // Lecture des champs seulement : la recevabilité des temps est jugée par le moteur.
  const manualValid = durationInput != null && oppositionInput != null;
  // Deux clics pour la remise à zéro, liée au chronométreur choisi.
  const armed = resetArmed === keeper;
  const reset = () => {
    if (!armed) return setResetArmed(keeper);
    setResetArmed('');
    void run('voidArtisticTimeMarks', { ...target, scope: 'all' });
  };
  const live = (startedAt: number | null, endedAt: number | null, durationMs: number | null) =>
    state === 'running' && startedAt != null && endedAt == null
      ? now + clockOffset - startedAt
      : durationMs;
  const keepers = Array.from(
    new Set([
      ...Array.from({ length: Math.max(2, timekeeperCount) }, (_, i) => `T${i + 1}`),
      ...timing.timekeepers.map(k => k.timekeeperId),
    ])
  );

  return (
    <section className="artistic-card" aria-labelledby="artistic-timing">
      <div className="artistic-card-head">
        <h3 id="artistic-timing">
          <Icon icon={Timer} size={20} />
          {t('artistic.timing')}
        </h3>
      </div>
      <p className="artistic-hint">
        {t('artistic.timing_limits', {
          min: fmtClock(limits.minMs),
          max: fmtClock(limits.maxMs),
          ratio:
            limits.oppositionRatio == null ? '—' : `${Math.round(limits.oppositionRatio * 100)}`,
        })}
      </p>
      {performance.declared && (
        <p className="artistic-hint">
          {t('artistic.declared', {
            duration: fmtClock(performance.declared.durationMs),
            opposition: fmtClock(performance.declared.oppositionMs),
            phrases: performance.declared.phrases,
          })}
        </p>
      )}
      <div className="artistic-timer">
        <output className={`artistic-clock is-${state}`} aria-live="off" data-testid="timing-clock">
          {fmtClock(live(mine?.startedAt ?? null, mine?.endedAt ?? null, mine?.durationMs ?? null))}
        </output>
        <div className="artistic-field">
          <span className="artistic-field-label" aria-hidden="true">
            {t('artistic.timekeeper')}
          </span>
          <select
            aria-label={t('artistic.timekeeper')}
            value={keeper}
            onChange={e => setKeeper(e.target.value)}
          >
            {keepers.map(k => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div className="artistic-field artistic-field--narrow">
          <span className="artistic-field-label" aria-hidden="true">
            {t('artistic.time_fighters')}
          </span>
          <input
            aria-label={t('artistic.time_fighters')}
            inputMode="numeric"
            value={fighters}
            onChange={e => setFighters(e.target.value)}
          />
        </div>
      </div>
      <div className="artistic-toolbar">
        <Button
          variant="success"
          disabled={state !== 'idle'}
          onClick={() => mark('performance_start')}
        >
          {t('artistic.time_start')}
        </Button>
        <Button
          disabled={state !== 'running' || inOpposition}
          onClick={() => mark('opposition_start')}
        >
          {t('artistic.time_opposition_start')}
        </Button>
        <Button
          disabled={state !== 'running' || !inOpposition}
          onClick={() => mark('opposition_stop')}
        >
          {t('artistic.time_opposition_stop')}
        </Button>
        <Button
          variant="danger"
          disabled={state !== 'running'}
          onClick={() => mark('performance_end')}
        >
          {t('artistic.time_end')}
        </Button>
      </div>
      <div className="artistic-toolbar">
        <Button
          variant="secondary"
          disabled={!mine}
          onClick={() => void run('voidArtisticTimeMarks', { ...target, scope: 'last' })}
        >
          {t('artistic.time_undo')}
        </Button>
        <Button variant={armed ? 'danger' : 'secondary'} disabled={!mine} onClick={reset}>
          {t(armed ? 'artistic.time_reset_confirm' : 'artistic.time_reset')}
        </Button>
      </div>
      <div className="artistic-toolbar">
        <input
          aria-label={t('artistic.time_manual_duration')}
          placeholder={t('artistic.time_manual_duration')}
          value={manualDuration}
          onChange={e => setManualDuration(e.target.value)}
        />
        <input
          aria-label={t('artistic.time_manual_opposition')}
          placeholder={t('artistic.time_manual_opposition')}
          value={manualOpposition}
          onChange={e => setManualOpposition(e.target.value)}
        />
        <Button
          disabled={!!mine || !manualValid}
          onClick={() =>
            void run('setArtisticTime', {
              ...target,
              durationMs: durationInput,
              oppositionMs: oppositionInput,
            })
          }
        >
          {t('artistic.time_manual_set')}
        </Button>
      </div>
      <p className="artistic-hint">{t('artistic.time_manual_hint')}</p>
      <div className="artistic-table-wrap">
        <table className="table artistic-table">
          <thead>
            <tr>
              <th scope="col">{t('artistic.timekeeper')}</th>
              <th scope="col">{t('artistic.time_duration')}</th>
              <th scope="col">{t('artistic.time_opposition')}</th>
              <th scope="col">{t('artistic.time_gaps')}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {timing.timekeepers.map(k => (
              <tr key={k.timekeeperId}>
                <th scope="row">
                  {k.timekeeperId}
                  {k.manual && ` (${t('artistic.time_manual')})`}
                </th>
                <td className="artistic-num">
                  {fmtClock(live(k.startedAt, k.endedAt, k.durationMs))}
                </td>
                <td className="artistic-num">
                  {fmtClock(k.oppositionMs)}
                  {k.oppositionRatio != null && ` (${Math.round(k.oppositionRatio * 100)} %)`}
                </td>
                <td>{k.violations.map(v => t(`artistic.time_${v.kind}`)).join(', ') || '—'}</td>
                <td className="artistic-actions">
                  {k.proposals.map(p => (
                    <Button
                      key={p.decisionId}
                      variant="warning"
                      size="sm"
                      onClick={() =>
                        void run('decideArtisticPenalty', {
                          competitionId,
                          performanceId: performance.performanceId,
                          decisionId: p.decisionId,
                          points: p.points,
                          // Règlement générique : le moteur relit l'écart de ce chronométreur
                          ...(p.measure === undefined ? {} : { timekeeperId: k.timekeeperId }),
                        })
                      }
                    >
                      {t('artistic.time_decide', { n: p.points })}
                    </Button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {timing.divergence && (
        <p className="artistic-alert" role="status">
          {t('artistic.time_divergence', {
            duration: fmtClock(timing.divergence.durationMs),
            opposition: fmtClock(timing.divergence.oppositionMs),
          })}
        </p>
      )}
      {timing.provisional && <p className="artistic-hint">{t('artistic.time_provisional')}</p>}
    </section>
  );
};

export default TimekeeperPanel;
