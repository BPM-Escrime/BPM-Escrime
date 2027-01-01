/**
 * BPM - Escrime - Feuille de juge /20 : un niveau par élément annoncé, cinq composantes sur 3
 * (docs/adr/0124). Aucune règle de calcul : technique, artistique et total viennent du moteur.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import {
  useArtisticBallot,
  type ArtisticProfileDTO,
  type ArtisticStateDTO,
} from '../../hooks/useArtisticState';
import { ELEMENT_LEVELS } from '../../../shared/domain/artistic/elements';
import type { Mark, PhraseMark } from '../../../shared/domain/artistic/artistic.types';
import { nextPhraseToMark, sameSheet } from '../../../shared/domain/artistic/judgeSheet';
import { Button } from '../common/Button';
import CardReports from './CardReports';
import CriteriaMarks from './CriteriaMarks';
import { elementLabel } from './elementLabel';

type Performance = ArtisticStateDTO['performances'][number];
type Run = (
  command: 'submitArtisticBallot' | 'closeArtisticBallot',
  input: Record<string, unknown>
) => Promise<unknown>;

interface Props {
  competitionId: string;
  performance: Performance;
  judgeId: string;
  profile: ArtisticProfileDTO;
  run: Run;
  /** Tablette du juge (ADR-0127 § 10) : un élément à la fois, comme une phrase (ADR-0124) */
  compact?: boolean;
}

const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));

const ElementsJudgeSheet: React.FC<Props> = ({
  competitionId,
  performance,
  judgeId,
  profile,
  run,
  compact = false,
}) => {
  const { t } = useTranslation();
  const stored = performance.ballots.find(b => b.program === 'single' && b.judgeId === judgeId);
  const version = stored?.ballotVersion ?? 0;
  const closed = stored?.closed === true;
  const ballot = useArtisticBallot(
    competitionId,
    performance.performanceId,
    'single',
    judgeId,
    version
  );
  const [levels, setLevels] = useState<Record<string, Mark>>({});
  const [criteria, setCriteria] = useState<Record<string, Mark>>({});
  const [missing, setMissing] = useState<readonly string[]>([]);
  const [confirmMissing, setConfirmMissing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const pending = useRef(false);
  const [view, setView] = useState<'phrase' | 'criteria'>('phrase');
  // Élément choisi à la tablette ; `null` : le premier non noté
  const [chosen, setChosen] = useState<number | null>(null);

  useEffect(() => {
    if (!ballot) return;
    setLevels(Object.fromEntries(ballot.phrases.map(p => [p.phraseId, p.mark])));
    setCriteria({ ...ballot.criteria });
    setMissing(ballot.phrases.filter(p => p.missing).map(p => p.phraseId));
    setConfirmMissing(null);
  }, [ballot]);

  const scale = Array.from(
    { length: Math.round(profile.artisticCriterionMax / (profile.criterionStep ?? 1)) + 1 },
    (_, i) => i * (profile.criterionStep ?? 1)
  );
  const mine = performance.score?.judges.find(j => j.judgeId === judgeId);
  // Élément suivant à noter : le premier non noté (ADR-0088)
  const next = nextPhraseToMark(
    performance.elements.map(el => ({
      phraseId: el.elementId,
      difficulty: 'simple',
      mark: levels[el.elementId] ?? null,
    }))
  );

  const at = chosen ?? Math.max(0, Math.min(next, performance.elements.length - 1));
  const hidden = (v: typeof view) => compact && view !== v;

  const send = async (command: Parameters<Run>[0], input: Record<string, unknown>) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    const out = await run(command, {
      competitionId,
      performanceId: performance.performanceId,
      program: 'single',
      judgeId,
      ...input,
    });
    pending.current = false;
    setBusy(false);
    return !!out;
  };

  const commit = async (
    nextLevels: Record<string, Mark>,
    nextCriteria: Record<string, Mark>,
    nextMissing: readonly string[] = missing
  ) => {
    if (pending.current) return;
    const before = { levels, criteria, missing };
    const sheetOf = (values: Record<string, Mark>, absent: readonly string[]): PhraseMark[] =>
      performance.elements.map(el => ({
        phraseId: el.elementId,
        difficulty: 'simple',
        mark: values[el.elementId] ?? null,
        ...(absent.includes(el.elementId) ? { missing: true } : {}),
      }));
    // Envoi identique à l'état confirmé : rien à envoyer (ADR-0088), le bulletin clos le reste
    const next = sheetOf(nextLevels, nextMissing);
    if (sameSheet(sheetOf(levels, missing), next, criteria, nextCriteria)) return;
    setLevels(nextLevels);
    setCriteria(nextCriteria);
    setMissing(nextMissing);
    setChosen(null);
    const phrases = next;
    const ok = await send('submitArtisticBallot', {
      phrases,
      criteria: Object.fromEntries(profile.artisticCriteria.map(c => [c, nextCriteria[c] ?? null])),
    });
    if (!ok) {
      setLevels(before.levels);
      setCriteria(before.criteria);
      setMissing(before.missing);
    }
  };

  if (performance.elements.length === 0) {
    return <p className="artistic-empty">{t('artistic.elements_none')}</p>;
  }

  return (
    <div className="artistic-sheet" aria-busy={busy}>
      <div className="artistic-sheet-head">
        <strong>
          {performance.order}. {performance.title}
        </strong>
        <span className="badge badge-info">{judgeId}</span>
        {compact && (
          <CardReports
            competitionId={competitionId}
            performance={performance}
            judgeId={judgeId}
            program="single"
            reasons={profile.reasons}
            targets={performance.elements.map(el => ({
              id: el.elementId,
              label: `${el.elementId} · ${elementLabel(t, el)}`,
            }))}
            current={performance.elements[at].elementId}
            targetName={t('artistic.report_phrase')}
            offTarget={t('artistic.report_phrase_off')}
            run={run as never}
          />
        )}
      </div>

      {compact && (
        <>
          <div className="artistic-segmented" role="group" aria-label={t('artistic.views')}>
            <Button
              variant={view === 'phrase' ? 'primary' : 'ghost'}
              aria-pressed={view === 'phrase'}
              onClick={() => setView('phrase')}
            >
              {t('artistic.view_phrase')}
            </Button>
            <Button
              variant={view === 'criteria' ? 'primary' : 'ghost'}
              aria-pressed={view === 'criteria'}
              onClick={() => setView('criteria')}
            >
              {t('artistic.criteria')}{' '}
              {profile.artisticCriteria.filter(c => criteria[c] != null).length}/
              {profile.artisticCriteria.length}
            </Button>
          </div>
          {view === 'phrase' && (
            <div className="artistic-segmented">
              {performance.elements.map((el, i) => (
                <Button
                  key={el.elementId}
                  variant={i === at ? 'primary' : 'secondary'}
                  aria-pressed={i === at}
                  onClick={() => {
                    setChosen(i);
                    setConfirmMissing(null);
                  }}
                >
                  {el.elementId}
                  {(levels[el.elementId] ?? null) !== null && ' ✓'}
                </Button>
              ))}
            </div>
          )}
        </>
      )}

      {performance.elements.map((el, i) => (
        <fieldset
          hidden={hidden('phrase') || (compact && i !== at)}
          key={el.elementId}
          className="artistic-element"
          aria-current={i === next ? 'true' : undefined}
        >
          <legend>
            {el.elementId} · {elementLabel(t, el)} ({el.baseValue})
          </legend>
          <div className="artistic-segmented">
            {ELEMENT_LEVELS.map(level => (
              <Button
                key={level}
                variant={levels[el.elementId] === level ? 'primary' : 'secondary'}
                aria-pressed={levels[el.elementId] === level}
                disabled={busy}
                onClick={() =>
                  void commit(
                    { ...levels, [el.elementId]: level },
                    criteria,
                    missing.filter(id => id !== el.elementId)
                  )
                }
              >
                {t(`artistic.level_${level}`)} {level} %
              </Button>
            ))}
            {(levels[el.elementId] ?? null) !== null && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void commit(
                    { ...levels, [el.elementId]: null },
                    criteria,
                    missing.filter(id => id !== el.elementId)
                  )
                }
              >
                {t('artistic.clear_phrase')}
              </Button>
            )}
            {missing.includes(el.elementId) ? (
              <em>({t('artistic.missing_tag')})</em>
            ) : confirmMissing === el.elementId ? (
              <span className="artistic-confirm">
                {t('artistic.missing_confirm', { n: i + 1 })}
                <Button
                  variant="warning"
                  disabled={busy}
                  onClick={() => {
                    setConfirmMissing(null);
                    void commit({ ...levels, [el.elementId]: 0 }, criteria, [
                      ...missing,
                      el.elementId,
                    ]);
                  }}
                >
                  {t('artistic.confirm')}
                </Button>
                <Button onClick={() => setConfirmMissing(null)}>{t('artistic.cancel')}</Button>
              </span>
            ) : (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirmMissing(el.elementId)}
              >
                {t('artistic.missing_phrase')}
              </Button>
            )}
          </div>
        </fieldset>
      ))}

      <fieldset className="artistic-criteria" hidden={hidden('criteria')}>
        <legend>{t('artistic.criteria')}</legend>
        {profile.artisticCriteria.map(c => {
          const name = `${t(`artistic.criterion_${c}`)} /${profile.artisticCriterionMax}`;
          return compact ? (
            <CriteriaMarks
              key={c}
              name={name}
              max={profile.artisticCriterionMax}
              step={profile.criterionStep}
              value={criteria[c] ?? null}
              busy={busy}
              onPick={v => void commit(levels, { ...criteria, [c]: v })}
            />
          ) : (
            <label key={c} className="artistic-field">
              <span className="artistic-field-label">{name}</span>
              <select
                value={criteria[c] ?? ''}
                disabled={busy}
                onChange={e =>
                  void commit(levels, {
                    ...criteria,
                    [c]: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
              >
                <option value="">{t('artistic.not_marked')}</option>
                {scale.map(v => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </fieldset>

      <p
        className={`artistic-sheet-status ${mine?.status === 'complete' ? 'is-complete' : 'is-incomplete'}`}
        aria-live="polite"
      >
        {t('artistic.technical_score')} {fmt(mine?.n1)} /{profile.technicalMax} ·{' '}
        {t('artistic.artistic_score')} {fmt(mine?.n2)} /
        {profile.artisticCriteria.length * profile.artisticCriterionMax} · {t('artistic.total')}{' '}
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
          <Button
            disabled={busy}
            onClick={() => {
              setConfirmClose(false);
              void send('closeArtisticBallot', {});
            }}
          >
            {t('artistic.confirm')}
          </Button>
          <Button onClick={() => setConfirmClose(false)}>{t('artistic.cancel')}</Button>
        </div>
      ) : (
        <Button
          variant="success"
          disabled={busy || mine?.status !== 'complete'}
          onClick={() => setConfirmClose(true)}
        >
          {t('artistic.close_ballot')}
        </Button>
      )}
    </div>
  );
};

export default ElementsJudgeSheet;
