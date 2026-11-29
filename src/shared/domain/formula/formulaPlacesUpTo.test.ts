/**
 * Places tirées (docs/adr/0046, « Places tirées : réglage de la formule ») : réglage
 * `placesUpTo` de la phase tableau, lu avec « toutes les places » seulement, valeurs admises,
 * reliquats `legacy` non lus, aucun réglage plat, verrou S6 (ADR-0041 amendée le 2026-11-28).
 */
import { describe, expect, it } from 'vitest';
import { Category, CompetitionSettings, Weapon } from '../../types';
import { buildDefaultCompetitionSettings } from '../../utils/defaultCompetitionSettings';
import {
  coupledSplit,
  flatSettingsOf,
  formulaOf,
  placesUpToOfPhase,
  tableauPlacesUpToOf,
  TABLEAU_PLACES_UP_TO,
  withFlatSettings,
  type FormulaV2,
  type PoolRoundPhase,
  type TableauPhase,
} from './formulaV2';
import {
  applyOperationsV2,
  formulaV2Issues,
  placesUpToIssue,
  splitIssues,
  type FormulaScope,
} from './formulaV2Operations';
import { operationsBetweenV2 } from './formulaV2Diff';
import { FormulaOperationError } from './formulaOperations';
import { formulaProgress, startedProgress } from './formulaRemarks';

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
const withTableau = (f: FormulaV2, patch: Partial<TableauPhase>): FormulaV2 => ({
  ...f,
  phases: f.phases.map(p => (p.kind === 'tableau' ? { ...p, ...patch } : p)),
});
const codes = (f: FormulaV2) => formulaV2Issues(f, scope).map(r => `${r.code}@${r.phase}`);

describe('réglage placesUpTo de la phase tableau (ADR-0046)', () => {
  it('valeurs admises : 4, 8, 16, 32, 64, 128, 256', () => {
    expect([...TABLEAU_PLACES_UP_TO]).toEqual([4, 8, 16, 32, 64, 128, 256]);
  });

  it('setPhase règle placesUpTo ; null le retire (toutes les places)', () => {
    const f = applyOperationsV2(
      ctx,
      [{ op: 'setPhase', phase: 'tableau', settings: { allPlaces: true, placesUpTo: 16 } }],
      id
    );
    expect(tableauOf(f)).toMatchObject({ allPlaces: true, placesUpTo: 16 });
    const bounded = { ...ctx, settings: { ...settings, formula: f } };
    const g = applyOperationsV2(
      bounded,
      [{ op: 'setPhase', phase: 'tableau', settings: { placesUpTo: null } }],
      id
    );
    expect(tableauOf(g)).not.toHaveProperty('placesUpTo');
  });

  it('valeur non entière refusée par l’opération (invalid_settings au moteur)', () => {
    expect(() =>
      applyOperationsV2(
        ctx,
        [{ op: 'setPhase', phase: 'tableau', settings: { allPlaces: true, placesUpTo: 'x' } }],
        id
      )
    ).toThrow(FormulaOperationError);
  });

  it('contrôle : hors des valeurs admises, ou sans « toutes les places », refusé', () => {
    const ok = withTableau(base(), { allPlaces: true, placesUpTo: 8 });
    expect(codes(ok)).not.toContain('invalid_places_up_to@tableau');
    expect(codes(withTableau(base(), { allPlaces: true, placesUpTo: 12 }))).toContain(
      'invalid_places_up_to@tableau'
    );
    expect(codes(withTableau(base(), { allPlaces: false, placesUpTo: 8 }))).toContain(
      'invalid_places_up_to@tableau'
    );
    expect(placesUpToIssue({ ...tableauOf(base())!, allPlaces: true })).toBeNull();
    expect(placesUpToIssue({ ...tableauOf(base())!, allPlaces: true, placesUpTo: 2 })).toMatch(
      /4, 8, 16/
    );
  });

  it('opérations de l’éditeur : le changement de borne devient un setPhase du tableau', () => {
    const all = withTableau(base(), { allPlaces: true });
    const bounded = withTableau(base(), { allPlaces: true, placesUpTo: 32 });
    expect(operationsBetweenV2(all, bounded)).toEqual([
      { op: 'setPhase', phase: 'tableau', settings: { placesUpTo: 32 } },
    ]);
    expect(operationsBetweenV2(bounded, all)).toEqual([
      { op: 'setPhase', phase: 'tableau', settings: { placesUpTo: null } },
    ]);
  });

  it('compétition couplée : même borne pour les branches restées', () => {
    const t = { ...tableauOf(base())!, allPlaces: true, placesUpTo: 8 };
    const split = coupledSplit(t);
    expect(splitIssues(split, scope).map(r => r.code)).not.toContain('split_stay_same_tableau');
    const mixed = {
      ...split,
      branches: [split.branches[0], { ...split.branches[1], phases: [{ ...t, placesUpTo: 16 }] }],
    } as typeof split;
    expect(splitIssues(mixed, scope).map(r => r.code)).toContain('split_stay_same_tableau');
  });
});

describe('lecture : avec « toutes les places » seulement, aucun réglage plat (ADR-0046)', () => {
  it('tableauPlacesUpToOf : borne de la formule ; absente sans formule, sans allPlaces ou sans borne', () => {
    expect(tableauPlacesUpToOf(undefined)).toBeUndefined();
    expect(tableauPlacesUpToOf(settings)).toBeUndefined();
    const f = withTableau(base(), { allPlaces: true, placesUpTo: 16 });
    expect(tableauPlacesUpToOf({ ...settings, formula: f })).toBe(16);
    expect(
      tableauPlacesUpToOf({
        ...settings,
        formula: withTableau(base(), { allPlaces: false, placesUpTo: 16 }),
      })
    ).toBeUndefined();
    expect(
      tableauPlacesUpToOf({ ...settings, formula: withTableau(base(), { allPlaces: true }) })
    ).toBeUndefined();
    // Compétition couplée : tableau des branches restées
    const coupled: FormulaV2 = {
      ...base(),
      phases: [
        poolOf(base()),
        coupledSplit({ ...tableauOf(base())!, allPlaces: true, placesUpTo: 8 }),
      ],
    };
    expect(tableauPlacesUpToOf({ ...settings, formula: coupled })).toBe(8);
  });

  it('reliquats placesToFence et fifthPlaceMatch (legacy) : non lus', () => {
    const f = withTableau(base(), {
      allPlaces: true,
      legacy: { placesToFence: [1, 2, 3, 4, 5, 6, 7, 8], fifthPlaceMatch: true },
    });
    expect(tableauPlacesUpToOf({ ...settings, formula: f })).toBeUndefined();
    expect(placesUpToOfPhase(tableauOf(f))).toBeUndefined();
  });

  it('réglages plats dérivés sans borne ; « toutes les places » retiré par un réglage plat retire la borne', () => {
    const f = withTableau(base(), { allPlaces: true, placesUpTo: 64 });
    expect(JSON.stringify(flatSettingsOf(f, Weapon.EPEE))).not.toContain('placesUpTo');
    expect(tableauOf(withFlatSettings(f, { defaultTableMaxScore: 10 })!)?.placesUpTo).toBe(64);
    expect(tableauOf(withFlatSettings(f, { playAllPositions: false })!)).not.toHaveProperty(
      'placesUpTo'
    );
  });
});

describe('S6 : la borne d’un tableau tiré ne change plus (ADR-0041 amendée le 2026-11-28)', () => {
  const lock = (now: FormulaV2, was: FormulaV2, progress = startedProgress(['pool', 'tableau'])) =>
    formulaV2Issues(now, scope, progress, was).filter(
      r => r.code === 'started_tableau_mode_changed'
    );
  const all = withTableau(base(), { allPlaces: true });

  it('tableau tiré : placesUpTo verrouillé (ajout, retrait, changement)', () => {
    const bounded = withTableau(base(), { allPlaces: true, placesUpTo: 16 });
    const r = lock(bounded, all);
    expect(r).toHaveLength(1);
    expect(r[0].phase).toBe('tableau');
    expect(r[0].message).toContain('sa borne');
    expect(lock(all, bounded)).toHaveLength(1);
    expect(lock(withTableau(base(), { allPlaces: true, placesUpTo: 8 }), bounded)).toHaveLength(1);
    expect(lock(bounded, bounded)).toEqual([]);
  });

  it('tableau pas tiré : placesUpTo modifiable', () => {
    const bounded = withTableau(base(), { allPlaces: true, placesUpTo: 16 });
    expect(lock(bounded, all, startedProgress(['pool']))).toEqual([]);
  });

  it('compétition couplée : tableau de groupe tiré, borne des branches restées verrouillée', () => {
    const t = { ...tableauOf(base())!, allPlaces: true };
    const coupled = (placesUpTo?: number): FormulaV2 => ({
      ...base(),
      phases: [poolOf(base()), coupledSplit({ ...t, ...(placesUpTo ? { placesUpTo } : {}) })],
    });
    const was = coupled();
    const progress = formulaProgress(was, {
      poolHistory: [[{}]],
      groupTableaux: { F: { tableauMatches: [{ id: 'F:8-0' }] } },
    });
    expect(lock(coupled(8), was, progress)).toHaveLength(1);
  });
});
