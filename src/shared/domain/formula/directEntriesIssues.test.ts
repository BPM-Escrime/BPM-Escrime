/**
 * Entrées directes, effectif cible, tableau qui suit un tableau arrêté : grammaire et contrôles
 * de la formule (docs/adr/0048 ; ADR-0037, ADR-0041 S2 S3 S4 S6, ADR-0036 amendées le 2026-11-29)
 */
import { describe, expect, it } from 'vitest';
import { Category, Weapon } from '../../types';
import {
  currentTableauRef,
  phaseSettings,
  tableauDrawOf,
  type FormulaV2,
  type PoolRoundPhase,
  type TableauPhase,
} from './formulaV2';
import {
  applyOperationsV2,
  canRemoveV2,
  formulaV2Issues,
  friezeOfV2,
  insertOptionsV2,
  removeV2,
} from './formulaV2Operations';
import { operationsBetweenV2 } from './formulaV2Diff';
import { startedProgress } from './formulaRemarks';
import { FormulaOperationError } from './formulaOperations';

const pool = (id: string, patch: Partial<PoolRoundPhase> = {}): PoolRoundPhase => ({
  kind: 'pool',
  id,
  sizeMin: 6,
  sizeMax: 7,
  maxScore: 5,
  timerSeconds: 180,
  qualification: { mode: 'all' },
  seeding: 'previous_round',
  boutOrder: 'fie',
  ...patch,
});
const tableau = (id: string, patch: Partial<TableauPhase> = {}): TableauPhase => ({
  kind: 'tableau',
  id,
  maxScore: 15,
  timerSeconds: 540,
  thirdPlace: false,
  allPlaces: false,
  ...patch,
});
const formula = (...phases: FormulaV2['phases']): FormulaV2 => ({
  version: 2,
  phases,
  general: {},
});

/** FIE, formule mixte A (o.83 à o.88) */
const fieMixedA = (): FormulaV2 =>
  formula(
    pool('poules', { qualification: { mode: 'percentage', percentage: 70 } }),
    tableau('preliminaire', { stopAt: 32 }),
    tableau('principal', {
      draw: 'pairs',
      drawUpTo: 16,
      entries: [
        { from: 'initial', ranks: { from: 1, to: 16 } },
        { from: 'poules', ranks: { from: 1, to: 16 } },
      ],
    })
  );

const scope = { weapon: Weapon.FOIL };
const codes = (f: FormulaV2, fencerCount?: number) =>
  formulaV2Issues(f, { ...scope, fencerCount }).map(r => `${r.phase}:${r.code}`);

describe('tableau qui suit un tableau arrêté (ADR-0048, S2 amendé)', () => {
  it('formule mixte A : valide, frise pool-0, tableau, tableau-1', () => {
    expect(codes(fieMixedA())).toEqual([]);
    expect(friezeOfV2(fieMixedA()).map(p => p.key)).toEqual(['pool-0', 'tableau', 'tableau-1']);
  });

  it('tableau complet suivi d’un tableau : refusé', () => {
    const f = formula(pool('p'), tableau('t1'), tableau('t2'));
    expect(codes(f)).toContain('tableau:tableau_after_full_tableau');
  });

  it('« ＋ » : un tableau après un tableau arrêté, jamais après un tableau complet', () => {
    const stopped = formula(pool('p'), tableau('t1', { stopAt: 32 }));
    expect(insertOptionsV2(stopped, Weapon.FOIL, 2)).toContain('tableau');
    const full = formula(pool('p'), tableau('t1'));
    expect(insertOptionsV2(full, Weapon.FOIL, 2)).not.toContain('tableau');
    // Tours après le tableau arrêté, puis un tableau (nationale FFE sur 1,5 jour)
    const ffe = formula(pool('q'), tableau('t1', { stopAt: 64 }), pool('n'));
    expect(insertOptionsV2(ffe, Weapon.FOIL, 3)).toContain('tableau');
  });

  it('retrait du tableau qui suit : le tableau arrêté va de nouveau jusqu’à la finale', () => {
    const f = fieMixedA();
    const second = friezeOfV2(f)[2];
    expect(canRemoveV2(f, second)).toBe(true);
    const out = removeV2(f, second);
    expect(out.phases.map(p => p.id)).toEqual(['poules', 'preliminaire']);
    expect((out.phases[1] as TableauPhase).stopAt).toBeUndefined();
  });

  it('opérations du contrat : insertion d’un tableau après un tableau arrêté', () => {
    let n = 0;
    const ctx = { weapon: Weapon.FOIL, category: Category.SENIOR, settings: {} };
    const f = applyOperationsV2(
      ctx,
      [
        { op: 'setPhase', phase: 'tableau', settings: { stopAt: 32 } },
        { op: 'insertPhase', brick: 'tableau', at: 2 },
        {
          op: 'setPhase',
          phase: 'tableau-1',
          settings: {
            entries: [
              { from: 'initial', ranks: { from: 1, to: 16 } },
              { from: 'pool-0', ranks: { from: 1, to: 16 } },
            ],
          },
        },
      ],
      () => `id-${++n}`
    );
    expect(f.phases.map(p => p.kind)).toEqual(['pool', 'tableau', 'tableau']);
    // Source donnée par sa clé de frise : enregistrée par l'identifiant de la phase
    expect((f.phases[2] as TableauPhase).entries?.[1].from).toBe(f.phases[0].id);
  });

  it('operationsBetweenV2 : la formule mixte A se reconstruit depuis un tour et un tableau', () => {
    let n = 0;
    const base = formula(pool('poules'), tableau('preliminaire'));
    const ctx = {
      weapon: Weapon.FOIL,
      category: Category.SENIOR,
      settings: { formula: base },
    };
    const to = fieMixedA();
    const ops = operationsBetweenV2(base, to);
    const out = applyOperationsV2(ctx, ops, () => `new-${++n}`);
    const strip = (f: FormulaV2) => f.phases.map(({ id: _id, ...rest }) => rest);
    const expected = strip(to);
    // La source de l'entrée « poules » reste l'identifiant de la phase gardée
    expect(strip(out)).toEqual(expected);
    expect(operationsBetweenV2(to, to)).toEqual([]);
  });
});

describe('réglages du tableau qui suit un tableau arrêté : phaseSettings (ADR-0036 amendée)', () => {
  const f = formula(
    pool('poules'),
    tableau('preliminaire', { stopAt: 32 }),
    tableau('principal', { maxScore: 10, timerSeconds: 300, thirdPlace: true, draw: 'pairs' })
  );

  it('index 0 (défaut) : premier tableau ; index 1 : tableau qui suit', () => {
    expect(phaseSettings(f, { kind: 'tableau' })).toMatchObject({
      id: 'preliminaire',
      maxScore: 15,
    });
    expect(phaseSettings(f, { kind: 'tableau', index: 0 })?.id).toBe('preliminaire');
    expect(phaseSettings(f, { kind: 'tableau', index: 1 })).toMatchObject({
      id: 'principal',
      maxScore: 10,
      timerSeconds: 300,
      thirdPlace: true,
    });
    expect(phaseSettings(f, { kind: 'tableau', index: 2 })).toBeUndefined();
  });

  it('étapes closes → rang du tableau courant ; tirage lu par la même entrée', () => {
    expect(phaseSettings(f, currentTableauRef(0))?.id).toBe('preliminaire');
    expect(phaseSettings(f, currentTableauRef(1))?.maxScore).toBe(10);
    const settings = { formula: f } as never;
    expect(tableauDrawOf(settings, 0)).toBe('strict');
    expect(tableauDrawOf(settings, 1)).toBe('pairs');
  });
});

describe('entrées directes : validité (ADR-0048)', () => {
  it('plage invalide : refus de l’opération et remarque', () => {
    const ctx = { weapon: Weapon.FOIL, category: Category.SENIOR, settings: {} };
    expect(() =>
      applyOperationsV2(
        ctx,
        [
          {
            op: 'setPhase',
            phase: 'tableau',
            settings: { entries: [{ from: 'initial', ranks: { from: 0 } }] },
          },
        ],
        () => 'x'
      )
    ).toThrow(FormulaOperationError);
    const f = formula(
      pool('p'),
      tableau('t', { entries: [{ from: 'initial', ranks: { from: 5, to: 2 } }] })
    );
    expect(codes(f)).toContain('tableau:invalid_entries');
  });

  it('phase désignée : antérieure, tour de poules ou tableau', () => {
    const later = formula(
      pool('p1', { entries: [{ from: 'p2', ranks: { from: 1, to: 4 } }] }),
      pool('p2'),
      tableau('t')
    );
    expect(codes(later)).toContain('pool-0:entries_source');
    const unknown = formula(
      pool('p1'),
      tableau('t', { entries: [{ from: 'x', ranks: { from: 1 } }] })
    );
    expect(codes(unknown)).toContain('tableau:entries_source');
  });

  it('pas de chevauchement entre deux entrées', () => {
    const f = formula(
      pool('p1', { qualification: { mode: 'fixed_count', count: 12 } }),
      pool('p2', { entries: [{ from: 'initial', ranks: { from: 1, to: 12 } }] }),
      pool('p3', { entries: [{ from: 'initial', ranks: { from: 10, to: 14 } }] }),
      tableau('t')
    );
    expect(codes(f)).toContain('pool-2:entries_overlap');
  });

  it('pas de phase qui suit une scission', () => {
    const f = formula(pool('p1'), {
      kind: 'split',
      id: 'split',
      criterion: 'rank',
      branches: [
        { label: 'A', phases: [tableau('ta')], take: { mode: 'fixed_count', count: 8 } },
        { label: 'B', phases: [tableau('tb')] },
      ],
    });
    const bad = {
      ...f,
      phases: [pool('p0', { entries: [{ from: 'ta', ranks: { from: 1, to: 2 } }] }), ...f.phases],
    } as FormulaV2;
    expect(codes(bad)).toContain('pool-0:entries_after_split');
  });
});

describe('effectif cible et nombre d’entrants (ADR-0048, S3 S4 amendés)', () => {
  it('qualification de la phase précédente « tous » exigée', () => {
    const f = formula(
      pool('q', { qualification: { mode: 'fixed_count', count: 20 } }),
      pool('n', { target: 28 }),
      tableau('t')
    );
    expect(codes(f)).toContain('pool-1:target_needs_all');
  });

  it('atteignable : entrées directes connues plus restants du tableau arrêté', () => {
    const f = formula(
      pool('q', { qualification: { mode: 'percentage', percentage: 70 } }),
      tableau('t1', { stopAt: 32 }),
      pool('n', { target: 98, entries: [{ from: 'q', ranks: { from: 1, to: 34 } }] }),
      tableau('t2')
    );
    expect(codes(f)).toContain('pool-1:target_unreachable');
    const ok = { ...f, phases: f.phases.map(p => (p.id === 't1' ? { ...p, stopAt: 64 } : p)) };
    expect(codes(ok as FormulaV2)).toEqual([]);
  });

  it('pas moins que les entrées directes ; compatible avec la phase', () => {
    const below = formula(
      pool('q'),
      tableau('t', { target: 8, entries: [{ from: 'initial', ranks: { from: 1, to: 16 } }] })
    );
    expect(codes(below)).toContain('tableau:target_below_entries');
    const notPoolable = formula(
      pool('q'),
      pool('n', { target: 11, sizeMin: 7, sizeMax: 7 }),
      tableau('t')
    );
    expect(codes(notPoolable)).toContain('pool-1:target_not_poolable');
    const tooSmall = formula(pool('q'), tableau('t', { target: 1 }));
    expect(codes(tooSmall)).toContain('tableau:invalid_target');
    const stopped = formula(pool('q'), tableau('t', { target: 16, stopAt: 16 }), pool('f'));
    expect(codes(stopped)).toContain('tableau:target_not_above_stop');
  });

  it('S3, S4 : entrants = qualifiés fixés + entrées directes', () => {
    const f = (min: number, max: number) =>
      formula(
        pool('p1', { qualification: { mode: 'fixed_count', count: 10 } }),
        pool('p2', {
          sizeMin: min,
          sizeMax: max,
          entries: [{ from: 'initial', ranks: { from: 1, to: 3 } }],
        }),
        tableau('t')
      );
    // 13 entrants : pas de poules de 7 seulement
    expect(codes(f(7, 7))).toContain('pool-1:entrants_not_poolable');
    // 13 entrants en poules de 6 à 7 : valide (10 seuls auraient suffi aussi)
    expect(codes(f(6, 7))).toEqual([]);
    // Sans compter les entrées directes, 10 qualifiés pour des poules de 11 : refusé à tort
    expect(codes(f(11, 13))).toEqual([]);
  });
});

describe('verrou S6 et épreuves par équipes (ADR-0048)', () => {
  it('entrées et effectif cible d’une phase commencée ne changent plus', () => {
    const stored = fieMixedA();
    const changed = {
      ...stored,
      phases: stored.phases.map(p =>
        p.id === 'principal'
          ? { ...p, entries: [{ from: 'initial', ranks: { from: 1, to: 8 } }] }
          : p
      ),
    } as FormulaV2;
    const progress = startedProgress(['pool', 'tableau', 'tableau'], 1);
    expect(
      formulaV2Issues(changed, scope, progress, stored).map(r => `${r.phase}:${r.code}`)
    ).toContain('tableau-1:started_entries_changed');
    // Phase pas encore commencée : modifiable
    const notYet = startedProgress(['pool', 'tableau'], 1);
    expect(formulaV2Issues(changed, scope, notYet, stored).map(r => r.code)).not.toContain(
      'started_entries_changed'
    );
  });

  it('effectif cible seul changé sur une phase commencée (pas la première) : refusé par S6', () => {
    const stored = formula(
      pool('p'),
      tableau('preliminaire', { stopAt: 16 }),
      tableau('principal', { target: 16 })
    );
    const changed = {
      ...stored,
      phases: stored.phases.map(p => (p.id === 'principal' ? { ...p, target: 12 } : p)),
    } as FormulaV2;
    const progress = startedProgress(['pool', 'tableau', 'tableau'], 1);
    const s6 = (pr: typeof progress) =>
      formulaV2Issues(changed, scope, pr, stored)
        .filter(r => r.code === 'started_entries_changed')
        .map(r => r.phase);
    expect(s6(progress)).toEqual(['tableau-1']);
    // Même changement, tableau pas encore commencé : pas de refus S6
    expect(s6(startedProgress(['pool', 'tableau'], 1))).toEqual([]);
  });

  it('formule d’équipe : entrées directes et effectif cible refusés', () => {
    const f = formula(pool('p'), tableau('t', { target: 8 }));
    const issues = formulaV2Issues(f, { weapon: Weapon.EPEE, isTeamEvent: true });
    expect(issues.map(r => `${r.phase}:${r.code}`)).toContain('tableau:team_brick_unsupported');
  });
});
