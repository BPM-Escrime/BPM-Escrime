/**
 * BPM - Escrime - Sélecteur de modèle de formule (#2013 étape B2, docs/adr/0033)
 * Un seul champ : recherche et liste déroulante (combobox ARIA). Modèles fournis (lecture seule)
 * et personnels, état Standard / Adaptée / Libre calculé, « Revenir au modèle », « Enregistrer
 * comme modèle » (copie personnelle). Modèle fédéral : badge « À valider » et raison de la
 * proposition (docs/adr/0047). Bouton « Comprendre les formules » : fenêtre d'aide qui explique
 * chaque modèle (FormulaTemplateHelpModal).
 * Licensed under GPL-3.0
 */

import React, { useId, useRef, useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import type {
  FormulaDeviation,
  FormulaState,
  FormulaTemplate,
} from '../../../shared/domain/formula/formulaTemplate';
import type { TemplateReason } from '../../../shared/domain/formula/templateSelection';
import { categoryLabel, weaponLabel } from '../../../shared/utils/categoryLabel';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import type { Weapon } from '../../../shared/types';
import { FormulaTemplateHelpModal } from './FormulaTemplateHelpModal';

type Translate = (key: string, params?: { [key: string]: string | number }) => string;

/** Libellé d'un modèle : traduit pour un modèle fourni, saisi pour un modèle personnel */
export function templateLabel(t: FormulaTemplate, tr: Translate): string {
  return t.source === 'provided' && t.code ? tr(`formulaTemplates.name_${t.code}`) : t.name;
}

/** Modèle fédéral « à valider » (docs/adr/0047) : badge, il reste utilisable */
export const isToValidate = (t: FormulaTemplate | undefined): boolean =>
  t?.validation?.status === 'to_validate';

const DOMAINS = new Set(['I', 'N', 'R', 'L', 'C']);

/** Un critère satisfait, en clair (« Championnat N1 », « domaine national »…) */
export function reasonLabel(r: TemplateReason, tr: Translate): string {
  switch (r.criterion) {
    case 'championship':
      return tr('formulaTemplates.reason_championship', { value: r.value });
    case 'domain':
      return DOMAINS.has(r.value) ? tr(`formulaTemplates.reason_domain_${r.value}`) : r.value;
    case 'gender':
      return tr(`formulaTemplates.reason_gender_${r.value}`);
    case 'entries':
      return tr('formulaTemplates.reason_entries');
    case 'team':
      return tr(r.value ? 'formulaTemplates.reason_team' : 'formulaTemplates.reason_individual');
    case 'category':
      return categoryLabel(r.value, tr);
    case 'weapon':
      return weaponLabel(r.value, tr);
    case 'validated':
      return tr('formulaTemplates.reason_validated');
    case 'season':
      return tr('formulaTemplates.reason_season', { value: r.value });
  }
}

/** Raison d'une proposition : critères satisfaits, séparés par « · » */
export const reasonsText = (reasons: TemplateReason[], tr: Translate): string =>
  reasons.map(r => reasonLabel(r, tr)).join(' · ');

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Source d'un modèle fourni d'après son identifiant (« ffe-2025-2026/… » → « ffe », « bpm/… » → « bpm ») */
const sourceOf = (tpl: FormulaTemplate): string =>
  tpl.source === 'provided' ? tpl.id.split(/[-/]/)[0] : '';

/** Le texte saisi (tous ses mots) se retrouve-t-il dans le nom, le code, la source, la saison ou la référence ? */
export function matchesTemplate(tpl: FormulaTemplate, query: string, tr: Translate): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fold(
    [templateLabel(tpl, tr), tpl.code, sourceOf(tpl), tpl.season, tpl.reference]
      .filter(Boolean)
      .join(' ')
  );
  return words.every(w => hay.includes(w));
}

/** Entrée de la liste : « Libre » ou un modèle */
type Option = { kind: 'free' } | { kind: 'template'; template: FormulaTemplate };

interface Props {
  templates: FormulaTemplate[];
  selectedId: string | null;
  onSelect: (template: FormulaTemplate) => void;
  /** Choix de l'option « Libre » (aucun modèle) ; absent : « Libre » seulement sans modèle choisi */
  onSelectFree?: () => void;
  state: FormulaState;
  deviations: FormulaDeviation[];
  onReset?: () => void;
  /** Enregistre la formule courante comme modèle personnel ; absent : hors poste */
  onSaveAs?: (name: string) => Promise<void>;
  /** Raisons de la proposition par modèle (suggestTemplates, docs/adr/0047) */
  reasons?: Record<string, TemplateReason[]>;
  /** Arme de l'épreuve : lecture des modèles dans la fenêtre d'aide */
  weapon?: Weapon;
}

export const FormulaTemplatePicker: React.FC<Props> = ({
  templates,
  selectedId,
  onSelect,
  onSelectFree,
  state,
  deviations,
  onReset,
  onSaveAs,
  reasons,
  weapon,
}) => {
  const { t } = useTranslation();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  // Texte tapé ; null : le champ montre le nom du choix courant
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  const selected = templates.find(tpl => tpl.id === selectedId);
  const freeLabel = t('formulaTemplates.state_free');
  const currentLabel = selected ? templateLabel(selected, t) : freeLabel;
  const filter = query ?? '';
  const withFree = !selected || !!onSelectFree;
  const matching = templates.filter(tpl => matchesTemplate(tpl, filter, t));
  const provided = matching.filter(o => o.source === 'provided');
  const personal = matching.filter(o => o.source === 'personal');
  const freeShown = withFree && fold(freeLabel).includes(fold(filter.trim()));
  // Ordre d'affichage : « Libre », fournis, personnels (ordre reçu dans chaque groupe)
  const options: Option[] = [
    ...(freeShown ? [{ kind: 'free' } as Option] : []),
    ...[...provided, ...personal].map(template => ({ kind: 'template', template }) as Option),
  ];
  const indexOfSelected = options.findIndex(o =>
    o.kind === 'free' ? !selected : o.template.id === selected?.id
  );
  const toValidate = t('formulaTemplates.to_validate');
  const reason = selected && reasons?.[selected.id]?.length ? reasons[selected.id] : undefined;

  const openList = () => {
    setQuery(null);
    setActive(indexOfSelected);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery(null);
    setActive(-1);
  };
  const choose = (o: Option) => {
    if (o.kind === 'free') onSelectFree?.();
    else onSelect(o.template);
    close();
  };
  const move = (delta: number) => {
    if (!open) {
      openList();
      return;
    }
    if (options.length === 0) return;
    const next = active < 0 ? (delta > 0 ? 0 : options.length - 1) : active + delta;
    const idx = (next + options.length) % options.length;
    setActive(idx);
    document.getElementById(`${listId}-${idx}`)?.scrollIntoView?.({ block: 'nearest' });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'Enter') {
      // Jamais de soumission du formulaire depuis ce champ
      e.preventDefault();
      if (!open) openList();
      else if (active >= 0 && options[active]) choose(options[active]);
    } else if (e.key === 'Escape') {
      if (open) {
        e.stopPropagation();
        close();
      }
    } else if (e.key === 'Tab') {
      close();
    }
  };

  const badge =
    state === 'standard'
      ? t('formulaEditor.state_standard')
      : state === 'adapted'
        ? t('formulaTemplates.state_adapted', { count: deviations.length })
        : t('formulaTemplates.state_free');

  const save = async () => {
    if (!onSaveAs || saving === null || !saving.trim()) return;
    try {
      await onSaveAs(saving.trim());
      setSaving(null);
      setMessage({ ok: true, text: t('formulaTemplates.saved') });
    } catch {
      setMessage({ ok: false, text: t('formulaTemplates.save_error') });
    }
  };

  return (
    <div className="formula-picker" data-testid="formula-picker">
      <div className="formula-picker__row">
        <div
          className="formula-combo"
          onBlur={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
          }}
        >
          <input
            ref={inputRef}
            type="text"
            className="form-input formula-combo__input"
            role="combobox"
            aria-label={t('formulaTemplates.template')}
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
            data-testid="formula-template-select"
            data-value={selectedId ?? ''}
            autoComplete="off"
            spellCheck={false}
            value={query ?? currentLabel}
            placeholder={t('formulaTemplates.pick_ph')}
            onFocus={e => e.currentTarget.select()}
            onClick={() => {
              if (!open) openList();
            }}
            onChange={e => {
              const text = e.target.value;
              setQuery(text);
              setOpen(true);
              setActive(text.trim() ? 0 : indexOfSelected);
            }}
            onKeyDown={onKeyDown}
          />
          <button
            type="button"
            className="formula-combo__toggle"
            tabIndex={-1}
            aria-label={t('formulaTemplates.open_list')}
            data-testid="formula-template-toggle"
            // Garde le focus dans le champ
            onMouseDown={e => e.preventDefault()}
            onClick={() => {
              inputRef.current?.focus();
              if (open) close();
              else openList();
            }}
          >
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          {open && (
            <ul
              id={listId}
              className="formula-combo__list"
              role="listbox"
              aria-label={t('formulaTemplates.template')}
              data-testid="formula-template-list"
            >
              {options.length === 0 && (
                <li className="formula-combo__empty" role="presentation">
                  {t('formulaTemplates.none')}
                </li>
              )}
              {options.map((o, i) => {
                const prevKind = i > 0 ? options[i - 1] : undefined;
                const group =
                  o.kind === 'template' &&
                  (!prevKind ||
                    prevKind.kind === 'free' ||
                    prevKind.template.source !== o.template.source)
                    ? t(
                        o.template.source === 'provided'
                          ? 'formulaTemplates.provided'
                          : 'formulaTemplates.personal'
                      )
                    : null;
                const tpl = o.kind === 'template' ? o.template : null;
                const why = tpl && reasons?.[tpl.id]?.length ? reasonsText(reasons[tpl.id], t) : '';
                const isSelected = tpl ? tpl.id === selected?.id : !selected;
                return (
                  <React.Fragment key={tpl ? tpl.id : 'free'}>
                    {group && (
                      <li className="formula-combo__group" role="presentation">
                        {group}
                      </li>
                    )}
                    <li
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={isSelected}
                      data-value={tpl ? tpl.id : ''}
                      className={`formula-combo__option${i === active ? ' is-active' : ''}${isSelected ? ' is-selected' : ''}`}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => choose(o)}
                    >
                      <span className="formula-combo__name">
                        {tpl ? templateLabel(tpl, t) : freeLabel}
                        {tpl && isToValidate(tpl) && (
                          <span className="formula-collapsed__badge is-to-validate">
                            {toValidate}
                          </span>
                        )}
                      </span>
                      {why && <small className="formula-combo__why">{why}</small>}
                    </li>
                  </React.Fragment>
                );
              })}
            </ul>
          )}
        </div>
        <span
          className={`formula-collapsed__badge is-${state}`}
          data-testid="formula-state"
          title={deviations.map(d => d.field).join(', ')}
        >
          {badge}
        </span>
        {isToValidate(selected) && (
          <span
            className="formula-collapsed__badge is-to-validate"
            data-testid="formula-to-validate"
            title={t('formulaTemplates.to_validate_title')}
          >
            {toValidate}
          </span>
        )}
        {templates.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            data-testid="formula-catalog-open"
            onClick={() => setHelpOpen(true)}
          >
            <HelpCircle size={16} aria-hidden="true" />
            {t('formulaCatalog.open')}
          </Button>
        )}
        {state === 'adapted' && onReset && (
          <Button type="button" variant="ghost" onClick={onReset}>
            {t('formulaTemplates.reset')}
          </Button>
        )}
      </div>
      {(reason || selected?.reference) && (
        <div className="formula-picker__row formula-picker__reason" data-testid="formula-reason">
          {reason && (
            <span>
              {t('formulaTemplates.reason_label')} {reasonsText(reason, t)}
            </span>
          )}
          {selected?.reference && (
            <span className="formula-picker__reference" title={selected.reference}>
              {selected.reference}
            </span>
          )}
        </div>
      )}
      {helpOpen && (
        <FormulaTemplateHelpModal
          templates={templates}
          initialId={selectedId}
          weapon={weapon}
          onClose={() => setHelpOpen(false)}
        />
      )}
      {onSaveAs && (
        <div className="formula-picker__row">
          {saving === null ? (
            <Button
              type="button"
              variant="ghost"
              data-testid="formula-save-as"
              onClick={() => {
                setMessage(null);
                setSaving('');
              }}
            >
              {t('formulaTemplates.save_as')}
            </Button>
          ) : (
            <>
              <input
                type="text"
                className="form-input formula-picker__name"
                maxLength={80}
                autoFocus
                value={saving}
                placeholder={t('formulaTemplates.save_name_ph')}
                aria-label={t('formulaTemplates.save_name_ph')}
                data-testid="formula-save-name"
                onChange={e => setSaving(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void save();
                  }
                }}
              />
              <Button
                type="button"
                variant="primary"
                disabled={!saving.trim()}
                data-testid="formula-save-confirm"
                onClick={() => void save()}
              >
                {t('formulaTemplates.save')}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSaving(null)}>
                {t('actions.cancel')}
              </Button>
            </>
          )}
          {message && (
            <span
              role="status"
              data-testid="formula-save-status"
              className={message.ok ? 'formula-picker__ok' : 'formula-picker__error'}
            >
              {message.text}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default FormulaTemplatePicker;
