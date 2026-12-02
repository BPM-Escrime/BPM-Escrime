/**
 * BPM - Escrime - Modèle proposé à la création (#1948 lot 5, docs/adr/0047)
 * `suggestTemplates` classe les modèles compatibles avec le contexte de l'épreuve (arme,
 * catégorie, type, sexe, effectif connu, en-tête fédéral). Score : critères satisfaits, du plus
 * fort au plus faible (championnat, domaine, sexe sauf championnat non reconnu, tranche d'effectif, catégorie et arme
 * explicites, modèle validé, saison la plus récente). Raisons : critères satisfaits, affichés par
 * l'écran. Sans en-tête fédéral : le standard actuel en tête (ADR-0033). Domaine pur.
 * Licensed under GPL-3.0
 */

import type { Category, FederalCompetitionInfo, Gender, Weapon } from '../../types';
import {
  entriesContrary,
  genderContrary,
  standardTemplate,
  templateMatches,
  type FormulaTemplate,
  type TemplateContext,
} from './formulaTemplate';

/** Contexte de l'épreuve : arme, catégorie, type, sexe, effectif connu, en-tête fédéral, titre */
export interface SuggestionContext extends TemplateContext {
  federal?: FederalCompetitionInfo | null;
  /**
   * Titre de l'épreuve (`TitreLong` de l'en-tête) : le motif `championship` y est cherché après
   * le champ « Championnat », qui vaut « FFE » dans les fichiers de l'extranet (docs/adr/0047,
   * amendée le 2026-11-29) ; absent : titre de l'en-tête fédéral
   */
  title?: string;
}

/** Critère satisfait, dans l'ordre d'affichage (docs/adr/0047, « Raison ») */
export type TemplateReason =
  | { criterion: 'championship'; value: string }
  | { criterion: 'domain'; value: string }
  | { criterion: 'gender'; value: Gender }
  | { criterion: 'entries'; min?: number; max?: number }
  | { criterion: 'team'; value: boolean }
  | { criterion: 'category'; value: Category }
  | { criterion: 'weapon'; value: Weapon }
  | { criterion: 'validated' }
  | { criterion: 'season'; value: string };

export interface TemplateSuggestion {
  template: FormulaTemplate;
  score: number;
  reasons: TemplateReason[];
}

/**
 * Poids des critères, du plus fort au plus faible (docs/adr/0047) : chacun pèse plus que tous
 * les suivants réunis, le score se lit donc comme un classement lexicographique.
 */
export const SUGGESTION_WEIGHTS = {
  championship: 64,
  domains: 32,
  genders: 16,
  entries: 8,
  explicit: 4,
  validated: 2,
  season: 1,
} as const;

// « ½ » lu comme « 1/2 » : sans quoi « ½ finale » se réduirait à « finale »
const fold = (s: string) =>
  s.replace(/½/g, ' 1/2 ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Alternative du motif `championship` trouvée dans un champ texte : « Championnat », puis titre de
 * l'épreuve (sans casse ni
 * accents, mot entier : « N1 » ne prend pas « N12 ») ; undefined : aucune
 */
export function championshipMatch(pattern: string | undefined, field: string | undefined) {
  if (!pattern || !field) return undefined;
  const text = ` ${fold(field).replace(/[^a-z0-9]+/g, ' ')} `;
  return pattern
    .split('|')
    .map(a => a.trim())
    .find(a => {
      const words = fold(a)
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      return words.length > 0 && text.includes(` ${words} `);
    });
}

/** Source d'un modèle fourni (« fie », « ffe », « asl »…) : préfixe de son identifiant */
const sourceOf = (t: FormulaTemplate) => t.id.split(/[-/]/)[0];

/**
 * Score et raisons d'un modèle compatible ; `latest` : saison la plus récente des candidats de
 * la même source (deux saisons d'un même règlement : la plus récente passe devant)
 */
function scoreOf(t: FormulaTemplate, ctx: SuggestionContext, latest?: string): TemplateSuggestion {
  const a = t.applies ?? {};
  const federal = ctx.federal ?? undefined;
  const reasons: TemplateReason[] = [];
  let score = 0;
  const champ =
    championshipMatch(a.championship, federal?.championship) ??
    championshipMatch(a.championship, ctx.title ?? federal?.title);
  if (champ) {
    score += SUGGESTION_WEIGHTS.championship;
    reasons.push({ criterion: 'championship', value: champ });
  }
  const domain = federal?.domain?.trim().toUpperCase();
  if (a.domains && domain && a.domains.includes(domain)) {
    score += SUGGESTION_WEIGHTS.domains;
    reasons.push({ criterion: 'domain', value: domain });
  }
  // Sexe et effectif : contraires, le modèle est déjà écarté ; inconnus, ils ne comptent pas.
  // Un modèle de championnat non reconnu par l'en-tête ne gagne pas de point sur le sexe
  // (docs/adr/0047, amendée le 2026-11-28) : « Championnat="FFE" » ne désigne aucun championnat
  const unrecognized = !!a.championship && !champ;
  if (a.genders && ctx.gender && !unrecognized && !genderContrary(a.genders, ctx.gender)) {
    score += SUGGESTION_WEIGHTS.genders;
    reasons.push({ criterion: 'gender', value: ctx.gender });
  }
  if (a.entries && ctx.fencerCount !== undefined && !entriesContrary(a.entries, ctx.fencerCount)) {
    score += SUGGESTION_WEIGHTS.entries;
    reasons.push({ criterion: 'entries', ...a.entries });
  }
  if (a.team !== undefined) reasons.push({ criterion: 'team', value: a.team });
  const category = a.categories?.length && ctx.category ? ctx.category : undefined;
  const weapon = a.weapons?.length ? ctx.weapon : undefined;
  if (category && weapon) score += SUGGESTION_WEIGHTS.explicit;
  if (category) reasons.push({ criterion: 'category', value: category });
  if (weapon) reasons.push({ criterion: 'weapon', value: weapon });
  if (t.validation?.status === 'validated') {
    score += SUGGESTION_WEIGHTS.validated;
    reasons.push({ criterion: 'validated' });
  }
  if (t.season && latest && t.season === latest) {
    score += SUGGESTION_WEIGHTS.season;
    reasons.push({ criterion: 'season', value: t.season });
  }
  return { template: t, score, reasons };
}

/** Code « Sexe » de l'extranet : M ou H, F ou D, X */
const FEDERAL_GENDERS: Record<string, Gender> = {
  M: 'M' as Gender,
  H: 'M' as Gender,
  F: 'F' as Gender,
  D: 'F' as Gender,
  X: 'X' as Gender,
};

/** Le sexe connu : celui du contexte, sinon celui de l'en-tête fédéral */
function genderOf(ctx: SuggestionContext): Gender | undefined {
  if (ctx.gender) return ctx.gender;
  return FEDERAL_GENDERS[ctx.federal?.gender?.trim().toUpperCase() ?? ''];
}

/**
 * Modèles compatibles avec le contexte, du mieux classé au moins bien classé (docs/adr/0047) :
 * les modèles fournis d'abord, puis les personnels, chaque groupe classé de même (ADR-0033).
 * Incompatible (arme, catégorie, type, sexe ou tranche d'effectif contraires) : écarté. À score
 * égal, l'ordre du catalogue. Sans en-tête fédéral : le standard actuel en tête (ADR-0033).
 */
export function suggestTemplates(
  templates: readonly FormulaTemplate[],
  context: SuggestionContext
): TemplateSuggestion[] {
  const ctx: SuggestionContext = { ...context, gender: genderOf(context) };
  const candidates = templates.filter(t => templateMatches(t, ctx));
  const latest = new Map<string, string>();
  for (const t of candidates) {
    const max = latest.get(sourceOf(t));
    if (t.season && (!max || t.season > max)) latest.set(sourceOf(t), t.season);
  }
  const byScore = candidates
    .map((t, index) => ({ s: scoreOf(t, ctx, latest.get(sourceOf(t))), index }))
    .sort((x, y) => y.s.score - x.s.score || x.index - y.index)
    .map(x => x.s);
  // Fournis d'abord, personnels ensuite, chaque groupe classé par score (ADR-0033 : « fournis
  // puis personnels ») ; la proposition par défaut est donc le mieux classé des fournis
  const ranked = [
    ...byScore.filter(s => s.template.source === 'provided'),
    ...byScore.filter(s => s.template.source !== 'provided'),
  ];
  if (ctx.federal) return ranked;
  const standard = standardTemplate(candidates, ctx);
  if (!standard) return ranked;
  return [
    ...ranked.filter(s => s.template === standard),
    ...ranked.filter(s => s.template !== standard),
  ];
}
