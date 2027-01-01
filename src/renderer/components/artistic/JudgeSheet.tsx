/**
 * BPM - Escrime - Feuille de juge (épique #2302, EA-09 #2312, docs/adr/0088, 0087).
 * Saisie phrase par phrase : un clic sur la note l'enregistre (commande `submitArtisticBallot`),
 * la phrase suivante à noter s'affiche seule ; une phrase passée se modifie sans toucher aux autres.
 * Aucune règle de calcul : le sous-total, la complétude et la note viennent du moteur.
 * Licensed under GPL-3.0
 */
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import {
  useArtisticBallot,
  type ArtisticProfileDTO,
  type ArtisticStateDTO,
} from '../../hooks/useArtisticState';
import {
  clearPhrase,
  declaredDifficultyOf,
  markMissing,
  nextPhraseToMark,
  patchPhrase,
  patchPhraseMarks,
  phraseIdOf,
  sameSheet,
} from '../../../shared/domain/artistic/judgeSheet';
import type {
  Mark,
  PhraseDifficulty,
  PhraseMark,
} from '../../../shared/domain/artistic/artistic.types';
import { fitsStep, stepChoices } from '../../../shared/domain/artistic/scoreMath';
import { Button } from '../common/Button';
import CardReports from './CardReports';
import CriteriaMarks from './CriteriaMarks';
import ElementsJudgeSheet from './ElementsJudgeSheet';
import PhraseGrid from './PhraseGrid';

const KataJudgeSheet = React.lazy(() => import('./KataJudgeSheet'));

type Performance = ArtisticStateDTO['performances'][number];
type Program = ArtisticProfileDTO['programs'][number];
type Run = (
  command: 'submitArtisticBallot' | 'closeArtisticBallot',
  input: Record<string, unknown>
) => Promise<unknown>;

const DIFFICULTIES: PhraseDifficulty[] = ['simple', 'complex', 'advanced'];
const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));
const toMark = (v: string): Mark => (v.trim() === '' ? null : Number(v.replace(',', '.')));
const onScale = (n: number | null, scale: { max: number; step?: number }) =>
  n !== null && Number.isFinite(n) && n >= 0 && n <= scale.max && fitsStep(n, scale.step);

interface Props {
  competitionId: string;
  performance: Performance;
  judgeId: string;
  program: Program;
  profile: ArtisticProfileDTO;
  run: Run;
  /** Tablette du juge (ADR-0127 § 10) : une vue à la fois, notes au doigt */
  compact?: boolean;
}

const PhraseJudgeSheet: React.FC<Props> = ({
  competitionId,
  performance,
  judgeId,
  program,
  profile,
  run,
  compact = false,
}) => {
  const { t } = useTranslation();
  const stored = performance.ballots.find(b => b.program === program && b.judgeId === judgeId);
  const version = stored?.ballotVersion ?? 0;
  const closed = stored?.closed === true;
  const ballot = useArtisticBallot(
    competitionId,
    performance.performanceId,
    program,
    judgeId,
    version
  );
  const [phrases, setPhrases] = useState<PhraseMark[]>([]);
  const [criteria, setCriteria] = useState<Record<string, Mark>>({});
  const [critText, setCritText] = useState<Record<string, string>>({});
  const [difficulty, setDifficulty] = useState<PhraseDifficulty>('simple');
  const [editing, setEditing] = useState<number | null>(null);
  // Difficulté d'une phrase à grille en modification : locale jusqu'à la validation
  const [editDifficulty, setEditDifficulty] = useState<PhraseDifficulty>();
  const [confirmMissing, setConfirmMissing] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [other, setOther] = useState('');
  const [view, setView] = useState<'phrase' | 'criteria' | 'marked'>('phrase');
  const busy = useRef(false);
  const [, force] = useState(0);
  const confirmed = useRef<{ phrases: PhraseMark[]; criteria: Record<string, Mark> }>({
    phrases: [],
    criteria: {},
  });

  useEffect(() => {
    if (!ballot) return;
    const ph = ballot.phrases.map(p => ({ ...p }));
    confirmed.current = { phrases: ph, criteria: { ...ballot.criteria } };
    setPhrases(ph);
    setCriteria({ ...ballot.criteria });
    setCritText(
      Object.fromEntries(
        profile.artisticCriteria.map(c => [
          c,
          ballot.criteria[c] == null ? '' : String(ballot.criteria[c]),
        ])
      )
    );
    // La modification reste ouverte : une autre écriture ne perd pas les choix non validés
    setConfirmMissing(false);
  }, [ballot, profile.artisticCriteria]);

  const next = nextPhraseToMark(phrases);
  const current = editing ?? next;
  const idAt = (i: number) => phrases[i]?.phraseId ?? phraseIdOf(i);
  const showCriteria = program !== 'technique';
  const scores = program === 'single' ? performance.score?.judges : performance[program]?.judges;
  const mine = scores?.find(j => j.judgeId === judgeId);
  // Règlement générique : barème par programme et par critère, libellés propres (ADR-0125)
  const scale =
    (program === 'technique' || program === 'free' ? profile.phraseMarks?.[program] : undefined) ??
    ({ max: profile.phraseMax } as { max: number; step?: number });
  const marks = useMemo(
    () =>
      Array.from({ length: Math.floor(scale.max) + 1 }, (_, i) => i).filter(m =>
        fitsStep(m, scale.step)
      ),
    [scale.max, scale.step]
  );
  const criterionScales =
    profile.criteria ??
    profile.artisticCriteria.map(id => ({
      id,
      label: undefined,
      max: profile.artisticCriterionMax,
      step: undefined,
    }));
  const difficultyLabel = (d: PhraseDifficulty) =>
    profile.difficultyLabels?.[d] ?? t(`artistic.difficulty_${d}`);

  /** Rend faux si le moteur a refusé : la feuille confirmée revient à l'écran */
  const commit = async (ph: PhraseMark[], cr: Record<string, Mark>): Promise<boolean> => {
    if (busy.current) return true;
    if (sameSheet(confirmed.current.phrases, ph, confirmed.current.criteria, cr)) return true;
    busy.current = true;
    force(n => n + 1);
    setPhrases(ph);
    setCriteria(cr);
    const out = await run('submitArtisticBallot', {
      competitionId,
      performanceId: performance.performanceId,
      program,
      judgeId,
      phrases: ph,
      criteria: Object.fromEntries(profile.artisticCriteria.map(c => [c, cr[c] ?? null])),
    });
    busy.current = false;
    if (out) {
      confirmed.current = { phrases: ph, criteria: cr };
    } else {
      setPhrases(confirmed.current.phrases);
      setCriteria(confirmed.current.criteria);
    }
    force(n => n + 1);
    return Boolean(out);
  };

  const closeBallot = async () => {
    if (busy.current) return;
    busy.current = true;
    setConfirmClose(false);
    force(n => n + 1);
    await run('closeArtisticBallot', {
      competitionId,
      performanceId: performance.performanceId,
      program,
      judgeId,
    });
    busy.current = false;
    force(n => n + 1);
  };

  const applyMark = (value: number) => {
    const ph = patchPhrase(phrases, current, {
      mark: value,
      ...(editing === null ? { difficulty } : {}),
    });
    setEditing(null);
    setConfirmMissing(false);
    setOther('');
    void commit(ph, criteria);
  };

  // Règlement à grille de phrase : une note par critère, la somme est refaite par le moteur
  const grid = profile.phraseCriteria;
  // Choix d'une phrase envoyée, gardés jusqu'à l'accord du moteur
  const [draft, setDraft] = useState<{ index: number; marks: Readonly<Record<string, Mark>> }>();
  const applyMarks = (marks: Readonly<Record<string, Mark>>) => {
    const ids = (grid ?? []).map(c => c.id);
    const level = editing === null ? difficulty : editDifficulty;
    // Phrase manquante sans note : seule la difficulté change, l'annotation reste
    const ph = Object.keys(marks).length
      ? patchPhraseMarks(phrases, current, ids, marks, level)
      : patchPhrase(phrases, current, { difficulty: level });
    const was = editing;
    setDraft({ index: current, marks });
    setEditing(null);
    setConfirmMissing(false);
    void commit(ph, criteria).then(ok => (ok ? setDraft(undefined) : setEditing(was)));
  };

  const pickDifficulty = (d: PhraseDifficulty) => {
    if (editing === null) {
      setDifficulty(d);
      return;
    }
    if (grid) {
      setEditDifficulty(d);
      return;
    }
    void commit(patchPhrase(phrases, editing, { difficulty: d }), criteria);
  };

  const commitCriterion = (c: string, range: { max: number; step?: number }) => {
    const m = toMark(critText[c] ?? '');
    if (m !== null && !onScale(m, range)) {
      setCritText({ ...critText, [c]: criteria[c] == null ? '' : String(criteria[c]) });
      return;
    }
    void commit(phrases, { ...criteria, [c]: m });
  };

  const shownDifficulty =
    editing === null ? difficulty : (editDifficulty ?? phrases[editing]?.difficulty);
  const otherValue = toMark(other);
  const declared = declaredDifficultyOf(performance.declared, program, current);

  const views = [
    ['phrase', t('artistic.view_phrase')],
    ...(showCriteria
      ? [
          [
            'criteria',
            `${t('artistic.criteria')} ${criterionScales.filter(c => criteria[c.id] != null).length}/${criterionScales.length}`,
          ],
        ]
      : []),
    ['marked', `${t('artistic.view_marked')} (${phrases.filter(p => p.mark !== null).length})`],
  ] as [typeof view, string][];
  /** Hors tablette, tout est affiché */
  const hidden = (v: typeof view) => compact && view !== v;

  return (
    <div className="artistic-sheet" aria-busy={busy.current}>
      <div className="artistic-sheet-head">
        <strong>
          {performance.order}. {performance.title}
        </strong>
        <span className="badge badge-info">{judgeId}</span>
        {profile.programs.length > 1 && (
          <span className="badge artistic-badge-neutral">{t(`artistic.program_${program}`)}</span>
        )}
        {compact && (
          <CardReports
            competitionId={competitionId}
            performance={performance}
            judgeId={judgeId}
            program={program}
            reasons={profile.reasons}
            targets={Array.from({ length: Math.max(phrases.length, current + 1) }, (_, i) => ({
              id: idAt(i),
              label: `${t('artistic.phrase_short')} ${i + 1}`,
            }))}
            current={idAt(current)}
            targetName={t('artistic.report_phrase')}
            offTarget={t('artistic.report_phrase_off')}
            run={run as never}
          />
        )}
      </div>

      {compact && (
        <div className="artistic-segmented" role="group" aria-label={t('artistic.views')}>
          {views.map(([v, label]) => (
            <Button
              key={v}
              variant={view === v ? 'primary' : 'ghost'}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}

      <div className="artistic-sheet-view" hidden={hidden('phrase')}>
        <div className="artistic-segmented" role="group" aria-label={t('artistic.difficulty')}>
          {DIFFICULTIES.map(d => (
            <Button
              key={d}
              variant={shownDifficulty === d ? 'primary' : 'secondary'}
              aria-pressed={shownDifficulty === d}
              onClick={() => pickDifficulty(d)}
            >
              {difficultyLabel(d)} ×{profile.difficultyCoefficients[d]}
            </Button>
          ))}
        </div>
        <p className="artistic-sheet-current" aria-live="polite">
          {editing === null
            ? t('artistic.sheet_next', { n: current + 1 })
            : t('artistic.sheet_editing', { n: current + 1 })}
        </p>
        {declared && (
          <p className="artistic-hint">
            {t('artistic.declared_difficulty', { level: difficultyLabel(declared) })}
          </p>
        )}
        {grid ? (
          <PhraseGrid
            key={`${editing === null ? 'new' : 'edit'}:${current}`}
            criteria={grid}
            initial={(draft?.index === current ? draft.marks : phrases[current]?.marks) ?? {}}
            editing={editing !== null}
            busy={busy.current}
            difficultyOnly={!!phrases[current]?.missing && editDifficulty !== undefined}
            onSubmit={applyMarks}
          />
        ) : (
          <div role="group" aria-label={t('artistic.mark')}>
            <div className="artistic-marks">
              {marks.map(m => (
                <Button
                  key={m}
                  className="artistic-mark"
                  disabled={busy.current}
                  onClick={() => applyMark(m)}
                >
                  {m}
                </Button>
              ))}
            </div>
            <div className="artistic-toolbar artistic-marks-other">
              <div className="artistic-field artistic-field--narrow">
                <span className="artistic-field-label" aria-hidden="true">
                  {t('artistic.mark_other')}
                </span>
                <input
                  aria-label={t('artistic.mark_other')}
                  inputMode="decimal"
                  value={other}
                  onChange={e => setOther(e.target.value)}
                />
              </div>
              <Button
                variant="primary"
                disabled={busy.current || !onScale(otherValue, scale)}
                onClick={() => applyMark(otherValue as number)}
              >
                {t('artistic.mark_validate')}
              </Button>
            </div>
          </div>
        )}
        {confirmMissing ? (
          <div className="artistic-confirm" role="group" aria-label={t('artistic.missing_phrase')}>
            <span>{t('artistic.missing_confirm', { n: current + 1 })}</span>
            <Button
              variant="warning"
              disabled={busy.current}
              onClick={() => {
                const ph = markMissing(phrases, current);
                setEditing(null);
                setConfirmMissing(false);
                void commit(ph, criteria);
              }}
            >
              {t('artistic.confirm')}
            </Button>
            <Button onClick={() => setConfirmMissing(false)}>{t('artistic.cancel')}</Button>
          </div>
        ) : (
          <Button variant="ghost" disabled={busy.current} onClick={() => setConfirmMissing(true)}>
            {t('artistic.missing_phrase')}
          </Button>
        )}
      </div>

      <div className="artistic-table-wrap" hidden={hidden('marked')}>
        <table className="table artistic-table artistic-phrases">
          <thead>
            <tr>
              <th scope="col">{t('artistic.phrase_short')}</th>
              <th scope="col">{t('artistic.difficulty')}</th>
              <th scope="col">{t('artistic.mark')}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {phrases.map((p, i) => (
              <tr key={p.phraseId} aria-current={i === current ? 'true' : undefined}>
                <td className="artistic-num">{i + 1}</td>
                <td>{difficultyLabel(p.difficulty)}</td>
                <td className="artistic-num">
                  {p.mark === null ? (
                    <span className="artistic-muted">{t('artistic.not_marked')}</span>
                  ) : (
                    <strong>{p.mark}</strong>
                  )}
                  {grid && p.marks && (
                    <small className="artistic-muted">
                      {' '}
                      ({grid.map(c => p.marks?.[c.id] ?? '—').join(' + ')})
                    </small>
                  )}
                  {p.missing && <em> ({t('artistic.missing_tag')})</em>}
                </td>
                <td className="artistic-actions">
                  <Button
                    size="sm"
                    disabled={busy.current}
                    onClick={() => {
                      setDraft(undefined);
                      setEditDifficulty(undefined);
                      setEditing(i);
                      setView('phrase');
                      setConfirmMissing(false);
                    }}
                  >
                    {t('artistic.edit_phrase')}
                  </Button>
                  {p.mark !== null && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy.current}
                      onClick={() => {
                        if (editing === i) setEditing(null);
                        void commit(clearPhrase(phrases, i), criteria);
                      }}
                    >
                      {t('artistic.clear_phrase')}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing !== null && !hidden('phrase') && (
        <Button onClick={() => setEditing(null)}>{t('artistic.back_to_next')}</Button>
      )}

      {showCriteria && (
        <fieldset className="artistic-criteria" hidden={hidden('criteria')}>
          <legend>{t('artistic.criteria')}</legend>
          {criterionScales.map(({ id: c, label, ...range }) => {
            const name = `${label ?? t(`artistic.criterion_${c}`)} /${range.max}`;
            const field = (
              <input
                inputMode="decimal"
                aria-label={compact ? name : undefined}
                value={critText[c] ?? ''}
                onChange={e => setCritText({ ...critText, [c]: e.target.value })}
                onBlur={() => commitCriterion(c, range)}
                onKeyDown={e => e.key === 'Enter' && commitCriterion(c, range)}
              />
            );
            return compact ? (
              <CriteriaMarks
                key={c}
                name={name}
                {...range}
                value={criteria[c] ?? null}
                busy={busy.current}
                onPick={v => {
                  setCritText({ ...critText, [c]: v === null ? '' : String(v) });
                  void commit(phrases, { ...criteria, [c]: v });
                }}
              >
                {/* Sans pas, ou trop de notes pour des boutons : la saisie libre reste */}
                {(range.step === undefined || !stepChoices(range.max, range.step)) && field}
              </CriteriaMarks>
            ) : (
              <label key={c} className="artistic-field">
                <span className="artistic-field-label">{name}</span>
                {field}
              </label>
            );
          })}
        </fieldset>
      )}

      <p
        className={`artistic-sheet-status ${mine?.status === 'complete' ? 'is-complete' : 'is-incomplete'}`}
        aria-live="polite"
      >
        N1 {fmt(mine?.n1)}
        {profile.componentMax && `/${profile.componentMax.n1}`} · N2 {fmt(mine?.n2)}
        {profile.componentMax && `/${profile.componentMax.n2}`} · {t('artistic.total')}{' '}
        {fmt(mine?.total)} —{' '}
        {mine?.status === 'complete'
          ? t('artistic.ballot_complete')
          : t('artistic.ballot_incomplete', { missing: (mine?.missing ?? []).join(', ') || '—' })}
      </p>
      {closed ? (
        <p className="artistic-sheet-closed" role="status">
          {t('artistic.ballot_closed', { v: version })}
        </p>
      ) : confirmClose ? (
        <div className="artistic-confirm" role="group" aria-label={t('artistic.close_ballot')}>
          <span>{t('artistic.close_confirm')}</span>
          <Button disabled={busy.current} onClick={() => void closeBallot()}>
            {t('artistic.confirm')}
          </Button>
          <Button onClick={() => setConfirmClose(false)}>{t('artistic.cancel')}</Button>
        </div>
      ) : (
        <Button
          variant="success"
          disabled={busy.current || mine?.status !== 'complete'}
          onClick={() => setConfirmClose(true)}
        >
          {t('artistic.close_ballot')}
        </Button>
      )}
      {!closed && version > 0 && mine?.status === 'complete' && (
        <p className="artistic-sheet-hint">{t('artistic.close_hint')}</p>
      )}
    </div>
  );
};

/** La formule du profil choisit la feuille (docs/adr/0124) ; un Kata a la sienne (docs/adr/0125). */
const JudgeSheet: React.FC<Props> = props => {
  const { profile, program } = props;
  if (profile.kata && (program === 'run1' || program === 'run2'))
    return (
      <Suspense fallback={<div className="artistic-sheet" aria-busy="true" />}>
        <KataJudgeSheet {...props} program={program} profile={{ ...profile, kata: profile.kata }} />
      </Suspense>
    );
  return profile.scoreFormulaId === 'laser_elements_art20' ? (
    <ElementsJudgeSheet {...props} />
  ) : (
    <PhraseJudgeSheet {...props} />
  );
};

export default JudgeSheet;
