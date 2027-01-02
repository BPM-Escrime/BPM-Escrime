/**
 * BPM - Escrime - Chorégraphie déclarée à la main (docs/adr/0127 § 4, 0089 § 3) : durées, phrases, ou
 * ordre des formes et connexions d'un Kata. Le moteur remplace tout et refuse une prestation commencée.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type {
  ArtisticProfileDTO,
  ArtisticStateDTO,
  useArtisticState,
} from '../../hooks/useArtisticState';
import { useTranslation } from '../../hooks/useTranslation';
import { kataOrderOf } from '../../../shared/domain/artistic/kataSheet';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import { kataCellLabel } from './kataLabels';
import { fmtClock, parseClock } from './TimekeeperPanel';

type Performance = ArtisticStateDTO['performances'][number];
type Declared = NonNullable<Performance['declared']>;
type Phrase = NonNullable<Declared['phraseList']>[number];
type Form = NonNullable<Declared['cells']>[number]['form'];

const LEVELS = ['simple', 'complex', 'advanced'] as const;
const PROGRAMS = ['technique', 'free'] as const;
/** Bornes du contrat (phrases détaillées) et des formes F1 à F6 */
const MAX_PHRASES = 200;
const MAX_FORMS = 6;

const ChoreographyDeclaration: React.FC<{
  competitionId: string;
  performance: Performance;
  profile: ArtisticProfileDTO;
  /** Tireurs cochés dans la liste de l'onglet */
  chosen: string[];
  run: ReturnType<typeof useArtisticState>['run'];
  onClose: () => void;
}> = ({ competitionId, performance, profile, chosen, run, onClose }) => {
  const { t } = useTranslation();
  const was = performance.declared;
  const text = (ms?: number | null) => (ms == null ? '' : fmtClock(ms));
  const [times, setTimes] = useState({
    durationMs: text(was?.durationMs),
    oppositionMs: text(was?.oppositionMs),
  });
  const [fighters, setFighters] = useState(String(was?.fighters ?? performance.fencerIds.length));
  const [phrases, setPhrases] = useState(String(was?.phrases ?? 0));
  const [list, setList] = useState<readonly Phrase[]>(was?.phraseList ?? []);
  const cellIds = profile.kata?.cells.map(c => c.id) ?? [];
  const [forms, setForms] = useState(() => kataOrderOf(cellIds, was?.cells));
  const [useChosen, setUseChosen] = useState(false);

  const labelOf = (id: string) => kataCellLabel(t, profile.kata?.cells ?? [], id);

  const kata = cellIds.length > 0;
  const withForms = kata && cellIds.length <= MAX_FORMS;
  const count = Math.min(Number(phrases) || 0, MAX_PHRASES);
  const rows = Array.from(
    { length: count },
    (_, i): Phrase => list[i] ?? { difficulty: null, program: null }
  );
  // Un temps non touché garde sa valeur exacte ; vide : non déclaré ; undefined : illisible
  const timeOf = (k: keyof typeof times) =>
    times[k] === text(was?.[k])
      ? (was?.[k] ?? null)
      : times[k].trim()
        ? (parseClock(times[k]) ?? undefined)
        : null;
  const durationMs = timeOf('durationMs');
  const oppositionMs = timeOf('oppositionMs');
  const patch = (i: number, next: Partial<Phrase>) =>
    setList(rows.map((r, j) => (j === i ? { ...r, ...next } : r)));
  const swap = (i: number, j: number) =>
    setForms({
      ...forms,
      order: forms.order.map((id, k, all) => (k === i ? all[j] : k === j ? all[i] : id)),
    });

  const save = async () => {
    if (durationMs === undefined || oppositionMs === undefined) return;
    const out = await run('declareArtisticChoreography', {
      competitionId,
      performanceId: performance.performanceId,
      declared: {
        durationMs,
        oppositionMs,
        phrases: Number(phrases) || 0,
        fighters: Number(fighters) || 0,
        // Rien de déclaré par phrase : liste absente, comme à l'import
        ...(rows.some(r => r.difficulty || r.program) ? { phraseList: rows } : {}),
        ...(withForms
          ? {
              cells: forms.order.map((id, i) => ({
                form: `F${cellIds.indexOf(id) + 1}` as Form,
                connected: i < cellIds.length - 1 && forms.connected.includes(id),
              })),
            }
          : was?.cells
            ? { cells: was.cells }
            : {}),
      },
      ...(useChosen && chosen.length > 0 ? { fencerIds: chosen } : {}),
    });
    if (out) onClose();
  };

  const input = (label: string, value: string, set: (v: string) => void, type = 'text') => (
    <label className="artistic-field">
      <span className="artistic-field-label">{label}</span>
      <input type={type} min={0} value={value} onChange={e => set(e.target.value)} />
    </label>
  );

  return (
    <form
      aria-labelledby="artistic-declaration"
      onSubmit={e => {
        e.preventDefault();
        void save();
      }}
    >
      <h4 id="artistic-declaration">
        {t(kata ? 'artistic.declare_kata' : 'artistic.declare_choreography')} — {performance.title}
      </h4>
      <div className="artistic-toolbar">
        {input(t('artistic.time_manual_duration'), times.durationMs, v =>
          setTimes({ ...times, durationMs: v })
        )}
        {/* Kata : individuel, sans opposition ; les valeurs d'un fichier restent envoyées */}
        {!kata && (
          <>
            {input(t('artistic.time_manual_opposition'), times.oppositionMs, v =>
              setTimes({ ...times, oppositionMs: v })
            )}
            {input(t('artistic.declared_fighters'), fighters, setFighters, 'number')}
            {input(t('artistic.declared_phrases'), phrases, setPhrases, 'number')}
          </>
        )}
      </div>
      {!kata &&
        rows.map((row, i) => (
          <div key={i} className="artistic-toolbar">
            <span className="artistic-num">
              {t('artistic.phrase_short')} {i + 1}
            </span>
            <select
              aria-label={`${t('artistic.difficulty')} ${i + 1}`}
              value={row.difficulty ?? ''}
              onChange={e =>
                patch(i, { difficulty: LEVELS.find(d => d === e.target.value) ?? null })
              }
            >
              <option value="">—</option>
              {LEVELS.map(d => (
                <option key={d} value={d}>
                  {profile.difficultyLabels?.[d] ?? t(`artistic.difficulty_${d}`)}
                </option>
              ))}
            </select>
            {profile.programs.length > 1 && (
              <select
                aria-label={`${t('artistic.program')} ${i + 1}`}
                value={row.program ?? ''}
                onChange={e =>
                  patch(i, { program: PROGRAMS.find(p => p === e.target.value) ?? null })
                }
              >
                <option value="">—</option>
                {PROGRAMS.map(p => (
                  <option key={p} value={p}>
                    {t(`artistic.program_${p}`)}
                  </option>
                ))}
              </select>
            )}
          </div>
        ))}
      {withForms &&
        forms.order.map((id, i) => {
          const label = labelOf(id);
          return (
            <div key={id} className="artistic-toolbar">
              <span className="artistic-num">{i + 1}</span>
              <span>{label}</span>
              <Button
                size="sm"
                icon={<Icon icon={ArrowUp} />}
                aria-label={`${t('artistic.tie_up')} ${label}`}
                disabled={i === 0}
                onClick={() => swap(i, i - 1)}
              />
              <Button
                size="sm"
                icon={<Icon icon={ArrowDown} />}
                aria-label={`${t('artistic.tie_down')} ${label}`}
                disabled={i === cellIds.length - 1}
                onClick={() => swap(i, i + 1)}
              />
              {i < cellIds.length - 1 && (
                <label>
                  <input
                    type="checkbox"
                    checked={forms.connected.includes(id)}
                    onChange={e =>
                      setForms({
                        ...forms,
                        connected: e.target.checked
                          ? [...forms.connected, id]
                          : forms.connected.filter(x => x !== id),
                      })
                    }
                  />{' '}
                  {t('artistic.kata_connection', {
                    from: label,
                    to: labelOf(forms.order[i + 1]),
                  })}
                </label>
              )}
            </div>
          );
        })}
      <div className="artistic-toolbar">
        <label>
          <input
            type="checkbox"
            checked={useChosen && chosen.length > 0}
            disabled={chosen.length === 0}
            onChange={e => setUseChosen(e.target.checked)}
          />{' '}
          {t('artistic.declared_use_checked', { n: chosen.length })}
        </label>
        <Button
          type="submit"
          variant="primary"
          disabled={durationMs === undefined || oppositionMs === undefined}
        >
          {t('artistic.declare_elements')}
        </Button>
        <Button onClick={onClose}>{t('actions.cancel')}</Button>
      </div>
    </form>
  );
};

export default ChoreographyDeclaration;
