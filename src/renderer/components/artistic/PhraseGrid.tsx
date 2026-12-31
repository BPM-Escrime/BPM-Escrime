/**
 * BPM - Escrime - Notes d'une phrase par critère (docs/adr/0125 § 6, 0088) : une rangée de boutons
 * par critère, notes possibles rendues par le moteur. La phrase s'envoie quand tous ses critères sont
 * notés ; en modification, après validation. Aucune règle de calcul ici.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { ArtisticProfileDTO } from '../../hooks/useArtisticState';
import { phraseTotalOf } from '../../../shared/domain/artistic/judgeSheet';
import type { Mark } from '../../../shared/domain/artistic/artistic.types';
import { Button } from '../common/Button';

type PhraseCriterion = NonNullable<ArtisticProfileDTO['phraseCriteria']>[number];
type Marks = Readonly<Record<string, Mark>>;

/** Niveaux d'un officiel : libellés traduits ; ses critères en ont trois (Faible, Correct, Bon) */
const LEVEL_KEYS = ['level_40', 'level_70', 'level_90'] as const;

interface Props {
  criteria: readonly PhraseCriterion[];
  /** Notes déjà enregistrées de la phrase */
  initial: Marks;
  /** Modification d'une phrase notée : envoi au bouton, jamais au premier choix */
  editing: boolean;
  busy: boolean;
  /** Phrase manquante dont seule la difficulté change : validable sans note */
  difficultyOnly?: boolean;
  onSubmit: (marks: Marks) => void;
}

const PhraseGrid: React.FC<Props> = ({
  criteria,
  initial,
  editing,
  busy,
  difficultyOnly,
  onSubmit,
}) => {
  const { t } = useTranslation();
  const [marks, setMarks] = useState<Marks>(initial);
  const ids = criteria.map(c => c.id);
  const total = phraseTotalOf(ids, marks);
  const max = criteria.reduce((n, c) => n + c.max, 0);

  const ready = total !== null || (!!difficultyOnly && Object.keys(marks).length === 0);

  const pick = (id: string, points: number) => {
    const next = { ...marks, [id]: points };
    setMarks(next);
    if (!editing && phraseTotalOf(ids, next) !== null) onSubmit(next);
  };

  return (
    <div className="artistic-phrase-grid">
      {criteria.map(c => {
        const name = c.label ?? t(`artistic.criterion_${c.id}`);
        return (
          <div key={c.id} role="group" aria-label={name}>
            <span className="artistic-field-label" aria-hidden="true">
              {name} /{c.max}
            </span>
            <div className="artistic-marks">
              {c.choices.map((choice, i) => {
                const key = c.choices.length === LEVEL_KEYS.length ? LEVEL_KEYS[i] : undefined;
                const level = choice.label ?? (c.label || !key ? '' : t(`artistic.${key}`));
                return (
                  <Button
                    key={i}
                    className="artistic-mark"
                    variant={marks[c.id] === choice.points ? 'primary' : 'secondary'}
                    aria-pressed={marks[c.id] === choice.points}
                    disabled={busy}
                    onClick={() => pick(c.id, choice.points)}
                  >
                    {level ? `${level} (${choice.points})` : choice.points}
                  </Button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="artistic-toolbar">
        <output aria-live="polite">
          {t('artistic.mark')} : {total ?? '—'} /{max}
        </output>
        <Button variant="primary" disabled={busy || !ready} onClick={() => onSubmit(marks)}>
          {t('artistic.mark_validate')}
        </Button>
      </div>
    </div>
  );
};

export default PhraseGrid;
