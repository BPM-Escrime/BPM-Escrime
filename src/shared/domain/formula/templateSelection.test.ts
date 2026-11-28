/**
 * Modèle proposé à la création (docs/adr/0047, « Modèle proposé à la création ») :
 * suggestTemplates — écartement des incompatibles (arme, catégorie, type, sexe et tranche
 * d'effectif contraires), score par critères dans l'ordre de l'ADR, ordre du catalogue à score
 * égal, raisons, standard actuel en tête sans en-tête fédéral.
 */
import { describe, expect, it } from 'vitest';
import { Category, Gender, Weapon, type FederalCompetitionInfo } from '../../types';
import { providedTemplates } from './presets/bpmTemplates';
import { draftFromSettings } from './formulaDraft';
import {
  templateMatches,
  type FormulaTemplate,
  type FormulaTemplateApplies,
} from './formulaTemplate';
import {
  championshipMatch,
  suggestTemplates,
  SUGGESTION_WEIGHTS,
  type SuggestionContext,
} from './templateSelection';

const draft = draftFromSettings(Weapon.FOIL, Category.SENIOR, undefined);
/** Modèle de test : fleuret seniors individuel, critères en plus */
const tpl = (
  id: string,
  applies: Partial<FormulaTemplateApplies>,
  extra: Partial<FormulaTemplate> = {}
): FormulaTemplate => ({
  id,
  source: 'provided',
  name: id,
  applies: { weapons: [Weapon.FOIL], categories: [Category.SENIOR], team: false, ...applies },
  body: { kind: 'draft', draft },
  ...extra,
});
const ctx: SuggestionContext = {
  weapon: Weapon.FOIL,
  category: Category.SENIOR,
  isTeamEvent: false,
};
const header = (h: Partial<FederalCompetitionInfo>): FederalCompetitionInfo => h;
const ids = (list: { template: FormulaTemplate }[]) => list.map(s => s.template.id);

describe('suggestTemplates : écartement (docs/adr/0047)', () => {
  it('incompatible par l’arme, la catégorie ou le type : écarté', () => {
    const list = [
      tpl('ok', {}),
      tpl('arme', { weapons: [Weapon.EPEE] }),
      tpl('cat', { categories: [Category.U17] }),
      tpl('type', { team: true }),
    ];
    expect(ids(suggestTemplates(list, ctx))).toEqual(['ok']);
  });

  it('sexe ou tranche d’effectif contraires au contexte connu : écarté ; inconnus : gardés sans point', () => {
    const list = [
      tpl('dames', { genders: [Gender.FEMALE] }),
      tpl('petit', { entries: { max: 10 } }),
      tpl('libre', {}),
    ];
    expect(ids(suggestTemplates(list, { ...ctx, gender: Gender.MALE, fencerCount: 30 }))).toEqual([
      'libre',
    ]);
    const unknown = suggestTemplates(list, { ...ctx, federal: header({}) });
    expect(ids(unknown)).toEqual(['dames', 'petit', 'libre']);
    expect(new Set(unknown.map(s => s.score)).size).toBe(1);
  });

  it('templateMatches : même écartement pour le sexe et la tranche (retour au standard, Q21)', () => {
    const dames = tpl('dames', { genders: [Gender.FEMALE], entries: { min: 6 } });
    expect(templateMatches(dames, { ...ctx, gender: Gender.MALE })).toBe(false);
    expect(templateMatches(dames, { ...ctx, fencerCount: 4 })).toBe(false);
    expect(templateMatches(dames, { ...ctx, gender: Gender.FEMALE, fencerCount: 6 })).toBe(true);
    expect(templateMatches(dames, ctx)).toBe(true);
  });
});

describe('suggestTemplates : fournis puis personnels (docs/adr/0033)', () => {
  const list = [
    tpl('perso/precis', { championship: 'N1' }, { source: 'personal' }),
    tpl('fourni/a', {}),
    tpl('fourni/n1', { championship: 'N1' }),
  ];
  const fed = header({ championship: 'N1' });

  it('un personnel mieux classé reste après les fournis, chaque groupe classé par score', () => {
    const ranked = suggestTemplates(list, { ...ctx, federal: fed });
    expect(ids(ranked)).toEqual(['fourni/n1', 'fourni/a', 'perso/precis']);
    expect(ranked[2].score).toBeGreaterThan(ranked[1].score);
  });

  it('sans en-tête fédéral : fournis d’abord aussi', () => {
    expect(ids(suggestTemplates(list, ctx))).toEqual(['fourni/a', 'fourni/n1', 'perso/precis']);
  });

  it('seuls des personnels : classés entre eux', () => {
    const only = [
      tpl('perso/a', {}, { source: 'personal' }),
      tpl('perso/n1', { championship: 'N1' }, { source: 'personal' }),
    ];
    expect(ids(suggestTemplates(only, { ...ctx, federal: fed }))).toEqual(['perso/n1', 'perso/a']);
  });
});

describe('suggestTemplates : score dans l’ordre des critères (docs/adr/0047)', () => {
  const fed = header({ championship: 'Nationale 1', domain: 'N' });
  const full: SuggestionContext = { ...ctx, gender: Gender.FEMALE, fencerCount: 40, federal: fed };

  it('chaque critère pèse plus que tous les suivants réunis', () => {
    const w = Object.values(SUGGESTION_WEIGHTS);
    w.forEach((v, i) => expect(v).toBeGreaterThan(w.slice(i + 1).reduce((a, b) => a + b, 0)));
  });

  it('1 championnat > 2 domaine > 3 sexe > 4 effectif > 5 catégorie et arme explicites > 6 validé > 7 saison', () => {
    const domain = ['N'];
    const list = [
      tpl('saison', { weapons: undefined }, { season: '2026-2027' }),
      tpl(
        'valide',
        { weapons: undefined },
        {
          validation: { status: 'validated', validatedBy: 'DT', validatedOn: '2026-11-28' },
          season: '2025-2026',
        }
      ),
      tpl('explicite', {}),
      tpl('effectif', { entries: { min: 30, max: 60 }, weapons: undefined }),
      tpl('sexe', { genders: [Gender.FEMALE], weapons: undefined }),
      tpl('domaine', { domains: domain, weapons: undefined }),
      tpl('championnat', { championship: 'N1|Nationale 1', weapons: undefined }),
    ];
    expect(ids(suggestTemplates(list, full))).toEqual([
      'championnat',
      'domaine',
      'sexe',
      'effectif',
      'explicite',
      'valide',
      'saison',
    ]);
  });

  it('saison : deux saisons d’un même règlement, la plus récente passe devant', () => {
    const list = [
      tpl('ffe-2025-2026/x', {}, { season: '2025-2026' }),
      tpl('ffe-2026-2027/x', {}, { season: '2026-2027' }),
    ];
    const ranked = suggestTemplates(list, full);
    expect(ids(ranked)).toEqual(['ffe-2026-2027/x', 'ffe-2025-2026/x']);
    expect(ranked[0].reasons[ranked[0].reasons.length - 1]).toEqual({
      criterion: 'season',
      value: '2026-2027',
    });
  });

  it('domaine contraire : ne compte pas, sans écarter le modèle', () => {
    const list = [tpl('intl', { domains: ['I'] })];
    const [s] = suggestTemplates(list, full);
    expect(s.template.id).toBe('intl');
    expect(s.reasons.some(r => r.criterion === 'domain')).toBe(false);
  });

  it('à score égal, l’ordre du catalogue décide', () => {
    const list = [tpl('a', { domains: ['N'] }), tpl('b', { domains: ['N'] }), tpl('c', {})];
    expect(ids(suggestTemplates(list, full))).toEqual(['a', 'b', 'c']);
    expect(ids(suggestTemplates([list[1], list[0]], full))).toEqual(['b', 'a']);
  });

  it('raisons : critères satisfaits, dans l’ordre d’affichage', () => {
    const t = tpl('n1', {
      championship: 'N1|Nationale 1',
      domains: ['N'],
      genders: [Gender.FEMALE],
      team: true,
    });
    const [s] = suggestTemplates([t], { ...full, isTeamEvent: true });
    expect(s.reasons).toEqual([
      { criterion: 'championship', value: 'Nationale 1' },
      { criterion: 'domain', value: 'N' },
      { criterion: 'gender', value: Gender.FEMALE },
      { criterion: 'team', value: true },
      { criterion: 'category', value: Category.SENIOR },
      { criterion: 'weapon', value: Weapon.FOIL },
    ]);
    const w = SUGGESTION_WEIGHTS;
    expect(s.score).toBe(w.championship + w.domains + w.genders + w.explicit);
  });

  it('sexe lu dans l’en-tête fédéral quand le contexte ne le donne pas', () => {
    const list = [
      tpl('hommes', { genders: [Gender.MALE] }),
      tpl('dames', { genders: [Gender.FEMALE] }),
    ];
    expect(ids(suggestTemplates(list, { ...ctx, federal: header({ gender: 'F' }) }))).toEqual([
      'dames',
    ]);
    expect(ids(suggestTemplates(list, { ...ctx, federal: header({ gender: 'D' }) }))).toEqual([
      'dames',
    ]);
    expect(ids(suggestTemplates(list, { ...ctx, federal: header({ gender: 'H' }) }))).toEqual([
      'hommes',
    ]);
  });
});

describe('suggestTemplates : sexe et championnat non reconnu (docs/adr/0047, amendée le 2026-11-28)', () => {
  const dames = { ...ctx, gender: Gender.FEMALE, federal: header({ domain: 'N' }) };
  const base = tpl('base', { domains: ['N'] });
  const champDames = tpl('champ-dames', {
    championship: 'N2|Nationale 2',
    domains: ['N'],
    genders: [Gender.FEMALE],
  });

  it('championnat non reconnu : pas de point sur le sexe, ni raison « gender »', () => {
    const ranked = suggestTemplates([champDames, base], {
      ...dames,
      federal: header({ championship: 'FFE', domain: 'N' }),
    });
    expect(ids(ranked)).toEqual(['champ-dames', 'base']);
    expect(ranked[0].score).toBe(SUGGESTION_WEIGHTS.domains + SUGGESTION_WEIGHTS.explicit);
    expect(ranked[0].score).toBe(ranked[1].score);
    expect(ranked[0].reasons.some(r => r.criterion === 'gender')).toBe(false);
    expect(ranked[0].reasons.some(r => r.criterion === 'championship')).toBe(false);
  });

  it('modèle plus loin dans le catalogue : il passe devant le modèle de championnat', () => {
    const ranked = suggestTemplates([champDames, base], {
      ...dames,
      federal: header({ championship: 'FFE', domain: 'N' }),
    });
    // à score égal, l'ordre du catalogue ; inversé, le modèle sans championnat passe devant
    expect(
      ids(
        suggestTemplates([base, champDames], {
          ...dames,
          federal: header({ championship: 'FFE', domain: 'N' }),
        })
      )
    ).toEqual(['base', 'champ-dames']);
    expect(ranked).toHaveLength(2);
  });

  it('championnat reconnu : le sexe compte à nouveau', () => {
    const ranked = suggestTemplates([champDames, base], {
      ...dames,
      federal: header({ championship: 'Championnat de France N2', domain: 'N' }),
    });
    expect(ids(ranked)).toEqual(['champ-dames', 'base']);
    const w = SUGGESTION_WEIGHTS;
    expect(ranked[0].score).toBe(w.championship + w.domains + w.genders + w.explicit);
    expect(ranked[0].reasons.map(r => r.criterion)).toContain('gender');
  });

  it('modèle sans motif championship : le sexe compte, avec ou sans championnat dans l’en-tête', () => {
    const sexe = tpl('sexe', { genders: [Gender.FEMALE] });
    for (const championship of ['FFE', undefined]) {
      const [s] = suggestTemplates([sexe], { ...dames, federal: header({ championship }) });
      expect(s.reasons.map(r => r.criterion)).toContain('gender');
    }
  });

  it('catalogue FFE, en-tête Championnat="FFE", fleuret seniors dames, domaine N : nationale sur 1 jour devant CdF N2 dames', () => {
    const all = providedTemplates();
    const federal = header({ championship: 'FFE', domain: 'N' });
    const ranked = suggestTemplates(all, {
      weapon: Weapon.FOIL,
      category: Category.SENIOR,
      isTeamEvent: false,
      gender: Gender.FEMALE,
      federal,
    });
    const rank = (id: string) => ranked.findIndex(s => s.template.id === id);
    const nationale = 'ffe-2025-2026/fleuret-ind-nationale-1-jour';
    const n2Dames = 'ffe-2025-2026/fleuret-ind-seniors-n2-dames';
    expect(ranked[0].template.id).toBe(nationale);
    expect(rank(nationale)).toBeLessThan(rank(n2Dames));
    // le modèle de championnat reste proposé, sans point de championnat ni de sexe
    expect(ranked[rank(n2Dames)].reasons.map(r => r.criterion)).not.toContain('gender');
    // championnat reconnu : le sexe compte à nouveau
    const [n2] = suggestTemplates(all, {
      weapon: Weapon.FOIL,
      category: Category.SENIOR,
      isTeamEvent: false,
      gender: Gender.FEMALE,
      federal: header({ championship: 'N2', domain: 'N' }),
    });
    expect(n2.template.id).toBe(n2Dames);
    expect(n2.reasons.map(r => r.criterion)).toContain('gender');
  });
});

describe('championshipMatch : motif comparé sans casse au champ « Championnat »', () => {
  it('alternatives, casse et accents ignorés, mot entier', () => {
    expect(championshipMatch('N1|Nationale 1', 'Championnat de France N1')).toBe('N1');
    expect(championshipMatch('N1|Nationale 1', 'NATIONALE 1 dames')).toBe('Nationale 1');
    expect(championshipMatch('Fête des Jeunes', 'fete des jeunes M15')).toBe('Fête des Jeunes');
    expect(championshipMatch('N1', 'N12')).toBeUndefined();
    expect(championshipMatch('N1', undefined)).toBeUndefined();
    expect(championshipMatch(undefined, 'N1')).toBeUndefined();
  });
});

describe('suggestTemplates sur le catalogue fourni', () => {
  const all = providedTemplates();

  it('sans en-tête fédéral : le standard actuel en tête (ADR-0033, inchangé)', () => {
    for (const [weapon, category, isTeamEvent] of [
      [Weapon.FOIL, Category.U17, false],
      [Weapon.FOIL, Category.SENIOR, true],
      [Weapon.EPEE, Category.V1, false],
      [Weapon.LASER, Category.SENIOR, false],
    ] as const) {
      const [first] = suggestTemplates(all, {
        weapon,
        category,
        isTeamEvent,
        gender: Gender.FEMALE,
      });
      expect(first.template.code, `${weapon} ${category}`).toBe('standard');
      expect(first.template.id).toBe(
        `bpm/${weapon}/${category}/${isTeamEvent ? 'team' : 'ind'}/standard`
      );
    }
  });

  it('en-tête FFE N2, fleuret M17 dames : CdF M17 / M20 N2 dames, avec sa raison', () => {
    const [first] = suggestTemplates(all, {
      weapon: Weapon.FOIL,
      category: Category.U17,
      isTeamEvent: false,
      gender: Gender.FEMALE,
      federal: header({ championship: 'N2', domain: 'N' }),
    });
    expect(first.template.id).toBe('ffe-2025-2026/fleuret-ind-m17-m20-n2-dames');
    expect(first.reasons.map(r => r.criterion)).toEqual([
      'championship',
      'domain',
      'gender',
      'team',
      'category',
      'weapon',
      'season',
    ]);
  });

  it('en-tête FIE, épée seniors par équipes, Coupe du monde : tirage par paires après 4 têtes', () => {
    const [first] = suggestTemplates(all, {
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
      isTeamEvent: true,
      federal: header({ championship: 'Coupe du monde', domain: 'I', gender: 'M' }),
    });
    expect(first.template.id).toBe('fie-2026-2027/eq-coupe-du-monde');
  });

  it('en-tête ASL, Sabre Laser seniors, CFSL : version CFSL', () => {
    const [first] = suggestTemplates(all, {
      weapon: Weapon.LASER,
      category: Category.SENIOR,
      isTeamEvent: false,
      gender: Gender.MIXED,
      federal: header({ championship: 'CFSL', domain: 'N' }),
    });
    expect(first.template.id).toBe('asl-2026-2027/ind-cfsl-senior');
  });

  it('en-tête sans critère satisfait : le modèle explicite le mieux placé du catalogue', () => {
    const [first] = suggestTemplates(all, {
      weapon: Weapon.EPEE,
      category: Category.U13,
      isTeamEvent: false,
      federal: header({ domain: 'R' }),
    });
    expect(first.template.id).toBe('bpm/E/U13/ind/standard');
  });
});
