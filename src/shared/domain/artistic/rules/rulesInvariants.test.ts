/**
 * BPM - Escrime - Invariants d'un `RulesProfile` (docs/adr/0125 § 1, 0087, 0090 § 4).
 * Licensed under GPL-3.0
 */

import { describe, expect, it } from 'vitest';
import {
  checkRulesProfile,
  programsOfRules,
  type RulesComponent,
  type RulesProfile,
} from './index';
import { CHOREO, CLASSICAL, KATA } from './rules.fixtures';

const codes = (base: RulesProfile, patch: Partial<RulesProfile> = {}) =>
  checkRulesProfile({ ...base, ...patch }).map(i => i.code);
const [N1, N2] = CHOREO.components;

describe('checkRulesProfile', () => {
  it('accepte les trois modes', () => {
    for (const p of [KATA, CHOREO, CLASSICAL]) expect(checkRulesProfile(p)).toEqual([]);
  });

  it('identifiants uniques, entre familles de sanctions aussi ; `other` réservé', () => {
    expect(codes(CHOREO, { categories: [CHOREO.categories[0], CHOREO.categories[0]] })).toEqual([
      'duplicate_id',
    ]);
    const clash = { id: 'late_call', label: 'x', points: 1, maxCount: null };
    expect(codes(CHOREO, { fixedPenalties: [{ ...clash, appliesTo: 'final' }] })).toEqual([
      'duplicate_id',
    ]);
    expect(codes(CHOREO, { bonuses: [clash] })).toEqual(['duplicate_id']);
    expect(codes(CHOREO, { bonuses: [{ ...clash, id: 'other' }] })).toEqual(['reserved_id']);
  });

  it('somme des poids = échelle combinée ; Kata : poids technique = somme des cellules', () => {
    const combination = { ...CHOREO.combination, combinedScaleMax: 31 };
    expect(codes(CHOREO, { combination })).toEqual(['components_scale_mismatch']);
    const cells = KATA.units.kind === 'fixedCells' ? KATA.units.cells.slice(1) : [];
    expect(codes(KATA, { units: { kind: 'fixedCells', cells } })).toEqual([
      'cells_weight_mismatch',
    ]);
  });

  it('départage : décision du jury une seule fois, en dernier', () => {
    const jury = { kind: 'juryDecision' } as const;
    const none = { kind: 'noPenalty' } as const;
    for (const tieBreak of [[none], [jury, none], [jury, jury]])
      expect(codes(CHOREO, { tieBreak })).toEqual(['tie_break_jury_not_last']);
    expect(
      codes(CHOREO, { tieBreak: [{ kind: 'componentScore', componentId: 'zz' }, jury] })
    ).toEqual(['tie_break_component_unknown']);
  });

  it('classique : ni `weightedSum` ni 2×N1+N2, ni en somme ni par les poids', () => {
    const combination = { ...CLASSICAL.combination, formula: 'weightedSum' as const };
    expect(codes(CLASSICAL, { combination })).toContain('mode_formula_mismatch');
    expect(codes(CLASSICAL, { components: CHOREO.components })).toContain(
      'mode_components_mismatch'
    );
    const doubled = CLASSICAL.components.map(c => ({ ...c, weight: c.weight * 2 }));
    expect(codes(CLASSICAL, { components: doubled })).toEqual(['components_scale_mismatch']);
  });

  it('chorégraphie : deux composantes, aucune place pour N3', () => {
    const n3 = { ...N2, id: 'n3', weight: 5 } as RulesComponent;
    const combination = { ...CHOREO.combination, combinedScaleMax: 35 };
    expect(codes(CHOREO, { components: [N1, N2, n3], combination })).toEqual([
      'mode_components_mismatch',
    ]);
  });

  it('durées : bornes, créneau et combattants engagés cohérents ; programmes du mode', () => {
    const duel = CHOREO.categories[0];
    const timing = duel.timings[0];
    const withDuel = (patch: object) => codes(CHOREO, { categories: [{ ...duel, ...patch }] });
    expect(withDuel({ timings: [{ ...timing, minMs: 300_000 }] })).toEqual(['range_invalid']);
    expect(withDuel({ timings: [{ ...timing, slotMs: 200_000 }] })).toEqual(['range_invalid']);
    expect(withDuel({ opposition: { ratio: 0.6, minFighters: 3, breathingMs: 0 } })).toEqual([
      'range_invalid',
    ]);
    expect(withDuel({ timings: [] })).toEqual(['program_invalid']);
    expect(withDuel({ entity: 'individual' })).toEqual(['entity_invalid']);
  });

  it('A4 : Kata en deux passages, technique en `run1`, grilles en `run2`', () => {
    expect(programsOfRules(KATA)).toEqual(['run1', 'run2']);
    expect(programsOfRules(CHOREO)).toEqual(['single']);
    expect(programsOfRules(CLASSICAL)).toEqual(['technique', 'free']);
    const single = KATA.components.map(c => ({ ...c, program: 'single' as const }));
    expect(codes(KATA, { components: single })).toContain('program_invalid');
    const swapped = KATA.components.map(c => ({
      ...c,
      program: c.program === 'run1' ? ('run2' as const) : ('run1' as const),
    }));
    expect(codes(KATA, { components: swapped })).toEqual(['mode_components_mismatch']);
    const categories = [{ ...KATA.categories[0], timings: CHOREO.categories[0].timings }];
    expect(codes(KATA, { categories })).toEqual(['program_invalid']);
  });

  it('cartons : seul le noir élimine ; une formule existe, même couleur, même échelle', () => {
    const [late, tooLong, injury] = CHOREO.cards;
    expect(codes(CHOREO, { cards: [{ ...injury, color: 'red' }] })).toEqual([
      'elimination_not_black',
    ]);
    expect(codes(CHOREO, { cards: [late, { ...tooLong, color: 'yellow' }] })).toEqual([
      'formula_reference_invalid',
    ]);
    expect(codes(CHOREO, { cards: [{ ...tooLong, appliesTo: 'combined' }] })).toEqual([
      'formula_reference_invalid',
    ]);
    expect(codes(CHOREO, { formulaPenalties: [] })).toEqual(['formula_reference_invalid']);
  });

  it('officiel : ni bonus, ni phrase retirée de la moyenne ; une copie les permet', () => {
    const bonuses = [{ id: 'green', label: 'Carton vert', points: 0.5, maxCount: null }];
    const units = { ...CHOREO.units, missedPhrase: 'excludeFromMean' } as RulesProfile['units'];
    expect(codes(CHOREO, { bonuses, units })).toEqual([]);
    expect(codes(CHOREO, { builtin: true })).toEqual([]);
    expect(codes(CHOREO, { builtin: true, bonuses, units })).toEqual([
      'builtin_bonus',
      'builtin_exclude_from_mean',
    ]);
  });

  it('officiel Chorégraphie : N2 = cinq critères sur 10 ; une copie choisit les siens', () => {
    const four = {
      ...N2,
      criteria: N2.kind === 'additiveGrid' ? N2.criteria.slice(1) : [],
    } as RulesComponent;
    expect(codes(CHOREO, { components: [N1, four] })).toEqual([]);
    expect(codes(CHOREO, { builtin: true, components: [N1, four] })).toEqual([
      'builtin_criteria_mismatch',
    ]);
  });

  it('officiel classique : motif `other` seul ; une copie porte son catalogue', () => {
    const cards = [CHOREO.cards[0]];
    expect(codes(CLASSICAL, { cards })).toEqual([]);
    expect(codes(CLASSICAL, { builtin: true })).toEqual([]);
    expect(codes(CLASSICAL, { builtin: true, cards })).toEqual(['builtin_classical_catalog']);
    expect(codes(CLASSICAL, { builtin: true, allowOtherReason: false })).toEqual([
      'builtin_classical_catalog',
    ]);
  });

  it('nombres et barèmes : pas nul, niveaux au-dessus du maximum, poids ≠ somme brute', () => {
    const withN2 = (patch: object) =>
      codes(CHOREO, { components: [N1, { ...N2, ...patch } as RulesComponent] });
    const c = { id: 'x', label: 'x', max: 10 };
    expect(withN2({ criteria: [{ ...c, input: { kind: 'step', step: 0 } }] })).toEqual([
      'number_invalid',
    ]);
    expect(
      withN2({
        criteria: [{ ...c, input: { kind: 'levels', levels: [{ label: 'a', points: 9 }] } }],
      })
    ).toEqual(['criterion_levels_invalid']);
    expect(withN2({ normalization: 'none' })).toEqual(['criteria_weight_mismatch']);
  });
});

describe('checkRulesProfile : unités et poids', () => {
  it('unités du mode : cellules en Kata, phrases ailleurs', () => {
    expect(codes(KATA, { units: CHOREO.units })).toContain('mode_units_mismatch');
    expect(codes(CHOREO, { units: KATA.units })).toContain('mode_units_mismatch');
  });

  it('une copie choisit ses poids tant que leur somme égale l’échelle', () => {
    const components = [
      { ...N1, weight: 15 },
      { ...N2, weight: 15 },
    ];
    expect(codes(CHOREO, { components })).toEqual([]);
  });
});
