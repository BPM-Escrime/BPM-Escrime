/**
 * Pistes par poule de la formule (poule dédoublée, #2714, docs/adr/0072 §1) : réglage du tour,
 * contrôles, différence, verrou S6 (ADR-0041 amendée le 2026-12-12).
 */
import { describe, expect, it } from 'vitest';
import { Category, CompetitionSettings, Weapon } from '../../types';
import { buildDefaultCompetitionSettings } from '../../utils/defaultCompetitionSettings';
import { formulaOf, stripsPerPoolOfRound, type FormulaV2, type PoolRoundPhase } from './formulaV2';
import { applyOperationsV2, formulaV2Issues, type FormulaScope } from './formulaV2Operations';
import { operationsBetweenV2 } from './formulaV2Diff';
import { startedProgress } from './formulaRemarks';
import { templateIssues, templateToSettings, type FormulaTemplate } from './formulaTemplate';

let n = 0;
const id = () => `id-${++n}`;
const settings = buildDefaultCompetitionSettings({
  weapon: Weapon.EPEE,
  category: Category.SENIOR,
}) as CompetitionSettings;
const ctx = { weapon: Weapon.EPEE, category: Category.SENIOR, settings };
const scope: FormulaScope = { weapon: Weapon.EPEE };
const base = (): FormulaV2 => formulaOf(ctx);
const withPool = (f: FormulaV2, patch: Partial<PoolRoundPhase>): FormulaV2 => ({
  ...f,
  phases: f.phases.map(p => (p.kind === 'pool' ? { ...p, ...patch } : p)),
});
const codes = (f: FormulaV2) => formulaV2Issues(f, scope).map(r => r.code);

describe('réglage stripsPerPool (docs/adr/0072 §1)', () => {
  it('absent : 1 ; setPhase le règle ; lu par tour', () => {
    expect(stripsPerPoolOfRound(settings, 1)).toBe(1);
    const f = applyOperationsV2(
      ctx,
      [{ op: 'setPhase', phase: 'pool-0', settings: { stripsPerPool: 2 } }],
      id
    );
    const pool = f.phases.find((p): p is PoolRoundPhase => p.kind === 'pool')!;
    expect(pool.stripsPerPool).toBe(2);
    expect(stripsPerPoolOfRound({ ...settings, formula: f }, 1)).toBe(2);
  });

  it('différence de formule : stripsPerPool suit', () => {
    const was = base();
    const ops = operationsBetweenV2(was, withPool(was, { stripsPerPool: 2 }));
    expect(JSON.stringify(ops)).toContain('stripsPerPool');
  });

  it('1 à 4 pistes, 2 tireurs par piste, pas en vagues', () => {
    const f = base();
    expect(codes(withPool(f, { stripsPerPool: 2, sizeMin: 5 }))).not.toContain(
      'invalid_strips_per_pool'
    );
    expect(codes(withPool(f, { stripsPerPool: 5, sizeMin: 12 }))).toContain(
      'invalid_strips_per_pool'
    );
    expect(codes(withPool(f, { stripsPerPool: 3, sizeMin: 5 }))).toContain(
      'invalid_strips_per_pool'
    );
    expect(
      codes(withPool(f, { stripsPerPool: 2, sizeMin: 6, sizeMax: 8, boutOrder: 'waves' }))
    ).toContain('invalid_strips_per_pool');
  });
});

describe('S6 : pistes par poule d’un tour tiré verrouillées (ADR-0041 amendée le 2026-12-12)', () => {
  const lock = (now: FormulaV2, was: FormulaV2, progress = startedProgress(['pool'])) =>
    formulaV2Issues(now, scope, progress, was).filter(r => r.code === 'started_strips_changed');

  it('tour tiré : changement refusé ; tour non tiré : libre', () => {
    const was = base();
    expect(lock(withPool(was, { stripsPerPool: 2 }), was)).toHaveLength(1);
    expect(lock(withPool(was, { stripsPerPool: 2 }), was, startedProgress([]))).toHaveLength(0);
    expect(lock(was, was)).toHaveLength(0);
  });
});

describe('modèle de formule à poules dédoublées (docs/adr/0072 §9)', () => {
  const template = (formula: FormulaV2): FormulaTemplate => ({
    id: 'perso-dedoublee',
    source: 'personal',
    name: 'Poules de 8 sur 2 pistes',
    applies: { weapons: [Weapon.EPEE] },
    body: { kind: 'formula', formula },
  });

  it('enregistré et appliqué : stripsPerPool gardé', () => {
    const f = withPool(base(), { stripsPerPool: 2, sizeMin: 6, sizeMax: 8 });
    expect(templateIssues(template(f))).toEqual([]);
    const applied = templateToSettings(template(f), Weapon.EPEE, settings);
    const pool = applied.formula!.phases.find((p): p is PoolRoundPhase => p.kind === 'pool')!;
    expect(pool.stripsPerPool).toBe(2);
    expect(stripsPerPoolOfRound({ ...settings, ...applied } as CompetitionSettings, 1)).toBe(2);
  });

  it('vagues et poule dédoublée : modèle refusé', () => {
    const f = withPool(base(), { stripsPerPool: 2, sizeMin: 6, sizeMax: 8, boutOrder: 'waves' });
    expect(templateIssues(template(f)).length).toBeGreaterThan(0);
  });
});
