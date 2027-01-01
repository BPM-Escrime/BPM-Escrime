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
import { Icon } from '../common/Icon';
import { Gavel } from 'lucide-react';
import { fmtClock } from './TimekeeperPanel';
import { phraseIdOf } from '../../../shared/domain/artistic/judgeSheet';
import { incidentIdOf, VOTE_CHOICES } from '../../../shared/domain/artistic/incidents';
import { kataCellLabel, programLabel } from './kataLabels';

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
  /** Nom du juge, au poste seulement (ADR-0127 § 8) ; absent : son identifiant */
  judgeLabel?: (judgeId: string) => string;
  viewerJudgeId?: string;
  authorityId?: string;
  /**
   * `president` : le président du jury sur téléphone (ADR-0098 § 4) voit la délibération et tranche
   * les incidents, et ouvre un vote (ADR-0127 § 11) ; ni signalement au nom d'un autre, ni réouverture
   * (restent au DT, ADR-0090 § 10).
   */
  variant?: 'station' | 'president';
  /** Kata : la cellule tient lieu de phrase (ADR-0090 § 2) */
  cells?: readonly { readonly id: string; readonly label?: string }[];
  run: Run;
}> = ({
  competitionId,
  performance,
  program,
  judges,
  judgeLabel = id => id,
  viewerJudgeId,
  authorityId = 'dt',
  variant = 'station',
  cells,
  run,
}) => {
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
  const station = variant === 'station';
  // Président qui ne note pas : hors de la liste des juges (ADR-0127 § 8)
  const silent = !station && !d.judges.some(j => j.isPresident);
  const reasons = d.reasons.map(r => r.code);
  // Règlement personnalisé : ses propres libellés (ADR-0125) ; sinon le catalogue traduit
  const reasonLabel = (code: string) =>
    d.reasons.find(r => r.code === code)?.label ?? t(`artistic.reason_${code}`);
  const parseTime = (v: string): number | null => {
    const m = /^(\d{1,3}):(\d{2})$/.exec(v.trim());
    return m ? (Number(m[1]) * 60 + Number(m[2])) * 1000 : null;
  };
  // « 3 » désigne la même phrase que la tablette du juge : un seul incident (ADR-0090 § 2)
  const phraseIdFrom = (v: string): string | null => {
    if (cells || !/^[1-9]\d*$/.test(v)) return v || null;
    const i = Number(v) - 1;
    return performance.elements?.[i]?.elementId ?? phraseIdOf(i);
  };
  const fault = {
    program: program as Performance['ballots'][number]['program'],
    phraseId: phraseIdFrom(phrase.trim()),
    reason: reason || reasons[0],
  };
  const openVote = (on: Pick<typeof fault, 'program' | 'phraseId' | 'reason'>) => {
    const { program, phraseId, reason } = on;
    void run('openArtisticVote', { ...base, program, phraseId, reason });
  };
  // Rouvrir efface les voix : jamais par mégarde depuis le formulaire
  const voteBlocked = d.incidents.some(
    i => i.incidentId === incidentIdOf(fault) && (i.vote?.open || i.status === 'accepted')
  );
  // Président qui note : décompte et acceptation après sa propre voix (ADR-0127 § 11)
  const voteFirst = ({ vote }: (typeof d.incidents)[number]) =>
    !station && !!vote?.open && !vote.tally;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!station) {
      if (!voteBlocked) openVote(fault);
      return;
    }
    if (!author) return;
    void run('reportArtisticPenalty', {
      ...base,
      ...fault,
      elapsedMs: parseTime(time),
      color,
      authorId: author,
    });
  };
  const pts = Number(points.replace(',', '.'));

  return (
    <section className="artistic-card" aria-labelledby="artistic-deliberation">
      <div className="artistic-card-head">
        <h3 id="artistic-deliberation">
          <Icon icon={Gavel} size={20} />
          {t('artistic.deliberation')}
        </h3>
      </div>
      <p className="artistic-hint">
        {t('artistic.threshold', { n: d.threshold, total: d.juryCount })}
      </p>

      <dl className="artistic-counters">
        <div>
          <dt>{t('artistic.cards_reported')}</dt>
          <dd data-testid="cards-reported">{d.counters.reported}</dd>
        </div>
        <div>
          <dt>{t('artistic.penalties_validated')}</dt>
          <dd data-testid="penalties-validated">{fmt(d.counters.validatedPoints)}</dd>
        </div>
        <div className="is-final">
          <dt>{t('artistic.final_score')}</dt>
          <dd data-testid="final-score">
            {d.counters.eliminated ? t('artistic.eliminated') : fmt(d.counters.final)}
            {d.counters.provisional && (
              <small className="artistic-muted"> ({t('artistic.provisional')})</small>
            )}
          </dd>
        </div>
      </dl>

      {d.viewerRestricted && (
        <p className="artistic-alert" role="note">
          {t(silent ? 'artistic.independence_hidden_silent' : 'artistic.independence_hidden')}
        </p>
      )}
      <div className="artistic-table-wrap">
        <table className="table artistic-table">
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
                  {judgeLabel(j.judgeId)}
                  {j.isPresident && ` (${t('artistic.president')})`}
                </th>
                <td>
                  {j.ballots
                    .map(b => `${programLabel(t, b.program)}${b.closed ? ' ✓' : ''}`)
                    .join(', ') || '—'}
                </td>
                <td>
                  {j.scores === null
                    ? t('artistic.hidden')
                    : j.scores
                        .map(s => `${programLabel(t, s.program)} ${fmt(s.score.total)}`)
                        .join(', ') || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <form
          className="artistic-toolbar artistic-report"
          onSubmit={submit}
          aria-label={t(station ? 'artistic.report_card' : 'artistic.vote_open')}
        >
          {station && (
            <div className="artistic-field">
              <span className="artistic-field-label" aria-hidden="true">
                {t('artistic.judge')}
              </span>
              <select
                aria-label={t('artistic.judge')}
                value={author}
                onChange={e => setAuthor(e.target.value)}
              >
                {judges.map(j => (
                  <option key={j} value={j}>
                    {judgeLabel(j)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="artistic-field">
            <span className="artistic-field-label" aria-hidden="true">
              {t(cells ? 'artistic.element_cell' : 'artistic.report_phrase')}
            </span>
            {cells ? (
              <select
                aria-label={t('artistic.element_cell')}
                value={phrase}
                onChange={e => setPhrase(e.target.value)}
              >
                <option value="">{t('artistic.kata_off_cell')}</option>
                {cells.map(c => (
                  <option key={c.id} value={c.id}>
                    {kataCellLabel(t, cells, c.id)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                aria-label={t('artistic.report_phrase')}
                placeholder={t('artistic.report_phrase_off')}
                value={phrase}
                onChange={e => setPhrase(e.target.value)}
              />
            )}
          </div>
          {station && (
            <>
              <div className="artistic-field artistic-field--narrow">
                <span className="artistic-field-label" aria-hidden="true">
                  {t('artistic.report_time')}
                </span>
                <input
                  aria-label={t('artistic.report_time')}
                  placeholder={t('artistic.report_time_hint')}
                  value={time}
                  onChange={e => setTime(e.target.value)}
                />
              </div>
              <div className="artistic-field">
                <span className="artistic-field-label" aria-hidden="true">
                  {t('artistic.card_color')}
                </span>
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
              </div>
            </>
          )}
          <div className="artistic-field artistic-field--grow">
            <span className="artistic-field-label" aria-hidden="true">
              {t('artistic.card_reason')}
            </span>
            <select
              aria-label={t('artistic.card_reason')}
              value={reason || reasons[0] || ''}
              onChange={e => setReason(e.target.value)}
            >
              {reasons.map(r => (
                <option key={r} value={r}>
                  {reasonLabel(r)}
                </option>
              ))}
            </select>
          </div>
          {station && (
            <Button type="submit" variant="warning">
              {t('artistic.report_card')}
            </Button>
          )}
          <Button
            type={station ? 'button' : 'submit'}
            disabled={voteBlocked}
            onClick={station ? () => openVote(fault) : undefined}
          >
            {t('artistic.vote_open')}
          </Button>
        </form>
      )}

      <h4 className="artistic-subhead">{t('artistic.incidents')}</h4>
      {d.incidents.length === 0 ? (
        <p className="artistic-empty">{t('artistic.no_incident')}</p>
      ) : (
        <div className="artistic-table-wrap">
          <table className="table artistic-table">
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
                    {reasonLabel(i.reason)}
                    {cells
                      ? ` (${programLabel(t, i.program)}, ${
                          i.phraseId
                            ? kataCellLabel(t, cells, i.phraseId)
                            : t('artistic.kata_off_cell')
                        })`
                      : i.phraseId
                        ? ` (${i.phraseId})`
                        : ` (${t('artistic.report_phrase_off')})`}
                  </td>
                  <td>
                    <span className={`artistic-card-dot is-${i.color}`} aria-hidden="true" />
                    {t(`artistic.color_${i.color}`)}
                  </td>
                  <td className="artistic-num">{fmtClock(i.elapsedMs)}</td>
                  <td className="artistic-num">
                    {i.supporters ?? '—'}/{d.threshold}
                    {i.vote && i.status !== 'rejected' && (
                      <small className="artistic-muted">
                        {' '}
                        {t(i.vote.open ? 'artistic.vote' : 'artistic.vote_closed')}
                        {i.vote.tally &&
                          ` : ${VOTE_CHOICES.map(
                            c => `${t(`artistic.vote_${c}`)} ${i.vote!.tally![c]}`
                          ).join(', ')}`}
                        {voteFirst(i) && ` : ${t('artistic.vote_first')}`}
                      </small>
                    )}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        i.status === 'accepted'
                          ? 'badge-success'
                          : i.status === 'rejected'
                            ? 'badge-danger'
                            : 'badge-warning'
                      }`}
                    >
                      {t(`artistic.incident_${i.status}`)}
                    </span>
                  </td>
                  <td className="artistic-actions">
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
                          size="sm"
                          variant="success"
                          disabled={!i.thresholdMet || voteFirst(i)}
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
                          size="sm"
                          variant="danger"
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
                        {!i.vote?.open && i.status !== 'accepted' && (
                          <Button size="sm" onClick={() => openVote(i)}>
                            {t('artistic.vote_open')}
                          </Button>
                        )}
                        {/* Juge sans tablette : le poste porte sa voix, au nom du juge choisi */}
                        {station &&
                          i.vote?.open &&
                          VOTE_CHOICES.map(choice => (
                            <Button
                              key={choice}
                              size="sm"
                              disabled={!author}
                              onClick={() =>
                                void run('castArtisticVote', {
                                  ...base,
                                  incidentId: i.incidentId,
                                  judgeId: author,
                                  choice,
                                })
                              }
                            >
                              {t(`artistic.vote_${choice}`)} ({judgeLabel(author)})
                            </Button>
                          ))}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {station && d.canReopen && (
        <div className="artistic-toolbar">
          <div className="artistic-field">
            <span className="artistic-field-label" aria-hidden="true">
              {t('artistic.reopen_reason')}
            </span>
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
          </div>
          <Button
            variant="warning"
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
        </div>
      )}
    </section>
  );
};

export default DeliberationPanel;
