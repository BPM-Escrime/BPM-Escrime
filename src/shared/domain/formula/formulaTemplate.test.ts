import { describe, expect, it } from 'vitest';
import {
  Category,
  CompetitionSettings,
  CustomDEConfig,
  CustomPoolRoundConfig,
  Weapon,
} from '../../types';
import { buildDefaultCompetitionSettings } from '../../utils/defaultCompetitionSettings';
import { createDefaultCustomFormula } from '../../utils/tournamentTemplates';
import { draftFromSettings, draftToSettings } from './formulaDraft';
import { normalizeCustomFormula } from './formulaFrieze';
import {
  filterTemplates,
  formulaDeviations,
  standardTemplate,
  templateIssues,
  templateMatches,
  templateToSettings,
  validatePersonalTemplates,
  type FormulaTemplate,
} from './formulaTemplate';
import { applyFormulaOperations, formulaOperationsBetween, formulaView } from './formulaOperations';
import {
  providedTemplates,
  retiredTemplates,
  templateForOrigin,
  withRetiredTemplates,
} from './presets/bpmTemplates';
import {
  customFormulaOf,
  flatSettingsOf,
  formulaFromCustom,
  formulaOf,
  withFlatSettings,
} from './formulaV2';
import { teamFormulaIssues } from '../teams/teamMatchRule';

const defaults = (weapon: Weapon, category: Category, isTeamEvent = false) =>
  buildDefaultCompetitionSettings({ weapon, category, isTeamEvent }) as CompetitionSettings;

describe('catalogue fourni (docs/adr/0033)', () => {
  const all = providedTemplates();

  it('identifiants uniques, modèles valides, lecture seule', () => {
    expect(new Set(all.map(t => t.id)).size).toBe(all.length);
    for (const t of all) expect(templateIssues(t)).toEqual([]);
    expect(Object.isFrozen(all)).toBe(true);
  });

  it('un standard par arme × catégorie × type, égal aux défauts de création', () => {
    for (const weapon of [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE, Weapon.LASER])
      for (const category of Object.values(Category))
        for (const isTeamEvent of [false, true]) {
          const std = standardTemplate(all, { weapon, category, isTeamEvent });
          expect(std, `${weapon} ${category} ${isTeamEvent}`).toBeDefined();
          const settings = defaults(weapon, category, isTeamEvent);
          const comp = {
            weapon,
            category,
            settings: { ...settings, ...templateToSettings(std!, weapon, settings) },
          };
          expect(formulaDeviations(comp, all).state).toBe('standard');
        }
  });

  it('sans catégorie : standard Senior, jamais le premier du catalogue (M9) (docs/adr/0033, #2684)', () => {
    for (const weapon of [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE, Weapon.LASER])
      for (const isTeamEvent of [false, true]) {
        const std = standardTemplate(all, { weapon, isTeamEvent });
        expect(std?.id, `${weapon} ${isTeamEvent}`).toBe(
          `bpm/${weapon}/${Category.SENIOR}/${isTeamEvent ? 'team' : 'ind'}/standard`
        );
      }
    expect(standardTemplate(all, { weapon: Weapon.EPEE })?.id).not.toContain(Category.U9);
    // « Autre » : un seul standard, sans catégorie
    expect(standardTemplate(all, { weapon: Weapon.CUSTOM })?.id).toBe('bpm/C/standard');
    // Catégorie donnée : inchangé
    expect(standardTemplate(all, { weapon: Weapon.EPEE, category: Category.U13 })?.id).toBe(
      'bpm/E/U13/ind/standard'
    );
  });

  it('épée M13 : standard 4 / 8 touches', () => {
    const std = standardTemplate(all, { weapon: Weapon.EPEE, category: Category.U13 })!;
    expect(std.body.kind).toBe('draft');
    if (std.body.kind === 'draft') {
      expect(std.body.draft.poolMaxScore).toBe(4);
      expect(std.body.draft.tableMaxScore).toBe(8);
    }
  });

  it('Sabre Laser : standard individuel avec 3e place, par équipes sans (docs/adr/0047, #2370)', () => {
    for (const category of Object.values(Category)) {
      const ind = standardTemplate(all, { weapon: Weapon.LASER, category })!;
      const team = standardTemplate(all, { weapon: Weapon.LASER, category, isTeamEvent: true })!;
      expect(ind.body.kind === 'draft' && ind.body.draft.thirdPlaceMatch, category).toBe(true);
      expect(team.body.kind === 'draft' && team.body.draft.thirdPlaceMatch, category).toBe(false);
    }
    // Armes olympiques : inchangées
    const epee = standardTemplate(all, { weapon: Weapon.EPEE, category: Category.SENIOR })!;
    expect(epee.body.kind === 'draft' && epee.body.draft.thirdPlaceMatch).toBe(false);
  });

  it('Sabre Laser : épreuve existante de l’ancien standard sans 3e place = Adaptée (docs/adr/0047, #2370)', () => {
    const std = standardTemplate(all, { weapon: Weapon.LASER, category: Category.SENIOR })!;
    const base = defaults(Weapon.LASER, Category.SENIOR);
    const settings = {
      ...base,
      ...templateToSettings(std, Weapon.LASER, base),
    } as CompetitionSettings;
    // Formule enregistrée par l'ancien standard : même origine, 3e place non tirée
    const old = withFlatSettings(
      formulaOf({ weapon: Weapon.LASER, category: Category.SENIOR, settings }),
      {
        thirdPlaceMatch: false,
      }
    )!;
    const comp = {
      weapon: Weapon.LASER,
      category: Category.SENIOR,
      settings: { ...settings, ...flatSettingsOf(old), formula: old },
    };
    const { state, template, deviations } = formulaDeviations(comp, all);
    expect(state).toBe('adapted');
    expect(template?.id).toBe(std.id);
    expect(deviations.map(d => d.field)).toEqual([expect.stringMatching(/thirdPlace$/)]);
    expect(comp.settings.formula.phases.some(p => p.kind === 'tableau' && p.thirdPlace)).toBe(
      false
    );
  });

  it('Sabre Laser : épreuve de l’ancien standard sans formule v2 (réglages plats) = Adaptée (docs/adr/0047, #2370)', () => {
    const std = standardTemplate(all, { weapon: Weapon.LASER, category: Category.SENIOR })!;
    // Épreuve antérieure à la formule v2 : réglages plats de l'ancien standard, sans `formula`
    const settings = {
      ...defaults(Weapon.LASER, Category.SENIOR),
      thirdPlaceMatch: false,
      formulaOrigin: { templateId: std.id },
    };
    const comp = { weapon: Weapon.LASER, category: Category.SENIOR, settings };
    const { state, template, deviations } = formulaDeviations(comp, all);
    expect(state).toBe('adapted');
    expect(template?.id).toBe(std.id);
    expect(deviations).toEqual([{ field: 'thirdPlaceMatch', expected: true, actual: false }]);
    // Formule conservée : la 3e place n'est pas tirée
    expect(comp.settings.thirdPlaceMatch).toBe(false);
  });

  it('Sabre Laser individuel : 2 tours avec 3e place, poules seules sans (docs/adr/0047, #2370)', () => {
    const draftOf = (id: string) => {
      const t = all.find(x => x.id === id)!;
      return t.body.kind === 'draft' ? t.body.draft : undefined;
    };
    for (const category of Object.values(Category)) {
      expect(draftOf(`bpm/L/${category}/ind/two_rounds`)?.thirdPlaceMatch, category).toBe(true);
      const poolsOnly = draftOf(`bpm/L/${category}/ind/pools_only`)!;
      expect(poolsOnly.hasDirectElimination, category).toBe(false);
      expect(poolsOnly.thirdPlaceMatch, category).toBe(false);
    }
    // Épreuve existante « poules seules » en réglages plats : badge inchangé
    const id = `bpm/L/${Category.SENIOR}/ind/pools_only`;
    const settings = {
      ...defaults(Weapon.LASER, Category.SENIOR),
      hasDirectElimination: false,
      thirdPlaceMatch: false,
      formulaOrigin: { templateId: id },
    };
    const comp = { weapon: Weapon.LASER, category: Category.SENIOR, settings };
    expect(formulaDeviations(comp, all).state).toBe('standard');
    // Épreuve existante « 2 tours » sans 3e place : Adaptée, seul écart la 3e place
    const two = `bpm/L/${Category.SENIOR}/ind/two_rounds`;
    const oldTwo = {
      ...defaults(Weapon.LASER, Category.SENIOR),
      poolRounds: 2,
      poolRoundQualifiers: [0],
      thirdPlaceMatch: false,
      formulaOrigin: { templateId: two },
    };
    const r = formulaDeviations({ ...comp, settings: oldTwo }, all);
    expect(r.state).toBe('adapted');
    expect(r.deviations.map(d => d.field)).toEqual(['thirdPlaceMatch']);
  });

  it('Sabre Laser : le standard « bpm » n’est pas un modèle fédéral (docs/adr/0047, #2370)', () => {
    for (const category of Object.values(Category))
      for (const isTeamEvent of [false, true]) {
        const std = standardTemplate(all, { weapon: Weapon.LASER, category, isTeamEvent })!;
        expect(std.id.startsWith('bpm/L/'), std.id).toBe(true);
        expect(std.validation, std.id).toBeUndefined();
        expect(std.season, std.id).toBeUndefined();
        expect(std.reference, std.id).toBeUndefined();
      }
  });

  it('arme « Autre » : standard et Tournoi des rapières, rien d’autre', () => {
    const other = filterTemplates(all, { weapon: Weapon.CUSTOM, category: Category.SENIOR });
    expect(other.map(t => t.code)).toEqual(['standard', 'rapieres']);
    const rap = other[1];
    const s = templateToSettings(rap, Weapon.CUSTOM, undefined);
    // Formule en briques, plus de mode spécial (docs/adr/0043, F4e)
    expect(s.specialMode).toBeUndefined();
    // Plus de `customFormula` écrite (ADR-0036, amendée le 2026-11-30)
    expect(s.customFormula).toBeUndefined();
    expect(s.formula?.phases.map(p => p.kind)).toEqual(['pool', 'tableau']);
    expect(s.poolBoutOrder).toBe('waves');
    expect(s.formula?.general.entry).toMatchObject({ kind: 'team', size: 2 });
  });

  it('modèles « custom » et « draft » appliqués : formule v2 écrite, jamais customFormula (ADR-0036, 2026-11-30)', () => {
    const std = filterTemplates(all, { weapon: Weapon.CUSTOM, category: Category.SENIOR })[0];
    expect(std.id).toBe('bpm/C/standard');
    expect(std.body.kind).toBe('custom');
    const s = templateToSettings(std, Weapon.CUSTOM, undefined);
    expect(s.customFormula).toBeUndefined();
    if (std.body.kind === 'custom')
      expect(s.formula).toEqual(formulaFromCustom(normalizeCustomFormula(std.body.formula)));
    expect(s).toMatchObject(flatSettingsOf(s.formula!));
    const draft = standardTemplate(all, { weapon: Weapon.EPEE, category: Category.U13 })!;
    expect(draft.body.kind).toBe('draft');
    const d = templateToSettings(draft, Weapon.EPEE, undefined, Category.U13);
    expect(d.customFormula).toBeUndefined();
    expect(d.formula?.version).toBe(2);
    expect(d.defaultPoolMaxScore).toBe(4);
    expect(d.formula?.phases.find(p => p.kind === 'tableau')).toMatchObject({ maxScore: 8 });
  });

  it('recherche sans accents ni casse', () => {
    const r = filterTemplates(all, { text: 'RAPIERES' });
    expect(r.map(t => t.id)).toEqual(['bpm/C/rapieres']);
  });
});

describe('modèles « bpm » retirés en G0 : connus pour l’origine, jamais proposés (docs/adr/0047)', () => {
  const retired = retiredTemplates();
  const provided = providedTemplates();

  it('retirés : équipes en relais FIE (Sabre Laser compris), 2 tours et poules seules ; absents du catalogue proposé', () => {
    expect(retired.length).toBeGreaterThan(0);
    for (const t of retired) {
      expect(t.id).toMatch(/^bpm\/[EFSL]\/\w+\/team\/(two_rounds|pools_only)$/);
      expect(provided.some(p => p.id === t.id)).toBe(false);
    }
    // 4 armes (Sabre Laser compris, #2370) × 13 catégories (M23 et +35 compris, docs/adr/0050) × 2 variantes
    expect(retired).toHaveLength(104);
  });

  it('modèles d’équipe proposés : aucune remarque teamFormulaIssues (#2370, docs/adr/0044)', () => {
    for (const t of provided.filter(x => x.id.startsWith('bpm/') && x.applies?.team)) {
      const weapon = t.applies!.weapons![0];
      const category = t.applies!.categories![0];
      const base = defaults(weapon, category, true);
      const settings = { ...base, ...templateToSettings(t, weapon, base) };
      const formula = formulaOf({ weapon, category, settings });
      const scope = { weapon, isTeamEvent: true, teamFormat: settings.teamFormat };
      expect(teamFormulaIssues(formula, scope), t.id).toEqual([]);
    }
  });

  it('templateForOrigin : fournis, personnels, puis retirés ; withRetiredTemplates sans doublon', () => {
    const id = 'bpm/E/SEN/team/two_rounds';
    expect(templateForOrigin(id, provided)?.id).toBe(id);
    expect(templateForOrigin('bpm/E/SEN/team/standard', provided)?.id).toBe(
      'bpm/E/SEN/team/standard'
    );
    expect(templateForOrigin('inconnu', provided)).toBeUndefined();
    expect(templateForOrigin(undefined, provided)).toBeUndefined();
    expect(withRetiredTemplates(provided)).toHaveLength(provided.length + retired.length);
    expect(withRetiredTemplates(withRetiredTemplates(provided))).toHaveLength(
      provided.length + retired.length
    );
  });

  it('formulaDeviations : origine retirée = Standard ; sans les retirés, Libre', () => {
    const id = 'bpm/E/SEN/team/pools_only';
    const t = retired.find(x => x.id === id)!;
    const base = defaults(Weapon.EPEE, Category.SENIOR, true);
    const settings = { ...base, ...templateToSettings(t, Weapon.EPEE, base) };
    const comp = { weapon: Weapon.EPEE, category: Category.SENIOR, settings };
    expect(formulaDeviations(comp, withRetiredTemplates(provided)).state).toBe('standard');
    expect(formulaDeviations(comp, provided).state).toBe('free');
  });
});

describe('compatibilité, modèles personnels', () => {
  const perso: FormulaTemplate = {
    id: 'perso/1',
    source: 'personal',
    name: 'Mon club',
    body: {
      kind: 'draft',
      draft: draftFromSettings(
        Weapon.EPEE,
        Category.SENIOR,
        defaults(Weapon.EPEE, Category.SENIOR)
      ),
    },
  };

  it('un modèle « draft » ne s’applique pas à l’arme « Autre », ni l’inverse', () => {
    expect(templateMatches(perso, { weapon: Weapon.CUSTOM })).toBe(false);
    expect(templateMatches(perso, { weapon: Weapon.FOIL })).toBe(true);
  });

  it('personnels après les fournis', () => {
    const list = filterTemplates([perso, ...providedTemplates()], {
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    });
    expect(list[list.length - 1].id).toBe('perso/1');
  });

  it('bibliothèque validée : formule hors bornes refusée', () => {
    expect(validatePersonalTemplates([perso])).toHaveLength(1);
    const bad = {
      ...perso,
      body: { kind: 'draft', draft: { ...(perso.body as { draft: object }).draft, poolRounds: 9 } },
    };
    expect(() => validatePersonalTemplates([bad])).toThrow(/poolRounds/);
    expect(() => validatePersonalTemplates([{ ...perso, name: '' }])).toThrow(/name/);
  });

  it('état : libre sans origine, adaptée avec écart', () => {
    const settings = defaults(Weapon.EPEE, Category.SENIOR);
    expect(
      formulaDeviations({ weapon: Weapon.EPEE, category: Category.SENIOR, settings }, [perso]).state
    ).toBe('free');
    const applied = { ...settings, ...templateToSettings(perso, Weapon.EPEE, settings) };
    const r = formulaDeviations(
      {
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
        // Modèle « draft » appliqué : formule v2 écrite (ADR-0036, 2026-11-30), écart dans elle
        settings: {
          ...applied,
          defaultTableMaxScore: 10,
          formula: {
            ...applied.formula!,
            phases: applied.formula!.phases.map(p =>
              p.kind === 'tableau' ? { ...p, maxScore: 10 } : p
            ),
          },
        },
      },
      [perso]
    );
    expect(r.state).toBe('adapted');
    // Comparaison phase par phase de la formule v2 (ADR-0036)
    expect(r.deviations).toEqual([{ field: 'tableau.maxScore', expected: undefined, actual: 10 }]);
  });
});

describe('opérations de formule (updateCompetitionFormula)', () => {
  let n = 0;
  const id = () => `x${++n}`;
  const epee = {
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
    settings: defaults(Weapon.EPEE, Category.SENIOR),
  };

  it('insère un tour, règle les qualifiés et le tableau, tout ou rien', () => {
    const out = applyFormulaOperations(
      epee,
      [
        { op: 'insertPhase', brick: 'pool', at: 1 },
        { op: 'setPhase', phase: 'pool-0', settings: { qualifiers: 24 } },
        {
          op: 'setPhase',
          phase: 'tableau',
          settings: { tableMaxScore: 10, thirdPlaceMatch: true },
        },
      ],
      id
    );
    expect(out).toMatchObject({
      poolRounds: 2,
      poolRoundQualifiers: [24],
      defaultTableMaxScore: 10,
      thirdPlaceMatch: true,
    });
    // Formule v2 écrite pour toute arme, comme pour « Autre » (ADR-0036, amendée le 2026-11-30)
    expect(out.formula?.phases.map(p => p.kind)).toEqual(['pool', 'pool', 'tableau']);
    expect(out.formula?.phases[2]).toMatchObject({ maxScore: 10, thirdPlace: true });
    expect(out).toMatchObject(flatSettingsOf(out.formula!));
  });

  it('refus : brique interdite, phase inconnue, réglage non modifiable ici', () => {
    expect(() =>
      applyFormulaOperations(epee, [{ op: 'insertPhase', brick: 'tableau', at: 1 }], id)
    ).toThrow(/interdit en position 1/);
    expect(() =>
      applyFormulaOperations(epee, [{ op: 'removePhase', phase: 'pool-3' }], id)
    ).toThrow(/inconnue/);
    expect(() =>
      applyFormulaOperations(
        epee,
        [{ op: 'setPhase', phase: 'pool-0', settings: { tableMaxScore: 3 } }],
        id
      )
    ).toThrow(/non modifiable/);
    expect(() =>
      applyFormulaOperations(
        epee,
        [{ op: 'setPhase', phase: 'pool-0', settings: { qualifiers: 8 } }],
        id
      )
    ).toThrow(/qualifiers/);
  });

  it('arme « Autre » : barème et règles, classement final implicite', () => {
    const other = {
      weapon: Weapon.CUSTOM,
      category: Category.SENIOR,
      settings: { customFormula: createDefaultCustomFormula() } as Partial<CompetitionSettings>,
    };
    const out = applyFormulaOperations(
      other,
      [
        { op: 'setPhase', phase: 'tableau', settings: { maxScore: 10 } },
        { op: 'setGeneral', settings: { ruleSet: 'modern' } },
      ],
      id
    );
    expect(out.defaultTableMaxScore).toBe(10);
    // Formule v2 écrite, jamais l'ancien format (ADR-0036, amendée le 2026-11-30)
    expect(out.customFormula).toBeUndefined();
    expect(out.formula?.general.ruleSet).toBe('modern');
    expect(customFormulaOf(out.formula!).phases.some(p => p.type === 'classification')).toBe(false);
  });

  it('vue : briques autorisées à chaque position, relevé de cohérence', () => {
    const v = formulaView({ ...epee, category: Category.U13 });
    expect(v.phases.map(p => p.key)).toEqual(['pool-0', 'tableau']);
    expect(v.insertOptions).toEqual([['pool'], ['pool'], []]);
    expect(v.coherence.map(c => c.field).sort()).toEqual(['poolMaxScore', 'tableMaxScore']);
  });
});

describe('opérations entre deux formules (écran → updateCompetitionFormula)', () => {
  let n = 0;
  const id = () => `y${++n}`;
  const roundTrip = (
    weapon: Weapon,
    category: Category,
    from: Partial<CompetitionSettings>,
    to: Partial<CompetitionSettings>
  ) => {
    const ctx = { weapon, category, settings: from };
    const ops = formulaOperationsBetween(ctx, to);
    const out = ops.length ? applyFormulaOperations(ctx, ops, id) : {};
    return { ops, result: { ...from, ...out } };
  };

  it('épée : aucune modification, aucune opération', () => {
    const s = defaults(Weapon.EPEE, Category.SENIOR);
    expect(
      formulaOperationsBetween({ weapon: Weapon.EPEE, category: Category.SENIOR, settings: s }, s)
    ).toEqual([]);
  });

  it.each([
    [
      '2 tours, 24 qualifiés, tableau en 10',
      { poolRounds: 2, poolRoundQualifiers: [24], defaultTableMaxScore: 10 },
    ],
    [
      'poules seules, poules de 6 à 8',
      { hasDirectElimination: false, poolSizeMin: 6, poolSizeMax: 8 },
    ],
    [
      '3 tours puis retour à 1 avec repos 30 s',
      { poolRounds: 3, poolRoundQualifiers: [0, 16], restTimeSeconds: 30 },
    ],
  ])('épée : %s', (_label, patch) => {
    const from = defaults(Weapon.EPEE, Category.SENIOR);
    const target = draftToSettings(
      { ...draftFromSettings(Weapon.EPEE, Category.SENIOR, from), ...patchToDraft(patch) },
      Weapon.EPEE,
      undefined
    );
    const { result } = roundTrip(Weapon.EPEE, Category.SENIOR, from, target);
    expect(draftFromSettings(Weapon.EPEE, Category.SENIOR, result as CompetitionSettings)).toEqual(
      draftFromSettings(Weapon.EPEE, Category.SENIOR, { ...from, ...target } as CompetitionSettings)
    );
  });

  it('Sabre Laser : Tour Quest ajouté', () => {
    const from = defaults(Weapon.LASER, Category.SENIOR);
    const d = draftFromSettings(Weapon.LASER, Category.SENIOR, from);
    const target = draftToSettings(
      { ...d, questEnabled: true, questHasPools: true, poolRounds: 1, questQualifiers: 12 },
      Weapon.LASER,
      undefined
    );
    const { result } = roundTrip(Weapon.LASER, Category.SENIOR, from, target);
    const r = draftFromSettings(Weapon.LASER, Category.SENIOR, result as CompetitionSettings);
    expect(r.questEnabled).toBe(true);
    expect(r.questQualifiers).toBe(12);
  });

  it('arme « Autre » : tour ajouté, barème et règles', () => {
    const base = normalizeCustomFormula(createDefaultCustomFormula());
    const [pool, de] = base.phases;
    const to = {
      ...base,
      ruleSet: 'modern' as const,
      phases: [
        pool,
        {
          ...pool,
          id: 'p2',
          config: {
            ...(pool.config as CustomPoolRoundConfig),
            roundIndex: 1,
            maxScore: 4,
            advancementRule: { mode: 'fixed_count' as const, count: 8 },
          },
        },
        { ...de, config: { ...(de.config as CustomDEConfig), maxScore: 10 } },
      ],
    };
    const { result } = roundTrip(
      Weapon.CUSTOM,
      Category.SENIOR,
      { customFormula: base },
      { customFormula: to }
    );
    // Formule v2 écrite (ADR-0036, amendée le 2026-11-30) : vue v1 pour comparer
    expect(result.customFormula).toBeUndefined();
    const f = customFormulaOf(result.formula!);
    expect(f.ruleSet).toBe('modern');
    expect(f.phases.map(p => p.type)).toEqual(['pool_round', 'pool_round', 'direct_elimination']);
    expect((f.phases[1].config as CustomPoolRoundConfig).advancementRule).toEqual({
      mode: 'fixed_count',
      count: 8,
    });
    expect((f.phases[1].config as CustomPoolRoundConfig).maxScore).toBe(4);
    expect((f.phases[2].config as CustomDEConfig).maxScore).toBe(10);
  });
});

/** Réglages plats d'un test → champs du brouillon */
function patchToDraft(
  p: Partial<CompetitionSettings>
): Partial<import('./formulaDraft').FormulaDraft> {
  return {
    ...(p.poolRounds !== undefined ? { poolRounds: p.poolRounds } : {}),
    ...(p.poolRoundQualifiers ? { poolRoundQualifiers: p.poolRoundQualifiers } : {}),
    ...(p.defaultTableMaxScore !== undefined ? { tableMaxScore: p.defaultTableMaxScore } : {}),
    ...(p.hasDirectElimination !== undefined
      ? { hasDirectElimination: p.hasDirectElimination }
      : {}),
    ...(p.poolSizeMin !== undefined ? { poolSizeMin: p.poolSizeMin } : {}),
    ...(p.poolSizeMax !== undefined ? { poolSizeMax: p.poolSizeMax } : {}),
    ...(p.restTimeSeconds !== undefined ? { restTimeSeconds: p.restTimeSeconds } : {}),
  };
}
