/**
 * Épreuves enregistrées avant « une formule, un format » (ADR-0036, amendée le 2026-11-30,
 * #2350) : arme « Autre » (customFormula v1), Sabre Laser avec Tour Quest (questConfig), épée
 * 2.0 (réglages plats), sans `formula`. Relues à l'identique par legacyFormulaOf ; la première
 * écriture de formule enregistre `formula` et efface l'ancien format. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import {
  Category,
  FencerStatus,
  Gender,
  Weapon,
  type CompetitionSettings,
} from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { createDefaultCustomFormula } from '../../../shared/utils/tournamentTemplates';
import {
  deriveSettingsFromFormula,
  usesModernRules,
} from '../../../shared/domain/formula/customFormulaSettings';
import {
  customFormulaOf,
  formulaOf,
  questConfigOf,
  legacyCustomView,
  legacyFormulaOf,
} from '../../../shared/domain/formula/formulaV2';
import { normalizeCustomFormula } from '../../../shared/domain/formula/formulaFrieze';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { effectiveSettings } from './sport';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
let db: DatabaseManager;
let ctx: CommandContext;
beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

/** Épreuve enregistrée telle qu'avant (réglages bruts, sans `formula`) */
function stored(weapon: Weapon, settings: Partial<CompetitionSettings>) {
  return db.createCompetition({
    title: 'Ancienne',
    date: new Date('2025-12-06'),
    weapon,
    gender: Gender.MIXED,
    category: Category.SENIOR,
    settings: settings as never,
  });
}

const custom = { ...createDefaultCustomFormula(), ruleSet: 'modern' as const };
const laserQuest = {
  ...buildDefaultCompetitionSettings({ weapon: Weapon.LASER, category: Category.SENIOR }),
  questConfig: {
    enabled: true,
    hasPreliminaryPools: true,
    qualifiersCount: 8,
    opponentConstraint: 'none' as const,
  },
};
const OLD: Array<[string, Weapon, Partial<CompetitionSettings>]> = [
  [
    'arme « Autre » (customFormula v1)',
    Weapon.CUSTOM,
    {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.CUSTOM, category: Category.SENIOR }),
      customFormula: custom,
      ...deriveSettingsFromFormula(custom),
    },
  ],
  ['Sabre Laser avec Tour Quest (questConfig)', Weapon.LASER, laserQuest],
  [
    'épée 2.0 (réglages plats)',
    Weapon.EPEE,
    {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
      poolRounds: 2,
      poolRoundQualifiers: [12],
    },
  ],
];

d('épreuves enregistrées avant la formule unique (ADR-0036, amendée le 2026-11-30)', () => {
  it.each(OLD)(
    '%s : relue à l’identique, puis formule enregistrée à la 1re écriture',
    async (_l, weapon, settings) => {
      const comp = stored(weapon, settings);
      const src = { weapon, category: Category.SENIOR, settings };
      const before = legacyFormulaOf(src);
      expect(formulaOf(db.getCompetition(comp.id)!)).toEqual(before);
      const got = await call('getCompetitionFormula', { competitionId: comp.id });
      expect(got.formula).toEqual(before);
      if (weapon === Weapon.LASER) expect(before.phases.some(p => p.kind === 'quest')).toBe(true);
      const effBefore = effectiveSettings(db.getCompetition(comp.id)!);
      const modernBefore = usesModernRules(weapon, settings);
      // Première écriture de formule : chrono d'une phase (1er tour, sinon tableau), structure
      // inchangée
      const pool = before.phases.some(p => p.kind === 'pool');
      await call('updateCompetitionFormula', {
        competitionId: comp.id,
        operations: [
          { op: 'setPhase', phase: pool ? 'pool-0' : 'tableau', settings: { timerSeconds: 240 } },
        ],
      });
      const after = db.getCompetition(comp.id)!;
      expect(after.settings?.formula?.version).toBe(2);
      expect(after.settings?.customFormula).toBeUndefined();
      expect(after.settings?.formula?.phases.map(p => p.kind)).toEqual(
        before.phases.map(p => p.kind)
      );
      expect(usesModernRules(weapon, after.settings)).toBe(modernBefore);
      expect(effectiveSettings(after)).toEqual(effBefore);
      expect(
        pool ? after.settings?.defaultPoolTimerSeconds : after.settings?.defaultTableTimerSeconds
      ).toBe(240);
      // Tour Quest gardé dans la brique de la formule ; `questConfig` plus écrit (PR 2)
      if (weapon === Weapon.LASER) {
        expect(after.settings?.questConfig).toBeUndefined();
        expect(questConfigOf(after)).toEqual(questConfigOf({ ...src }));
      }
    }
  );

  it('arme « Autre » d’avant, poules tirées : formule enregistrée, ancienne clé figée réécrite telle quelle', async () => {
    const [, , settings] = OLD[0];
    const comp = stored(Weapon.CUSTOM, settings);
    for (let i = 0; i < 6; i++)
      db.addFencer(comp.id, {
        lastName: `N${i}`,
        firstName: 'P',
        gender: Gender.MALE,
        club: `C${i}`,
        ranking: i + 1,
        status: FencerStatus.CHECKED_IN,
      });
    await call('generatePools', { competitionId: comp.id, poolCount: 1 });
    await call('updateCompetitionFormula', {
      competitionId: comp.id,
      operations: [{ op: 'setPhase', phase: 'tableau', settings: { timerSeconds: 240 } }],
    });
    const after = db.getCompetition(comp.id)!.settings!;
    expect(after.formula?.version).toBe(2);
    expect(after.defaultTableTimerSeconds).toBe(240);
    expect(after.customFormula).toEqual(settings.customFormula);
    // Plus lue : la formule enregistrée fait foi
    expect(formulaOf(db.getCompetition(comp.id)!)).toEqual(after.formula);
    // Réglage plat reporté dans la formule (updateCompetitionSettings) : clé figée gardée aussi
    await call('updateCompetitionSettings', {
      competitionId: comp.id,
      settings: { defaultTableTimerSeconds: 300 },
    });
    const later = db.getCompetition(comp.id)!.settings!;
    expect(later.formula?.phases.find(p => p.kind === 'tableau')).toMatchObject({
      timerSeconds: 300,
    });
    expect(later.customFormula).toEqual(settings.customFormula);
  });

  it('arme « Autre » avec sa seule formule : vue v1 de getCompetitionFormula dérivée d’elle, pas le défaut', async () => {
    const r = await call('createCompetition', {
      title: 'Autre',
      date: '2026-12-13',
      weapon: 'C',
      gender: 'X',
      category: 'SEN',
    });
    await call('updateCompetitionFormula', {
      competitionId: r.competitionId,
      operations: [{ op: 'setPhase', phase: 'pool-0', settings: { maxScore: 7 } }],
    });
    const comp = db.getCompetition(r.competitionId)!;
    expect(comp.settings?.customFormula).toBeUndefined();
    const got = await call('getCompetitionFormula', { competitionId: comp.id });
    expect(got.customFormula).toEqual(
      normalizeCustomFormula(legacyCustomView(comp.weapon, comp.category, comp.settings))
    );
    expect(got.customFormula).toEqual(
      normalizeCustomFormula(customFormulaOf(comp.settings!.formula!))
    );
    expect(got.customFormula.phases[0].config.maxScore).toBe(7);
  });

  it('arène Sabre Laser créée sans modèle : pas de formule construite (ADR-0044)', async () => {
    const r = await call('createCompetition', {
      title: 'Arène',
      date: '2026-12-13',
      weapon: 'L',
      gender: 'X',
      category: 'SEN',
      isTeamEvent: true,
      settings: { teamFormat: 'laser-arena' },
    });
    const s = db.getCompetition(r.competitionId)!.settings;
    expect(s?.formula).toBeUndefined();
    // Tour Quest : marqueur posé aussi hors formule (ADR-0052)
    expect(s?.questExcludedKeepsPoints).toBe(true);
  });
});
