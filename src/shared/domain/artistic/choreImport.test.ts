/**
 * Plan d'import d'un .chore (docs/adr/0089) : titre, catégorie, valeurs déclarées, tireurs
 * retrouvés par licence, avertissements.
 */
import { describe, expect, it } from 'vitest';
import type { ChoreProject } from '../choreography';
import { planChoreImport } from './choreImport';

const project = (over: Partial<ChoreProject> = {}): ChoreProject => ({
  title: 'Duel',
  club: 'ASL',
  intrigue: '',
  declaredDurationMs: 180_000,
  declaredOppositionMs: 110_000,
  ensemble: false,
  category: 'duel',
  fighters: [
    { id: 1, lastName: 'A', firstName: 'a', license: ' l 1 ', captain: true },
    { id: 2, lastName: 'B', firstName: 'b', license: 'L2', captain: false },
  ],
  phrases: [
    { number: 1, actions: 2 },
    { number: 2, actions: 3 },
  ],
  ...over,
});
const known = [{ id: 'f1', license: 'L1' }, { id: 'f2', license: 'l2' }, { id: 'f3' }];

describe('planChoreImport', () => {
  it('reprend titre, catégorie, valeurs déclarées et tireurs retrouvés par licence', () => {
    const plan = planChoreImport(project(), known);
    expect(plan).toMatchObject({
      title: 'Duel',
      category: 'duel',
      fencerIds: ['f1', 'f2'],
      unmatched: 0,
      warnings: [],
      declared: { durationMs: 180_000, oppositionMs: 110_000, phrases: 2, fighters: 2 },
    });
  });

  it('licence inconnue : comptée, jamais devinée par le nom', () => {
    const plan = planChoreImport(project(), [{ id: 'f9', license: 'ZZ' }]);
    expect(plan.fencerIds).toEqual([]);
    expect(plan.unmatched).toBe(2);
    expect(plan.warnings).toContain('fighters_unmatched');
  });

  it('titre de remplacement et titre absent', () => {
    expect(planChoreImport(project(), known, ' Autre ').title).toBe('Autre');
    const plan = planChoreImport(project({ title: ' ' }), known);
    expect(plan.title).toBe('Sans titre');
    expect(plan.warnings).toContain('title_missing');
  });

  it('kata ou sans combattant : pas de catégorie, avertissement', () => {
    const kata = planChoreImport(project({ category: 'kata' }), known);
    expect(kata.category).toBeNull();
    expect(kata.warnings).toContain('kata_unsupported');
    const none = planChoreImport(project({ category: 'none', fighters: [] }), known);
    expect(none.warnings).toContain('category_unknown');
  });

  it('durée illisible avec opposition lue : avertissement quand même', () => {
    const plan = planChoreImport(project({ declaredDurationMs: null }), known);
    expect(plan.warnings).toContain('duration_missing');
    expect(plan.declared.oppositionMs).toBe(110_000);
  });

  it('durées non déclarées : avertissement', () => {
    const plan = planChoreImport(
      project({ declaredDurationMs: null, declaredOppositionMs: null }),
      known
    );
    expect(plan.warnings).toContain('duration_missing');
  });

  it('plus de 50 tireurs retrouvés : tronqué avec avertissement', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `f${i}`, license: `L${i}` }));
    const fighters = many.map((m, i) => ({
      id: i + 1,
      lastName: '',
      firstName: '',
      license: m.license,
      captain: false,
    }));
    const plan = planChoreImport(project({ fighters }), many);
    expect(plan.fencerIds).toHaveLength(50);
    expect(plan.warnings).toContain('fighters_truncated');
  });
});
