/**
 * BPM - Escrime - Vocabulaire du club (#2164, docs/adr/0027 § 6) : termes proposés à la saisie,
 * niveau par défaut des techniques, import d'OptionsMouvements.csv.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { Download, Plus, Save, Trash2 } from 'lucide-react';
import {
  TECHNIQUE_LEVELS,
  TERM_KINDS,
  type ChoreographyTerm,
} from '../../../shared/domain/choreography';
import { bytesToBase64 } from '../../../shared/platform/binary';
import type { ChoreographyVocabulary } from '../../../shared/types/choreography';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { defaultPlatform } from '../../platform/PlatformContext';
import { Button } from '../common/Button';
import { ChoreographyGestureFields } from './ChoreographyGestureFields';
import { useToast } from '../Toast';

const icon = (Icon: typeof Plus) => <Icon size={15} aria-hidden="true" />;

export const ChoreographyVocabularyCard: React.FC<{
  vocabulary: ChoreographyVocabulary;
  onChange: (vocabulary: ChoreographyVocabulary) => void;
}> = ({ vocabulary, onChange }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useClubApi();
  const [terms, setTerms] = useState<ChoreographyTerm[]>(vocabulary.terms);

  const run = async (fn: () => Promise<ChoreographyVocabulary | undefined>) => {
    try {
      const saved = await fn();
      if (!saved) return;
      setTerms(saved.terms);
      onChange(saved);
      showToast(t('choreo.vocabulary_saved'), 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const save = () =>
    run(() => api.updateChoreographyVocabulary(vocabulary.clubId, terms, vocabulary.revision));

  const importCsv = () =>
    run(async () => {
      const file = await defaultPlatform.openFile({
        title: t('choreo.vocabulary_import'),
        filters: [{ name: 'CSV', extensions: ['csv'] }],
      });
      if (!file) return undefined;
      const content = bytesToBase64(new TextEncoder().encode(file.content));
      return api.importChoreographyVocabulary(vocabulary.clubId, content);
    });

  const update = (index: number, term: ChoreographyTerm) =>
    setTerms(terms.map((x, i) => (i === index ? term : x)));

  return (
    <details className="club-card">
      <summary className="club-card-title">
        {t(vocabulary.clubId ? 'choreo.vocabulary' : 'choreo.vocabulary_station', {
          count: terms.length,
        })}
      </summary>
      <p className="club-muted">{t('choreo.vocabulary_help')}</p>
      <div className="club-row">
        <Button
          icon={icon(Plus)}
          onClick={() => setTerms([...terms, { kind: 'technique', label: '' }])}
        >
          {t('choreo.vocabulary_add')}
        </Button>
        <Button icon={icon(Download)} onClick={() => void importCsv()}>
          {t('choreo.vocabulary_import')}
        </Button>
        <Button variant="primary" icon={icon(Save)} onClick={() => void save()}>
          {t('actions.save')}
        </Button>
      </div>
      <ul className="choreo-list">
        {terms.map((term, index) => (
          <li key={index} className="club-row">
            <select
              className="form-input"
              aria-label={`${index + 1} · ${t('choreo.vocabulary_kind')}`}
              value={term.kind}
              onChange={e =>
                // Le geste d'un autre genre ne vaut plus
                update(index, {
                  kind: TERM_KINDS.find(k => k === e.target.value) ?? 'technique',
                  label: term.label,
                })
              }
            >
              {TERM_KINDS.map(k => (
                <option key={k} value={k}>
                  {t(`choreo.kind_${k}`)}
                </option>
              ))}
            </select>
            <input
              className="form-input"
              aria-label={`${index + 1} · ${t('choreo.vocabulary_label')}`}
              value={term.label}
              onChange={e => update(index, { ...term, label: e.target.value })}
            />
            {term.kind === 'technique' && (
              <select
                className="form-input"
                aria-label={`${index + 1} · ${t('choreo.level')}`}
                value={term.level ?? ''}
                onChange={e =>
                  update(index, {
                    ...term,
                    level: TECHNIQUE_LEVELS.find(l => l === e.target.value),
                  })
                }
              >
                <option value="">{t('choreo.level')}</option>
                {TECHNIQUE_LEVELS.map(l => (
                  <option key={l} value={l}>
                    {t(`choreo.level_${l}`)}
                  </option>
                ))}
              </select>
            )}
            <Button
              icon={icon(Trash2)}
              aria-label={`${t('actions.delete')} ${term.label}`}
              onClick={() => setTerms(terms.filter((_, i) => i !== index))}
            />
            {term.kind !== 'zone' && (
              <ChoreographyGestureFields
                kind={term.kind}
                label={term.label}
                name={`${index + 1}`}
                value={term.gesture}
                onChange={gesture => update(index, { ...term, gesture })}
              />
            )}
          </li>
        ))}
      </ul>
    </details>
  );
};
