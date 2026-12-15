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
  type DirectEntry,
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
import { entryShapeIssue, normalizedEntry } from './directEntriesIssues';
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

describe('entrées par numéros de série et complément de l’effectif : contrôles (ADR-0082)', () => {
  const serials = (patch: Partial<DirectEntry> = {}): DirectEntry => ({
    from: 'initial',
    serials: { to: 1000 },
    ...patch,
  });
  const fillEntry = (patch: Partial<DirectEntry> = {}): DirectEntry => ({
    from: 'q',
    ranks: { from: 1, fill: true },
    ...patch,
  });
  /** 23.2 : qualificative, tableau arrêté à 64, nationale de 96 */
  const nationale = (entries: DirectEntry[], patch: Partial<PoolRoundPhase> = {}) =>
    formula(
      pool('q'),
      tableau('tq', { stopAt: 64 }),
      pool('n', { sizeMin: 6, sizeMax: 6, target: 96, entries, ...patch }),
      tableau('t')
    );
  const NATIONALE_23_2: DirectEntry[] = [
    serials({ count: 16 }),
    { from: 'initial', serials: { from: 1001 }, count: 16 },
    fillEntry({ ties: 'initial_ranking' }),
  ];
  const epee = { weapon: Weapon.EPEE };
  const epeeCodes = (f: FormulaV2) => formulaV2Issues(f, epee).map(r => `${r.phase}:${r.code}`);

  describe('forme d’une entrée (entryShapeIssue)', () => {
    it('valides : serials avec bornes facultatives et count, fill d’une phase, ties avec fill', () => {
      for (const e of [
        serials(),
        serials({ serials: {} }),
        serials({ serials: { from: 1001 }, count: 16 }),
        serials({ serials: { from: 5, to: 5 } }),
        fillEntry(),
        fillEntry({ ties: 'initial_ranking' }),
        fillEntry({ ties: 'barrage' }),
      ])
        expect(entryShapeIssue(e), JSON.stringify(e)).toBeNull();
    });

    it('ranks et serials ensemble : refusés', () => {
      expect(
        entryShapeIssue({ from: 'initial', ranks: { from: 1, to: 4 }, serials: { to: 9 } })
      ).toMatch(/s'excluent/);
    });

    it('serials sur une entrée d’une phase : refusé', () => {
      expect(entryShapeIssue({ from: 'q', serials: { to: 1000 } })).toMatch(
        /« initial » seulement/
      );
    });

    it('bornes de serials : entiers ≥ 1, to ≥ from ; count entier ≥ 1', () => {
      for (const bad of [
        serials({ serials: { from: 0 } }),
        serials({ serials: { to: 0 } }),
        serials({ serials: { from: 5.5 } }),
        serials({ serials: { from: 10, to: 9 } }),
        serials({ count: 0 }),
        serials({ count: 2.5 }),
        { from: 'initial', serials: 'x' } as never,
      ])
        expect(entryShapeIssue(bad), JSON.stringify(bad)).not.toBeNull();
    });

    it('count sans serials, ties avec serials : refusés', () => {
      expect(entryShapeIssue({ from: 'initial', ranks: { from: 1 }, count: 3 })).toMatch(
        /« count »/
      );
      expect(entryShapeIssue(serials({ ties: 'initial_ranking' }))).toMatch(/ex aequo/);
    });

    it('fill : sur « initial », avec to, ou autre que true : refusé', () => {
      expect(entryShapeIssue({ from: 'initial', ranks: { from: 1, fill: true } })).toMatch(
        /entrée d'une phase seulement/
      );
      expect(entryShapeIssue({ from: 'q', ranks: { from: 1, to: 9, fill: true } })).toMatch(
        /s'excluent/
      );
      expect(entryShapeIssue({ from: 'q', ranks: { from: 1, fill: false as never } })).toMatch(
        /true attendu/
      );
    });

    it('ties sans to ni fill : refusé ; avec fill : admis', () => {
      expect(entryShapeIssue({ from: 'q', ranks: { from: 1 }, ties: 'initial_ranking' })).toMatch(
        /ranks\.to/
      );
      expect(entryShapeIssue(fillEntry({ ties: 'draw' as never }))).toMatch(
        /initial_ranking ou barrage/
      );
    });

    it('setPhase refuse ces formes ; formule stockée : remarque invalid_entries', () => {
      const ctx = { weapon: Weapon.EPEE, category: Category.SENIOR, settings: {} };
      for (const bad of [
        { from: 'initial', ranks: { from: 1 }, serials: {} },
        { from: 'pool-0', serials: { to: 1000 } },
        { from: 'pool-0', ranks: { from: 1, to: 3, fill: true } },
      ])
        expect(() =>
          applyOperationsV2(
            ctx,
            [{ op: 'setPhase', phase: 'tableau', settings: { entries: [bad] } }],
            () => 'x'
          )
        ).toThrow(FormulaOperationError);
      const f = formula(pool('p'), tableau('t', { entries: [serials({ count: 0 })] }));
      expect(codes(f)).toContain('tableau:invalid_entries');
    });
  });

  describe('entrée qui complète l’effectif : fill (entries_fill)', () => {
    it('formule 23.2 : aucune remarque', () => {
      expect(epeeCodes(nationale(NATIONALE_23_2))).toEqual([]);
    });

    it('deux entrées fill dans une phase : refusé', () => {
      const f = nationale([...NATIONALE_23_2, fillEntry({ ranks: { from: 40, fill: true } })]);
      expect(epeeCodes(f)).toContain('pool-1:entries_fill');
      expect(
        formulaV2Issues(f, epee)
          .map(r => r.message)
          .join()
      ).toMatch(/une seule entrée/);
    });

    it('fill sans effectif cible : refusé', () => {
      const f = nationale(NATIONALE_23_2, { target: undefined });
      expect(
        formulaV2Issues(f, epee)
          .filter(r => r.code === 'entries_fill')
          .map(r => r.message)
      ).toEqual([expect.stringMatching(/target/)]);
    });

    it('fill sans tableau arrêté juste avant la phase : refusé', () => {
      const afterPool = formula(
        pool('q'),
        pool('n', { sizeMin: 6, sizeMax: 6, target: 96, entries: [fillEntry()] }),
        tableau('t')
      );
      const unstopped = nationale(NATIONALE_23_2);
      (unstopped.phases[1] as TableauPhase).stopAt = undefined;
      for (const f of [afterPool, unstopped])
        expect(
          formulaV2Issues(f, epee).filter(r => r.code === 'entries_fill'),
          JSON.stringify(f.phases.map(p => p.id))
        ).not.toEqual([]);
      // Tableau arrêté éloigné : un tour entre le tableau et la phase ne convient pas non plus
      const far = formula(
        pool('q'),
        tableau('tq', { stopAt: 64 }),
        pool('m', { sizeMin: 6, sizeMax: 6 }),
        pool('n', { sizeMin: 6, sizeMax: 6, target: 96, entries: [fillEntry()] }),
        tableau('t')
      );
      expect(codes(far)).toContain('pool-2:entries_fill');
    });

    it('fill et entrée de plage « to » dans la même phase : l’une et l’autre admises si distinctes', () => {
      const f = nationale([
        { from: 'initial', ranks: { from: 1, to: 8 } },
        fillEntry({ ranks: { from: 1, fill: true } }),
      ]);
      expect(epeeCodes(f)).toEqual([]);
    });
  });

  describe('chevauchement (entries_overlap)', () => {
    const overlapping = (a: DirectEntry, b: DirectEntry) =>
      epeeCodes(nationale([a, b], { target: undefined })).includes('pool-1:entries_overlap');

    it('deux intervalles de numéros disjoints : admis', () => {
      expect(
        overlapping(serials({ serials: { to: 1000 } }), serials({ serials: { from: 1001 } }))
      ).toBe(false);
      expect(
        overlapping(
          serials({ serials: { from: 1, to: 10 } }),
          serials({ serials: { from: 11, to: 20 } })
        )
      ).toBe(false);
    });

    it('intervalles qui se recoupent : refusé (bornes absentes comprises)', () => {
      expect(
        overlapping(serials({ serials: { to: 1000 } }), serials({ serials: { from: 1000 } }))
      ).toBe(true);
      expect(overlapping(serials({ serials: {} }), serials({ serials: { from: 5000 } }))).toBe(
        true
      );
      expect(
        overlapping(
          serials({ serials: { from: 1, to: 10 } }),
          serials({ serials: { from: 10, to: 20 } })
        )
      ).toBe(true);
    });

    it('places et numéros de série de la même source : refusé, quel que soit l’ordre', () => {
      const places: DirectEntry = { from: 'initial', ranks: { from: 1, to: 4 } };
      expect(overlapping(places, serials())).toBe(true);
      expect(overlapping(serials(), places)).toBe(true);
    });

    it('numéros de série et plage d’une phase : sources distinctes, pas de chevauchement', () => {
      expect(overlapping(serials(), { from: 'q', ranks: { from: 1, to: 4 } })).toBe(false);
    });
  });

  describe('S3, S4 avec count (effectif d’une entrée serials inconnu à l’écriture)', () => {
    const f = (min: number, max: number, entry: DirectEntry) =>
      formula(
        pool('p1', { qualification: { mode: 'fixed_count', count: 10 } }),
        pool('p2', { sizeMin: min, sizeMax: max, entries: [entry] }),
        tableau('t')
      );

    it('au plus count entrées : 10 + 3 = 13 ne se répartissent pas en poules de 7', () => {
      expect(codes(f(7, 7, serials({ count: 3 })))).toContain('pool-1:entrants_not_poolable');
      expect(codes(f(6, 7, serials({ count: 3 })))).toEqual([]);
      expect(codes(f(7, 7, serials({ count: 4 })))).toEqual([]);
    });

    it('sans count : taille de l’intervalle ; intervalle ouvert : effectif inconnu, pas de remarque', () => {
      expect(codes(f(7, 7, serials({ serials: { from: 10, to: 12 } })))).toContain(
        'pool-1:entrants_not_poolable'
      );
      expect(codes(f(7, 7, serials({ serials: { from: 1001 } })))).toEqual([]);
    });

    it('effectif cible : 2 × 16 entrées au plus et 64 restants n’atteignent pas 98 ; moins de entrées que cible', () => {
      const t = (target: number, count: number) =>
        nationale([serials({ count }), { from: 'initial', serials: { from: 1001 }, count }], {
          target,
        });
      expect(epeeCodes(t(98, 16))).toContain('pool-1:target_unreachable');
      expect(epeeCodes(t(96, 16))).toEqual([]);
      expect(epeeCodes(t(30, 16))).toContain('pool-1:target_below_entries');
    });
  });

  describe('normalizedEntry (setPhase)', () => {
    it('garde serials, count, fill et ties ; retire les champs inconnus', () => {
      expect(normalizedEntry(serials({ serials: { from: 1001 }, count: 16 }))).toEqual({
        from: 'initial',
        serials: { from: 1001 },
        count: 16,
      });
      expect(normalizedEntry(serials({ serials: {} }))).toEqual({ from: 'initial', serials: {} });
      expect(normalizedEntry(fillEntry({ ties: 'initial_ranking' }))).toEqual({
        from: 'q',
        ranks: { from: 1, fill: true },
        ties: 'initial_ranking',
      });
      expect(
        normalizedEntry({
          from: 'q',
          ranks: { from: 2, to: 9 },
          ties: 'barrage',
          extra: 1,
        } as never)
      ).toEqual({ from: 'q', ranks: { from: 2, to: 9 }, ties: 'barrage' });
    });

    it('setPhase : les entrées enregistrées gardent ties, fill, serials et count', () => {
      const ctx = { weapon: Weapon.EPEE, category: Category.SENIOR, settings: {} };
      const out = applyOperationsV2(
        ctx,
        [
          { op: 'setPhase', phase: 'tableau', settings: { stopAt: 64 } },
          { op: 'insertPhase', brick: 'pool', at: 2 },
          {
            op: 'setPhase',
            phase: 'pool-1',
            settings: {
              sizeMin: 6,
              sizeMax: 6,
              target: 96,
              entries: NATIONALE_23_2.map(e => (e.from === 'q' ? { ...e, from: 'pool-0' } : e)),
            },
          },
        ],
        () => 'n'
      );
      expect((out.phases[2] as PoolRoundPhase).entries).toEqual([
        { from: 'initial', serials: { to: 1000 }, count: 16 },
        { from: 'initial', serials: { from: 1001 }, count: 16 },
        { from: out.phases[0].id, ranks: { from: 1, fill: true }, ties: 'initial_ranking' },
      ]);
    });
  });

  describe('verrou S6 : entryKey voit serials, count et fill', () => {
    const progress = startedProgress(['pool', 'tableau', 'pool'], 2);
    const s6 = (stored: FormulaV2, changed: FormulaV2) =>
      formulaV2Issues(changed, epee, progress, stored)
        .filter(r => r.code === 'started_entries_changed')
        .map(r => r.phase);
    const stored = nationale(NATIONALE_23_2);
    const withEntries = (entries: DirectEntry[]) => nationale(entries);

    it('entrées identiques : aucun refus', () => {
      expect(s6(stored, nationale(NATIONALE_23_2))).toEqual([]);
    });

    it('serials, count ou fill changés sur une phase commencée : refusé', () => {
      const [fie, ffe, fill] = NATIONALE_23_2;
      expect(
        s6(stored, withEntries([serials({ serials: { to: 900 }, count: 16 }), ffe, fill]))
      ).toEqual(['pool-1']);
      expect(s6(stored, withEntries([serials({ count: 8 }), ffe, fill]))).toEqual(['pool-1']);
      expect(s6(stored, withEntries([fie, { ...ffe, serials: { from: 1002 } }, fill]))).toEqual([
        'pool-1',
      ]);
      expect(
        s6(stored, withEntries([fie, ffe, { from: 'q', ranks: { from: 1, to: 11 } }]))
      ).toEqual(['pool-1']);
      expect(s6(stored, withEntries([fie, ffe]))).toEqual(['pool-1']);
    });

    it('ties d’une entrée changé sur une phase commencée : refusé (setPhase le garde)', () => {
      const [fie, ffe, fill] = NATIONALE_23_2;
      expect(s6(stored, withEntries([fie, ffe, { ...fill, ties: 'barrage' }]))).toEqual(['pool-1']);
      const { ties: _ties, ...withoutTies } = fill;
      expect(s6(stored, withEntries([fie, ffe, withoutTies]))).toEqual(['pool-1']);
    });
  });
});
