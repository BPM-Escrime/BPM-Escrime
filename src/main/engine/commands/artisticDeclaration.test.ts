/**
 * Chorégraphie déclarée à la main ou par un .chore rattaché (docs/adr/0127 § 4, 0089) sur une base
 * SQLite réelle : un seul fait, remplacement entier, participants, refus, désinscription.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { artisticOperations } from '../../../shared/api/contractArtistic';
import { GROUPE_COMPETITION } from '../../../shared/api/contractDef';
import { ERRORS } from '../../../shared/api/errors';
import { JournalEventBodySchema } from '../../../shared/api/events';
import { ARTISTIC_EVENT as E } from '../../../shared/domain/artistic';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const FULL = {
  durationMs: 180_500,
  oppositionMs: 60_000,
  phrases: 2,
  fighters: 2,
  phraseList: [
    { difficulty: 'complex', program: null },
    { difficulty: null, program: 'free' },
  ],
  cells: [
    { form: 'F2', connected: true },
    { form: 'F1', connected: false },
  ],
};
const EMPTY = { durationMs: null, oppositionMs: null, phrases: 0, fighters: 0 };

/** Fichier .chore : trois combattants (bataille), licences données */
const chore = (...licenses: string[]) =>
  Buffer.from(
    '<ProjetChoregraphique><Titre>Titre du fichier</Titre><Duree>90s</Duree><ListeCombattants>' +
      licenses
        .map(
          (l, i) =>
            `<Combattant><ID>${i + 1}</ID><Nom>SECRET</Nom><NumeroLicence>${l}</NumeroLicence></Combattant>`
        )
        .join('') +
      '</ListeCombattants></ProjetChoregraphique>'
  ).toString('base64');

/* eslint-disable @typescript-eslint/no-explicit-any */
d('declareArtisticChoreography et .chore rattaché', () => {
  let db: DatabaseManager;
  let ctx: CommandContext;
  let competitionId: string;
  let perf: string;
  let a: string, b: string;

  const call = (op: string, input: Record<string, unknown> = {}) =>
    invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;
  const declare = (declared: object = FULL, over: object = {}) =>
    call('declareArtisticChoreography', { performanceId: perf, declared, ...over });
  const attach = (content: string, over: object = {}) =>
    call('importArtisticChoreography', { performanceId: perf, content, ...over });
  const status = (s: string) =>
    call('changeArtisticPerformanceStatus', { performanceId: perf, status: s });
  const performance = async () => (await call('getArtisticState')).performances[0];
  const facts = (type: string = E.choreographyDeclared) =>
    db.eventLog.getSince(competitionId).filter(e => e.type === type);
  const locked = { code: 'artistic_elements_locked' };
  const start = async (profileId: string, category?: string) => {
    competitionId = db.createCompetition({
      title: 'Chorégraphie',
      date: new Date('2027-01-01'),
      location: 'Gymnase',
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await call('setArtisticProfile', { profileId });
    await call('composeArtisticJury', { judgeIds: ['J1'] });
    const { fencers } = await call('registerFencers', {
      fencers: [
        { lastName: 'Martin', firstName: 'Lou', license: 'L1' },
        { lastName: 'Petit', firstName: 'Lou', license: 'L2' },
      ],
    });
    [a, b] = fencers.map((f: any) => f.id);
    perf = (
      await call('registerArtisticPerformance', {
        title: 'Les Sabres',
        fencerIds: [a],
        ...(category ? { category } : {}),
      })
    ).performanceId;
  };

  beforeEach(async () => {
    db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    ctx = { db };
    await start('laser-asl-ffe-2026-2027', 'duel');
  });
  afterEach(() => db.close());

  it('droit de composer l’épreuve ; refus au catalogue, message élargi', () => {
    expect(artisticOperations.declareArtisticChoreography.permissions).toEqual([
      GROUPE_COMPETITION,
    ]);
    expect(ERRORS.artistic_elements_locked.description).toMatch(/commencée, sortie ou bulletin/);
    expect(ERRORS.fencer_in_performance.category).toBe('conflict');
  });

  it('un fait de même charge que la commande, sans texte libre ; essai : rien n’est écrit', async () => {
    expect(await declare(FULL, { dryRun: true })).toMatchObject({ dryRun: true });
    expect(facts()).toHaveLength(0);
    await declare({ ...FULL, note: 'Jean Dupont' }, { fencerIds: [b, b], note: 'texte' });
    expect(facts().map(e => e.payload)).toEqual([
      { performanceId: perf, declared: FULL, fencerIds: [b] },
    ]);
    expect(JournalEventBodySchema.safeParse(facts()[0]).success).toBe(true);
    expect(await performance()).toMatchObject({ declared: FULL, fencerIds: [b] });
  });

  it('remplace en entier les valeurs déclarées', async () => {
    await declare();
    await declare(EMPTY);
    expect((await performance()).declared).toEqual(EMPTY);
  });

  it('participants : absents, inchangés ; tireur étranger à l’épreuve, refusé', async () => {
    await declare();
    expect(facts()[0].payload).not.toHaveProperty('fencerIds');
    expect((await performance()).fencerIds).toEqual([a]);
    await expect(declare(FULL, { fencerIds: [a, 'Jean Dupont'] })).rejects.toMatchObject({
      code: 'fencer_not_found',
    });
    await declare(FULL, { fencerIds: [] });
    expect((await performance()).fencerIds).toEqual([]);
  });

  it('valeurs hors listes fermées ou hors bornes : refusées par le contrat', async () => {
    const many = (n: number) => Array.from({ length: n }, () => ({ form: null, connected: false }));
    for (const over of [
      { phraseList: [{ difficulty: 'compound', program: null }] },
      { cells: [{ form: 'F7', connected: false }] },
      { cells: many(201) },
      { phraseList: Array.from({ length: 201 }, () => ({ difficulty: null, program: null })) },
      { durationMs: -1 },
      { phrases: 1.5 },
    ])
      await expect(declare({ ...FULL, ...over })).rejects.toMatchObject({ code: 'invalid_input' });
    expect(facts()).toHaveLength(0);
  });

  it('permise prévue, appelée et prête ; refusée dès `running`, à la main comme par fichier', async () => {
    for (const s of ['called', 'ready']) {
      await status(s);
      await declare();
      await attach(chore('L1'));
    }
    for (const s of [
      'running',
      'interrupted',
      'running',
      'finished',
      'deliberating',
      'validated',
    ]) {
      await status(s);
      await expect(declare()).rejects.toMatchObject(locked);
      await expect(attach(chore('L1'))).rejects.toMatchObject(locked);
    }
    expect(facts()).toHaveLength(4);
  });

  it('refusée au premier bulletin et sur une prestation sortie, essai compris', async () => {
    await call('submitArtisticBallot', {
      performanceId: perf,
      program: 'single',
      judgeId: 'J1',
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: null }],
    });
    await expect(declare(FULL, { dryRun: true })).rejects.toMatchObject(locked);
    await expect(attach(chore('L1'), { dryRun: true })).rejects.toMatchObject(locked);
    await start('laser-asl-ffe-2026-2027');
    await status('withdrawn');
    await expect(declare()).rejects.toMatchObject(locked);
  });

  it('.chore rattaché : même événement, tireurs par licence ; titre, catégorie et numéro gardés', async () => {
    await declare();
    const out = await attach(chore('l 2', 'L9', 'L8'));
    expect(out).toMatchObject({
      dryRun: false,
      performanceId: perf,
      title: 'Les Sabres',
      category: 'duel',
      matchedFighters: 1,
      unmatchedFighters: 2,
      warnings: ['fighters_unmatched'],
    });
    const declared = { durationMs: 90_000, oppositionMs: null, phrases: 0, fighters: 3 };
    expect(facts()[1].payload).toEqual({ performanceId: perf, declared, fencerIds: [b] });
    expect(facts(E.performanceRegistered)).toHaveLength(1);
    expect(await performance()).toMatchObject({
      title: 'Les Sabres',
      category: 'duel',
      order: 1,
      fencerIds: [b],
      declared,
    });
    expect(JSON.stringify(db.eventLog.getSince(competitionId))).not.toMatch(
      /SECRET|L9|Titre du fichier/
    );
  });

  it('.chore rattaché sans tireur retrouvé : participants inchangés', async () => {
    const { warnings } = await attach(chore());
    expect(facts()[0].payload).not.toHaveProperty('fencerIds');
    // Catégorie gardée, sans avertissement, même sans combattant (docs/adr/0089 § 2)
    expect(JSON.stringify(warnings)).not.toContain('category_unknown');
    expect(await performance()).toMatchObject({ category: 'duel', fencerIds: [a] });
  });

  it('.chore rattaché : essai, fichier illisible, titre ou prestation inconnue refusés', async () => {
    expect(await attach(chore('L2'), { dryRun: true })).toMatchObject({
      dryRun: true,
      performanceId: null,
      title: 'Les Sabres',
    });
    const refused = (p: Promise<unknown>, code: string) =>
      expect(p).rejects.toMatchObject({ code });
    await refused(attach(Buffer.from('<Autre/>').toString('base64')), 'invalid_file');
    await refused(attach('/tmp/a.chore'), 'invalid_input');
    await refused(attach(chore('L2'), { title: 'Autre' }), 'invalid_input');
    await refused(attach(chore('L2'), { performanceId: 'x' }), 'artistic_performance_not_found');
    await refused(declare(FULL, { performanceId: 'x' }), 'artistic_performance_not_found');
    expect(facts()).toHaveLength(0);
  });

  it('sans performanceId : inscription, comme avant', async () => {
    await call('importArtisticChoreography', { content: chore('L1', 'L2') });
    expect(facts()).toHaveLength(0);
    expect((await call('getArtisticState')).performances[1]).toMatchObject({
      title: 'Titre du fichier',
      category: 'duel',
      fencerIds: [a, b],
    });
  });

  it('Kata : une connexion saisie à la main ouvre sa note', async () => {
    await start('kata-laser-2026-2027-r2');
    const forms = ['F2', 'F1', 'F3', 'F4', 'F5', 'F6'];
    await declare({
      ...EMPTY,
      cells: forms.map(form => ({ form, connected: form === 'F2' })),
    });
    await call('submitArtisticBallot', {
      performanceId: perf,
      program: 'run2',
      judgeId: 'J1',
      phrases: [],
      cells: ['c1', 'c2'].map(cellId => ({ cellId, marks: {}, connection: 2 })),
    });
    const { cells } = await call('getArtisticBallot', {
      performanceId: perf,
      program: 'run2',
      judgeId: 'J1',
    });
    expect(cells.filter((c: any) => 'connection' in c).map((c: any) => c.cellId)).toEqual(['c2']);
  });

  it('valeurs déclarées à la main : ni note, ni pénalité', async () => {
    const { performanceId: other } = await call('registerArtisticPerformance', {
      title: 'Sans déclaration',
      fencerIds: [a],
      category: 'duel',
    });
    await declare({ ...FULL, durationMs: 1000 });
    const criteria = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
    const phrases = ['p1', 'p2'].map(phraseId => ({ phraseId, difficulty: 'simple', mark: 8 }));
    for (const performanceId of [perf, other]) {
      const ballot = { performanceId, program: 'single', judgeId: 'J1' };
      await call('submitArtisticBallot', { ...ballot, phrases, criteria });
      await call('closeArtisticBallot', ballot);
    }
    const [declared, plain] = (await call('getArtisticState')).performances;
    expect(declared.score).toBeTruthy();
    expect([declared.score, declared.penalties]).toEqual([plain.score, plain.penalties]);
  });

  it('désinscription refusée pour un tireur d’une prestation non sortie, permise ensuite', async () => {
    const refused = { code: 'fencer_in_performance' };
    await expect(call('unregisterFencers', { fencerIds: [b, a] })).rejects.toMatchObject(refused);
    await expect(call('unregisterFencers', { all: true })).rejects.toMatchObject(refused);
    await expect(call('unregisterFencers', { fencerIds: [a], dryRun: true })).rejects.toMatchObject(
      refused
    );
    expect(await call('listFencers')).toHaveLength(2);
    await call('unregisterFencers', { fencerIds: [b] });
    await status('withdrawn');
    expect((await call('unregisterFencers', { fencerIds: [a] })).removed).toEqual([a]);
  });
});
