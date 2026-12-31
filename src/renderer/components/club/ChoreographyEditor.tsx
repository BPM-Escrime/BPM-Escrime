/**
 * BPM - Escrime - Éditeur de chorégraphie (#2164, docs/adr/0027) : informations, combattants,
 * assistants, puis une grille par séquence (une ligne par action, un groupe par combattant).
 * Les modifications du document sont dans shared/domain/choreography/edit.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import {
  addAction,
  addFighter,
  addSequence,
  checkChoreography,
  defaultLevel,
  defaultVocabulary,
  fighterColor,
  phraseDifficulty,
  CHOREOGRAPHY_DISCIPLINES,
  ATTACK_KINDS,
  KATA_FORMS,
  LINE_HEIGHTS,
  MAX_LINE,
  MOVE_ROLES,
  moveOf,
  removeFighter,
  SEQUENCE_PROGRAMS,
  SEQUENCE_TYPES,
  setMove,
  STAGE_LIMITS,
  shifted,
  TECHNIQUE_LEVELS,
  type Choreography,
  type ChoreographyMove,
  type ChoreographySequence,
  type ChoreographyTerm,
  type TermKind,
  type HandMove,
  newTerms,
  refreshGestures,
  withGestures,
} from '../../../shared/domain/choreography';
import type { ChoreographyRecord } from '../../../shared/types/choreography';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { Button } from '../common/Button';
import { useToast } from '../Toast';
import { AssistantPlacement } from './ChoreographyPlacement';
import { ChoreographyBeat } from './ChoreographyBeat';
import { ChoreographyLookFields } from './ChoreographyLookFields';
import { ChoreographyStageFields } from './ChoreographyStageFields';
import { ChoreographyStageView } from './ChoreographyStageView';

/** Classe de la couleur d'un combattant (choreography.css) */
const colorClass = (fighters: Choreography['fighters'], id: number): string => {
  const c = fighterColor(fighters, id);
  return c ? ` choreo-color-${c.index}` : '';
};

const icon = (Icon: typeof Plus) => <Icon size={15} aria-hidden="true" />;

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Identifiant d'une liste de propositions (saisie libre) */
  list?: string;
}

const Field: React.FC<FieldProps> = ({ label, value, onChange }) => (
  <label className="choreo-field">
    <span>{label}</span>
    <input className="form-input" value={value} onChange={e => onChange(e.target.value)} />
  </label>
);

/** Choix facultatif d'une séquence ; la première option laisse le champ absent */
function Choice<T extends string>(p: {
  label: string;
  value: T | undefined;
  options: readonly T[];
  none: string;
  text?: (option: T) => string;
  onChange: (value: T | undefined) => void;
}) {
  return (
    <select
      className="form-input"
      aria-label={p.label}
      value={p.value ?? ''}
      onChange={e => p.onChange(p.options.find(o => o === e.target.value))}
    >
      <option value="">{p.none}</option>
      {p.options.map(o => (
        <option key={o} value={o}>
          {p.text ? p.text(o) : o}
        </option>
      ))}
    </select>
  );
}

/** Saisie d'une cellule de la grille : le libellé complet est lu par les lecteurs d'écran */
const Cell: React.FC<FieldProps> = ({ label, value, onChange, list }) => (
  <input
    list={list}
    className="form-input"
    aria-label={label}
    placeholder={label}
    value={value}
    onChange={e => onChange(e.target.value)}
  />
);

export const ChoreographyEditor: React.FC<{
  record: ChoreographyRecord;
  onClose: () => void;
  /** Vocabulaire du club, ajouté aux propositions ASL */
  terms?: readonly ChoreographyTerm[];
}> = ({ record, onClose, terms = [] }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useClubApi();
  const [doc, setDoc] = useState<Choreography>(record.document);
  const [revision, setRevision] = useState(record.revision);
  const [dirty, setDirty] = useState(false);
  // Copie des gestes employés (docs/adr/0123) : jouée à l'écran et enregistrée
  const [savedDoc, setSavedDoc] = useState<Choreography>(record.document);
  const played = withGestures(doc, newTerms(savedDoc, terms));
  const refreshed = refreshGestures(doc, terms);

  const change = (next: Choreography) => {
    setDoc(next);
    setDirty(true);
  };
  const set = (patch: Partial<Choreography>) => change({ ...doc, ...patch });
  const setSequence = (index: number, next: ChoreographySequence) =>
    set({ sequences: doc.sequences.map((s, i) => (i === index ? next : s)) });

  const save = async () => {
    try {
      const saved = await api.updateChoreography(record.id, played, revision);
      setSavedDoc(played);
      // Une saisie faite pendant l'enregistrement n'est pas écrasée
      setDoc(current => (current === doc ? played : current));
      setRevision(saved.revision);
      setDirty(false);
      showToast(t('choreo.saved'), 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const fighterName = (id: number) => {
    const f = doc.fighters.find(x => x.id === id);
    return [f?.firstName, f?.lastName].filter(Boolean).join(' ') || `${t('choreo.fighter')} ${id}`;
  };

  const hand = (
    move: ChoreographyMove,
    side: 'rightHand' | 'leftHand',
    context: string,
    onChange: (move: ChoreographyMove) => void
  ) => {
    const value = move[side];
    const update = (patch: Partial<HandMove>) =>
      onChange({ ...move, [side]: { ...value, ...patch } });
    const label = `${context} · ${t(`choreo.${side}`)}`;
    return (
      <div className="choreo-hand">
        <Cell
          label={label}
          list="choreo-techniques"
          value={value.technique}
          onChange={technique => {
            // Niveau par défaut de la technique, sans remplacer un niveau saisi
            const level = move.level ?? defaultLevel(terms, technique);
            const next = { ...move, [side]: { ...value, technique } };
            onChange(level ? { ...next, level } : next);
          }}
        />
        <Cell
          label={`${label} · ${t('choreo.zone')}`}
          list="choreo-zones"
          value={value.zone}
          onChange={zone => update({ zone })}
        />
        {doc.fighters.length > 2 && (
          <select
            className={`form-input${colorClass(doc.fighters, value.target)}`}
            aria-label={`${label} · ${t('choreo.target')}`}
            value={value.target}
            onChange={e => update({ target: Number(e.target.value) })}
          >
            <option value={0}>{t('choreo.target')}</option>
            {doc.fighters.map(f => (
              <option key={f.id} value={f.id}>
                {fighterName(f.id)}
              </option>
            ))}
          </select>
        )}
      </div>
    );
  };

  const warnings = checkChoreography(doc);
  const defaults = defaultVocabulary(doc.discipline);
  const proposals = (kind: TermKind) => [
    ...new Set([...terms.filter(x => x.kind === kind).map(x => x.label), ...defaults[kind]]),
  ];

  return (
    <div className="club-members">
      {(
        [
          ['choreo-techniques', proposals('technique')],
          ['choreo-footwork', proposals('footwork')],
          ['choreo-zones', proposals('zone')],
        ] as const
      ).map(([id, values]) => (
        <datalist key={id} id={id}>
          {values.map(v => (
            <option key={v} value={v} />
          ))}
        </datalist>
      ))}
      {warnings.length > 0 && (
        <ul className="choreo-warnings" role="status">
          <li className="club-muted">{t('choreo.rules_season', { season: warnings[0].season })}</li>
          {warnings.map(w => (
            <li key={w.code}>{t(`choreo.warn_${w.code}`, { ...w })}</li>
          ))}
        </ul>
      )}
      <section className="club-card">
        <div className="club-row club-row--between">
          <h2 className="club-card-title">{doc.title || t('choreo.untitled')}</h2>
          <Button onClick={onClose}>{t('actions.close')}</Button>
          <Button variant="primary" icon={icon(Save)} disabled={!dirty} onClick={() => void save()}>
            {t('actions.save')}
          </Button>
        </div>
        <div className="choreo-grid">
          <Field label={t('choreo.name')} value={doc.title} onChange={title => set({ title })} />
          <label className="choreo-field">
            <span>{t('choreo.discipline')}</span>
            <select
              className="form-input"
              value={doc.discipline}
              onChange={e => set({ discipline: e.target.value as Choreography['discipline'] })}
            >
              {CHOREOGRAPHY_DISCIPLINES.map(d => (
                <option key={d} value={d}>
                  {t(`choreo.discipline_${d}`)}
                </option>
              ))}
            </select>
          </label>
          <Field label={t('choreo.club')} value={doc.club} onChange={club => set({ club })} />
          <Field
            label={t('choreo.duration')}
            value={doc.duration}
            onChange={duration => set({ duration })}
          />
          <Field
            label={t('choreo.opposition')}
            value={doc.opposition}
            onChange={opposition => set({ opposition })}
          />
          <label className="choreo-field">
            <span>{t('choreo.ensemble')}</span>
            <input
              type="checkbox"
              checked={doc.ensemble}
              onChange={e => set({ ensemble: e.target.checked })}
            />
          </label>
        </div>
        <label className="choreo-field">
          <span>{t('choreo.plot')}</span>
          <textarea
            className="form-input club-textarea"
            value={doc.plot}
            onChange={e => set({ plot: e.target.value })}
          />
        </label>
      </section>

      <section className="club-card">
        <div className="club-row club-row--between">
          <h3 className="club-card-title">{t('choreo.fighters')}</h3>
          <Button icon={icon(Plus)} onClick={() => change(addFighter(doc))}>
            {t('choreo.add_fighter')}
          </Button>
        </div>
        {doc.fighters.map(f => {
          const update = (patch: Partial<typeof f>) =>
            set({ fighters: doc.fighters.map(x => (x.id === f.id ? { ...x, ...patch } : x)) });
          return (
            <React.Fragment key={f.id}>
              <div className="choreo-grid">
                <Field
                  label={t('choreo.first_name')}
                  value={f.firstName}
                  onChange={firstName => update({ firstName })}
                />
                <Field
                  label={t('choreo.last_name')}
                  value={f.lastName}
                  onChange={lastName => update({ lastName })}
                />
                <Field
                  label={t('choreo.license')}
                  value={f.license}
                  onChange={license => update({ license })}
                />
                <label className="choreo-field">
                  <span>{t('choreo.captain')}</span>
                  <input
                    type="checkbox"
                    checked={f.captain}
                    onChange={e => update({ captain: e.target.checked })}
                  />
                </label>
                <Button
                  icon={icon(Trash2)}
                  aria-label={`${t('actions.delete')} ${fighterName(f.id)}`}
                  onClick={() => change(removeFighter(doc, f.id))}
                />
              </div>
              <ChoreographyLookFields
                doc={doc}
                fighter={f}
                name={fighterName(f.id)}
                onChange={update}
              />
            </React.Fragment>
          );
        })}
      </section>

      <section className="club-card">
        <div className="club-row club-row--between">
          <h3 className="club-card-title">{t('choreo.assistants')}</h3>
          <Button
            icon={icon(Plus)}
            onClick={() =>
              set({
                assistants: [
                  ...doc.assistants,
                  { firstName: '', lastName: '', license: '', role: '' },
                ],
              })
            }
          >
            {t('choreo.add_assistant')}
          </Button>
        </div>
        {doc.assistants.map((a, index) => {
          const update = (patch: Partial<typeof a>) =>
            set({
              assistants: doc.assistants.map((x, i) => (i === index ? { ...x, ...patch } : x)),
            });
          return (
            <div key={index} className="choreo-grid">
              <Field
                label={t('choreo.first_name')}
                value={a.firstName}
                onChange={firstName => update({ firstName })}
              />
              <Field
                label={t('choreo.last_name')}
                value={a.lastName}
                onChange={lastName => update({ lastName })}
              />
              <Field
                label={t('choreo.license')}
                value={a.license}
                onChange={license => update({ license })}
              />
              <Field label={t('choreo.role')} value={a.role} onChange={role => update({ role })} />
              <AssistantPlacement assistant={a} onChange={update} />
              <Button
                icon={icon(Trash2)}
                aria-label={t('actions.delete')}
                onClick={() => set({ assistants: doc.assistants.filter((_, i) => i !== index) })}
              />
            </div>
          );
        })}
      </section>

      {JSON.stringify(refreshed.gestures) !== JSON.stringify(played.gestures) && (
        <Button onClick={() => change(refreshed)}>{t('choreo.gesture_refresh')}</Button>
      )}
      <ChoreographyBeat doc={doc} onBeaten={change} />

      <ChoreographyStageFields doc={doc} onChange={change} />

      <ChoreographyStageView doc={played} />

      {doc.sequences.map((sequence, index) => (
        <section key={index} className="club-card">
          <div className="club-row">
            <h3 className="club-card-title">
              {index + 1}. {t(`choreo.type_${sequence.type}`)}
            </h3>
            {sequence.type === 'phrase' && (
              <Choice
                label={`${index + 1} · ${t('artistic.difficulty')}`}
                value={sequence.difficulty}
                options={TECHNIQUE_LEVELS}
                none={t('choreo.difficulty_proposed', {
                  level: t(`choreo.level_${phraseDifficulty(sequence)}`),
                })}
                text={l => t(`choreo.level_${l}`)}
                onChange={difficulty => setSequence(index, { ...sequence, difficulty })}
              />
            )}
            {sequence.type === 'phrase' && doc.discipline === 'artistic' && (
              <Choice
                label={`${index + 1} · ${t('artistic.program')}`}
                value={sequence.program}
                options={SEQUENCE_PROGRAMS}
                none={`${t('artistic.program')} : —`}
                text={p => t(`artistic.program_${p}`)}
                onChange={program => setSequence(index, { ...sequence, program })}
              />
            )}
            {sequence.type === 'cell' && (
              <Choice
                label={`${index + 1} · ${t('choreo.imposed_form')}`}
                value={sequence.form}
                options={KATA_FORMS}
                none={`${t('choreo.imposed_form')} : —`}
                onChange={form => setSequence(index, { ...sequence, form })}
              />
            )}
            <Button
              icon={icon(ArrowUp)}
              aria-label={t('choreo.move_up')}
              disabled={index === 0}
              onClick={() => set({ sequences: shifted(doc.sequences, index, -1) })}
            />
            <Button
              icon={icon(ArrowDown)}
              aria-label={t('choreo.move_down')}
              disabled={index === doc.sequences.length - 1}
              onClick={() => set({ sequences: shifted(doc.sequences, index, 1) })}
            />
            <Button
              icon={icon(Trash2)}
              aria-label={t('actions.delete')}
              onClick={() => set({ sequences: doc.sequences.filter((_, i) => i !== index) })}
            />
          </div>
          <Field
            label={t('choreo.description')}
            value={sequence.description}
            onChange={description => setSequence(index, { ...sequence, description })}
          />
          <div className="choreo-scroll">
            <table className="choreo-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  {doc.fighters.map(f => (
                    <th
                      key={f.id}
                      scope="col"
                      className={`choreo-head${colorClass(doc.fighters, f.id)}`}
                    >
                      {fighterName(f.id)}
                    </th>
                  ))}
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {sequence.actions.map((_, a) => (
                  <tr key={a}>
                    <th scope="row">{a + 1}</th>
                    {doc.fighters.map(f => {
                      const move = moveOf(sequence, a, f.id);
                      const context = `${a + 1} · ${fighterName(f.id)}`;
                      const update = (next: ChoreographyMove) =>
                        setSequence(index, setMove(sequence, a, next));
                      return (
                        <td key={f.id} className={move.imposed ? 'choreo-imposed' : undefined}>
                          <label className="choreo-imposed-flag">
                            <input
                              type="checkbox"
                              aria-label={`${context} · ${t('choreo.imposed')}`}
                              checked={!!move.imposed}
                              onChange={e => {
                                const { imposed: _, ...rest } = move;
                                update(
                                  e.target.checked
                                    ? { ...rest, imposed: { form: '', brick: '', pass: '' } }
                                    : rest
                                );
                              }}
                            />
                            {t('choreo.imposed')}
                          </label>
                          {move.imposed && (
                            <div className="choreo-hand">
                              {(['form', 'brick', 'pass'] as const).map(key => (
                                <Cell
                                  key={key}
                                  label={`${context} · ${t(`choreo.imposed_${key}`)}`}
                                  value={move.imposed![key]}
                                  onChange={value =>
                                    update({
                                      ...move,
                                      imposed: { ...move.imposed!, [key]: value },
                                    })
                                  }
                                />
                              ))}
                            </div>
                          )}
                          {hand(move, 'rightHand', context, update)}
                          {hand(move, 'leftHand', context, update)}
                          <Cell
                            label={`${context} · ${t('choreo.footwork')}`}
                            list="choreo-footwork"
                            value={move.footwork}
                            onChange={footwork => update({ ...move, footwork })}
                          />
                          <Cell
                            label={`${context} · ${t('choreo.comment')}`}
                            value={move.comment}
                            onChange={comment => update({ ...move, comment })}
                          />
                          <Cell
                            label={`${context} · ${t('choreo.speech')}`}
                            value={move.speech ?? ''}
                            onChange={speech => {
                              const { speech: _, ...rest } = move;
                              const text = speech.slice(0, STAGE_LIMITS.speechChars);
                              update(text ? { ...rest, speech: text } : rest);
                            }}
                          />
                          <div className="choreo-hand">
                            <select
                              className="form-input"
                              aria-label={`${context} · ${t('choreo.pass_role')}`}
                              value={move.role ?? ''}
                              onChange={e => {
                                const { role: _, ...rest } = move;
                                const role = MOVE_ROLES.find(r => r === e.target.value);
                                update(role ? { ...rest, role } : rest);
                              }}
                            >
                              <option value="">{t('choreo.pass_role')}</option>
                              {MOVE_ROLES.map(r => (
                                <option key={r} value={r}>
                                  {t(`choreo.role_${r}`)}
                                </option>
                              ))}
                            </select>
                            {record.document.discipline === 'artistic' && (
                              <>
                                <select
                                  className="form-input"
                                  aria-label={`${context} · ${t('choreo.attack')}`}
                                  value={move.attack ?? ''}
                                  onChange={e => {
                                    const { attack: _, ...rest } = move;
                                    const attack = ATTACK_KINDS.find(k => k === e.target.value);
                                    update(attack ? { ...rest, attack } : rest);
                                  }}
                                >
                                  <option value="">{t('choreo.attack')}</option>
                                  {ATTACK_KINDS.map(k => (
                                    <option key={k} value={k}>
                                      {t(`choreo.attack_${k}`)}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  className="form-input"
                                  aria-label={`${context} · ${t('choreo.line')}`}
                                  value={move.line ?? ''}
                                  onChange={e => {
                                    const { line: _, ...rest } = move;
                                    const line = Number(e.target.value);
                                    update(line ? { ...rest, line } : rest);
                                  }}
                                >
                                  <option value="">{t('choreo.line')}</option>
                                  {Array.from({ length: MAX_LINE }, (_, i) => (
                                    <option key={i} value={i + 1}>
                                      {i + 1}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  className="form-input"
                                  aria-label={`${context} · ${t('choreo.line_height')}`}
                                  value={move.lineHeight ?? ''}
                                  onChange={e => {
                                    const { lineHeight: _, ...rest } = move;
                                    const lineHeight = LINE_HEIGHTS.find(h => h === e.target.value);
                                    update(lineHeight ? { ...rest, lineHeight } : rest);
                                  }}
                                >
                                  <option value="">{t('choreo.line_height')}</option>
                                  {LINE_HEIGHTS.map(h => (
                                    <option key={h} value={h}>
                                      {t(`choreo.line_height_${h}`)}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}
                            <select
                              className="form-input"
                              aria-label={`${context} · ${t('choreo.level')}`}
                              value={move.level ?? ''}
                              onChange={e => {
                                const { level: _, ...rest } = move;
                                const level = TECHNIQUE_LEVELS.find(l => l === e.target.value);
                                update(level ? { ...rest, level } : rest);
                              }}
                            >
                              <option value="">{t('choreo.level')}</option>
                              {TECHNIQUE_LEVELS.map(l => (
                                <option key={l} value={l}>
                                  {t(`choreo.level_${l}`)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                      );
                    })}
                    <td>
                      <Button
                        icon={icon(ArrowUp)}
                        aria-label={`${t('choreo.move_up')} ${a + 1}`}
                        disabled={a === 0}
                        onClick={() =>
                          setSequence(index, {
                            ...sequence,
                            actions: shifted(sequence.actions, a, -1),
                          })
                        }
                      />
                      <Button
                        icon={icon(ArrowDown)}
                        aria-label={`${t('choreo.move_down')} ${a + 1}`}
                        disabled={a === sequence.actions.length - 1}
                        onClick={() =>
                          setSequence(index, {
                            ...sequence,
                            actions: shifted(sequence.actions, a, 1),
                          })
                        }
                      />
                      <Button
                        icon={icon(Trash2)}
                        aria-label={`${t('actions.delete')} ${a + 1}`}
                        onClick={() =>
                          setSequence(index, {
                            ...sequence,
                            actions: sequence.actions.filter((__, i) => i !== a),
                          })
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button icon={icon(Plus)} onClick={() => setSequence(index, addAction(sequence))}>
            {t('choreo.add_action')}
          </Button>
        </section>
      ))}

      <div className="club-row">
        {SEQUENCE_TYPES.map(type => (
          <Button key={type} icon={icon(Plus)} onClick={() => change(addSequence(doc, type))}>
            {t(`choreo.type_${type}`)}
          </Button>
        ))}
      </div>
    </div>
  );
};
