/**
 * BPM - Escrime - Escrime artistique, côté commandes (épique #2302, docs/adr/0088, 0087)
 * Chaque commande écrit un fait au journal (recordEvents, même transaction que runCommand) ;
 * l'état est rejoué par shared/domain/artistic, jamais stocké ailleurs. Pas de règle de calcul ici.
 * Licensed under GPL-3.0
 */
import { randomUUID } from 'crypto';
import type { z } from 'zod';
import type { artisticOperations } from '../../../shared/api/contractArtistic';
import {
  ARTISTIC_EVENT,
  canChangeStatus,
  judgeScoreOf,
  canMark,
  isValidTimeEntry,
  divergenceOf,
  sheetOf,
  timingRulesOf,
  groupIncidents,
  resultsCsvOf,
  resultsDetailCsvOf,
  resultsReportOf,
  type ResultsScope,
  penaltyTotalsOf,
  rulingPenaltyOf,
  viewerRestrictedOf,
  incidentIdOf,
  penaltyReasonsOf,
  proposedPenaltyOf,
  rulingsMapOf,
  thresholdMet,
  thresholdOf,
  planChoreImport,
  TIMING_PENALTY_ROUNDING_UNCONFIRMED,
  nextStatusOf,
  canReopenPerformance,
  isPerformanceOpen,
  isValidTieDecision,
  type PerformanceStatus,
  nextOrderOf,
  silentPresidentOf,
  getArtisticProfile,
  getOfficialRules,
  isScorableRules,
  rulesOf,
  rulesReasonsOf,
  rulesReasonLabelsOf,
  rulesSheetOf,
  rulesTimingLimitsOf,
  formulaReasonOf,
  normalizeBallot,
  rulesScaleOf,
  scorableOfficialRules,
  checkElements,
  canDeclareElements,
  listArtisticProfiles as listProfiles,
  programsOf,
  standingsOf,
  type ArtisticConfig,
  type ArtisticProfile,
  type ClassicalProgramResult,
  type ArtisticState,
  type LabelledReason,
  type RulesScale,
  type RulesProfile,
  type PerformanceCategory,
  type PerformanceState,
  type TimekeeperSheet,
  type TimingLimits,
  isTimingDecision,
} from '../../../shared/domain/artistic';
import { ChoreFormatError, readChoreFile } from '../../../shared/domain/choreography';
import { exportFileName } from '../../../shared/utils/fileNames';
import { getCompetitionOrThrow } from './competitions';
import { judgeLinksOf, refereeLinksOf } from './artisticJuryLinks';
import { CommandError, type CommandContext } from './context';
import { EVENT, recordEvents } from './eventLog';
import { declareArtisticChoreography, recordDeclaration } from './artisticDeclaration';
import { artisticStateOf as stateOf, requirePerformance } from './artisticJournal';
import { drawArtisticRunningOrder, setArtisticRunningOrder } from './artisticOrder';
import {
  isNetworkActor,
  juryAuthorOf,
  juryJudgeOf,
  keepJudges,
  requireOwnJudge,
  viewerOf,
  seesJuryReferees,
  visibleJudgeIds,
} from './artisticAccess';
import { canSeeCompetition, visibleCompetitions } from '../../../shared/domain/stations/accountsV2';

type Ops = typeof artisticOperations;
type In<N extends keyof Ops> = z.output<Ops[N]['input']>;
type Out<N extends keyof Ops> = z.output<Ops[N]['output']>;
type WriteIn<N extends keyof Ops> = Omit<In<N>, 'expectedRevision' | 'commandId'>;

/** Composition du jury sans les arbitres qui tiennent les places de juge (ADR-0097 § 3) */
function withoutRefereeIds<E extends { type: string; payload: Record<string, unknown> }>(e: E): E {
  if (e.type !== EVENT.juryComposed || !('refereeIds' in e.payload)) return e;
  const { refereeIds: _, ...payload } = e.payload;
  return { ...e, payload };
}

/**
 * Événements du journal lus par un compte du réseau (`getCompetitionEvents`, événements joints à
 * `revision_conflict`) : le bulletin d'un autre juge perd ses notes (phrases, critères, cellules), comme
 * dans l'état (ADR-0097 § 3) ; la composition du jury perd `refereeIds`, que seul le poste local lit
 * (ADR-0127 § 8) ; le reste du journal est inchangé.
 */
export function redactArtisticEvents<E extends { type: string; payload: Record<string, unknown> }>(
  ctx: CommandContext,
  competitionId: string,
  journal: readonly E[]
): E[] {
  const events = seesJuryReferees(ctx) ? journal : journal.map(withoutRefereeIds);
  if (!isNetworkActor(ctx) || !events.some(e => e.type === EVENT.ballotSubmitted)) {
    return [...events];
  }
  const visible = visibleJudgeIds(viewerOf(ctx, competitionId, stateOf(ctx, competitionId)));
  if (visible === 'all') return [...events];
  return events.map(e =>
    e.type === EVENT.ballotSubmitted && !visible.has(String(e.payload.judgeId))
      ? {
          ...e,
          payload: {
            ...e.payload,
            phrases: [],
            criteria: {},
            ...(e.payload.cells ? { cells: [] } : {}),
          },
        }
      : e
  );
}

/** Règlement générique de l'épreuve ; null : profil publié ou aucun profil */
function genericRulesOf({ profile: config }: ArtisticState) {
  const rules = config ? rulesOf(config) : undefined;
  if (!config || !rules) return null;
  const profile = rulesScaleOf(rules, config.rulesRevision);
  return { profile, rules, reasons: rulesReasonsOf(rules) };
}

function requireProfile(state: ArtisticState) {
  const generic = genericRulesOf(state);
  if (generic) return generic;
  const config = state.profile;
  const profile = config && !config.rules ? getArtisticProfile(config.profileId) : undefined;
  if (!profile) {
    throw new CommandError('artistic_profile_not_set', 'Profil de notation non posé');
  }
  const reasons: readonly LabelledReason[] = penaltyReasonsOf(profile.scoreFormulaId);
  return { profile, rules: null, reasons };
}

function requireOpen(status: PerformanceStatus) {
  if (!isPerformanceOpen(status)) {
    throw new CommandError('artistic_performance_closed', 'Prestation validée, publiée ou sortie');
  }
}

type KataDefinition = NonNullable<Out<'listArtisticProfiles'>[number]['kata']>;

/**
 * Barème de saisie rendu aux écrans : profil publié ou règlement générique (ADR-0125 § 5), avec ses
 * motifs de carton (ADR-0127 § 10)
 */
function definitionOf(
  p: ArtisticProfile | RulesScale,
  reasons: readonly LabelledReason[]
): NonNullable<Out<'listArtisticProfiles'>>[number] {
  return {
    id: p.id,
    version: p.version,
    discipline: p.discipline,
    scoreFormulaId: p.scoreFormulaId,
    label: p.label,
    source: p.source,
    allowsN3: p.allowsN3,
    programs: programsOf(p.scoreFormulaId),
    artisticCriteria: [...p.artisticCriteria],
    difficultyCoefficients: { ...p.difficultyCoefficients },
    phraseMax: p.phraseMax,
    artisticCriterionMax: p.artisticCriterionMax,
    ...(p.criterionStep === undefined ? {} : { criterionStep: p.criterionStep }),
    ...(p.technicalMax === undefined ? {} : { technicalMax: p.technicalMax }),
    unconfirmed: [...p.unconfirmed],
    reasons: reasons.map(r => ({ ...r })),
    ...('criteria' in p
      ? {
          ...(p.phraseMarks
            ? {
                phraseMarks: {
                  technique: { ...p.phraseMarks.technique },
                  free: { ...p.phraseMarks.free },
                },
              }
            : {}),
          ...(p.phraseCriteria
            ? {
                phraseCriteria: p.phraseCriteria.map(c => ({
                  ...c,
                  choices: c.choices.map(x => ({ ...x })),
                })),
              }
            : {}),
          ...(p.kata ? { kata: structuredClone(p.kata) as KataDefinition } : {}),
          ...(p.categories ? { categories: p.categories.map(c => ({ ...c })) } : {}),
          ...(p.componentMax ? { componentMax: { ...p.componentMax } } : {}),
          criteria: p.criteria.map(c => ({ ...c })),
          ...(p.difficultyLabels ? { difficultyLabels: { ...p.difficultyLabels } } : {}),
          ...(p.revision === undefined ? {} : { revision: p.revision }),
        }
      : {}),
  };
}

export function listArtisticProfiles(): Out<'listArtisticProfiles'> {
  return [
    ...listProfiles().map(p => definitionOf(p, penaltyReasonsOf(p.scoreFormulaId))),
    ...scorableOfficialRules().map(r => definitionOf(rulesScaleOf(r), rulesReasonsOf(r))),
  ];
}

type Visible = ReturnType<typeof visibleJudgeIds>;

/** Notes individuelles : seuls les juges visibles restent (ADR-0097 § 3) ; agrégats inchangés */
function onlyVisible<T extends { judges: ReadonlyArray<{ judgeId: string }>; dropped: unknown }>(
  r: T,
  visible: Visible
): T {
  if (visible === 'all') return r;
  return {
    ...r,
    judges: keepJudges(r.judges, visible),
    dropped: (r.dropped as string[]).filter(j => visible.has(j)),
  };
}

const plainProgram = (r: ClassicalProgramResult) => ({
  judges: r.judges.map(j => ({ ...j, missing: [...j.missing] })),
  dropped: [...r.dropped],
  score: r.score,
  meanTechnical: r.meanTechnical,
});

/** Rapport d'une portée avec participants nommés : source unique des fichiers et des feuilles. */
function reportOf(ctx: CommandContext, competitionId: string, scopeInput?: ResultsScope) {
  const competition = getCompetitionOrThrow(ctx, competitionId);
  const scope = scopeInput ?? 'validated';
  const state = stateOf(ctx, competition.id);
  const full = resultsReportOf(state, scope);
  // Un compte du réseau (hors Direction) ne lit que sa propre note : feuille et fichier partagent
  // ce filtre, ils ne peuvent pas diverger (ADR-0092 § 1, ADR-0097 § 3)
  const visible = visibleJudgeIds(viewerOf(ctx, competition.id, state));
  const report =
    visible === 'all'
      ? full
      : {
          ...full,
          rows: full.rows.map(r => ({
            ...r,
            programs: r.programs.map(g => onlyVisible({ ...g }, visible)),
          })),
        };
  const names = new Map(
    ctx.db
      .getFencersByCompetition(competition.id)
      .map(f => [f.id, `${f.firstName} ${f.lastName}`.trim()] as const)
  );
  const namesOf = (ids: readonly string[]) => ids.map(x => names.get(x) ?? x);
  return { competition, scope, report, namesOf, generic: genericRulesOf(state) };
}

export function getArtisticReport(
  ctx: CommandContext,
  input: In<'getArtisticReport'>
): Out<'getArtisticReport'> {
  const { competition, scope, report, namesOf, generic } = reportOf(
    ctx,
    input.competitionId,
    input.scope
  );
  return {
    competitionTitle: competition.title,
    profileId: report.profileId,
    rules: generic && {
      name: generic.profile.label,
      revision: generic.profile.revision ?? null,
      reasonLabels: { ...rulesReasonLabelsOf(generic.rules) },
      ...(generic.profile.componentMax
        ? { componentMax: { ...generic.profile.componentMax } }
        : {}),
    },
    scope,
    provisional: report.provisional,
    rows: report.rows.map(r => ({
      ...r,
      fencerIds: [...r.fencerIds],
      participants: namesOf(r.fencerIds),
      penalties: r.penalties.map(x => ({ ...x })),
      programs: r.programs.map(g => ({
        ...g,
        dropped: [...g.dropped],
        judges: g.judges.map(j => ({ ...j })),
      })),
      incidents: r.incidents.map(i => ({ ...i })),
    })),
  };
}

export function getArtisticResultsFile(
  ctx: CommandContext,
  input: In<'getArtisticResultsFile'>
): Out<'getArtisticResultsFile'> {
  const { competition, scope, report, namesOf } = reportOf(ctx, input.competitionId, input.scope);
  // Fichier complet (détail par juge) : poste et Direction ; un compte du réseau, seulement le publié
  const viewer = viewerOf(ctx, competition.id, stateOf(ctx, competition.id));
  if (viewer.kind === 'account' && scope !== 'published') {
    throw new CommandError(
      'permission_denied',
      'Fichier de résultats non publiés : réservé au poste et à la Direction technique'
    );
  }
  let text: string;
  let extension: string;
  if (input.format === 'json') {
    extension = 'json';
    text = JSON.stringify(
      {
        profileId: report.profileId,
        scope: report.scope,
        provisional: report.provisional,
        rows: report.rows.map(r => ({ ...r, participants: namesOf(r.fencerIds) })),
      },
      null,
      2
    );
  } else {
    extension = 'csv';
    text =
      '\uFEFF' +
      (input.format === 'csv'
        ? resultsCsvOf(report, ids => namesOf(ids).join(' + '))
        : resultsDetailCsvOf(report));
  }
  const suffix = input.format === 'csv_detail' ? '-detail' : '';
  return {
    fileName: exportFileName(
      ['Resultats', `artistique-${scope}${suffix}`, competition.title],
      extension,
      { fallback: 'Resultats-artistique' }
    ),
    content: Buffer.from(text, 'utf8').toString('base64'),
  };
}

export function getArtisticState(
  ctx: CommandContext,
  input: In<'getArtisticState'>
): Out<'getArtisticState'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const standings = standingsOf(state);
  const viewer = viewerOf(ctx, id, state);
  const visible = visibleJudgeIds(viewer);
  // Compte du réseau : tant que la prestation n'est pas validée, ni note finale ni moyenne (elles
  // laisseraient déduire la note d'un pair, ADR-0090 § 8) ; le classement ne compte que les
  // prestations validées ou publiées (ADR-0097 § 3)
  const generic = genericRulesOf(state);
  const settled = (status: string) => status === 'validated' || status === 'published';
  const hideAggregates = (perfId: string) =>
    viewer.kind === 'account' &&
    !settled(state.performances.find(p => p.performanceId === perfId)?.status ?? '');
  const noMeans = <T extends { score: number | null; meanTechnical: number | null }>(r: T): T => ({
    ...r,
    score: null,
    meanTechnical: null,
  });
  const programView = (perfId: string, r: ClassicalProgramResult | undefined) => {
    if (!r) return undefined;
    const plain = plainProgram(r);
    return onlyVisible(hideAggregates(perfId) ? noMeans(plain) : plain, visible);
  };
  return {
    profile: state.profile
      ? {
          profileId: state.profile.profileId,
          n3Enabled: state.profile.n3Enabled,
          dropExtremes: state.profile.dropExtremes,
          ...(generic ? { definition: definitionOf(generic.profile, generic.reasons) } : {}),
        }
      : null,
    jury: state.jury
      ? {
          judgeIds: [...state.jury.judgeIds],
          presidentId: state.jury.presidentId,
          accounts: Object.entries(state.jury.accounts).map(([judgeId, accountId]) => ({
            judgeId,
            accountId,
          })),
          // Arbitre de chaque juge : au poste seul, qui en résout le nom (ADR-0127 § 8)
          referees: seesJuryReferees(ctx)
            ? Object.entries(state.jury.referees).map(([judgeId, refereeId]) => ({
                judgeId,
                refereeId,
              }))
            : [],
        }
      : null,
    performances: state.performances.map(p => {
      const s = standings.performances.find(x => x.performanceId === p.performanceId);
      return {
        performanceId: p.performanceId,
        title: p.title,
        order: p.order,
        fencerIds: [...p.fencerIds],
        status: p.status,
        category: p.category,
        elements: p.elements.map(el => ({ ...el, cells: [...el.cells] })),
        format: p.format,
        canDeclareElements: canDeclareElements(p),
        declared: p.declared ? { ...p.declared } : null,
        nextStatus: nextStatusOf(p.status),
        ballots: p.ballots.map(b => ({
          program: b.program,
          judgeId: b.judgeId,
          ballotVersion: b.ballotVersion,
          closed: b.closed,
        })),
        penalties: p.penalties.map(({ id, points, eliminated }) => ({ id, points, eliminated })),
        score: s
          ? onlyVisible(
              {
                ...s.score,
                ...(hideAggregates(p.performanceId)
                  ? { meanTotal: null, meanN1: null, meanN2: null, final: null }
                  : {}),
                judges: s.score.judges.map(j => ({ ...j, missing: [...j.missing] })),
                dropped: [...s.score.dropped],
              },
              visible
            )
          : null,
        technique: programView(p.performanceId, s?.technique),
        free: programView(p.performanceId, s?.free),
        run1: programView(p.performanceId, s?.run1),
        run2: programView(p.performanceId, s?.run2),
      };
    }),
    ranking: standings.ranking.filter(r => !hideAggregates(r.id)).map(r => ({ ...r })),
  };
}

/**
 * Comptes qu'on peut lier à un juge (ADR-0097 § 5) : ceux qui voient l'épreuve, identifiant et
 * nom de connexion seulement. Poste sans comptes (tests, MCP, poste seul) : liste vide.
 */
export function listArtisticJudgeAccounts(
  ctx: CommandContext,
  input: In<'listArtisticJudgeAccounts'>
): Out<'listArtisticJudgeAccounts'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const accounts = ctx.station?.accounts?.list(false) ?? [];
  return accounts
    .filter(a => canSeeCompetition(visibleCompetitions(a), id))
    .map(a => ({ accountId: a.id, login: a.login }));
}

type BallotCells = NonNullable<Out<'getArtisticBallot'>['cells']>;

export function getArtisticBallot(
  ctx: CommandContext,
  input: In<'getArtisticBallot'>
): Out<'getArtisticBallot'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  requireOwnJudge(ctx, id, state, input.judgeId);
  const perf = requirePerformance(state, input.performanceId);
  const b = perf.ballots.find(x => x.program === input.program && x.judgeId === input.judgeId);
  return {
    ballotVersion: b?.ballotVersion ?? 0,
    closed: b?.closed ?? false,
    phrases: (b?.phrases ?? []).map(p => ({ ...p })),
    criteria: { ...(b?.criteria ?? {}) },
    ...(b?.cells ? { cells: structuredClone(b.cells) as BallotCells } : {}),
    // Ce juge et ce programme seulement : jamais le signalement d'un pair (ADR-0127 § 10)
    reports: perf.penaltyReports
      .filter(r => r.authorId === input.judgeId && r.program === input.program && !r.withdrawn)
      .map(({ reportId, phraseId, elapsedMs, color, reason }) => ({
        reportId,
        phraseId,
        elapsedMs,
        color,
        reason,
      })),
  };
}

/** Place de l'appelant dans le jury (ADR-0097 § 7) : liens du jury et compte de l'acteur, aucune note */
export function getArtisticSeat(
  ctx: CommandContext,
  input: In<'getArtisticSeat'>
): Out<'getArtisticSeat'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const viewer = viewerOf(ctx, id, state);
  if (viewer.kind === 'station') return { kind: 'station', judgeId: null, president: false };
  const judgeId = viewer.judgeId;
  const kind = viewer.kind === 'directorate' ? 'directorate' : judgeId ? 'judge' : 'none';
  return { kind, judgeId, president: judgeId !== null && judgeId === state.jury?.presidentId };
}

/**
 * Règlement générique à poser (ADR-0125 § 5) : un officiel est une constante du dépôt, désignée par
 * son identifiant ; un règlement personnalisé est copié en entier, avec sa révision. Refusé si la
 * saisie ne sait pas le noter de bout en bout.
 */
function frozenRulesOf(
  ctx: CommandContext,
  profileId: string
): Pick<ArtisticConfig, 'rules' | 'rulesRevision'> {
  const official = getOfficialRules(profileId);
  const personal = official ? null : ctx.db.rulesProfiles.get(profileId);
  const rules = official ?? personal?.document;
  if (!rules) throw new CommandError('artistic_profile_unknown', `Profil inconnu : ${profileId}`);
  if (!isScorableRules(rules)) {
    throw new CommandError('artistic_rules_unsupported', `Règlement non notable : ${rules.name}`);
  }
  return personal ? { rules, rulesRevision: personal.revision ?? 1 } : {};
}

export function setArtisticProfile(
  ctx: CommandContext,
  input: WriteIn<'setArtisticProfile'>
): Out<'setArtisticProfile'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const options = {
    profileId: input.profileId,
    n3Enabled: input.n3Enabled,
    dropExtremes: input.dropExtremes,
  };
  const published = getArtisticProfile(input.profileId);
  const config = published ? options : { ...options, ...frozenRulesOf(ctx, input.profileId) };
  const extremesAllowed =
    published?.extremesRemovalAllowed ?? rulesOf(config)?.jury.extremesRemovalAllowed;
  if ((config.n3Enabled && !published?.allowsN3) || (config.dropExtremes && !extremesAllowed)) {
    throw new CommandError('artistic_config_refused', 'Configuration refusée par le profil');
  }
  const state = stateOf(ctx, id);
  if (state.performances.length > 0) {
    throw new CommandError('artistic_profile_locked', 'Profil figé : une prestation est inscrite');
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [{ type: EVENT.profileSet, payload: config }]);
  return { dryRun: false };
}

export function declareArtisticElements(
  ctx: CommandContext,
  input: WriteIn<'declareArtisticElements'>
): Out<'declareArtisticElements'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { profile } = requireProfile(state);
  if (profile.scoreFormulaId !== 'laser_elements_art20') {
    throw new CommandError('artistic_elements_unavailable', 'Profil sans éléments annoncés');
  }
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  if (!canDeclareElements(perf)) {
    throw new CommandError('artistic_elements_locked', 'Prestation commencée ou bulletin reçu');
  }
  const elements = input.elements.map((el, i) => ({ elementId: `e${i + 1}`, ...el }));
  const issue = checkElements(elements);
  if (issue) throw new CommandError('artistic_elements_invalid', `Déclaration refusée : ${issue}`);
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.elementsDeclared,
      payload: {
        performanceId: input.performanceId,
        elements,
        ...(input.format ? { format: input.format } : {}),
      },
    },
  ]);
  return { dryRun: false };
}

export function registerArtisticPerformance(
  ctx: CommandContext,
  input: WriteIn<'registerArtisticPerformance'>
): Out<'registerArtisticPerformance'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { profile } = requireProfile(state);
  const allowed = categoriesOf(profile);
  if (input.category && allowed && !allowed.includes(input.category)) {
    throw new CommandError(
      'artistic_config_refused',
      `Catégorie absente du règlement : ${input.category}`
    );
  }
  if (input.dryRun) return { dryRun: true, performanceId: null };
  const performanceId = `perf_${randomUUID()}`;
  recordEvents(ctx, id, [
    {
      type: EVENT.performanceRegistered,
      payload: {
        performanceId,
        title: input.title,
        order: input.order ?? nextOrderOf(state.performances.map(p => p.order)),
        fencerIds: input.fencerIds,
        ...(input.category ? { category: input.category } : {}),
      },
    },
  ]);
  return { dryRun: false, performanceId };
}

/** Catégories d'un règlement générique chronométré ; aucune pour un Kata ; undefined : les trois du laser */
const categoriesOf = (p: ArtisticProfile | RulesScale): PerformanceCategory[] | undefined =>
  'categories' in p ? p.categories?.map(c => c.id) : undefined;

/** Texte UTF-8 d'un contenu base64 (BOM conservé : le lecteur le retire) */
function decodeChoreContent(content: string): string {
  return Buffer.from(content, 'base64').toString('utf8');
}

export function importArtisticChoreography(
  ctx: CommandContext,
  input: WriteIn<'importArtisticChoreography'>
): Out<'importArtisticChoreography'> {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const state = stateOf(ctx, comp.id);
  const { profile } = requireProfile(state);
  const target = input.performanceId ? requirePerformance(state, input.performanceId) : undefined;
  if (target && input.title !== undefined) {
    throw new CommandError('invalid_input', 'Une prestation déjà inscrite garde son titre');
  }
  let file;
  try {
    file = readChoreFile(decodeChoreContent(input.content));
  } catch (e) {
    if (e instanceof ChoreFormatError) {
      throw new CommandError('invalid_file', `Fichier .chore illisible (${e.reason})`);
    }
    throw e;
  }
  const plan = planChoreImport(
    file.project,
    ctx.db.getFencersByCompetition(comp.id).map(f => ({ id: f.id, license: f.license })),
    input.title,
    {
      document: file.document,
      discipline: profile.discipline,
      ...('kata' in profile ? { cellIds: profile.kata?.cells.map(c => c.id) } : {}),
      categories: categoriesOf(profile),
      target,
    }
  );
  const summary = {
    title: plan.title,
    category: plan.category,
    declared: { ...plan.declared },
    matchedFighters: plan.fencerIds.length,
    unmatchedFighters: plan.unmatched,
    warnings: [...plan.warnings],
  };
  if (target) {
    // Aucun tireur retrouvé : participants inchangés
    const fencerIds = plan.fencerIds.length > 0 ? plan.fencerIds : undefined;
    recordDeclaration(ctx, comp.id, target, plan.declared, fencerIds, input.dryRun);
    const performanceId = input.dryRun ? null : target.performanceId;
    return { dryRun: input.dryRun === true, performanceId, ...summary };
  }
  if (input.dryRun) return { dryRun: true, performanceId: null, ...summary };
  const performanceId = `perf_${randomUUID()}`;
  recordEvents(ctx, comp.id, [
    {
      type: EVENT.performanceRegistered,
      payload: {
        performanceId,
        title: plan.title,
        order: nextOrderOf(state.performances.map(p => p.order)),
        fencerIds: [...plan.fencerIds],
        ...(plan.category ? { category: plan.category } : {}),
        declared: { ...plan.declared },
      },
    },
  ]);
  return { dryRun: false, performanceId, ...summary };
}

export function composeArtisticJury(
  ctx: CommandContext,
  input: WriteIn<'composeArtisticJury'>
): Out<'composeArtisticJury'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const judgeIds = [...new Set(input.judgeIds)];
  const accountIds = judgeLinksOf(
    judgeIds,
    (input.accounts ?? []).map(l => [l.judgeId, l.accountId])
  );
  const refereeIds = refereeLinksOf(ctx, id, judgeIds, input.referees ?? []);
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.juryComposed,
      payload: {
        judgeIds,
        presidentId: input.presidentId ?? null,
        ...(Object.keys(accountIds).length > 0 ? { accountIds } : {}),
        ...(Object.keys(refereeIds).length > 0 ? { refereeIds } : {}),
      },
    },
  ]);
  // Jury recomposé : les codes des juges de l'ancienne composition tombent (ADR-0098 § 2)
  ctx.remote?.juryAccess?.(id)?.revokeCodes();
  return { dryRun: false };
}

export function submitArtisticBallot(
  ctx: CommandContext,
  input: WriteIn<'submitArtisticBallot'>
): Out<'submitArtisticBallot'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { profile, rules } = requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  if (!programsOf(profile.scoreFormulaId).includes(input.program)) {
    throw new CommandError('artistic_program_invalid', `Programme non prévu : ${input.program}`);
  }
  if (!state.jury || !state.jury.judgeIds.includes(input.judgeId)) {
    throw new CommandError(
      'artistic_judge_not_in_jury',
      state.jury ? `Juge absent du jury : ${input.judgeId}` : 'Jury non composé'
    );
  }
  requireOwnJudge(ctx, id, state, input.judgeId);
  const previous = perf.ballots.find(
    b => b.program === input.program && b.judgeId === input.judgeId
  );
  const ballotVersion = (previous?.ballotVersion ?? 0) + 1;
  if (input.dryRun) return { dryRun: true, ballotVersion };
  recordEvents(ctx, id, [
    {
      type: EVENT.ballotSubmitted,
      payload: {
        performanceId: input.performanceId,
        program: input.program,
        judgeId: input.judgeId,
        ...normalizeBallot(rules, input, perf.declared),
        ballotVersion,
      },
    },
  ]);
  return { dryRun: false, ballotVersion };
}

/** Chronométrage de la prestation : table du profil publié, ou règlement générique (ADR-0125) */
interface PerformanceTiming {
  readonly limits: TimingLimits;
  sheet(timekeeperId: string, now: number): TimekeeperSheet;
}

function timingOf(
  { profile, rules }: { profile: { id: string }; rules: RulesProfile | null },
  perf: PerformanceState
): PerformanceTiming | null {
  const { category } = perf;
  if (!category) return null;
  const facts = (keeper: string) => ({
    marks: perf.timeMarks.filter(m => m.timekeeperId === keeper),
    entry: perf.timeEntries.find(f => f.timekeeperId === keeper),
  });
  if (rules) {
    // Le classique générique donne des durées indicatives, sans chronométrage
    const limits = rules.mode === 'choreo' ? rulesTimingLimitsOf(rules, category) : null;
    return (
      limits && {
        limits,
        sheet: (keeper, now) => {
          const { marks, entry } = facts(keeper);
          return rulesSheetOf(rules, category, keeper, marks, now, entry);
        },
      }
    );
  }
  const timing = timingRulesOf(profile.id);
  return (
    timing && {
      limits: timing.categories[category],
      sheet: (keeper, now) => {
        const { marks, entry } = facts(keeper);
        return sheetOf(keeper, marks, timing, category, now, entry);
      },
    }
  );
}

function requireTiming(state: ArtisticState, performanceId: string) {
  const profile = requireProfile(state);
  const perf = requirePerformance(state, performanceId);
  const timing = timingOf(profile, perf);
  if (!timing) {
    throw new CommandError(
      'artistic_timing_unavailable',
      perf.category ? 'Le profil n’a pas de chronométrage' : 'Prestation sans catégorie'
    );
  }
  return { perf, timing };
}

export function markArtisticTime(
  ctx: CommandContext,
  input: WriteIn<'markArtisticTime'>
): Out<'markArtisticTime'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { perf } = requireTiming(state, input.performanceId);
  requireOpen(perf.status);
  const mine = perf.timeMarks.filter(m => m.timekeeperId === input.timekeeperId);
  const entered = perf.timeEntries.some(f => f.timekeeperId === input.timekeeperId);
  if (entered || !canMark(mine, input.kind)) {
    throw new CommandError(
      'artistic_time_mark_invalid',
      `Relevé « ${input.kind} » hors séquence pour ${input.timekeeperId}`
    );
  }
  if (input.dryRun) return { dryRun: true, at: null };
  // Horloge du moteur : seule autorité de temps (un chronométreur n'envoie pas d'heure).
  const at = Date.now();
  recordEvents(ctx, id, [
    {
      type: EVENT.timeMarked,
      payload: {
        performanceId: input.performanceId,
        timekeeperId: input.timekeeperId,
        kind: input.kind,
        at,
        ...(input.kind === 'opposition_start' && input.fighters
          ? { fighters: input.fighters }
          : {}),
      },
    },
  ]);
  return { dryRun: false, at };
}

function timekeeperFacts(
  ctx: CommandContext,
  input: { competitionId: string; performanceId: string; timekeeperId: string }
) {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const { perf } = requireTiming(stateOf(ctx, id), input.performanceId);
  requireOpen(perf.status);
  const active = [...perf.timeMarks, ...perf.timeEntries].some(
    f => f.timekeeperId === input.timekeeperId
  );
  return { id, active };
}

export function voidArtisticTimeMarks(
  ctx: CommandContext,
  input: WriteIn<'voidArtisticTimeMarks'>
): Out<'voidArtisticTimeMarks'> {
  const { id, active } = timekeeperFacts(ctx, input);
  if (!active) {
    throw new CommandError(
      'artistic_time_mark_invalid',
      `Aucun relevé à annuler pour ${input.timekeeperId}`
    );
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.timeMarksVoided,
      payload: {
        performanceId: input.performanceId,
        timekeeperId: input.timekeeperId,
        scope: input.scope,
      },
    },
  ]);
  return { dryRun: false };
}

export function setArtisticTime(
  ctx: CommandContext,
  input: WriteIn<'setArtisticTime'>
): Out<'setArtisticTime'> {
  const { id, active } = timekeeperFacts(ctx, input);
  if (active) {
    throw new CommandError(
      'artistic_time_mark_invalid',
      `Remettre à zéro avant de saisir les temps de ${input.timekeeperId}`
    );
  }
  if (!isValidTimeEntry(input)) {
    throw new CommandError('artistic_time_mark_invalid', 'Opposition plus longue que la durée');
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.timeEntered,
      payload: {
        performanceId: input.performanceId,
        timekeeperId: input.timekeeperId,
        durationMs: input.durationMs,
        oppositionMs: input.oppositionMs,
      },
    },
  ]);
  return { dryRun: false };
}

export function getArtisticTiming(
  ctx: CommandContext,
  input: In<'getArtisticTiming'>
): Out<'getArtisticTiming'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const profile = requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  const now = Date.now();
  const timing = timingOf(profile, perf);
  const category = perf.category;
  if (!timing) {
    return {
      serverNow: now,
      category,
      limits: null,
      timekeepers: [],
      divergence: null,
      provisional: false,
    };
  }
  const ids = [...new Set([...perf.timeMarks, ...perf.timeEntries].map(f => f.timekeeperId))];
  const sheets = ids.map(t => timing.sheet(t, now));
  return {
    serverNow: now,
    category,
    limits: { ...timing.limits },
    timekeepers: sheets.map(s => ({
      ...s,
      violations: s.violations.map(v => ({ ...v })),
      proposals: s.proposals.map(p => ({ ...p })),
    })),
    divergence: divergenceOf(sheets),
    provisional: TIMING_PENALTY_ROUNDING_UNCONFIRMED,
  };
}

export function closeArtisticBallot(
  ctx: CommandContext,
  input: WriteIn<'closeArtisticBallot'>
): Out<'closeArtisticBallot'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  requireOwnJudge(ctx, id, state, input.judgeId);
  const ballot = perf.ballots.find(b => b.program === input.program && b.judgeId === input.judgeId);
  if (!ballot) {
    throw new CommandError(
      'artistic_ballot_not_found',
      `Aucun bulletin de ${input.judgeId} (${input.program})`
    );
  }
  const standing = standingsOf(state).performances.find(
    x => x.performanceId === input.performanceId
  );
  const mine = judgeScoreOf(standing, input.program, input.judgeId);
  if (mine?.status !== 'complete') {
    throw new CommandError(
      'artistic_ballot_incomplete',
      `Bulletin incomplet : ${(mine?.missing ?? []).join(', ') || 'rien de noté'}`
    );
  }
  if (input.dryRun || ballot.closed) {
    return { dryRun: input.dryRun === true, ballotVersion: ballot.ballotVersion };
  }
  recordEvents(ctx, id, [
    {
      type: EVENT.ballotClosed,
      payload: {
        performanceId: input.performanceId,
        program: input.program,
        judgeId: input.judgeId,
        ballotVersion: ballot.ballotVersion,
      },
    },
  ]);
  return { dryRun: false, ballotVersion: ballot.ballotVersion };
}

/**
 * Pénalité de durée ou d'opposition d'un règlement générique : le moteur relit l'écart du
 * chronométreur retenu et en tire le montant (docs/adr/0125 § 6, 0090 § 4) ; 0 point annule.
 * null : décision ordinaire, au montant donné.
 */
function formulaDecisionOf(
  state: ArtisticState,
  input: Pick<
    WriteIn<'decideArtisticPenalty'>,
    'performanceId' | 'decisionId' | 'timekeeperId' | 'points'
  >
): { points: number; reason: string; measure: number } | null {
  const { rules } = requireProfile(state);
  if (!rules?.formulaPenalties.length || !input.decisionId?.startsWith('time:')) return null;
  const reason = formulaReasonOf(rules, input.decisionId);
  if (reason && input.points === 0) return null;
  const { timing } = requireTiming(state, input.performanceId);
  const proposal =
    input.timekeeperId === undefined
      ? undefined
      : timing
          .sheet(input.timekeeperId, Date.now())
          .proposals.find(p => p.decisionId === input.decisionId);
  if (!reason || proposal?.measure === undefined) {
    throw new CommandError(
      'artistic_penalty_reason_invalid',
      `Aucun écart relevé pour ${input.decisionId}`
    );
  }
  return { points: proposal.points, reason, measure: proposal.measure };
}

export function decideArtisticPenalty(
  ctx: CommandContext,
  input: WriteIn<'decideArtisticPenalty'>
): Out<'decideArtisticPenalty'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  requireProfile(state);
  requireOpen(requirePerformance(state, input.performanceId).status);
  if (input.decisionId?.startsWith('inc:')) {
    throw new CommandError(
      'artistic_config_refused',
      'Identifiant réservé aux incidents (decideArtisticIncident)'
    );
  }
  const formula = formulaDecisionOf(state, input);
  if (input.dryRun) return { dryRun: true, decisionId: input.decisionId ?? null };
  const decisionId = input.decisionId ?? `pen_${randomUUID()}`;
  recordEvents(ctx, id, [
    {
      type: EVENT.penaltyDecided,
      payload: {
        performanceId: input.performanceId,
        decisionId,
        points: input.points,
        // Annuler une décision de temps (0 point) n'élimine jamais (docs/adr/0088)
        eliminated:
          formula === null &&
          input.eliminated === true &&
          !(input.points === 0 && isTimingDecision(decisionId)),
        ...formula,
      },
    },
  ]);
  return { dryRun: false, decisionId };
}

/** Juge du jury : seul un juge composé signale (docs/adr/0090) */
function requireJuror(state: ArtisticState, judgeId: string) {
  if (!state.jury?.judgeIds.includes(judgeId)) {
    throw new CommandError('artistic_judge_not_in_jury', `Juge absent du jury : ${judgeId}`);
  }
}

function requireReason(state: ArtisticState, reason: string) {
  if (!requireProfile(state).reasons.some(r => r.code === reason)) {
    throw new CommandError('artistic_penalty_reason_invalid', `Motif inconnu : ${reason}`);
  }
}

export function reportArtisticPenalty(
  ctx: CommandContext,
  input: WriteIn<'reportArtisticPenalty'>
): Out<'reportArtisticPenalty'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const { profile } = requireProfile(state);
  requireOpen(requirePerformance(state, input.performanceId).status);
  requireJuror(state, input.authorId);
  requireOwnJudge(ctx, id, state, input.authorId);
  if (!programsOf(profile.scoreFormulaId).includes(input.program)) {
    throw new CommandError('artistic_program_invalid', `Programme non prévu : ${input.program}`);
  }
  requireReason(state, input.reason);
  const phraseId = input.phraseId ?? null;
  const incidentId = incidentIdOf({ program: input.program, phraseId, reason: input.reason });
  if (input.dryRun) return { dryRun: true, reportId: null, incidentId };
  const reportId = `rep_${randomUUID()}`;
  recordEvents(ctx, id, [
    {
      type: EVENT.penaltyReported,
      payload: {
        performanceId: input.performanceId,
        reportId,
        program: input.program,
        phraseId,
        elapsedMs: input.elapsedMs ?? null,
        color: input.color,
        reason: input.reason,
        authorId: input.authorId,
      },
    },
  ]);
  return { dryRun: false, reportId, incidentId };
}

export function correctArtisticPenaltyReport(
  ctx: CommandContext,
  input: WriteIn<'correctArtisticPenaltyReport'>
): Out<'correctArtisticPenaltyReport'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  const report = perf.penaltyReports.find(r => r.reportId === input.reportId);
  if (!report) {
    throw new CommandError(
      'artistic_report_not_found',
      `Signalement introuvable : ${input.reportId}`
    );
  }
  if (report.authorId !== input.authorId) {
    throw new CommandError('artistic_report_forbidden', 'Signalement d’un autre juge');
  }
  requireOwnJudge(ctx, id, state, input.authorId);
  if (input.reason !== undefined) requireReason(state, input.reason);
  const next = {
    program: report.program,
    phraseId: input.phraseId === undefined ? report.phraseId : input.phraseId,
    reason: input.reason ?? report.reason,
  };
  const incidentId = incidentIdOf(next);
  if (input.dryRun) return { dryRun: true, incidentId };
  recordEvents(ctx, id, [
    {
      type: EVENT.penaltyReportRevised,
      payload: {
        performanceId: input.performanceId,
        reportId: input.reportId,
        ...(input.phraseId === undefined ? {} : { phraseId: input.phraseId }),
        ...(input.elapsedMs === undefined ? {} : { elapsedMs: input.elapsedMs }),
        ...(input.color === undefined ? {} : { color: input.color }),
        ...(input.reason === undefined ? {} : { reason: input.reason }),
        ...(input.withdrawn === undefined ? {} : { withdrawn: input.withdrawn }),
      },
    },
  ]);
  return { dryRun: false, incidentId };
}

/**
 * Autorité d'une décision d'incident. Juré connecté par code : seul le président du jury tranche
 * et lit la délibération ; l'autorité journalisée est son auteur `jury:<judgeId>`, jamais la valeur
 * envoyée (ADR-0098 §§ 4 et 5). Poste et comptes : l'autorité déclarée.
 */
function juryAuthority(ctx: CommandContext, state: ArtisticState, declared: string): string {
  const judge = juryJudgeOf(ctx);
  if (judge === null) return declared;
  if (!state.jury || state.jury.presidentId !== judge) {
    throw new CommandError(
      'artistic_judge_forbidden',
      'Seul le président du jury voit la délibération et tranche les incidents'
    );
  }
  return juryAuthorOf(judge);
}

export function decideArtisticIncident(
  ctx: CommandContext,
  input: WriteIn<'decideArtisticIncident'>
): Out<'decideArtisticIncident'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const authorityId = juryAuthority(ctx, state, input.authorityId);
  const { profile, reasons } = requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  requireOpen(perf.status);
  const incident = groupIncidents(perf.penaltyReports, rulingsMapOf(perf)).find(
    i => i.incidentId === input.incidentId
  );
  if (!incident) {
    throw new CommandError(
      'artistic_incident_not_found',
      `Incident introuvable : ${input.incidentId}`
    );
  }
  let points = 0;
  let eliminated = false;
  if (input.accepted) {
    if (!thresholdMet(incident, state.jury?.judgeIds ?? [], profile.scoreFormulaId)) {
      throw new CommandError(
        'artistic_incident_threshold_not_met',
        'Seuil de juges non atteint pour accepter l’incident'
      );
    }
    const proposed = proposedPenaltyOf(reasons, incident);
    const ruled = rulingPenaltyOf(proposed, input);
    if (!ruled) {
      throw new CommandError(
        'artistic_incident_points_required',
        'Motif libre : points à fixer par l’autorité'
      );
    }
    points = ruled.points;
    eliminated = ruled.eliminated;
  }
  const outcome = input.accepted ? 'accepted' : 'rejected';
  if (input.dryRun) return { dryRun: true, outcome, points, eliminated };
  recordEvents(ctx, id, [
    {
      type: EVENT.incidentDecided,
      payload: {
        performanceId: input.performanceId,
        incidentId: input.incidentId,
        outcome,
        points,
        eliminated,
        authorityId,
      },
    },
  ]);
  return { dryRun: false, outcome, points, eliminated };
}

export function reopenArtisticPerformance(
  ctx: CommandContext,
  input: WriteIn<'reopenArtisticPerformance'>
): Out<'reopenArtisticPerformance'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  if (!canReopenPerformance(perf.status)) {
    throw new CommandError('artistic_reopen_refused', `Réouverture refusée : ${perf.status}`);
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.performanceReopened,
      payload: {
        performanceId: input.performanceId,
        reasonCode: input.reasonCode,
        authorityId: input.authorityId,
      },
    },
  ]);
  return { dryRun: false };
}

export function decideArtisticTie(
  ctx: CommandContext,
  input: WriteIn<'decideArtisticTie'>
): Out<'decideArtisticTie'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const statusOf = (perfId: string) =>
    state.performances.find(p => p.performanceId === perfId)?.status;
  if (!isValidTieDecision(input.performanceIds, standingsOf(state).ranking, statusOf)) {
    throw new CommandError(
      'artistic_tie_invalid',
      'Départage refusé : un groupe d’ex aequo entier, validé et non publié'
    );
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.tieDecided,
      payload: { performanceIds: input.performanceIds, authorityId: input.authorityId },
    },
  ]);
  return { dryRun: false };
}

export function getArtisticDeliberation(
  ctx: CommandContext,
  input: In<'getArtisticDeliberation'>
): Out<'getArtisticDeliberation'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  juryAuthority(ctx, state, '');
  const { profile, rules, reasons } = requireProfile(state);
  const perf = requirePerformance(state, input.performanceId);
  const formula = profile.scoreFormulaId;
  const jury = state.jury?.judgeIds ?? [];
  const standing = standingsOf(state).performances.find(
    x => x.performanceId === perf.performanceId
  );
  const programs = programsOf(formula);
  // Indépendance : un juge qui n'a pas clôturé tous ses bulletins ne voit pas les notes de ses pairs
  // Juge qui regarde (ADR-0097 § 3) : le poste et la Direction déclarent (`viewerJudgeId`) ; un
  // compte du réseau est le juge qui lui est lié, jamais celui qu'il déclare ; sans lien, il est
  // traité comme un juge qui n'a rien clos : aucune note de ses pairs.
  const who = viewerOf(ctx, id, state);
  const viewer = who.kind === 'account' ? (who.judgeId ?? undefined) : input.viewerJudgeId;
  const hasClosed = (judgeId: string | undefined) =>
    !viewerRestrictedOf(judgeId, jury, programs, perf.ballots);
  // Président qui ne note pas (ADR-0127 § 8) : sans bulletin à clore, il voit les juges qui ont clos
  // les leurs ; la note finale attend le dernier, elle laisserait déduire une note encore masquée
  const silent =
    who.kind === 'account' && who.judgeId !== null && who.judgeId === silentPresidentOf(state.jury);
  const viewerDone = silent
    ? jury.every(hasClosed)
    : who.kind === 'account' && who.judgeId === null
      ? false
      : hasClosed(viewer);
  // Notes individuelles des pairs : un compte du réseau ne les voit que s'il est lié au président
  // du jury et qu'il a clos ses bulletins (ADR-0097 § 3) ; poste et Direction : règle de l'ADR-0090
  const peersVisible =
    who.kind === 'account'
      ? viewerDone && who.judgeId !== null && who.judgeId === state.jury?.presidentId
      : viewerDone;
  const incidents = groupIncidents(perf.penaltyReports, rulingsMapOf(perf));
  const scoresVisible = (judgeId: string) =>
    silent ? hasClosed(judgeId) : peersVisible || judgeId === viewer;
  return {
    performanceId: perf.performanceId,
    status: perf.status,
    formula,
    juryCount: jury.length,
    threshold: thresholdOf(formula, jury.length),
    viewerRestricted: !viewerDone,
    open: isPerformanceOpen(perf.status),
    canReopen: canReopenPerformance(perf.status),
    reasons: reasons.map(r => ({ ...r })),
    judges: jury.map(judgeId => ({
      judgeId,
      isPresident: state.jury?.presidentId === judgeId,
      ballots: perf.ballots
        .filter(b => b.judgeId === judgeId)
        .map(b => ({ program: b.program, closed: b.closed, ballotVersion: b.ballotVersion })),
      scores: scoresVisible(judgeId)
        ? programs.flatMap(program => {
            const j = judgeScoreOf(standing, program, judgeId);
            return j ? [{ program, score: { ...j, missing: [...j.missing] } }] : [];
          })
        : null,
    })),
    incidents: incidents.map(i => {
      const proposed = proposedPenaltyOf(reasons, i);
      return {
        incidentId: i.incidentId,
        program: i.program,
        phraseId: i.phraseId,
        reason: i.reason,
        color: i.color,
        elapsedMs: i.elapsedMs,
        status: i.status,
        authors: [...i.authors],
        reports: i.reports.length,
        thresholdMet: thresholdMet(i, jury, formula),
        proposed: proposed ? { ...proposed } : null,
        ruling: i.ruling ? { ...i.ruling } : null,
      };
    }),
    counters: {
      reported: incidents.reduce((n, i) => n + i.reports.length, 0),
      // Règlement générique : le calcul borne une pénalité au nombre d'occurrences permis
      validatedPoints: rules
        ? (standing?.score.penalty ?? 0)
        : penaltyTotalsOf(perf.penalties).points,
      eliminated: penaltyTotalsOf(perf.penalties).eliminated,
      final: viewerDone ? (standing?.score.final ?? null) : null,
      provisional: standing?.score.provisional ?? false,
    },
  };
}

export function changeArtisticPerformanceStatus(
  ctx: CommandContext,
  input: WriteIn<'changeArtisticPerformanceStatus'>
): Out<'changeArtisticPerformanceStatus'> {
  const id = getCompetitionOrThrow(ctx, input.competitionId).id;
  const state = stateOf(ctx, id);
  const perf = requirePerformance(state, input.performanceId);
  if (!canChangeStatus(perf.status, input.status)) {
    throw new CommandError(
      'artistic_status_refused',
      `Changement refusé : ${perf.status} → ${input.status}`
    );
  }
  if (input.dryRun) return { dryRun: true };
  recordEvents(ctx, id, [
    {
      type: EVENT.statusChanged,
      payload: { performanceId: input.performanceId, status: input.status },
    },
  ]);
  return { dryRun: false };
}

const strip =
  <I extends { expectedRevision?: unknown; commandId?: unknown }, O>(
    f: (ctx: CommandContext, input: Omit<I, 'expectedRevision' | 'commandId'>) => O
  ) =>
  (ctx: CommandContext, { expectedRevision: _r, commandId: _c, ...input }: I): O =>
    f(ctx, input as Omit<I, 'expectedRevision' | 'commandId'>);

export const artisticHandlers = {
  listArtisticProfiles: () => listArtisticProfiles(),
  getArtisticState,
  listArtisticJudgeAccounts,
  getArtisticBallot,
  getArtisticSeat,
  setArtisticProfile: strip<In<'setArtisticProfile'>, Out<'setArtisticProfile'>>(
    setArtisticProfile
  ),
  registerArtisticPerformance: strip<
    In<'registerArtisticPerformance'>,
    Out<'registerArtisticPerformance'>
  >(registerArtisticPerformance),
  importArtisticChoreography: strip<
    In<'importArtisticChoreography'>,
    Out<'importArtisticChoreography'>
  >(importArtisticChoreography),
  reportArtisticPenalty: strip<In<'reportArtisticPenalty'>, Out<'reportArtisticPenalty'>>(
    reportArtisticPenalty
  ),
  correctArtisticPenaltyReport: strip<
    In<'correctArtisticPenaltyReport'>,
    Out<'correctArtisticPenaltyReport'>
  >(correctArtisticPenaltyReport),
  decideArtisticIncident: strip<In<'decideArtisticIncident'>, Out<'decideArtisticIncident'>>(
    decideArtisticIncident
  ),
  reopenArtisticPerformance: strip<
    In<'reopenArtisticPerformance'>,
    Out<'reopenArtisticPerformance'>
  >(reopenArtisticPerformance),
  decideArtisticTie: strip<In<'decideArtisticTie'>, Out<'decideArtisticTie'>>(decideArtisticTie),
  setArtisticRunningOrder: strip<In<'setArtisticRunningOrder'>, Out<'setArtisticRunningOrder'>>(
    setArtisticRunningOrder
  ),
  drawArtisticRunningOrder: strip<In<'drawArtisticRunningOrder'>, Out<'drawArtisticRunningOrder'>>(
    drawArtisticRunningOrder
  ),
  getArtisticDeliberation,
  getArtisticResultsFile,
  getArtisticReport,
  declareArtisticElements: strip<In<'declareArtisticElements'>, Out<'declareArtisticElements'>>(
    declareArtisticElements
  ),
  declareArtisticChoreography: strip<
    In<'declareArtisticChoreography'>,
    Out<'declareArtisticChoreography'>
  >(declareArtisticChoreography),
  composeArtisticJury: strip<In<'composeArtisticJury'>, Out<'composeArtisticJury'>>(
    composeArtisticJury
  ),
  submitArtisticBallot: strip<In<'submitArtisticBallot'>, Out<'submitArtisticBallot'>>(
    submitArtisticBallot
  ),
  markArtisticTime: strip<In<'markArtisticTime'>, Out<'markArtisticTime'>>(markArtisticTime),
  getArtisticTiming,
  voidArtisticTimeMarks: strip<In<'voidArtisticTimeMarks'>, Out<'voidArtisticTimeMarks'>>(
    voidArtisticTimeMarks
  ),
  setArtisticTime: strip<In<'setArtisticTime'>, Out<'setArtisticTime'>>(setArtisticTime),
  closeArtisticBallot: strip<In<'closeArtisticBallot'>, Out<'closeArtisticBallot'>>(
    closeArtisticBallot
  ),
  decideArtisticPenalty: strip<In<'decideArtisticPenalty'>, Out<'decideArtisticPenalty'>>(
    decideArtisticPenalty
  ),
  changeArtisticPerformanceStatus: strip<
    In<'changeArtisticPerformanceStatus'>,
    Out<'changeArtisticPerformanceStatus'>
  >(changeArtisticPerformanceStatus),
};
