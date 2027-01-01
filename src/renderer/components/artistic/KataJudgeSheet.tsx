/**
 * BPM - Escrime - Feuille de juge d'un Kata (docs/adr/0125 § 6, 0088) : une cellule à la fois,
 * passes et fautes au premier passage, critères et connexion au second. La cellule part à la
 * validation ; une autre écriture ou un refus garde les choix non validés. Aucune règle de calcul.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import {
  useArtisticBallot,
  type ArtisticProfileDTO,
  type ArtisticStateDTO,
} from '../../hooks/useArtisticState';
import { kataOrderOf, patchFault, sameCell } from '../../../shared/domain/artistic/kataSheet';
import {
  NOT_ASSESSED,
  type CellMark,
  type ConnectionMark,
  type PassMark,
} from '../../../shared/domain/artistic/artistic.types';
import { Button } from '../common/Button';
import CardReports from './CardReports';
import { kataCellLabel, programLabel } from './kataLabels';

type Performance = ArtisticStateDTO['performances'][number];
type Kata = NonNullable<ArtisticProfileDTO['kata']>;
type Run = (
  command: 'submitArtisticBallot' | 'closeArtisticBallot',
  input: Record<string, unknown>
) => Promise<unknown>;

interface Props {
  competitionId: string;
  performance: Performance;
  judgeId: string;
  program: 'run1' | 'run2';
  profile: ArtisticProfileDTO & { kata: Kata };
  run: Run;
  compact?: boolean;
}

const fmt = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(2));

/** Passes d'une cellule : sans faute, fautes comptées ou manquée. */
const PassRows: React.FC<{
  kata: Kata;
  passes: readonly (PassMark | null)[];
  busy: boolean;
  onChange: (passes: (PassMark | null)[]) => void;
  /** Tablette : une passe à la fois, la feuille tient sans défilement (ADR-0127 § 10) */
  compact: boolean;
}> = ({ kata, passes, busy, onChange, compact }) => {
  const { t } = useTranslation();
  const set = (i: number, pass: PassMark | null) =>
    onChange(passes.map((p, j) => (j === i ? pass : p)));
  const max = kata.maxRepeatsPerPass ?? Infinity;
  const [at, setAt] = useState(0);
  const isClean = (pass: PassMark | null) =>
    pass !== null && !pass.missed && !Object.values(pass.faults ?? {}).some(Boolean);
  const markOf = (pass: PassMark | null) =>
    pass === null ? '' : pass.missed ? ' ✗' : isClean(pass) ? ' ✓' : ' •';
  return (
    <>
      {compact && (
        <div className="artistic-segmented artistic-passes">
          {passes.map((pass, i) => (
            <Button
              key={i}
              variant={i === at ? 'primary' : 'secondary'}
              aria-pressed={i === at}
              onClick={() => setAt(i)}
            >
              {t('artistic.kata_pass', { n: i + 1 })}
              {markOf(pass)}
            </Button>
          ))}
        </div>
      )}
      {passes.map((pass, i) => {
        if (compact && i !== at) return null;
        const clean = isClean(pass);
        return (
          <fieldset key={i} className="artistic-element">
            <legend>
              {t('artistic.kata_pass', { n: i + 1 })}
              {pass === null && <> — {t('artistic.not_marked')}</>}
            </legend>
            <div className="artistic-segmented">
              <Button
                variant={clean ? 'success' : 'secondary'}
                aria-pressed={clean}
                disabled={busy}
                onClick={() => set(i, {})}
              >
                {t('artistic.kata_clean')}
              </Button>
              {kata.deductions.map(d => {
                const name = d.label ?? t(`artistic.deduction_${d.id}`);
                const times = pass?.missed ? 0 : (pass?.faults?.[d.id] ?? 0);
                return (
                  <React.Fragment key={d.id}>
                    <Button
                      variant={times > 0 ? 'primary' : 'secondary'}
                      disabled={busy || times >= max}
                      onClick={() => set(i, patchFault(pass, d.id, 1))}
                    >
                      {name} −{d.points}
                      {times > 0 && ` ×${times}`}
                    </Button>
                    {times > 0 && (
                      <Button
                        variant="ghost"
                        disabled={busy}
                        aria-label={t('artistic.kata_remove_fault', { fault: name })}
                        onClick={() => set(i, patchFault(pass, d.id, -1))}
                      >
                        −1
                      </Button>
                    )}
                  </React.Fragment>
                );
              })}
              <Button
                variant={pass?.missed ? 'warning' : 'secondary'}
                aria-pressed={pass?.missed === true}
                disabled={busy}
                onClick={() => set(i, { missed: true })}
              >
                {t('artistic.kata_missed')}
              </Button>
              {pass !== null && (
                <Button variant="ghost" disabled={busy} onClick={() => set(i, null)}>
                  {t('artistic.clear_phrase')}
                </Button>
              )}
            </div>
          </fieldset>
        );
      })}
      {passes.includes(null) && (
        <Button disabled={busy} onClick={() => onChange(passes.map(p => p ?? {}))}>
          {t('artistic.kata_rest_clean')}
        </Button>
      )}
    </>
  );
};

/** Une rangée de boutons ; un second appui sur le choix le retire. */
const Choices: React.FC<{
  name: string;
  choices: readonly { value: number | typeof NOT_ASSESSED; text: string }[];
  value: ConnectionMark;
  busy: boolean;
  onPick: (value: ConnectionMark) => void;
}> = ({ name, choices, value, busy, onPick }) => (
  <div role="group" aria-label={name}>
    <span className="artistic-field-label" aria-hidden="true">
      {name}
    </span>
    <div className="artistic-marks">
      {choices.map(c => (
        <Button
          key={c.value}
          className="artistic-mark"
          variant={value === c.value ? 'primary' : 'secondary'}
          aria-pressed={value === c.value}
          disabled={busy}
          onClick={() => onPick(value === c.value ? null : c.value)}
        >
          {c.text}
        </Button>
      ))}
    </div>
  </div>
);

const KataJudgeSheet: React.FC<Props> = ({
  competitionId,
  performance,
  judgeId,
  program,
  profile,
  run,
  compact = false,
}) => {
  const { t } = useTranslation();
  const { kata } = profile;
  const stored = performance.ballots.find(b => b.program === program && b.judgeId === judgeId);
  const version = stored?.ballotVersion ?? 0;
  const ballot = useArtisticBallot(
    competitionId,
    performance.performanceId,
    program,
    judgeId,
    version
  );
  const [confirmed, setConfirmed] = useState<readonly CellMark[]>([]);
  // Choix non validés, par cellule : seule la validation acceptée les retire
  const [drafts, setDrafts] = useState<Readonly<Record<string, CellMark>>>({});
  const sheet = kataOrderOf(
    kata.cells.map(c => c.id),
    performance.declared?.cells
  );
  const { order } = sheet;
  const [current, setCurrent] = useState(order[0]);
  const [confirmClose, setConfirmClose] = useState(false);
  const pending = useRef(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (ballot) setConfirmed(ballot.cells ?? []);
  }, [ballot]);

  // Sans le bulletin courant, un envoi écraserait ce qui n'est pas encore lu
  const busy = sending || !ballot;
  const connected = kata.connection ? sheet.connected : [];
  const run1 = program === 'run1';
  const labelOf = (id: string) => kataCellLabel(t, kata.cells, id);
  const cellOf = (id: string): CellMark =>
    drafts[id] ?? confirmed.find(c => c.cellId === id) ?? { cellId: id };
  const passesOf = (id: string): (PassMark | null)[] => {
    const { passes } = cellOf(id);
    const count = kata.cells.find(c => c.id === id)?.passCount ?? 0;
    return Array.from({ length: count }, (_, i) => passes?.[i] ?? null);
  };
  const isDone = (id: string) => {
    const cell = cellOf(id);
    if (run1) return !passesOf(id).includes(null);
    return (
      kata.criteria.every(c => (cell.marks?.[c.id] ?? null) !== null) &&
      (!connected.includes(id) || (cell.connection ?? null) !== null)
    );
  };
  const unsaved = order.filter(
    id =>
      drafts[id] &&
      !sameCell(
        drafts[id],
        confirmed.find(c => c.cellId === id)
      )
  );
  const cell = cellOf(current);
  const at = order.indexOf(current);
  const edit = (patch: Partial<CellMark>) =>
    setDrafts(prev => ({ ...prev, [current]: { ...cell, ...patch } }));

  const send = async (command: Parameters<Run>[0], input: Record<string, unknown> = {}) => {
    if (pending.current) return false;
    pending.current = true;
    setSending(true);
    const out = await run(command, {
      competitionId,
      performanceId: performance.performanceId,
      program,
      judgeId,
      ...input,
    });
    pending.current = false;
    setSending(false);
    return Boolean(out);
  };

  const validate = async () => {
    const id = current;
    const cells = order.map(x => (x === id ? cell : confirmed.find(c => c.cellId === x)));
    const kept = cells.filter((c): c is CellMark => c !== undefined);
    if (unsaved.includes(id)) {
      if (!(await send('submitArtisticBallot', { phrases: [], criteria: {}, cells: kept }))) return;
      setConfirmed(kept);
    }
    setDrafts(({ [id]: _sent, ...rest }) => rest);
    if (isDone(id) && at < order.length - 1) setCurrent(order[at + 1]);
  };

  const result = performance[program];
  const mine = result?.judges.find(j => j.judgeId === judgeId);
  const complete = mine?.status === 'complete';
  const todo = order.filter(id => !isDone(id)).map(labelOf);

  return (
    <div className="artistic-sheet" aria-busy={busy}>
      <div className="artistic-sheet-head">
        <strong>
          {performance.order}. {performance.title}
        </strong>
        <span className="badge badge-info">{judgeId}</span>
        <span className="badge artistic-badge-neutral">{programLabel(t, program)}</span>
        {compact && (
          <CardReports
            competitionId={competitionId}
            performance={performance}
            judgeId={judgeId}
            program={program}
            reasons={profile.reasons}
            targets={order.map(id => ({ id, label: labelOf(id) }))}
            current={current}
            targetName={t('artistic.element_cell')}
            offTarget={t('artistic.kata_off_cell')}
            run={run as never}
          />
        )}
      </div>
      {!sheet.declared && <p className="artistic-hint">{t('artistic.kata_default_order')}</p>}

      <div className="artistic-segmented" role="group" aria-label={t('artistic.element_cell')}>
        {order.map(id => (
          <Button
            key={id}
            variant={id === current ? 'primary' : 'secondary'}
            aria-current={id === current ? 'true' : undefined}
            onClick={() => setCurrent(id)}
          >
            {labelOf(id)}
            {unsaved.includes(id) ? ' •' : isDone(id) ? ' ✓' : ''}
          </Button>
        ))}
      </div>
      <p className="artistic-sheet-current" aria-live="polite">
        {labelOf(current)}
      </p>

      {run1 ? (
        <PassRows
          key={current}
          compact={compact}
          kata={kata}
          passes={passesOf(current)}
          busy={busy}
          onChange={passes => edit({ passes })}
        />
      ) : (
        <div className="artistic-phrase-grid artistic-kata-grid">
          {kata.criteria.map(c => (
            <Choices
              key={c.id}
              name={`${c.label ?? t(`artistic.criterion_${c.id}`)} /${c.max}`}
              choices={c.choices.map(x => ({
                value: x.points,
                text: x.label ? `${x.label} (${x.points})` : String(x.points),
              }))}
              value={cell.marks?.[c.id] ?? null}
              busy={busy}
              onPick={v => edit({ marks: { ...cell.marks, [c.id]: v as number | null } })}
            />
          ))}
          {kata.connection && connected.includes(current) && (
            <Choices
              name={t('artistic.kata_connection', {
                from: labelOf(current),
                to: labelOf(order[at + 1]),
              })}
              choices={[
                ...kata.connection.choices.map(x => ({
                  value: x.points,
                  text:
                    x.label && x.label !== String(x.points)
                      ? `${x.label} (${x.points})`
                      : String(x.points),
                })),
                ...(kata.connection.notAssessed
                  ? [{ value: NOT_ASSESSED, text: t('artistic.kata_not_assessed') } as const]
                  : []),
              ]}
              value={cell.connection ?? null}
              busy={busy}
              onPick={connection => edit({ connection })}
            />
          )}
        </div>
      )}

      <div className="artistic-toolbar">
        <Button
          variant="primary"
          disabled={busy || !unsaved.includes(current)}
          onClick={() => void validate()}
        >
          {t('artistic.kata_validate_cell')}
        </Button>
        {unsaved.length > 0 && (
          <span role="status">
            {t('artistic.kata_unsaved', { cells: unsaved.map(labelOf).join(', ') })}
          </span>
        )}
      </div>

      <p
        className={`artistic-sheet-status ${complete ? 'is-complete' : 'is-incomplete'}`}
        aria-live="polite"
      >
        {run1 ? 'N1' : 'N2'} {fmt(mine?.total)}/
        {run1 ? profile.componentMax?.n1 : profile.componentMax?.n2} —{' '}
        {complete
          ? t('artistic.ballot_complete')
          : t('artistic.ballot_incomplete', { missing: todo.join(', ') || '—' })}
      </p>
      {stored?.closed ? (
        <p className="artistic-sheet-closed" role="status">
          {t('artistic.ballot_closed', { v: version })}
        </p>
      ) : confirmClose ? (
        <div className="artistic-confirm" role="group" aria-label={t('artistic.close_ballot')}>
          <span>{t('artistic.close_confirm')}</span>
          <Button
            disabled={busy || unsaved.length > 0}
            onClick={() => {
              setConfirmClose(false);
              void send('closeArtisticBallot');
            }}
          >
            {t('artistic.confirm')}
          </Button>
          <Button onClick={() => setConfirmClose(false)}>{t('artistic.cancel')}</Button>
        </div>
      ) : (
        <Button
          variant="success"
          disabled={busy || !complete || unsaved.length > 0}
          onClick={() => setConfirmClose(true)}
        >
          {t('artistic.close_ballot')}
        </Button>
      )}
    </div>
  );
};

export default KataJudgeSheet;
