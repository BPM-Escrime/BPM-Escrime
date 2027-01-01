/**
 * BPM - Escrime - Écran d'une épreuve artistique (épique #2302, docs/adr/0088, 0087)
 * Sept onglets (docs/adr/0127 § 1) : compétition, participants, ordres de passage, appairage,
 * conduite, résultats, journal. Client du contrat : aucune règle de calcul, tout vient de
 * `getArtisticState`.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { Competition } from '../../../shared/types';
import { useTranslation } from '../../hooks/useTranslation';
import {
  useArtisticState,
  type ArtisticProfileDTO,
  type ArtisticStateDTO,
} from '../../hooks/useArtisticState';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import {
  ClipboardList,
  Download,
  FileDown,
  ListOrdered,
  Play,
  Plus,
  Printer,
  ShieldAlert,
  Trophy,
  Upload,
  Users,
} from 'lucide-react';
import {
  exportArtisticToPDF,
  printArtisticHTML,
  type ArtisticSheetKind,
} from '../../../shared/utils/pdfExport/artisticPdf';
import { usePlatform } from '../../platform/PlatformContext';
import { DATA_FILE_FILTERS, saveDataFile } from '../../api/filesApi';
import ArtisticRemote from './ArtisticRemote';
import JudgeSheet from './JudgeSheet';
import { profileOf } from './profileOf';
import { formsText, useChoreImport } from './choreImport';
import { programLabel } from './kataLabels';
import ElementDeclaration from './ElementDeclaration';
import TimekeeperPanel from './TimekeeperPanel';
import DeliberationPanel from './DeliberationPanel';
import ArtisticNav, { type ArtisticTab } from './ArtisticNav';
import ArtisticJournal from './ArtisticJournal';
import { canCorrectPerformance } from '../../../shared/domain/artistic/artisticState';
import { currentPerformanceOf } from '../../../shared/domain/artistic/publicView';

type Performance = ArtisticStateDTO['performances'][number];
type Program = ArtisticProfileDTO['programs'][number];

const toMark = (v: string): number | null => (v.trim() === '' ? null : Number(v.replace(',', '.')));
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));

const ArtisticView: React.FC<{ competition: Competition }> = ({ competition }) => {
  const { t } = useTranslation();
  const { state, profiles, accounts, run, resultsFile, reportData } = useArtisticState(
    competition.id
  );
  const platform = usePlatform();
  const chore = useChoreImport(competition.id, run);
  const [title, setTitle] = useState('');
  const [judgeCount, setJudgeCount] = useState(5);
  // Compte lié à chaque juge du jury à composer (ADR-0097 § 5) : numéro de juge → compte
  const [links, setLinks] = useState<Record<string, string>>({});
  const juryAccounts = state?.jury?.accounts;
  useEffect(() => {
    setLinks(Object.fromEntries((juryAccounts ?? []).map(l => [l.judgeId, l.accountId])));
  }, [juryAccounts]);
  const [tab, setTab] = useState<ArtisticTab>('competition');
  const [perfId, setPerfId] = useState('');
  const [judgeId, setJudgeId] = useState('');
  const [program, setProgram] = useState<Program | ''>('');
  const [penalty, setPenalty] = useState('');
  const [scope, setScope] = useState<'validated' | 'published'>('validated');
  const [sheet, setSheet] = useState<ArtisticSheetKind>('ranking');
  const [category, setCategory] = useState<'' | 'duel' | 'battle' | 'ensemble'>('');

  const profile = useMemo(() => profileOf(state, profiles), [profiles, state]);
  if (!state || !profile) return <div className="artistic-view" aria-busy="true" />;

  const perfs = state.performances;
  const chosen: Performance | undefined = perfs.find(p => p.performanceId === perfId);
  const judges = state.jury?.judgeIds ?? [];
  // Jury à composer : J1…Jn ; les liens ne valent que pour les juges qui existent encore
  const newJudgeIds = Array.from({ length: judgeCount }, (_, i) => `J${i + 1}`);
  const chosenLinks = newJudgeIds.flatMap(judgeId =>
    links[judgeId] ? [{ judgeId, accountId: links[judgeId] }] : []
  );
  const takenBy = (accountId: string): string | null =>
    newJudgeIds.find(j => links[j] === accountId) ?? null;
  const setLink = (judgeId: string, accountId: string) =>
    setLinks(prev => {
      const next = { ...prev };
      if (accountId) next[judgeId] = accountId;
      else delete next[judgeId];
      return next;
    });
  const linkedLogin = (judgeId: string): string | undefined => {
    const accountId = juryAccounts?.find(l => l.judgeId === judgeId)?.accountId;
    return accounts.find(a => a.accountId === accountId)?.login;
  };
  const laser = profile.discipline === 'laser_choreography';
  const chosenProgram = (program || profile.programs[0]) as Program;
  const rank = new Map(state.ranking.map(r => [r.id, r]));
  const titleOf = (id: string) => perfs.find(p => p.performanceId === id)?.title ?? id;
  const unranked = perfs.filter(p => p.status === 'validated' && !rank.has(p.performanceId));
  const correctButton = (p: Performance) =>
    canCorrectPerformance(p.status) && (
      <Button
        size="sm"
        aria-label={`${t('artistic.correct')} ${p.title}`}
        onClick={() => {
          setPerfId(p.performanceId);
          setTab('conduct');
        }}
      >
        {t('artistic.correct')}
      </Button>
    );

  const hasPerformances = perfs.length > 0;
  // Onglet fermé entre-temps : retour à la compétition
  const activeTab: ArtisticTab =
    !hasPerformances && (tab === 'order' || tab === 'conduct') ? 'competition' : tab;
  const current = currentPerformanceOf(perfs);
  const declaredForms = (p: Performance) =>
    p.declared?.cells && (
      <small className="artistic-muted">
        {' '}
        {t('artistic.declared_forms', { forms: formsText(p.declared.cells) })}
      </small>
    );

  return (
    <>
      <ArtisticNav
        title={competition.title}
        current={activeTab}
        hasPerformances={hasPerformances}
        onSelect={setTab}
      />
      <div className="artistic-view">
        {/* En-tête de tous les onglets : règlement et calcul provisoire toujours visibles */}
        <header className="artistic-header">
          <div className="artistic-header-main">
            <h2>{competition.title}</h2>
            <p className="artistic-header-sub">
              {profile.label}
              {profile.revision !== undefined && (
                <> — {t('rulesProfiles.revision', { n: profile.revision })}</>
              )}
            </p>
            {profile.unconfirmed.length > 0 && (
              <span className="badge badge-warning artistic-provisional">
                {t('artistic.provisional')}
              </span>
            )}
          </div>
          {activeTab === 'competition' && (
            <ul className="artistic-stats">
              <li>
                <strong>{perfs.length}</strong>
                <span>{t('artistic.performances')}</span>
              </li>
              <li>
                <strong>{judges.length}</strong>
                <span>{t('artistic.jury')}</span>
              </li>
              <li>
                <strong>{state.ranking.length}</strong>
                <span>{t('artistic.ranking')}</span>
              </li>
            </ul>
          )}
        </header>
        {activeTab === 'participants' && (
          <>
            <section className="artistic-card" aria-labelledby="artistic-perfs">
              <div className="artistic-card-head">
                <h3 id="artistic-perfs">
                  <Icon icon={ListOrdered} size={20} />
                  {t('artistic.performances')}
                </h3>
                <Button
                  icon={<Icon icon={Upload} />}
                  disabled={chore.busy}
                  onClick={() => void chore.importFiles()}
                >
                  {t('artistic.import_chore')}
                </Button>
              </div>
              {chore.report.length > 0 && (
                <ul className="artistic-hint" role="status">
                  {chore.report.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
              <form
                className="artistic-toolbar"
                onSubmit={e => {
                  e.preventDefault();
                  if (!title.trim()) return;
                  void run('registerArtisticPerformance', {
                    competitionId: competition.id,
                    title: title.trim(),
                    fencerIds: [],
                    ...(laser && category ? { category } : {}),
                  }).then(() => setTitle(''));
                }}
              >
                <div className="artistic-field artistic-field--grow">
                  <span className="artistic-field-label" aria-hidden="true">
                    {t('artistic.performance_title')}
                  </span>
                  <input
                    aria-label={t('artistic.performance_title')}
                    placeholder={t('artistic.performance_title_placeholder')}
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                  />
                </div>
                {laser && (
                  <div className="artistic-field">
                    <span className="artistic-field-label" aria-hidden="true">
                      {t('artistic.category')}
                    </span>
                    <select
                      aria-label={t('artistic.category')}
                      value={category}
                      onChange={e => setCategory(e.target.value as typeof category)}
                    >
                      <option value="">{t('artistic.category_none')}</option>
                      {(profile.categories ?? CATEGORIES).map(c => (
                        <option key={c.id} value={c.id}>
                          {c.label ?? t(`artistic.category_${c.id}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <Button type="submit" variant="primary" icon={<Icon icon={Plus} />}>
                  {t('artistic.add_performance')}
                </Button>
              </form>
              {perfs.length === 0 ? (
                <p className="artistic-empty">{t('artistic.no_performances')}</p>
              ) : (
                <div className="artistic-table-wrap">
                  <table className="table artistic-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">{t('artistic.performance_title')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {perfs.map(p => (
                        <tr key={p.performanceId}>
                          <td className="artistic-num">{p.order}</td>
                          <td>
                            {p.title}
                            {declaredForms(p)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
        {activeTab === 'order' && (
          <section className="artistic-card" aria-labelledby="artistic-order">
            <div className="artistic-card-head">
              <h3 id="artistic-order">
                <Icon icon={ListOrdered} size={20} />
                {t('artistic.tab_order')}
              </h3>
            </div>
            <div className="artistic-table-wrap">
              <table className="table artistic-table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">{t('artistic.performance_title')}</th>
                    <th scope="col">{t('artistic.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {perfs.map(p => (
                    <tr key={p.performanceId}>
                      <td className="artistic-num">{p.order}</td>
                      <td>{p.title}</td>
                      <td>
                        <span className={`badge ${statusBadge(p.status)}`}>
                          {t(`artistic.status_${p.status}`)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {/* Toujours monté : le serveur distant garde son état d'un onglet à l'autre */}
        <div hidden={activeTab !== 'pairing'}>
          <ArtisticRemote competition={competition} />
        </div>
        {activeTab === 'pairing' && (
          <section className="artistic-card" aria-labelledby="artistic-jury">
            <div className="artistic-card-head">
              <h3 id="artistic-jury">
                <Icon icon={Users} size={20} />
                {t('artistic.jury')}
              </h3>
            </div>
            {judges.length > 0 ? (
              <ul className="artistic-chips">
                {judges.map(j => (
                  <li
                    key={j}
                    className={j === state.jury?.presidentId ? 'is-president' : undefined}
                  >
                    {j}
                    {j === state.jury?.presidentId && <small> ({t('artistic.president')})</small>}
                    {linkedLogin(j) && <small> — {linkedLogin(j)}</small>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="artistic-empty">{t('artistic.jury_none')}</p>
            )}
            <div className="artistic-toolbar">
              <label className="artistic-field artistic-field--narrow">
                <span className="artistic-field-label">{t('artistic.judge_count')}</span>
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
                    judgeIds: newJudgeIds,
                    presidentId: 'J1',
                    ...(chosenLinks.length > 0 ? { accounts: chosenLinks } : {}),
                  })
                }
              >
                {t('artistic.compose_jury')}
              </Button>
            </div>
            {accounts.length > 0 && (
              <fieldset className="artistic-links">
                <legend>{t('artistic.judge_accounts')}</legend>
                <p className="artistic-hint">{t('artistic.judge_accounts_hint')}</p>
                {newJudgeIds.map(j => (
                  <label key={j} className="artistic-field artistic-field--inline">
                    <span className="artistic-field-label">{j}</span>
                    <select
                      value={links[j] ?? ''}
                      onChange={e => setLink(j, e.target.value)}
                      aria-label={`${t('artistic.judge_account')} ${j}`}
                    >
                      <option value="">{t('artistic.judge_account_none')}</option>
                      {accounts.map(a => (
                        <option
                          key={a.accountId}
                          value={a.accountId}
                          disabled={takenBy(a.accountId) !== null && takenBy(a.accountId) !== j}
                        >
                          {a.login}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </fieldset>
            )}
          </section>
        )}
        {activeTab === 'conduct' && (
          <>
            <section className="artistic-card" aria-labelledby="artistic-conduct">
              <div className="artistic-card-head">
                <h3 id="artistic-conduct">
                  <Icon icon={Play} size={20} />
                  {t('artistic.tab_conduct')}
                </h3>
              </div>
              <p className="artistic-current" role="status">
                {current ? (
                  <>
                    {t('artistic.current_performance')} <strong>{current.title}</strong> —{' '}
                    {t(`artistic.status_${current.status}`)}{' '}
                    <Button size="sm" onClick={() => setPerfId(current.performanceId)}>
                      {t('artistic.select_current')}
                    </Button>
                  </>
                ) : (
                  t('artistic.no_current_performance')
                )}
              </p>
              {perfs.length === 0 ? (
                <p className="artistic-empty">{t('artistic.no_performances')}</p>
              ) : (
                <div className="artistic-table-wrap">
                  <table className="table artistic-table">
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
                        <tr
                          key={p.performanceId}
                          className={p.performanceId === perfId ? 'is-selected' : undefined}
                          aria-current={p.performanceId === perfId ? 'true' : undefined}
                        >
                          <td className="artistic-num">{p.order}</td>
                          <td>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="artistic-pick"
                              aria-pressed={p.performanceId === perfId}
                              onClick={() => setPerfId(p.performanceId)}
                            >
                              {p.title}
                            </Button>
                            {declaredForms(p)}
                          </td>
                          <td>
                            <span className={`badge ${statusBadge(p.status)}`}>
                              {t(`artistic.status_${p.status}`)}
                            </span>
                          </td>
                          <td className="artistic-num">
                            {p.ballots.length}
                            {p.ballots.length > 0 && (
                              <small className="artistic-muted">
                                {' '}
                                {t('artistic.ballots_closed', {
                                  n: p.ballots.filter(b => b.closed).length,
                                })}
                              </small>
                            )}
                          </td>
                          <td className="artistic-num">
                            {p.score?.status === 'eliminated' ? (
                              <span className="badge badge-danger">{t('artistic.eliminated')}</span>
                            ) : p.score?.final != null ? (
                              <strong>{fmt(p.score.final)}</strong>
                            ) : (
                              <span className="artistic-muted">{t('artistic.incomplete')}</span>
                            )}
                          </td>
                          <td className="artistic-actions">
                            {p.nextStatus && (
                              <Button
                                size="sm"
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
                </div>
              )}
            </section>

            <section className="artistic-card" aria-labelledby="artistic-ballot">
              <div className="artistic-card-head">
                <h3 id="artistic-ballot">
                  <Icon icon={ClipboardList} size={20} />
                  {t('artistic.ballot')}
                </h3>
              </div>
              <div className="artistic-toolbar">
                <div className="artistic-field artistic-field--grow">
                  <span className="artistic-field-label" aria-hidden="true">
                    {t('artistic.performances')}
                  </span>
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
                </div>
                <div className="artistic-field">
                  <span className="artistic-field-label" aria-hidden="true">
                    {t('artistic.judge')}
                  </span>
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
                </div>
                {profile.programs.length > 1 && (
                  <div className="artistic-field">
                    <span className="artistic-field-label" aria-hidden="true">
                      {t('artistic.program')}
                    </span>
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
                  </div>
                )}
              </div>
              {chosen && judgeId ? (
                <JudgeSheet
                  key={`${chosen.performanceId}:${judgeId}:${chosenProgram}`}
                  competitionId={competition.id}
                  performance={chosen}
                  judgeId={judgeId}
                  program={chosenProgram}
                  profile={profile}
                  run={run as never}
                />
              ) : (
                <p className="artistic-empty">{t('artistic.pick_performance')}</p>
              )}
            </section>

            {chosen && profile.scoreFormulaId === 'laser_elements_art20' && (
              <ElementDeclaration
                key={`e:${chosen.performanceId}:${chosen.elements.length}`}
                competitionId={competition.id}
                performance={chosen}
                technicalMax={profile.technicalMax ?? 0}
                run={run as never}
              />
            )}

            {laser && chosen && chosen.category && (
              <TimekeeperPanel
                key={chosen.performanceId}
                competitionId={competition.id}
                performance={chosen}
                run={run as never}
              />
            )}

            {chosen && judges.length > 0 && (
              <DeliberationPanel
                key={`d:${chosen.performanceId}`}
                competitionId={competition.id}
                performance={chosen}
                program={chosenProgram}
                judges={judges}
                viewerJudgeId={judgeId || undefined}
                cells={profile.kata?.cells}
                run={run as never}
              />
            )}

            <section className="artistic-card" aria-labelledby="artistic-penalty">
              <div className="artistic-card-head">
                <h3 id="artistic-penalty">
                  <Icon icon={ShieldAlert} size={20} />
                  {t('artistic.penalty')}
                </h3>
              </div>
              <div className="artistic-toolbar">
                <div className="artistic-field artistic-field--narrow">
                  <span className="artistic-field-label" aria-hidden="true">
                    {t('artistic.penalty_points')}
                  </span>
                  <input
                    aria-label={t('artistic.penalty_points')}
                    inputMode="decimal"
                    value={penalty}
                    onChange={e => setPenalty(e.target.value)}
                  />
                </div>
                <Button
                  variant="warning"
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
              </div>
              {!chosen && <p className="artistic-hint">{t('artistic.pick_penalty_performance')}</p>}
            </section>
          </>
        )}
        {activeTab === 'results' && (
          <section className="artistic-card" aria-labelledby="artistic-ranking">
            <div className="artistic-card-head">
              <h3 id="artistic-ranking">
                <Icon icon={Trophy} size={20} />
                {t('artistic.ranking')}
              </h3>
            </div>
            {rank.size === 0 && unranked.length === 0 ? (
              <p className="artistic-empty">{t('artistic.no_ranking')}</p>
            ) : (
              <div className="artistic-table-wrap">
                <table className="table artistic-table">
                  <thead>
                    <tr>
                      <th scope="col">{t('artistic.rank')}</th>
                      <th scope="col">{t('artistic.performance_title')}</th>
                      <th scope="col">{t('artistic.score')}</th>
                      <th scope="col">{t('artistic.penalty')}</th>
                      <th scope="col" />
                    </tr>
                  </thead>
                  <tbody>
                    {state.ranking.map(r => {
                      const p = perfs.find(x => x.performanceId === r.id);
                      return (
                        <tr
                          key={r.id}
                          className={r.rank <= 3 ? `artistic-podium-${r.rank}` : undefined}
                        >
                          <td className="artistic-num">
                            <span className="artistic-rank">{r.rank}</span>
                            {r.juryRequired && (
                              <small className="artistic-muted">
                                {' '}
                                ({t('artistic.jury_decides')})
                              </small>
                            )}
                          </td>
                          <td>{titleOf(r.id)}</td>
                          <td className="artistic-num">
                            <strong>{fmt(r.final)}</strong>
                          </td>
                          <td className="artistic-num">{fmt(p?.score?.penalty ?? 0)}</td>
                          <td className="artistic-actions">
                            {/* Réouverture, bulletin corrigé, clôture : dans Conduite (ADR-0127 § 13) */}
                            {p && correctButton(p)}
                          </td>
                        </tr>
                      );
                    })}
                    {/* Validée sans note finale (carton noir, notes incomplètes) : à corriger aussi */}
                    {unranked.map(p => (
                      <tr key={p.performanceId}>
                        <td className="artistic-num">—</td>
                        <td>{p.title}</td>
                        <td className="artistic-num">—</td>
                        <td className="artistic-num">{fmt(p.score?.penalty ?? 0)}</td>
                        <td className="artistic-actions">{correctButton(p)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="artistic-outputs">
              <div className="artistic-group" role="group" aria-label={t('artistic.exports')}>
                <h4>{t('artistic.exports')}</h4>
                <div className="artistic-toolbar">
                  <div className="artistic-field">
                    <span className="artistic-field-label" aria-hidden="true">
                      {t('artistic.export_scope')}
                    </span>
                    <select
                      aria-label={t('artistic.export_scope')}
                      value={scope}
                      onChange={e => setScope(e.target.value as 'validated' | 'published')}
                    >
                      <option value="validated">{t('artistic.export_scope_validated')}</option>
                      <option value="published">{t('artistic.export_scope_published')}</option>
                    </select>
                  </div>
                  {(['csv', 'csv_detail', 'json'] as const).map(format => (
                    <Button
                      key={format}
                      icon={<Icon icon={Download} />}
                      onClick={async () => {
                        const file = await resultsFile(format, scope);
                        if (!file) return;
                        await saveDataFile(platform, file, {
                          title: t(`artistic.export_${format}`),
                          filters:
                            format === 'json' ? DATA_FILE_FILTERS.json : DATA_FILE_FILTERS.csv,
                        });
                      }}
                    >
                      {t(`artistic.export_${format}`)}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="artistic-group" role="group" aria-label={t('artistic.prints')}>
                <h4>{t('artistic.prints')}</h4>
                <div className="artistic-toolbar">
                  <div className="artistic-field">
                    <span className="artistic-field-label" aria-hidden="true">
                      {t('artistic.sheet_kind')}
                    </span>
                    <select
                      aria-label={t('artistic.sheet_kind')}
                      value={sheet}
                      onChange={e => setSheet(e.target.value as ArtisticSheetKind)}
                    >
                      {SHEET_KINDS.map(k => (
                        <option key={k} value={k}>
                          {t(`artistic.sheet_${k}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(['print', 'pdf'] as const).map(action => (
                    <Button
                      key={action}
                      icon={<Icon icon={action === 'print' ? Printer : FileDown} />}
                      onClick={async () => {
                        const data = await reportData(scope);
                        if (!data) return;
                        const opts = {
                          reasonLabel: (c: string) => t(`artistic.reason_${c}`),
                          programLabel: (p: string) => programLabel(t, p),
                        };
                        await (action === 'print' ? printArtisticHTML : exportArtisticToPDF)(
                          sheet,
                          data,
                          opts
                        );
                      }}
                    >
                      {t(`artistic.sheet_${action}`)}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}
        {activeTab === 'journal' && (
          <ArtisticJournal
            competitionId={competition.id}
            performances={perfs}
            accountLogin={linkedLogin}
            accounts={accounts}
          />
        )}
      </div>
    </>
  );
};

/** Teinte de la pastille d'état d'une prestation (présentation seule). */
const statusBadge = (status: string): string =>
  status === 'running'
    ? 'badge-info'
    : ['called', 'ready', 'interrupted', 'deliberating'].includes(status)
      ? 'badge-warning'
      : ['finished', 'validated', 'published'].includes(status)
        ? 'badge-success'
        : ['withdrawn', 'excluded', 'cancelled'].includes(status)
          ? 'badge-danger'
          : 'artistic-badge-neutral';

/** Catégories d'un profil publié ; un règlement générique donne les siennes */
const CATEGORIES: NonNullable<ArtisticProfileDTO['categories']> = [
  { id: 'duel' },
  { id: 'battle' },
  { id: 'ensemble' },
];

const SHEET_KINDS: readonly ArtisticSheetKind[] = ['order', 'ranking', 'detail', 'deliberation'];

export default ArtisticView;
