/**
 * Plan d'import d'un .chore (docs/adr/0089) : titre, catégorie, valeurs déclarées, tireurs
 * retrouvés par licence, avertissements.
 */
import { describe, expect, it } from 'vitest';
import type { Choreography, ChoreographySequence, ChoreProject } from '../choreography';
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

  it('catégorie absente du règlement de l’épreuve : laissée vide, avertissement (ADR-0088)', () => {
    const context = (categories?: ('duel' | 'battle')[]) => ({
      document: {} as never,
      categories,
    });
    const plan = (c?: ('duel' | 'battle')[]) =>
      planChoreImport(project({ category: 'duel' }), known, undefined, context(c));
    expect(plan(['battle']).category).toBeNull();
    expect(plan(['battle']).warnings).toContain('category_unknown');
    expect(plan(['duel']).category).toBe('duel');
    expect(plan().category).toBe('duel');
  });

  it('kata ou sans combattant : pas de catégorie, avertissement', () => {
    // docs/adr/0089 § 2 : un seul combattant, ou discipline Kata du document
    const kata = planChoreImport(project({ category: 'kata' }), known);
    expect(kata.category).toBeNull();
    expect(kata.warnings).toContain('kata_not_scored');
    const none = planChoreImport(project({ category: 'none', fighters: [] }), known);
    expect(none.warnings).toContain('category_unknown');
    const technical = planChoreImport(project(), known, undefined, {
      document: { discipline: 'laserTechnical', sequences: [] },
    });
    expect(technical).toMatchObject({ category: null, warnings: ['kata_not_scored'] });
    // Fichier laserTechnical sans combattant : pas de category_unknown (§ 2)
    const empty = planChoreImport(project({ category: 'none', fighters: [] }), known, undefined, {
      document: { discipline: 'laserTechnical', sequences: [] },
    });
    expect(empty.warnings).toContain('kata_not_scored');
    expect(empty.warnings).not.toContain('category_unknown');
  });

  it('sans combattant dans une épreuve de Kata : aucun avertissement de catégorie (0089 § 2)', () => {
    const plan = planChoreImport(project({ category: 'none', fighters: [] }), known, undefined, {
      discipline: 'laser_kata',
    });
    expect(plan.category).toBeNull();
    expect(plan.warnings).not.toContain('category_unknown');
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

describe('difficulté, programme et Kata déclarés (docs/adr/0089 § 2, § 3, § 5)', () => {
  const seq = (
    type: ChoreographySequence['type'],
    extra: Partial<ChoreographySequence> = {}
  ): ChoreographySequence => ({ type, description: 'SECRET', actions: [], ...extra });

  const declaredOf = (
    sequences: ChoreographySequence[],
    discipline: Choreography['discipline'] = 'laserChoreography'
  ) =>
    planChoreImport(project(), known, undefined, { document: { discipline, sequences } }).declared;

  it('solo en classique ou en sabre laser artistique : ni catégorie, ni avertissement', () => {
    const solo = project({ category: 'kata' });
    for (const discipline of ['classical', 'laser_artistic'] as const)
      expect(planChoreImport(solo, known, undefined, { discipline })).toMatchObject({
        category: null,
        warnings: [],
      });
    const document = { discipline: 'laserTechnical' as const, sequences: [] };
    expect(
      planChoreImport(solo, known, undefined, { document, discipline: 'classical' }).warnings
    ).toEqual(['kata_not_scored']);
  });

  it('phrases : difficulté et programme écrits seulement, dans l’ordre', () => {
    const declared = declaredOf([
      seq('salute'),
      seq('phrase', { difficulty: 'compound', program: 'technique' }),
      seq('phrase', { difficulty: 'advanced' }),
      seq('phrase'),
    ]);
    expect(declared.phraseList).toEqual([
      { difficulty: 'complex', program: 'technique' },
      { difficulty: 'advanced', program: null },
      { difficulty: null, program: null },
    ]);
    expect(declared.cells).toBeUndefined();
  });

  it('difficulté non écrite : jamais déduite des niveaux à l’import', () => {
    const move = {
      fighterId: 1,
      rightHand: { technique: '', zone: '', target: 0 },
      leftHand: { technique: '', zone: '', target: 0 },
      footwork: '',
      force: '',
      comment: '',
      level: 'advanced' as const,
    };
    const actions = [1, 2, 3].map(() => ({ moves: [move] }));
    const declared = declaredOf([seq('phrase', { actions })]);
    expect(declared).not.toHaveProperty('phraseList');
  });

  it('Kata : ordre des formes, connexion entre deux cellules seulement', () => {
    const declared = declaredOf(
      [
        seq('connection'),
        seq('cell', { form: 'F2' }),
        seq('connection'),
        seq('cell', { form: 'F1' }),
        seq('cell'),
        seq('connection'),
      ],
      'laserTechnical'
    );
    expect(declared.cells).toEqual([
      { form: 'F2', connected: true },
      { form: 'F1', connected: false },
      { form: null, connected: false },
    ]);
  });

  it('épreuve de Kata : jamais de catégorie ; formes inutilisables signalées', () => {
    const forms = (...list: ('F1' | 'F2')[]) => ({
      discipline: 'laserTechnical' as const,
      sequences: list.map(form => seq('cell', { form })),
    });
    const plan = (document: Pick<Choreography, 'discipline' | 'sequences'>) =>
      planChoreImport(project({ category: 'duel' }), known, undefined, {
        document,
        discipline: 'laser_kata',
        cellIds: ['a', 'b'],
      });
    expect(plan(forms('F2', 'F1'))).toMatchObject({ category: null, warnings: [] });
    for (const document of [
      forms('F2', 'F2'),
      forms('F1'),
      { discipline: 'laserChoreography' as const, sequences: [] },
    ])
      expect(plan(document)).toMatchObject({ category: null, warnings: ['forms_unusable'] });
  });

  it('bornes : 200 phrases et 200 cellules au plus', () => {
    const many = [
      ...Array.from({ length: 250 }, () => seq('phrase', { difficulty: 'simple' })),
      ...Array.from({ length: 250 }, () => seq('cell', { form: 'F1' })),
    ];
    const declared = declaredOf(many);
    expect(declared.phraseList).toHaveLength(200);
    expect(declared.cells).toHaveLength(200);
  });
});
