/**
 * BPM - Escrime - Fenêtre d'aide des modèles de formule (#1948)
 * Liste des modèles du sélecteur (recherche comprise) et, pour le modèle choisi dans la liste, ce
 * qu'il fait : à qui il s'adresse, son déroulé phase par phase, sa saison et son règlement, le
 * badge « À valider » (docs/adr/0047). Lecture seule : appliquer un modèle reste le rôle du
 * sélecteur.
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import type { FormulaTemplate } from '../../../shared/domain/formula/formulaTemplate';
import type { Weapon } from '../../../shared/types';
import { useTranslation } from '../../hooks/useTranslation';
import { Modal } from '../common/Modal';
import { isToValidate, matchesTemplate, templateLabel } from './FormulaTemplatePicker';
import { formulaHelpSteps, templateAppliesLines, templateFormula } from './formulaTemplateHelp';

interface Props {
  templates: FormulaTemplate[];
  /** Modèle montré à l'ouverture (celui de l'épreuve) */
  initialId: string | null;
  weapon?: Weapon;
  onClose: () => void;
}

export const FormulaTemplateHelpModal: React.FC<Props> = ({
  templates,
  initialId,
  weapon,
  onClose,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [shownId, setShownId] = useState<string | null>(initialId ?? templates[0]?.id ?? null);
  const matching = templates.filter(tpl => matchesTemplate(tpl, query, t));
  const shown = templates.find(tpl => tpl.id === shownId);
  const steps = shown ? formulaHelpSteps(templateFormula(shown, weapon), t) : [];
  const applies = shown ? templateAppliesLines(shown, t) : [];

  return (
    <Modal
      title={t('formulaCatalog.title')}
      onClose={onClose}
      size="xl"
      elevated
      className="formula-catalog"
    >
      <p className="formula-catalog__intro">{t('formulaCatalog.intro')}</p>
      <div className="formula-catalog__layout">
        <div className="formula-catalog__side">
          <input
            type="search"
            className="form-input"
            value={query}
            placeholder={t('formulaTemplates.pick_ph')}
            aria-label={t('formulaCatalog.search')}
            data-testid="formula-catalog-search"
            onChange={e => setQuery(e.target.value)}
          />
          <ul className="formula-catalog__list" data-testid="formula-catalog-list">
            {matching.length === 0 && (
              <li className="formula-catalog__empty">{t('formulaTemplates.none')}</li>
            )}
            {matching.map(tpl => (
              <li key={tpl.id}>
                <button
                  type="button"
                  className={`formula-catalog__item${tpl.id === shownId ? ' is-selected' : ''}`}
                  aria-pressed={tpl.id === shownId}
                  data-value={tpl.id}
                  onClick={() => setShownId(tpl.id)}
                >
                  <span>{templateLabel(tpl, t)}</span>
                  <small>
                    {t(
                      tpl.source === 'provided'
                        ? 'formulaTemplates.provided'
                        : 'formulaTemplates.personal'
                    )}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <section className="formula-catalog__detail" data-testid="formula-catalog-detail">
          {shown ? (
            <>
              <h3 className="formula-catalog__name">
                {templateLabel(shown, t)}
                {isToValidate(shown) && (
                  <span
                    className="formula-collapsed__badge is-to-validate"
                    title={t('formulaTemplates.to_validate_title')}
                  >
                    {t('formulaTemplates.to_validate')}
                  </span>
                )}
              </h3>
              {applies.length > 0 && (
                <p className="formula-catalog__applies" data-testid="formula-catalog-applies">
                  {applies.join(' · ')}
                </p>
              )}
              <ol className="formula-catalog__steps" data-testid="formula-catalog-steps">
                {steps.map((s, i) => (
                  <li key={i}>
                    <strong>{s.title}</strong>
                    {s.details.length > 0 && (
                      <ul>
                        {s.details.map((d, j) => (
                          <li key={j}>{d}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
              {(shown.season || shown.reference) && (
                <p className="formula-catalog__reference" data-testid="formula-catalog-reference">
                  {shown.season && (
                    <span>{t('formulaCatalog.season', { value: shown.season })}</span>
                  )}
                  {shown.reference && <span>{shown.reference}</span>}
                </p>
              )}
            </>
          ) : (
            <p>{t('formulaTemplates.none')}</p>
          )}
        </section>
      </div>
    </Modal>
  );
};

export default FormulaTemplateHelpModal;
