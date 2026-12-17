/**
 * BPM - Escrime - Écran d'une épreuve artistique (épique #2302, docs/adr/0088, 0087)
 * Jury, prestations, bulletins, pénalités décidées, classement. Client du contrat : aucune règle
 * de calcul, tout vient de `getArtisticState`.
 * Licensed under GPL-3.0
 */
import React, { useMemo, useState } from 'react';
import type { Competition } from '../../../shared/types';
import { useTranslation } from '../../hooks/useTranslation';
import { useArtisticState, type ArtisticStateDTO } from '../../hooks/useArtisticState';
import { Button } from '../common/Button';

type Performance = ArtisticStateDTO['performances'][number];
type Difficulty = 'simple' | 'complex' | 'advanced';
type Program = 'single' | 'technique' | 'free';

interface PhraseRow {
  difficulty: Difficulty;
  mark: string;
}

const toMark = (v: string): number | null => (v.trim() === '' ? null : Number(v.replace(',', '.')));
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));

const ArtisticView: React.FC<{ competition: Competition }> = ({ competition }) => {
  const { t } = useTranslation();
  const { state, profiles, run } = useArtisticState(competition.id);
  const [title, setTitle] = useState('');
  const [judgeCount, setJudgeCount] = useState(5);
  const [perfId, setPerfId] = useState('');
  const [judgeId, setJudgeId] = useState('');
  const [program, setProgram] = useState<Program | ''>('');
  const [rows, setRows] = useState<PhraseRow[]>([{ difficulty: 'simple', mark: '' }]);
  const [criteria, setCriteria] = useState<Record<string, string>>({});
  const [penalty, setPenalty] = useState('');

  const profile = useMemo(
    () => profiles.find(p => p.id === state?.profile?.profileId),
    [profiles, state]
  );
  if (!state || !profile) return <div className="artistic-view" aria-busy="true" />;

  const perfs = state.performances;
  const chosen: Performance | undefined = perfs.find(p => p.performanceId === perfId);
  const judges = state.jury?.judgeIds ?? [];
  const chosenProgram = (program || profile.programs[0]) as Program;
  const rank = new Map(state.ranking.map(r => [r.id, r]));
  const titleOf = (id: string) => perfs.find(p => p.performanceId === id)?.title ?? id;

  const submitBallot = async () => {
    if (!chosen || !judgeId) return;
    const out = await run('submitArtisticBallot', {
      competitionId: competition.id,
      performanceId: chosen.performanceId,
      program: chosenProgram,
      judgeId,
      phrases: rows.map((r, i) => ({
        phraseId: `p${i + 1}`,
        difficulty: r.difficulty,
        mark: toMark(r.mark),
      })),
      criteria: Object.fromEntries(
        profile.artisticCriteria.map(c => [c, toMark(criteria[c] ?? '')])
      ),
    });
    if (out) setRows([{ difficulty: 'simple', mark: '' }]);
  };

  return (
    <div className="artistic-view">
      <header className="artistic-header">
        <h2>{competition.title}</h2>
        <p>
          {profile.label}
          {profile.unconfirmed.length > 0 && (
            <strong className="artistic-provisional"> — {t('artistic.provisional')}</strong>
          )}
        </p>
      </header>

      <section aria-labelledby="artistic-jury">
        <h3 id="artistic-jury">{t('artistic.jury')}</h3>
        <p>{judges.length > 0 ? judges.join(', ') : t('artistic.jury_none')}</p>
        <label>
          {t('artistic.judge_count')}
          <input
            type="number"
            min={1}
            max={20}
            value={judgeCount}
            onChange={e => setJudgeCount(Number(e.target.value))}
          />
        </label>
        <Button
          onClick={() =>
            void run('composeArtisticJury', {
              competitionId: competition.id,
              judgeIds: Array.from({ length: judgeCount }, (_, i) => `J${i + 1}`),
              presidentId: 'J1',
            })
          }
        >
          {t('artistic.compose_jury')}
        </Button>
      </section>

      <section aria-labelledby="artistic-perfs">
        <h3 id="artistic-perfs">{t('artistic.performances')}</h3>
        <form
          onSubmit={e => {
            e.preventDefault();
            if (!title.trim()) return;
            void run('registerArtisticPerformance', {
              competitionId: competition.id,
              title: title.trim(),
              fencerIds: [],
            }).then(() => setTitle(''));
          }}
        >
          <input
            aria-label={t('artistic.performance_title')}
            value={title}
            onChange={e => setTitle(e.target.value)}
          />
          <Button type="submit">{t('artistic.add_performance')}</Button>
        </form>
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t('artistic.performance_title')}</th>
              <th scope="col">{t('artistic.status')}</th>
              <th scope="col">{t('artistic.ballots')}</th>
              <th scope="col">{t('artistic.score')}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {perfs.map(p => (
              <tr key={p.performanceId}>
                <td>{p.order}</td>
                <td>{p.title}</td>
                <td>{t(`artistic.status_${p.status}`)}</td>
                <td>{p.ballots.length}</td>
                <td>
                  {p.score?.status === 'eliminated'
                    ? t('artistic.eliminated')
                    : p.score?.final != null
                      ? fmt(p.score.final)
                      : t('artistic.incomplete')}
                </td>
                <td>
                  {p.nextStatus && (
                    <Button
                      onClick={() =>
                        void run('changeArtisticPerformanceStatus', {
                          competitionId: competition.id,
                          performanceId: p.performanceId,
                          status: p.nextStatus as never,
                        })
                      }
                    >
                      {t(`artistic.status_${p.nextStatus}`)}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="artistic-ballot">
        <h3 id="artistic-ballot">{t('artistic.ballot')}</h3>
        <select
          aria-label={t('artistic.performances')}
          value={perfId}
          onChange={e => setPerfId(e.target.value)}
        >
          <option value="">—</option>
          {perfs.map(p => (
            <option key={p.performanceId} value={p.performanceId}>
              {p.order}. {p.title}
            </option>
          ))}
        </select>
        <select
          aria-label={t('artistic.judge')}
          value={judgeId}
          onChange={e => setJudgeId(e.target.value)}
        >
          <option value="">—</option>
          {judges.map(j => (
            <option key={j} value={j}>
              {j}
            </option>
          ))}
        </select>
        {profile.programs.length > 1 && (
          <select
            aria-label={t('artistic.program')}
            value={chosenProgram}
            onChange={e => setProgram(e.target.value as Program)}
          >
            {profile.programs.map(p => (
              <option key={p} value={p}>
                {t(`artistic.program_${p}`)}
              </option>
            ))}
          </select>
        )}
        {rows.map((r, i) => (
          <div key={i} className="artistic-phrase">
            <span>{t('artistic.phrase', { n: i + 1 })}</span>
            <select
              aria-label={t('artistic.difficulty')}
              value={r.difficulty}
              onChange={e =>
                setRows(
                  rows.map((x, j) =>
                    j === i ? { ...x, difficulty: e.target.value as Difficulty } : x
                  )
                )
              }
            >
              <option value="simple">{t('artistic.difficulty_simple')}</option>
              <option value="complex">{t('artistic.difficulty_complex')}</option>
              <option value="advanced">{t('artistic.difficulty_advanced')}</option>
            </select>
            <input
              aria-label={t('artistic.mark')}
              inputMode="decimal"
              value={r.mark}
              onChange={e =>
                setRows(rows.map((x, j) => (j === i ? { ...x, mark: e.target.value } : x)))
              }
            />
          </div>
        ))}
        <Button onClick={() => setRows([...rows, { difficulty: 'simple', mark: '' }])}>
          {t('artistic.add_phrase')}
        </Button>
        {chosenProgram !== 'technique' &&
          profile.artisticCriteria.map(c => (
            <label key={c}>
              {t(`artistic.criterion_${c}`)}
              <input
                inputMode="decimal"
                value={criteria[c] ?? ''}
                onChange={e => setCriteria({ ...criteria, [c]: e.target.value })}
              />
            </label>
          ))}
        <Button onClick={() => void submitBallot()} disabled={!chosen || !judgeId}>
          {t('artistic.submit_ballot')}
        </Button>
      </section>

      <section aria-labelledby="artistic-penalty">
        <h3 id="artistic-penalty">{t('artistic.penalty')}</h3>
        <input
          aria-label={t('artistic.penalty_points')}
          inputMode="decimal"
          value={penalty}
          onChange={e => setPenalty(e.target.value)}
        />
        <Button
          disabled={!chosen || penalty.trim() === ''}
          onClick={() =>
            chosen &&
            void run('decideArtisticPenalty', {
              competitionId: competition.id,
              performanceId: chosen.performanceId,
              points: toMark(penalty) ?? 0,
            }).then(() => setPenalty(''))
          }
        >
          {t('artistic.decide_penalty')}
        </Button>
      </section>

      <section aria-labelledby="artistic-ranking">
        <h3 id="artistic-ranking">{t('artistic.ranking')}</h3>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('artistic.rank')}</th>
              <th scope="col">{t('artistic.performance_title')}</th>
              <th scope="col">{t('artistic.score')}</th>
              <th scope="col">{t('artistic.penalty')}</th>
            </tr>
          </thead>
          <tbody>
            {state.ranking.map(r => {
              const p = perfs.find(x => x.performanceId === r.id);
              return (
                <tr key={r.id}>
                  <td>
                    {r.rank}
                    {r.juryRequired ? ` (${t('artistic.jury_decides')})` : ''}
                  </td>
                  <td>{titleOf(r.id)}</td>
                  <td>{fmt(r.final)}</td>
                  <td>{fmt(p?.score?.penalty ?? 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rank.size === 0 && <p>{t('artistic.no_ranking')}</p>}
      </section>
    </div>
  );
};

export default ArtisticView;
