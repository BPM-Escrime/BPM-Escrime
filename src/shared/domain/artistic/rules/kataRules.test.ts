/**
 * Kata notable de bout en bout (docs/adr/0125 § 1, § 3, § 6 et § 7 ; 0090 § 3 et § 4) : connexions,
 * règlements refusés, barème de saisie, échelle des pénalités.
 */
import { describe, expect, it } from 'vitest';
import {
  checkRulesProfile,
  isScorableRules,
  KATA_LASER_2026_2027 as PLAIN,
  KATA_LASER_2026_2027_R2 as KATA,
  personalRulesCopy,
  rulesReasonsOf,
  rulesScaleOf,
  scoreRulesPerformance,
  thresholdMet,
  type RulesProfile,
} from '../index';
import { readChoreg, writeChoreg } from '../../../api/rulesProfileSchema';
import type { AdditiveGridComponent, RulesBallot } from './rulesProfile.types';

const CELLS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
const each = <T>(v: T) => Object.fromEntries(CELLS.map(c => [c, v]));
const run1: RulesBallot = {
  judgeId: 'j1',
  program: 'run1',
  passes: each(Array.from({ length: 6 }, () => ({}))),
};
const run2 = (connections?: RulesBallot['connections']): RulesBallot => ({
  judgeId: 'j1',
  program: 'run2',
  cellCriteria: { engagement: each({ fluidity: 8, interpretation: 8, focus: 4 }) },
  ...(connections ? { connections } : {}),
});
const engagement = (connections?: RulesBallot['connections'], rules: RulesProfile = KATA) =>
  scoreRulesPerformance(rules, {}, [run1, run2(connections)]);
const grid = (rules: RulesProfile) =>
  rules.components.find((c): c is AdditiveGridComponent => c.kind === 'additiveGrid')!;

describe('connexions (§ 1)', () => {
  it('chaque connexion déclarée ajoute 2 au maximum de 150, avant mise au poids 25', () => {
    const of = (c?: RulesBallot['connections']) => engagement(c).components.engagement;
    expect(of()).toBeCloseTo((120 / 150) * 25, 9);
    expect(of({ c1: 2, c2: 1 })).toBeCloseTo((123 / 154) * 25, 9);
    expect(of({ c1: 0 })).toBeCloseTo((120 / 152) * 25, 9);
    expect(of({ c1: -1 })).toBeCloseTo((119 / 152) * 25, 9);
  });

  it('non évalué : ni points ni maximum, bulletin complet ; sans réponse : incomplet', () => {
    const skipped = engagement({ c1: 'not_assessed' });
    expect(skipped.status).toBe('complete');
    expect(skipped.components.engagement).toBeCloseTo(20, 9);
    const waiting = engagement({ c1: null });
    expect(waiting.status).toBe('incomplete');
    expect(waiting.programs[1].judges[0].missing).toEqual(['connection:c1']);
  });

  it('points hors des niveaux, ou « non évalué » non permis : bulletin invalide', () => {
    expect(engagement({ c1: 1.5 }).status).toBe('incomplete');
    const g = grid(KATA);
    const strict: RulesProfile = {
      ...KATA,
      components: KATA.components.map(c =>
        c === g ? { ...g, connection: { ...g.connection!, notAssessed: false } } : c
      ),
    };
    expect(engagement({ c1: 'not_assessed' }, strict).status).toBe('incomplete');
  });

  it('règlement sans connexion : une connexion reçue ne compte pas', () => {
    expect(engagement({ c1: 2 }, PLAIN).components.engagement).toBeCloseTo(20, 9);
  });
});

describe('connexions : cohérence et fichier (§ 1, § 7)', () => {
  const withGrid = (patch: Partial<AdditiveGridComponent>): RulesProfile => ({
    ...KATA,
    components: KATA.components.map(c => (c.kind === 'additiveGrid' ? { ...c, ...patch } : c)),
  });
  const codes = (p: RulesProfile) => checkRulesProfile(p).map(i => i.code);

  it('mise au poids obligatoire, un niveau positif au moins, par cellule seulement', () => {
    expect(codes(KATA)).toEqual([]);
    expect(codes(withGrid({ normalization: undefined }))).toContain('connection_invalid');
    const connection = { label: 'x', levels: [{ label: '0', points: 0 }], notAssessed: true };
    expect(codes(withGrid({ connection }))).toEqual(['connection_invalid']);
    expect(codes(withGrid({ per: 'performance' }))).toContain('connection_invalid');
  });

  it('aller-retour .choreg avec et sans connexion, schemaVersion 1', () => {
    for (const p of [KATA, PLAIN]) {
      const own = personalRulesCopy(p, 'club');
      expect(readChoreg(writeChoreg(own))).toEqual(own);
      expect(own.schemaVersion).toBe(1);
    }
    expect(grid(PLAIN)).not.toHaveProperty('connection');
  });

  it('r2 : identique, connexions en plus ; aucune des deux n’est validée (§ 3)', () => {
    const { id: _i, name: _n, components: _c, ...rest } = KATA;
    const { id: _i2, name: _n2, components: _c2, ...plain } = PLAIN;
    expect(rest).toEqual(plain);
    const { connection, ...same } = grid(KATA);
    expect(same).toEqual(grid(PLAIN));
    expect(connection?.levels.map(l => l.points)).toEqual([2, 1, 0, -1]);
    expect(connection?.notAssessed).toBe(true);
    expect(KATA.components[0]).toEqual(PLAIN.components[0]);
    expect(KATA.unconfirmedRules).toContain('draft_proposal');
  });
});

describe('règlement notable (§ 6)', () => {
  const kata = (patch: Partial<RulesProfile>) =>
    isScorableRules({ ...personalRulesCopy(KATA, 'club'), ...patch });
  const cells = KATA.units.kind === 'fixedCells' ? KATA.units.cells : [];
  const [technical] = KATA.components;
  const g = grid(KATA);

  it('diviseur admis, pénalités de durée sans effet', () => {
    expect(kata({})).toBe(true);
    expect(KATA.combination.finalDivisor).toBe(5);
    expect(KATA.formulaPenalties.length).toBeGreaterThan(0);
  });

  it('refusé : borne de durée, opposition, deux grilles, grille par prestation', () => {
    const [category] = KATA.categories;
    const [t1, t2] = category.timings;
    for (const bound of [{ minMs: 60_000 }, { maxMs: 120_000 }])
      expect(kata({ categories: [{ ...category, timings: [t1, { ...t2, ...bound }] }] })).toBe(
        false
      );
    const opposition = { ratio: 0.5, minFighters: 2, breathingMs: 0 };
    expect(kata({ categories: [{ ...category, opposition }] })).toBe(false);
    expect(kata({ components: [technical, g, { ...g, id: 'g2' }] })).toBe(false);
    expect(kata({ components: [technical, { ...g, per: 'performance' }] })).toBe(false);
    expect(kata({ components: [g] })).toBe(false);
  });

  it('refusé : plus de 20 cellules, de 20 passes ou de 21 notes possibles', () => {
    const many = (n: number) => ({
      units: {
        kind: 'fixedCells' as const,
        cells: Array.from({ length: n }, (_, i) => ({ ...cells[0], id: `x${i}` })),
      },
    });
    expect([kata(many(20)), kata(many(21))]).toEqual([true, false]);
    const passes = (passCount: number) => ({
      units: { kind: 'fixedCells' as const, cells: [{ ...cells[0], passCount }] },
    });
    expect([kata(passes(20)), kata(passes(21))]).toEqual([true, false]);
    const max = (n: number) => ({
      components: [technical, { ...g, criteria: [{ ...g.criteria[0], max: n }] }],
    });
    expect([kata(max(20)), kata(max(21))]).toEqual([true, false]);
  });

  it('refusé : carton à formule, bonus, motif libre fermé, trois décimales', () => {
    const effect = { kind: 'formula' as const, formulaPenaltyId: 'over_duration' };
    expect(kata({ cards: [{ ...KATA.cards[0], effect }] })).toBe(false);
    expect(kata({ bonuses: [{ id: 'b', label: 'B', points: 1, maxCount: null }] })).toBe(false);
    expect(kata({ allowOtherReason: false })).toBe(false);
    expect(kata({ combination: { ...KATA.combination, displayDecimals: 3 } })).toBe(false);
  });

  it('barème de saisie : cellules, fautes, critères, connexion ; libellés d’une copie seulement', () => {
    const scale = rulesScaleOf(KATA);
    expect(scale).toMatchObject({
      discipline: 'laser_kata',
      scoreFormulaId: 'kata_two_runs',
      categories: [],
      componentMax: { n1: 75, n2: 25 },
    });
    expect(scale.kata?.cells[0]).toEqual({ id: 'c1', passCount: 6, points: 12.5 });
    expect(scale.kata?.criteria.map(c => [c.id, c.choices.length])).toEqual([
      ['fluidity', 11],
      ['interpretation', 11],
      ['focus', 6],
    ]);
    expect(scale.kata?.connection).toEqual({
      choices: [{ points: 2 }, { points: 1 }, { points: 0 }, { points: -1 }],
      notAssessed: true,
    });
    expect(rulesScaleOf(PLAIN).kata?.connection).toBeNull();
    const own = rulesScaleOf(personalRulesCopy(KATA, 'club'), 3);
    expect(own.kata?.deductions[0]).toEqual({ id: 'form', label: 'Forme', points: 1.5 });
    expect(own).not.toHaveProperty('difficultyLabels');
  });

  it('points des motifs sur l’échelle de la note finale (docs/adr/0090 § 4)', () => {
    const points = Object.fromEntries(rulesReasonsOf(KATA).map(r => [r.code, r.points]));
    expect(points).toMatchObject({
      salute_forgotten: 2,
      area_exit: 1,
      late_call: 0.5,
      injury: null,
    });
  });

  it('majorité stricte du jury (docs/adr/0090 § 3)', () => {
    const incident = (...authors: string[]) => ({
      reports: authors.map(authorId => ({ authorId })),
      authors,
    });
    const jury = ['J1', 'J2', 'J3', 'J4'];
    const met = (...a: string[]) => thresholdMet(incident(...a) as never, jury, 'kata_two_runs');
    expect([met('J1', 'J2'), met('J1', 'J2', 'J3')]).toEqual([false, true]);
  });
});
