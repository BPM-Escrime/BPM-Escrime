/**
 * BPM - Escrime - Délibération et cartons d'une prestation (EA-11 #2314, docs/adr/0090) :
 * signalements des juges, incidents regroupés, décision de l'autorité, compteurs côte à côte,
 * réouverture. Aucune règle ici : seuils, propositions et notes viennent de `getArtisticDeliberation`.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { useArtisticDeliberation, type ArtisticStateDTO } from '../../hooks/useArtisticState';
import { Button } from '../common/Button';
import { fmtClock } from './TimekeeperPanel';

type Performance = ArtisticStateDTO['performances'][number];
type Run = (name: string, input: Record<string, unknown>) => Promise<unknown>;
type Color = 'yellow' | 'red' | 'black';

const COLORS: Color[] = ['yellow', 'red', 'black'];
const REOPEN_REASONS = ['judge_error', 'entry_error', 'protest', 'other'] as const;
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));

const DeliberationPanel: React.FC<{
  competitionId: string;
  performance: Performance;
  program: string;
  judges: string[];
  viewerJudgeId?: string;
  authorityId?: string;
  run: Run;
}> = ({ competitionId, performance, program, judges, viewerJudgeId, authorityId = 'dt', run }) => {
  const { t } = useTranslation();
  const d = useArtisticDeliberation(competitionId, performance.performanceId, viewerJudgeId);
  const [author, setAuthor] = useState(judges[0] ?? '');
  const [phrase, setPhrase] = useState('');
  const [time, setTime] = useState('');
  const [color, setColor] = useState<Color>('yellow');
  const [reason, setReason] = useState('');
  const [points, setPoints] = useState('');
  const [reopenReason, setReopenReason] = useState<(typeof REOPEN_REASONS)[number]>('judge_error');
  if (!d) return null;

  const base = { competitionId, performanceId: performance.performanceId };
  const open = d.open;
  const reasons = d.reasons.map(r => r.code);
  const parseTime = (v: string): number | null => {
    const m = /^(\d{1,3}):(\d{2})$/.exec(v.trim());
    return m ? (Number(m[1]) * 60 + Number(m[2])) * 1000 : null;
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!author) return;
    void run('reportArtisticPenalty', {
      ...base,
      program,
      phraseId: phrase.trim() === '' ? null : phrase.trim(),
      elapsedMs: parseTime(time),
      color,
      reason: reason || reasons[0],
      authorId: author,
    });
  };
  const pts = Number(points.replace(',', '.'));

  return (
    <section aria-labelledby="artistic-deliberation">
      <h4 id="artistic-deliberation">{t('artistic.deliberation')}</h4>
      <p>{t('artistic.threshold', { n: d.threshold, total: d.juryCount })}</p>

      <dl className="artistic-counters">
        <dt>{t('artistic.cards_reported')}</dt>
        <dd data-testid="cards-reported">{d.counters.reported}</dd>
        <dt>{t('artistic.penalties_validated')}</dt>
        <dd data-testid="penalties-validated">{fmt(d.counters.validatedPoints)}</dd>
        <dt>{t('artistic.final_score')}</dt>
        <dd data-testid="final-score">
          {d.counters.eliminated ? t('artistic.eliminated') : fmt(d.counters.final)}
          {d.counters.provisional && ` (${t('artistic.provisional')})`}
        </dd>
      </dl>

      {d.viewerRestricted && <p role="note">{t('artistic.independence_hidden')}</p>}
      <table>
        <thead>
          <tr>
            <th scope="col">{t('artistic.judge')}</th>
            <th scope="col">{t('artistic.ballot_state')}</th>
            <th scope="col">{t('artistic.final_score')}</th>
          </tr>
        </thead>
        <tbody>
          {d.judges.map(j => (
            <tr key={j.judgeId}>
              <th scope="row">
                {j.judgeId}
                {j.isPresident && ` (${t('artistic.president')})`}
              </th>
              <td>{j.ballots.map(b => `${b.program}${b.closed ? ' ✓' : ''}`).join(', ') || '—'}</td>
              <td>
                {j.scores === null
                  ? t('artistic.hidden')
                  : j.scores.map(s => `${s.program} ${fmt(s.score.total)}`).join(', ') || '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {open && (
        <form onSubmit={submit} aria-label={t('artistic.report_card')}>
          <select
            aria-label={t('artistic.judge')}
            value={author}
            onChange={e => setAuthor(e.target.value)}
          >
            {judges.map(j => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
          <input
            aria-label={t('artistic.report_phrase')}
            placeholder={t('artistic.report_phrase_off')}
            value={phrase}
            onChange={e => setPhrase(e.target.value)}
          />
          <input
            aria-label={t('artistic.report_time')}
            placeholder={t('artistic.report_time_hint')}
            value={time}
            onChange={e => setTime(e.target.value)}
          />
          <select
            aria-label={t('artistic.card_color')}
            value={color}
            onChange={e => setColor(e.target.value as Color)}
          >
            {COLORS.map(c => (
              <option key={c} value={c}>
                {t(`artistic.color_${c}`)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('artistic.card_reason')}
            value={reason || reasons[0] || ''}
            onChange={e => setReason(e.target.value)}
          >
            {reasons.map(r => (
              <option key={r} value={r}>
                {t(`artistic.reason_${r}`)}
              </option>
            ))}
          </select>
          <Button type="submit">{t('artistic.report_card')}</Button>
        </form>
      )}

      <h5>{t('artistic.incidents')}</h5>
      {d.incidents.length === 0 ? (
        <p>{t('artistic.no_incident')}</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">{t('artistic.card_reason')}</th>
              <th scope="col">{t('artistic.card_color')}</th>
              <th scope="col">{t('artistic.report_time')}</th>
              <th scope="col">{t('artistic.reports')}</th>
              <th scope="col">{t('artistic.incident_status')}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {d.incidents.map(i => (
              <tr key={i.incidentId}>
                <td>
                  {t(`artistic.reason_${i.reason}`)}
                  {i.phraseId ? ` (${i.phraseId})` : ` (${t('artistic.report_phrase_off')})`}
                </td>
                <td>{t(`artistic.color_${i.color}`)}</td>
                <td>{fmtClock(i.elapsedMs)}</td>
                <td>
                  {i.authors.length}/{d.threshold}
                </td>
                <td>{t(`artistic.incident_${i.status}`)}</td>
                <td>
                  {open && (
                    <>
                      {!i.proposed && (
                        <input
                          aria-label={t('artistic.penalty_points')}
                          inputMode="decimal"
                          value={points}
                          onChange={e => setPoints(e.target.value)}
                        />
                      )}
                      <Button
                        disabled={!i.thresholdMet}
                        onClick={() =>
                          void run('decideArtisticIncident', {
                            ...base,
                            incidentId: i.incidentId,
                            accepted: true,
                            authorityId,
                            ...(!i.proposed && points.trim() !== '' && Number.isFinite(pts)
                              ? { points: pts }
                              : {}),
                          })
                        }
                      >
                        {t('artistic.accept')}
                      </Button>
                      <Button
                        onClick={() =>
                          void run('decideArtisticIncident', {
                            ...base,
                            incidentId: i.incidentId,
                            accepted: false,
                            authorityId,
                          })
                        }
                      >
                        {t('artistic.reject')}
                      </Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {d.canReopen && (
        <>
          <select
            aria-label={t('artistic.reopen_reason')}
            value={reopenReason}
            onChange={e => setReopenReason(e.target.value as (typeof REOPEN_REASONS)[number])}
          >
            {REOPEN_REASONS.map(r => (
              <option key={r} value={r}>
                {t(`artistic.reopen_${r}`)}
              </option>
            ))}
          </select>
          <Button
            onClick={() =>
              void run('reopenArtisticPerformance', {
                ...base,
                reasonCode: reopenReason,
                authorityId,
              })
            }
          >
            {t('artistic.reopen')}
          </Button>
        </>
      )}
    </section>
  );
};

export default DeliberationPanel;
