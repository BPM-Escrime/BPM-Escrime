/**
 * BPM - Escrime - Aide des modèles de formule : chaque modèle expliqué en clair (#1948)
 * Lu sur la formule du modèle elle-même (phases, qualification, tirage, entrées directes,
 * équipes) : aucun texte à tenir à jour par modèle, modèles personnels compris. Fonctions pures,
 * libellés par la traduction de l'écran.
 * Licensed under GPL-3.0
 */

import { Category, Weapon } from '../../../shared/types';
import type { AdvancementRule } from '../../../shared/types';
import {
  ENTRY_FROM_INITIAL,
  formulaOf,
  type DirectEntry,
  type FormulaPhaseV2,
  type FormulaV2,
  type PhaseEntrySettings,
  type TableauPhase,
} from '../../../shared/domain/formula/formulaV2';
import {
  templateToSettings,
  type FormulaTemplate,
} from '../../../shared/domain/formula/formulaTemplate';
import { categoryLabel, genderLabel, weaponLabel } from '../../../shared/utils/categoryLabel';
import { teamMatchTarget } from '../../../shared/domain/teams/teamMatchRule';

type Translate = (key: string, params?: { [key: string]: string | number }) => string;

const K = 'formulaCatalog.';

/** Arme sous laquelle lire un modèle : celle de l'épreuve, sinon la première admise, sinon l'épée */
function weaponOf(t: FormulaTemplate, weapon?: Weapon): Weapon {
  if (weapon && (!t.applies?.weapons || t.applies.weapons.includes(weapon))) return weapon;
  if (t.body.kind === 'custom' || (t.body.kind === 'formula' && t.body.other)) return Weapon.CUSTOM;
  return t.applies?.weapons?.[0] ?? weapon ?? Weapon.EPEE;
}

/** Formule v2 d'un modèle, telle qu'elle serait appliquée à l'épreuve */
export function templateFormula(t: FormulaTemplate, weapon?: Weapon): FormulaV2 {
  if (t.body.kind === 'formula') return t.body.formula;
  const w = weaponOf(t, weapon);
  return formulaOf({
    weapon: w,
    category: t.applies?.categories?.[0] ?? Category.SENIOR,
    settings: templateToSettings(t, w, undefined),
  });
}

/** Nom d'une phase dans le texte (« tour de poules 2 », « tableau 1 », « Tour Quest ») */
function phaseName(f: FormulaV2, phase: FormulaPhaseV2, tr: Translate): string {
  const same = f.phases.filter(p => p.kind === phase.kind);
  const n = same.indexOf(phase) + 1;
  if (phase.kind === 'pool') return tr(`${K}name_pool`, { n });
  if (phase.kind === 'tableau')
    return same.length > 1 ? tr(`${K}name_tableau_n`, { n }) : tr(`${K}name_tableau`);
  if (phase.kind === 'quest') return tr(`${K}name_quest`);
  return tr(`${K}name_split`);
}

function qualificationLine(q: AdvancementRule, tr: Translate): string {
  switch (q.mode) {
    case 'percentage':
      return tr(`${K}q_percentage`, { p: q.percentage ?? 100 });
    case 'fixed_count':
      return tr(`${K}q_fixed_count`, { n: q.count ?? 0 });
    case 'fixed_bracket':
      return tr(`${K}q_fixed_bracket`, { n: q.count ?? 0 });
    case 'pool_winner':
      return tr(`${K}q_pool_winner`);
    case 'pool_heads':
      return tr(`${K}q_pool_heads`, { n: q.count ?? 0 });
    default:
      return tr(`${K}q_all`);
  }
}

function entryLine(f: FormulaV2, e: DirectEntry, tr: Translate): string {
  const source =
    e.from === ENTRY_FROM_INITIAL
      ? tr(`${K}source_initial`)
      : (() => {
          const p = f.phases.find(x => x.id === e.from);
          return p ? tr(`${K}source_phase`, { phase: phaseName(f, p, tr) }) : e.from;
        })();
  // Numéros de série, au plus N ; plage qui complète l'effectif (docs/adr/0082)
  if (e.serials) {
    const bounds = {
      from: e.serials.from ?? 1,
      to: e.serials.to ?? tr(`${K}entry_serials_last`),
      source,
    };
    return e.count === undefined
      ? tr(`${K}entry_serials`, bounds)
      : tr(`${K}entry_serials_count`, { ...bounds, count: e.count });
  }
  const from = e.ranks?.from ?? 1;
  if (e.ranks?.fill) return tr(`${K}entry_fill`, { from, source });
  return e.ranks?.to !== undefined
    ? tr(`${K}entry_range`, { from, to: e.ranks.to, source })
    : tr(`${K}entry_from`, { from, source });
}

function entrySettingsLines(f: FormulaV2, p: PhaseEntrySettings, tr: Translate): string[] {
  const out = (p.entries ?? []).map(e => entryLine(f, e, tr));
  if (p.target !== undefined) out.push(tr(`${K}target`, { n: p.target }));
  return out;
}

function drawLine(p: TableauPhase, tr: Translate): string {
  const mode = p.draw ?? 'strict';
  const parts = [tr(`${K}draw_${mode}`)];
  if (mode === 'pairs') {
    if (p.drawHeads) parts.push(tr(`${K}draw_heads`, { n: p.drawHeads }));
    if (p.drawUpTo) parts.push(tr(`${K}draw_up_to`, { n: p.drawUpTo }));
  }
  return parts.join(', ');
}

/** Une phase : intitulé et détails, dans l'ordre de la formule */
export interface FormulaHelpStep {
  title: string;
  details: string[];
}

/** Déroulé d'une formule en clair, phase par phase, puis le classement final */
export function formulaHelpSteps(f: FormulaV2, tr: Translate): FormulaHelpStep[] {
  const steps: FormulaHelpStep[] = [];
  f.phases.forEach((p, i) => {
    const last = i === f.phases.length - 1;
    const title = phaseName(f, p, tr);
    if (p.kind === 'pool') {
      const details = [
        tr(`${K}pool_size`, { min: p.sizeMin, max: p.sizeMax, score: p.maxScore }),
        ...entrySettingsLines(f, p, tr),
      ];
      if (p.boutOrder === 'waves' || p.boutOrder === 'waves_classic')
        details.push(tr(`${K}pool_waves`));
      if (!last && f.phases[i + 1]?.kind !== 'split' && !hasTarget(f.phases[i + 1]))
        details.push(qualificationLine(p.qualification, tr));
      steps.push({ title, details });
    } else if (p.kind === 'quest') {
      steps.push({
        title,
        details: p.config.qualifiersCount
          ? [tr(`${K}quest_qualifiers`, { n: p.config.qualifiersCount })]
          : [],
      });
    } else if (p.kind === 'tableau') {
      const details = [
        p.stopAt
          ? tr(`${K}tableau_stopped`, { score: p.maxScore, n: p.stopAt })
          : tr(`${K}tableau_full`, { score: p.maxScore }),
        ...entrySettingsLines(f, p, tr),
        drawLine(p, tr),
      ];
      if (!p.stopAt && p.thirdPlace) details.push(tr(`${K}third_place`));
      if (!p.stopAt && p.allPlaces)
        details.push(
          p.placesUpTo ? tr(`${K}all_places_up_to`, { n: p.placesUpTo }) : tr(`${K}all_places`)
        );
      steps.push({ title, details });
    } else {
      steps.push({
        title,
        details: [
          tr(`${K}split`, { n: p.branches.length, criterion: tr(`${K}criterion_${p.criterion}`) }),
          ...p.branches.map(b => b.label),
        ],
      });
    }
  });
  const general: string[] = [];
  const team = f.general.teamMatch;
  if (team)
    general.push(
      tr(`${K}team_match`, {
        starters: team.starters,
        reserves: team.reserves,
        // Cible = palier × nombre de relais (absent : titulaires², ADR-0044 amendée le 2026-12-11)
        target: teamMatchTarget(team),
      })
    );
  if (f.general.teamEntryRanking && f.general.teamEntryRanking !== 'bpm')
    general.push(tr(`${K}team_ranking_${f.general.teamEntryRanking}`));
  steps.push({ title: tr(`${K}final`), details: general });
  return steps;
}

const hasTarget = (p: FormulaPhaseV2 | undefined) =>
  !!p && (p.kind === 'pool' || p.kind === 'tableau') && p.target !== undefined;

/** À qui s'adresse le modèle : armes, catégories, sexes, individuel ou équipes, championnat, effectif */
export function templateAppliesLines(t: FormulaTemplate, tr: Translate): string[] {
  const a = t.applies;
  if (!a) return [];
  const out: string[] = [];
  if (a.weapons?.length) out.push(a.weapons.map(w => weaponLabel(w, tr)).join(', '));
  if (a.categories?.length) out.push(a.categories.map(c => categoryLabel(c, tr)).join(', '));
  if (a.genders?.length) out.push(a.genders.map(g => genderLabel(String(g), tr)).join(', '));
  if (a.team !== undefined) out.push(tr(a.team ? `${K}team` : `${K}individual`));
  if (a.championship)
    out.push(tr(`${K}championship`, { value: a.championship.split('|').join(', ') }));
  if (a.entries?.min !== undefined || a.entries?.max !== undefined)
    out.push(
      tr(`${K}entries_count`, {
        min: a.entries?.min ?? 2,
        max: a.entries?.max ?? '∞',
      })
    );
  return out;
}
