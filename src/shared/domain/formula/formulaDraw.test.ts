/**
 * Mode de tirage du tableau dans la formule v2 (docs/adr/0045) : réglage `draw` de la phase
 * tableau, opérations, branches restées, aucun réglage plat, verrou S6 (ADR-0041 amendée le
 * 2026-11-28).
 */
import { describe, expect, it } from 'vitest';
import { Category, CompetitionSettings, Weapon } from '../../types';
import { buildDefaultCompetitionSettings } from '../../utils/defaultCompetitionSettings';
import {
  coupledSplit,
  drawBoundsOfPhase,
  flatSettingsOf,
  formulaOf,
  tableauDrawBoundsOf,
  tableauDrawOf,
  withFlatSettings,
  type FormulaV2,
  type PoolRoundPhase,
  type TableauPhase,
} from './formulaV2';
import {
  applyOperationsV2,
  formulaV2Issues,
  splitIssues,
  type FormulaScope,
} from './formulaV2Operations';
import { operationsBetweenV2 } from './formulaV2Diff';
import { FormulaOperationError } from './formulaOperations';
import { formulaProgress, startedProgress } from './formulaRemarks';
import { formulaNeedsExpert } from './formulaExpert';

let n = 0;
const id = () => `id-${++n}`;
const settings = buildDefaultCompetitionSettings({
  weapon: Weapon.EPEE,
  category: Category.SENIOR,
}) as CompetitionSettings;
const ctx = { weapon: Weapon.EPEE, category: Category.SENIOR, settings };
const scope: FormulaScope = { weapon: Weapon.EPEE };
const base = (): FormulaV2 => formulaOf(ctx);
const tableauOf = (f: FormulaV2) => f.phases.find((p): p is TableauPhase => p.kind === 'tableau');
const poolOf = (f: FormulaV2) => f.phases.find((p): p is PoolRoundPhase => p.kind === 'pool')!;
const withDraw = (f: FormulaV2, draw?: TableauPhase['draw']): FormulaV2 => ({
  ...f,
  phases: f.phases.map(p => (p.kind === 'tableau' ? { ...p, draw } : p)),
});

describe('réglage draw de la phase tableau (ADR-0045, « Modes de tirage »)', () => {
  it('absent : strict ; setPhase règle pairs, groups, random ; strict ou null retire la clé', () => {
    expect(tableauOf(base())?.draw).toBeUndefined();
    for (const draw of ['pairs', 'groups', 'random'] as const) {
      const f = applyOperationsV2(
        ctx,
        [{ op: 'setPhase', phase: 'tableau', settings: { draw } }],
        id
      );
      expect(tableauOf(f)?.draw).toBe(draw);
    }
    const paired = { ...ctx, settings: { ...settings, formula: withDraw(base(), 'pairs') } };
    for (const draw of ['strict', null]) {
      const f = applyOperationsV2(
        paired,
        [{ op: 'setPhase', phase: 'tableau', settings: { draw } }],
        id
      );
      expect(tableauOf(f)).not.toHaveProperty('draw');
    }
  });

  it('valeur inconnue refusée', () => {
    expect(() =>
      applyOperationsV2(ctx, [{ op: 'setPhase', phase: 'tableau', settings: { draw: 'x' } }], id)
    ).toThrow(FormulaOperationError);
  });

  it('opérations de l’éditeur : le changement de draw devient un setPhase du tableau', () => {
    const ops = operationsBetweenV2(base(), withDraw(base(), 'groups'));
    expect(ops).toEqual([{ op: 'setPhase', phase: 'tableau', settings: { draw: 'groups' } }]);
    expect(operationsBetweenV2(withDraw(base(), 'groups'), base())).toEqual([
      { op: 'setPhase', phase: 'tableau', settings: { draw: null } },
    ]);
  });

  it('mode normal : draw ne demande pas le mode expert', () => {
    expect(formulaNeedsExpert(withDraw(base(), 'random'))).toBe(false);
  });

  it('branche de scission : le tableau d’une branche porte son draw', () => {
    const f = applyOperationsV2(
      ctx,
      [
        { op: 'removePhase', phase: 'tableau' },
        { op: 'insertPhase', brick: 'split', at: 1 },
        {
          op: 'setPhase',
          phase: 'split',
          settings: {
            criterion: 'rank',
            branches: [
              {
                label: 'A',
                phases: [{ ...tableauOf(base())!, draw: 'pairs' }],
                take: { mode: 'fixed_count', count: 8 },
              },
              { label: 'B', phases: [tableauOf(base())!] },
            ],
          },
        },
      ],
      id
    );
    const split = f.phases.find(p => p.kind === 'split');
    expect(split?.kind === 'split' && split.branches[0].phases[0]).toMatchObject({
      draw: 'pairs',
    });
  });

  it('compétition couplée : un seul tableau joué, même draw pour les branches restées', () => {
    const t = tableauOf(base())!;
    const split = coupledSplit({ ...t, draw: 'pairs' });
    expect(splitIssues(split, scope).map(r => r.code)).not.toContain('split_stay_same_tableau');
    const mixed = {
      ...split,
      branches: [split.branches[0], { ...split.branches[1], phases: [{ ...t, draw: 'random' }] }],
    } as typeof split;
    expect(splitIssues(mixed, scope).map(r => r.code)).toContain('split_stay_same_tableau');
  });
});

describe('aucun réglage plat ne porte draw (ADR-0045, « Éditeur et contrôles »)', () => {
  it('réglages plats dérivés sans draw ; un réglage plat garde le draw de la formule', () => {
    const f = withDraw(base(), 'pairs');
    expect(JSON.stringify(flatSettingsOf(f, Weapon.EPEE))).not.toContain('pairs');
    expect(tableauOf(withFlatSettings(f, { defaultTableMaxScore: 10 })!)?.draw).toBe('pairs');
  });

  it('épreuve sans formule enregistrée : placement strict', () => {
    expect(tableauDrawOf(settings)).toBe('strict');
    expect(tableauDrawOf(undefined)).toBe('strict');
    expect(tableauDrawOf({ ...settings, formula: withDraw(base(), 'groups') })).toBe('groups');
    // Compétition couplée : tableau des branches restées
    const coupled: FormulaV2 = {
      ...base(),
      phases: [poolOf(base()), coupledSplit({ ...tableauOf(base())!, draw: 'random' })],
    };
    expect(tableauDrawOf({ ...settings, formula: coupled })).toBe('random');
  });
});

describe('S6 : le mode de tirage d’un tableau tiré ne change plus (ADR-0041 amendée le 2026-11-28)', () => {
  const lock = (now: FormulaV2, was: FormulaV2, progress = startedProgress(['pool', 'tableau'])) =>
    formulaV2Issues(now, scope, progress, was).filter(
      r => r.code === 'started_tableau_mode_changed'
    );

  it('tableau tiré : draw verrouillé', () => {
    const was = base();
    const r = lock(withDraw(was, 'pairs'), was);
    expect(r).toHaveLength(1);
    expect(r[0].phase).toBe('tableau');
    expect(r[0].message).toContain('mode de tirage');
    // strict explicite ou absent : même réglage
    expect(lock(withDraw(was, 'strict'), was)).toEqual([]);
  });

  it('tableau pas tiré : draw modifiable', () => {
    const was = base();
    expect(lock(withDraw(was, 'random'), was, startedProgress(['pool']))).toEqual([]);
  });

  it('compétition couplée : tableau de groupe tiré, draw des branches restées verrouillé', () => {
    const t = tableauOf(base())!;
    const coupled = (draw?: TableauPhase['draw']): FormulaV2 => ({
      ...base(),
      phases: [poolOf(base()), coupledSplit({ ...t, draw })],
    });
    const was = coupled();
    const progress = formulaProgress(was, {
      poolHistory: [[{}]],
      groupTableaux: { F: { tableauMatches: [{ id: 'F:8-0' }] } },
    });
    expect(progress.phases).toEqual(['pool', 'split']);
    expect(lock(coupled('pairs'), was, progress)).toHaveLength(1);
    // Aucun tableau de groupe tiré : modifiable
    const before = formulaProgress(was, { poolHistory: [[{}]] });
    expect(before.phases).toEqual(['pool']);
    expect(lock(coupled('pairs'), was, before)).toEqual([]);
  });
});

describe('paires bornées : drawHeads et drawUpTo (ADR-0045 amendée le 2026-11-28)', () => {
  const paired = (patch: Partial<TableauPhase>): FormulaV2 => ({
    ...base(),
    phases: base().phases.map(p => (p.kind === 'tableau' ? { ...p, draw: 'pairs', ...patch } : p)),
  });
  const codes = (f: FormulaV2) => formulaV2Issues(f, scope).map(r => `${r.code}@${r.phase}`);

  it('setPhase règle drawHeads et drawUpTo ; null les retire', () => {
    const f = applyOperationsV2(
      ctx,
      [
        {
          op: 'setPhase',
          phase: 'tableau',
          settings: { draw: 'pairs', drawHeads: 4, drawUpTo: 16 },
        },
      ],
      id
    );
    expect(tableauOf(f)).toMatchObject({ draw: 'pairs', drawHeads: 4, drawUpTo: 16 });
    const g = applyOperationsV2(
      { ...ctx, settings: { ...settings, formula: f } },
      [{ op: 'setPhase', phase: 'tableau', settings: { drawHeads: null, drawUpTo: null } }],
      id
    );
    expect(tableauOf(g)).not.toHaveProperty('drawHeads');
    expect(tableauOf(g)).not.toHaveProperty('drawUpTo');
  });

  it('valeur non entière refusée par l’opération (invalid_settings au moteur)', () => {
    for (const bad of ['x', 1.5])
      expect(() =>
        applyOperationsV2(
          ctx,
          [{ op: 'setPhase', phase: 'tableau', settings: { draw: 'pairs', drawHeads: bad } }],
          id
        )
      ).toThrow(FormulaOperationError);
  });

  it('contrôle : entiers ≥ 0, avec le tirage par paires seulement', () => {
    expect(codes(paired({ drawHeads: 4, drawUpTo: 16 }))).not.toContain(
      'invalid_draw_bounds@tableau'
    );
    expect(codes(paired({ drawHeads: 0 }))).not.toContain('invalid_draw_bounds@tableau');
    expect(codes(paired({ drawHeads: -1 }))).toContain('invalid_draw_bounds@tableau');
    expect(codes(paired({ drawUpTo: 2.5 }))).toContain('invalid_draw_bounds@tableau');
    for (const draw of [undefined, 'groups', 'random'] as const)
      expect(codes(paired({ draw, drawUpTo: 16 }))).toContain('invalid_draw_bounds@tableau');
  });

  it('lecture : avec pairs seulement ; absent : 0 et jusqu’au dernier qualifié', () => {
    const at = (f: FormulaV2) => tableauDrawBoundsOf({ ...settings, formula: f });
    expect(tableauDrawBoundsOf(settings)).toEqual({});
    expect(at(paired({}))).toEqual({});
    expect(at(paired({ drawHeads: 4, drawUpTo: 16 }))).toEqual({ heads: 4, upTo: 16 });
    expect(at(paired({ draw: 'groups', drawHeads: 4, drawUpTo: 16 }))).toEqual({});
    expect(drawBoundsOfPhase(undefined)).toEqual({});
  });

  it('opérations de l’éditeur : bornes en setPhase du tableau', () => {
    expect(operationsBetweenV2(paired({}), paired({ drawHeads: 4 }))).toEqual([
      { op: 'setPhase', phase: 'tableau', settings: { drawHeads: 4 } },
    ]);
    expect(operationsBetweenV2(paired({ drawUpTo: 16 }), paired({}))).toEqual([
      { op: 'setPhase', phase: 'tableau', settings: { drawUpTo: null } },
    ]);
  });

  it('compétition couplée : mêmes bornes pour les branches restées', () => {
    const t = { ...tableauOf(base())!, draw: 'pairs' as const, drawHeads: 4 };
    const split = coupledSplit(t);
    expect(splitIssues(split, scope).map(r => r.code)).not.toContain('split_stay_same_tableau');
    const mixed = {
      ...split,
      branches: [split.branches[0], { ...split.branches[1], phases: [{ ...t, drawHeads: 2 }] }],
    } as typeof split;
    expect(splitIssues(mixed, scope).map(r => r.code)).toContain('split_stay_same_tableau');
  });

  it('S6 : bornes figées une fois le tableau tiré, modifiables avant', () => {
    const was = paired({ drawUpTo: 16 });
    const lock = (now: FormulaV2, progress = startedProgress(['pool', 'tableau'])) =>
      formulaV2Issues(now, scope, progress, was).filter(
        r => r.code === 'started_tableau_mode_changed'
      );
    expect(lock(paired({ drawUpTo: 8 }))).toHaveLength(1);
    expect(lock(paired({ drawUpTo: 16, drawHeads: 4 }))).toHaveLength(1);
    expect(lock(paired({ drawUpTo: 16 }))).toEqual([]);
    expect(lock(paired({ drawUpTo: 8 }), startedProgress(['pool']))).toEqual([]);
  });
});
