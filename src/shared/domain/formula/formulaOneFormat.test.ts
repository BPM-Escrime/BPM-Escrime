/**
 * Une formule, un format, quelle que soit l'arme (ADR-0036, amendée le 2026-11-30, #2350) :
 * `flatSettingsOf` sans arme, `customFormula` plus écrite, épreuve « Autre » d'avant relue par
 * `legacyFormulaOf` à l'identique, mêmes règles et même barème qu'avec la formule v2 enregistrée.
 */
import { describe, expect, it } from 'vitest';
import {
  Category,
  type CompetitionSettings,
  type CustomDEConfig,
  type CustomFormulaConfig,
  type CustomPoolRoundConfig,
  Weapon,
} from '../../types';
import { createDefaultCustomFormula } from '../../utils/tournamentTemplates';
import { buildDefaultCompetitionSettings } from '../../utils/defaultCompetitionSettings';
import {
  deriveSettingsFromFormula,
  getActiveFormula,
  getTableauAdvancement,
  remoteCustomScoring,
  resolveCompetitionSettings,
  usesModernRules,
} from '../../utils/customFormulaSettings';
import {
  customFormulaOf,
  flatSettingsOf,
  formulaFromCustom,
  formulaOf,
  legacyCustomView,
  legacyFormulaOf,
  tableauQualificationOf,
} from './formulaV2';

const base = createDefaultCustomFormula();
const [pool, de] = base.phases;
const poolCfg = pool.config as CustomPoolRoundConfig;
const deCfg = de.config as CustomDEConfig;
const zones = {
  type: 'zones' as const,
  maxScore: 10,
  zones: [{ id: 'z', label: 'Tête', points: 3 }],
};

const CASES: Array<[string, CustomFormulaConfig]> = [
  ['défaut', base],
  ['règles modernes, barème standard', { ...base, ruleSet: 'modern' }],
  [
    'règles modernes, zones au 1er tour et au tableau',
    {
      ...base,
      ruleSet: 'modern',
      phases: [
        { ...pool, config: { ...poolCfg, scoring: zones } },
        { ...de, config: { ...deCfg, scoring: zones } },
      ],
    },
  ],
  ['règles Laser, poules seules', { ...base, ruleSet: 'laser', phases: [pool] }],
];

describe('une formule, un format (ADR-0036, amendée le 2026-11-30)', () => {
  it('flatSettingsOf : mêmes réglages pour toutes les armes, ni customFormula ni Tour Quest absent', () => {
    for (const weapon of [Weapon.EPEE, Weapon.LASER, Weapon.CUSTOM]) {
      const f = formulaOf({
        weapon,
        category: Category.SENIOR,
        settings: buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }) as never,
      });
      const flat = flatSettingsOf(f);
      expect(flat.customFormula).toBeUndefined();
      expect(flat.questConfig).toBeUndefined();
      // La même formule relue par une autre arme : mêmes réglages plats
      expect(flatSettingsOf(structuredClone(f))).toEqual(flat);
    }
  });

  it.each(CASES)(
    'arme « Autre » d’avant (%s) : relue par legacyFormulaOf, mêmes règles et barème qu’avec la v2',
    (_l, custom) => {
      const legacy: Partial<CompetitionSettings> = {
        customFormula: custom,
        ...deriveSettingsFromFormula(custom),
      };
      const src = { weapon: Weapon.CUSTOM, category: Category.SENIOR };
      const read = formulaOf({ ...src, settings: legacy });
      expect(read).toEqual(legacyFormulaOf({ ...src, settings: legacy }));
      expect(read).toEqual(formulaFromCustom(custom));
      // Même épreuve enregistrée avec sa formule v2 (prochaine écriture) : v1 plus lue
      const stored: Partial<CompetitionSettings> = {
        ...legacy,
        ...flatSettingsOf(read),
        formula: read,
      };
      expect(stored.customFormula).toBeUndefined();
      expect(getActiveFormula(Weapon.CUSTOM, stored)).toBeUndefined();
      expect(getActiveFormula(Weapon.CUSTOM, legacy)).toBe(custom);
      expect(formulaOf({ ...src, settings: stored })).toEqual(read);
      expect(usesModernRules(Weapon.CUSTOM, stored)).toBe(usesModernRules(Weapon.CUSTOM, legacy));
      expect(remoteCustomScoring(Weapon.CUSTOM, stored)).toEqual(
        remoteCustomScoring(Weapon.CUSTOM, legacy)
      );
      const derived = deriveSettingsFromFormula(custom) as Record<string, unknown>;
      const eff = resolveCompetitionSettings(Weapon.CUSTOM, stored) as Record<string, unknown>;
      for (const k of Object.keys(derived)) expect(eff[k], k).toEqual(derived[k]);
    }
  );

  it('arme « Autre » : une customFormula restée à côté de la formule v2 n’est plus lue', () => {
    const v2 = formulaFromCustom({ ...base, ruleSet: 'modern' });
    const settings: Partial<CompetitionSettings> = {
      formula: v2,
      customFormula: { ...base, ruleSet: 'laser' },
    };
    expect(usesModernRules(Weapon.CUSTOM, settings)).toBe(true);
    expect(getActiveFormula(Weapon.CUSTOM, settings)).toBeUndefined();
  });

  it.each([
    ['pourcentage', { mode: 'percentage' as const, percentage: 70 }],
    ['nombre fixe', { mode: 'fixed_count' as const, count: 8 }],
    ['vainqueurs de poule', { mode: 'pool_winner' as const }],
    ['tous', { mode: 'all' as const }],
  ])(
    'règle du tableau « Autre » (%s) : lue dans la formule enregistrée, identique à la v1',
    (_l, rule) => {
      const custom: CustomFormulaConfig = {
        ...base,
        phases: [{ ...pool, config: { ...poolCfg, advancementRule: rule } }, de],
      };
      const formula = formulaFromCustom(custom);
      const stored: Partial<CompetitionSettings> = { formula, customFormula: custom };
      // Écran et moteur : v1 plus passée quand la formule est enregistrée, règle de la v2
      expect(getActiveFormula(Weapon.CUSTOM, stored)).toBeUndefined();
      const v2 = tableauQualificationOf(formula);
      // « Tous » : aucune coupe, règle absente en v2
      if (rule.mode === 'all') expect(v2?.mode ?? 'all').toBe('all');
      else expect(v2).toMatchObject(getTableauAdvancement(custom)!);
    }
  );

  it('archive .bpm d’une épreuve « Autre » d’avant : réglages JSON bruts relus à l’identique', () => {
    // L'ouverture d'un .bpm recopie la ligne telle quelle (competitionArchive) : relecture pure
    const raw = JSON.stringify({ customFormula: base, ...deriveSettingsFromFormula(base) });
    const settings = JSON.parse(raw) as Partial<CompetitionSettings>;
    const src = { weapon: Weapon.CUSTOM, category: Category.SENIOR, settings };
    expect(settings.formula).toBeUndefined();
    expect(formulaOf(src)).toEqual(legacyFormulaOf(src));
    expect(formulaOf(src)).toEqual(formulaFromCustom(base));
  });

  it('cliquet : ni formulaOf ni flatSettingsOf ne regardent l’arme', () => {
    expect(flatSettingsOf.length).toBe(1);
    expect(String(flatSettingsOf)).not.toMatch(/weapon|Weapon\./);
    expect(String(formulaOf)).not.toMatch(/Weapon\./);
  });
});

const lv1 = { ...createDefaultCustomFormula(), ruleSet: 'modern' as const };
const lformula = formulaFromCustom(lv1);
describe('legacyCustomView (vues v1 de compatibilité)', () => {
  it('formule enregistrée : vue dérivée d’elle, même si une ancienne clé reste', () => {
    const s: Partial<CompetitionSettings> = {
      formula: lformula,
      customFormula: { ...lv1, ruleSet: 'laser' },
    };
    expect(legacyCustomView(Weapon.CUSTOM, Category.SENIOR, s)).toEqual(customFormulaOf(lformula));
  });
  it('sans formule : ancienne clé, sinon formule par défaut', () => {
    expect(legacyCustomView(Weapon.CUSTOM, Category.SENIOR, { customFormula: lv1 })).toBe(lv1);
    expect(legacyCustomView(Weapon.CUSTOM, Category.SENIOR, {}).phases.length).toBeGreaterThan(0);
  });
});
