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
  Play,
  Printer,
  ShieldAlert,
  Trophy,
  Users,
} from 'lucide-react';
import {
  exportArtisticToPDF,
  outputArtisticBook,
  printArtisticHTML,
  saveArtisticHTML,
  type ArtisticSheetKind,
} from '../../../shared/utils/pdfExport/artisticPdf';
import { usePlatform } from '../../platform/PlatformContext';
import { DATA_FILE_FILTERS, saveDataFile } from '../../api/filesApi';
import ArtisticRemote from './ArtisticRemote';
import ArtisticParticipants from './ArtisticParticipants';
import ArtisticJuryFields from './ArtisticJuryFields';
import { ArtisticJuryMembers, JudgeLinkFields } from './ArtisticJuryMembers';
import {
  fencerNames,
  useArtisticFencers,
  useArtisticReferees,
} from '../../hooks/useArtisticFencers';
import { juryOfCount } from '../../../shared/domain/artistic/participants';
import JudgeSheet from './JudgeSheet';
import { profileOf } from './profileOf';
import { formsText, useChoreImport } from './choreImport';
import { programLabel } from './kataLabels';
import { ballotLabelsOf } from './ballotLabels';
import ElementDeclaration from './ElementDeclaration';
import TimekeeperPanel from './TimekeeperPanel';
import DeliberationPanel from './DeliberationPanel';
import ArtisticNav, { type ArtisticTab } from './ArtisticNav';
import ArtisticJournal from './ArtisticJournal';
import ArtisticTieBreak from './ArtisticTieBreak';
import ArtisticFiles from './ArtisticFiles';
import ArtisticRunningOrder from './ArtisticRunningOrder';
import { statusBadge } from './statusBadge';
import {
  canCorrectPerformance,
  hasLeft,
  SCOPE_STATUSES,
  type ResultsScope,
} from '../../../shared/domain/artistic/performanceStatus';
import { blankProgramsOf } from '../../../shared/domain/artistic/blankSheet';
import { canChangePassage, currentPerformanceOf } from '../../../shared/domain/artistic/passages';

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
  const { fencers, reload: reloadFencers } = useArtisticFencers(competition.id);
  const [judgeCount, setJudgeCount] = useState(5);
  const [presidentScores, setPresidentScores] = useState(true);
  // Recomposer garde le jury en place : sa taille, et le président noteur ou non
  const jury = state?.jury;
  const juryPresidentScores = jury ? jury.judgeIds.includes(jury.presidentId ?? '') : true;
  useEffect(() => {
    setPresidentScores(juryPresidentScores);
  }, [juryPresidentScores]);
  const jurySize = jury?.judgeIds.length;
  useEffect(() => {
    if (jurySize) setJudgeCount(jurySize);
  }, [jurySize]);
  // Compte lié à chaque juge du jury à composer (ADR-0097 § 5) : numéro de juge → compte
  const [links, setLinks] = useState<Record<string, string>>({});
  const juryAccounts = state?.jury?.accounts;
  useEffect(() => {
    setLinks(Object.fromEntries((juryAccounts ?? []).map(l => [l.judgeId, l.accountId])));
  }, [juryAccounts]);
  // Arbitre tenant la place de chaque juge (ADR-0127 § 8) : numéro de juge → arbitre inscrit
  const referees = useArtisticReferees(competition.id);
  const [refereeLinks, setRefereeLinks] = useState<Record<string, string>>({});
  const juryReferees = jury?.referees;
  useEffect(() => {
    setRefereeLinks(Object.fromEntries((juryReferees ?? []).map(l => [l.judgeId, l.refereeId])));
  }, [juryReferees]);
  const [tab, setTab] = useState<ArtisticTab>('competition');
  const [perfId, setPerfId] = useState('');
  const [judgeId, setJudgeId] = useState('');
  const [program, setProgram] = useState<Program | ''>('');
  const [penalty, setPenalty] = useState('');
  const [scope, setScope] = useState<ResultsScope>('validated');
  const [sheet, setSheet] = useState<ArtisticSheetKind | 'book'>('ranking');
  const [sheetPerf, setSheetPerf] = useState('');
  const [sheetJudge, setSheetJudge] = useState('');

  const profile = useMemo(() => profileOf(state, profiles), [profiles, state]);
  if (!state || !profile) return <div className="artistic-view" aria-busy="true" />;

  const perfs = state.performances;
  const chosen: Performance | undefined = perfs.find(p => p.performanceId === perfId);
  const judges = state.jury?.judgeIds ?? [];
  // Feuille « bulletin » : un seul juge à la fois ; un juge remplacé garde son bulletin
  const ballotJudges = [
    ...new Set([...judges, ...perfs.flatMap(p => p.ballots.map(b => b.judgeId))]),
  ];
  const ballotJudge = ballotJudges.includes(sheetJudge) ? sheetJudge : (ballotJudges[0] ?? '');
  // « Détail » : prestations de la portée ; feuille papier : non sorties, ou sans prestation (ADR-0128 § 8)
  const blank = sheet === 'blank';
  const sheetPerfs = perfs.filter(p =>
    blank ? !hasLeft(p.status) : SCOPE_STATUSES[scope].includes(p.status)
  );
  const sheetChoice =
    blank && (sheetPerf === NO_PERFORMANCE || sheetPerfs.length === 0)
      ? NO_PERFORMANCE
      : sheetPerfs.some(p => p.performanceId === sheetPerf)
        ? sheetPerf
        : '';
  // Jury à composer : les liens ne valent que pour les juges qui existent encore
  const newJury = juryOfCount(judgeCount, presidentScores);
  const newJudgeIds = newJury.judgeIds;
  const chosenLinks = newJudgeIds.flatMap(judgeId =>
    links[judgeId] ? [{ judgeId, accountId: links[judgeId] }] : []
  );
  // Un arbitre désinscrit depuis ne bloque pas la recomposition
  const chosenReferees = newJudgeIds.flatMap(judgeId =>
    referees.some(r => r.id === refereeLinks[judgeId])
      ? [{ judgeId, refereeId: refereeLinks[judgeId] }]
      : []
  );
  const linkedLogin = (judgeId: string): string | undefined => {
    const accountId = juryAccounts?.find(l => l.judgeId === judgeId)?.accountId;
    return accounts.find(a => a.accountId === accountId)?.login;
  };
  // Nom du juge : résolu ici seulement, jamais par le moteur, la tablette ni le public (ADR-0127 § 8)
  const judgeDetails = (judgeId: string): string[] =>
    [
      fencerNames(
        (jury?.referees ?? []).filter(l => l.judgeId === judgeId).map(l => l.refereeId),
        referees
      ),
      linkedLogin(judgeId),
    ].filter((x): x is string => !!x);
  const judgeLabel = (judgeId: string): string => [judgeId, ...judgeDetails(judgeId)].join(' — ');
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
  const names = (p: Performance) =>
    p.fencerIds.length > 0 && (
      <small className="artistic-muted"> {fencerNames(p.fencerIds, fencers)}</small>
    );
  const declaredForms = (p: Performance) =>
    p.declared?.cells && (
      <small className="artistic-muted">
        {' '}
        {t('artistic.declared_forms', { forms: formsText(p.declared.cells) })}
      </small>
    );

  return (
    // `.main` est un flex en ligne : colonne propre, onglets en barre au-dessus du contenu
    <div className="artistic-screen">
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
          <ArtisticParticipants
            competitionId={competition.id}
            profile={profile}
            performances={perfs}
            fencers={fencers}
            reloadFencers={reloadFencers}
            run={run}
            chore={chore}
          />
        )}
        {activeTab === 'order' && (
          <ArtisticRunningOrder
            competitionId={competition.id}
            performances={perfs}
            names={names}
            run={run}
          />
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
            {jury && judges.length > 0 ? (
              <ArtisticJuryMembers
                competitionId={competition.id}
                jury={jury}
                detailsOf={judgeDetails}
              />
            ) : (
              <p className="artistic-empty">{t('artistic.jury_none')}</p>
            )}
            <ArtisticJuryFields
              count={judgeCount}
              presidentScores={presidentScores}
              onCount={setJudgeCount}
              onPresidentScores={setPresidentScores}
            />
            <div className="artistic-toolbar">
              <Button
                onClick={() =>
                  void run('composeArtisticJury', {
                    competitionId: competition.id,
                    judgeIds: newJudgeIds,
                    presidentId: newJury.presidentId,
                    ...(chosenLinks.length > 0 ? { accounts: chosenLinks } : {}),
                    ...(chosenReferees.length > 0 ? { referees: chosenReferees } : {}),
                  })
                }
              >
                {t('artistic.compose_jury')}
              </Button>
            </div>
            <JudgeLinkFields
              legend={t('phases.referees')}
              hint={t('artistic.judge_referees_hint')}
              label={t('referee.arbitre')}
              noneLabel={t('tableauReferee.none')}
              judgeIds={newJudgeIds}
              options={referees.map(r => ({ id: r.id, text: fencerNames([r.id], referees) }))}
              links={refereeLinks}
              onChange={setRefereeLinks}
            />
            <JudgeLinkFields
              legend={t('artistic.judge_accounts')}
              hint={t('artistic.judge_accounts_hint')}
              label={t('artistic.judge_account')}
              noneLabel={t('artistic.judge_account_none')}
              judgeIds={newJudgeIds}
              options={accounts.map(a => ({ id: a.accountId, text: a.login }))}
              links={links}
              onChange={setLinks}
            />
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
                    {current.byPassage && `${t(`artistic.program_${current.program}`)} — `}
                    {t(`artistic.status_${current.status}`)}{' '}
                    <Button
                      size="sm"
                      onClick={() => {
                        setPerfId(current.performanceId);
                        if (current.byPassage && current.program) setProgram(current.program);
                      }}
                    >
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
                            {names(p)}
                            {declaredForms(p)}
                          </td>
                          <td>
                            <span className={`badge ${statusBadge(p.status)}`}>
                              {t(`artistic.status_${p.status}`)}
                            </span>
                            {p.byPassage &&
                              p.passages.some(x => x.nextStatus) &&
                              p.passages.map(x => (
                                <small key={x.program} className="artistic-muted artistic-line">
                                  {t(`artistic.program_${x.program}`)} :{' '}
                                  {t(`artistic.status_${x.status}`)}
                                </small>
                              ))}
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
                            {/* Deux programmes : on appelle un passage, pas la prestation (ADR-0127 § 6) */}
                            {p.passages?.map(
                              x =>
                                x.nextStatus && (
                                  <Button
                                    key={x.program}
                                    size="sm"
                                    onClick={() =>
                                      void run('changeArtisticPassageStatus', {
                                        competitionId: competition.id,
                                        performanceId: p.performanceId,
                                        program: x.program,
                                        status: x.nextStatus as never,
                                      })
                                    }
                                  >
                                    {t(`artistic.program_${x.program}`)} :{' '}
                                    {t(`artistic.status_${x.nextStatus}`)}
                                  </Button>
                                )
                            )}
                            {p.passages?.map(
                              x =>
                                canChangePassage(p, x.program, 'interrupted') && (
                                  <Button
                                    key={x.program}
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      void run('changeArtisticPassageStatus', {
                                        competitionId: competition.id,
                                        performanceId: p.performanceId,
                                        program: x.program,
                                        status: 'interrupted',
                                      })
                                    }
                                  >
                                    {t(`artistic.program_${x.program}`)} :{' '}
                                    {t('artistic.passage_interrupt')}
                                  </Button>
                                )
                            )}
                            {p.nextStatus && !p.passages?.some(x => x.nextStatus) && (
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
                        {judgeLabel(j)}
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
                judgeLabel={judgeLabel}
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
                          <td>
                            {titleOf(r.id)}
                            {p && names(p)}
                          </td>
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
                        <td>
                          {p.title}
                          {names(p)}
                        </td>
                        <td className="artistic-num">—</td>
                        <td className="artistic-num">{fmt(p.score?.penalty ?? 0)}</td>
                        <td className="artistic-actions">{correctButton(p)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <ArtisticTieBreak
              competitionId={competition.id}
              ranking={state.ranking}
              performances={perfs}
              run={run}
            />
            <div className="artistic-outputs">
              <ArtisticFiles competition={competition} fencers={fencers} />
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
                      onChange={e => setScope(e.target.value as ResultsScope)}
                    >
                      <option value="validated">{t('artistic.export_scope_validated')}</option>
                      <option value="published">{t('artistic.export_scope_published')}</option>
                    </select>
                  </div>
                  {(['csv', 'csv_detail', 'xlsx', 'xlsx_detail', 'json'] as const).map(format => (
                    <Button
                      key={format}
                      icon={<Icon icon={Download} />}
                      onClick={async () => {
                        const file = await resultsFile(format, scope);
                        if (!file) return;
                        await saveDataFile(platform, file, {
                          title: t(`artistic.export_${format}`),
                          filters:
                            DATA_FILE_FILTERS[format.split('_')[0] as 'csv' | 'xlsx' | 'json'],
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
                      onChange={e => setSheet(e.target.value as typeof sheet)}
                    >
                      {SHEET_KINDS.map(k => (
                        <option key={k} value={k}>
                          {t(`artistic.sheet_${k}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(blank || sheet === 'detail') && (
                    <div className="artistic-field">
                      <span className="artistic-field-label" aria-hidden="true">
                        {t('artistic.performances')}
                      </span>
                      <select
                        aria-label={t('artistic.performances')}
                        value={sheetChoice}
                        onChange={e => setSheetPerf(e.target.value)}
                      >
                        {(!blank || sheetPerfs.length > 0) && (
                          <option value="">{t('artistic.all_performances')}</option>
                        )}
                        {sheetPerfs.map(p => (
                          <option key={p.performanceId} value={p.performanceId}>
                            {p.order}. {p.title}
                          </option>
                        ))}
                        {blank && (
                          <option value={NO_PERFORMANCE}>{t('artistic.no_performance')}</option>
                        )}
                      </select>
                    </div>
                  )}
                  {sheet === 'ballot' && (
                    <div className="artistic-field">
                      <span className="artistic-field-label" aria-hidden="true">
                        {t('artistic.judge')}
                      </span>
                      <select
                        aria-label={t('artistic.judge')}
                        value={ballotJudge}
                        onChange={e => setSheetJudge(e.target.value)}
                      >
                        {ballotJudges.map(j => (
                          <option key={j} value={j}>
                            {judgeLabel(j)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {(['print', 'pdf', 'html'] as const).map(action => (
                    <Button
                      key={action}
                      icon={<Icon icon={action === 'print' ? Printer : FileDown} />}
                      onClick={async () => {
                        const optsOf = (kind: ArtisticSheetKind) => ({
                          logo: localStorage.getItem('bellepoule-logo'),
                          reasonLabel: (c: string) => t(`artistic.reason_${c}`),
                          programLabel: (p: string) =>
                            kind === 'order' || kind === 'blank'
                              ? t(`artistic.program_${p}`)
                              : programLabel(t, p),
                          statusLabel: (s: string) => t(`artistic.status_${s}`),
                          ...(kind === 'ballot' && { judgeId: ballotJudge }),
                          ...((kind === 'ballot' || kind === 'blank') && {
                            ballotLabels: ballotLabelsOf(t, profile, perfs),
                          }),
                        });
                        if (sheet === 'book') {
                          const order = await reportData('order');
                          const results = order && (await reportData(scope));
                          if (results) await outputArtisticBook(action, order, results, optsOf);
                          return;
                        }
                        const data = await reportData(blank || sheet === 'order' ? 'order' : scope);
                        if (!data) return;
                        await {
                          print: printArtisticHTML,
                          pdf: exportArtisticToPDF,
                          html: saveArtisticHTML,
                        }[action](sheet, data, {
                          ...optsOf(sheet),
                          ...(sheet === 'detail' && { performanceId: sheetChoice }),
                          ...(blank && {
                            performanceId: sheetChoice,
                            blank: {
                              programs: blankProgramsOf(profile),
                              withoutPerformance: sheetChoice === NO_PERFORMANCE,
                            },
                          }),
                        });
                      }}
                    >
                      {action === 'html' ? 'HTML' : t(`artistic.sheet_${action}`)}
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
            judgeDetails={judgeDetails}
            accounts={accounts}
          />
        )}
      </div>
    </div>
  );
};

const SHEET_KINDS: readonly (ArtisticSheetKind | 'book')[] = [
  'order',
  'ranking',
  'detail',
  'deliberation',
  'ballot',
  'blank',
  'book',
];

/** Choix « sans prestation » : une espace, jamais l'identifiant d'une prestation (contrat : rogné) */
const NO_PERFORMANCE = ' ';

export default ArtisticView;
