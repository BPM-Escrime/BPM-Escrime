/**
 * Chorégraphie r2 notée de bout en bout sur une base réelle (docs/adr/0125 § 6, 0088, 0090, 0092) :
 * création, jury, bulletins à trois notes, chronométrage, pénalité à formule, carton, délibération,
 * rapport, fichier, vue publique, rejeu sur un autre poste.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import type { OperationName } from '../../../shared/api/contract';
import {
  ARTISTIC_EVENT as E,
  CHOREO_LASER_2026_2027_R2 as CHOREO,
  projectArtistic,
  publicViewOf,
} from '../../../shared/domain/artistic';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const N2 = ['story', 'scenography', 'space', 'harmony', 'interpretation'];

/* eslint-disable @typescript-eslint/no-explicit-any */
d('Chorégraphie r2 de bout en bout', () => {
  const opened: DatabaseManager[] = [];
  let ctx: CommandContext;
  let id: string;
  const station = async (): Promise<CommandContext> => {
    const db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    opened.push(db);
    return { db };
  };
  const op = (name: OperationName, input: Record<string, unknown> = {}, on = ctx) =>
    invoke(on, name, { competitionId: id, ...input } as never) as Promise<any>;
  const competition = (on: CommandContext) =>
    on.db.createCompetition({
      title: 'Open chorégraphie',
      date: new Date('2026-12-31'),
      location: 'Gymnase',
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
  const journal = () => ctx.db.eventLog.getSince(id) as any[];
  const register = async (category = 'duel') =>
    (await op('registerArtisticPerformance', { title: 'Duel', fencerIds: [], category }))
      .performanceId as string;
  const submit = (performanceId: string, judgeId: string, marks: object, extra: object = {}) =>
    op('submitArtisticBallot', {
      performanceId,
      program: 'single',
      judgeId,
      // Le total envoyé est faux exprès : le moteur le recalcule
      phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark: 1, marks, ...extra }],
      criteria: Object.fromEntries(N2.map(c => [c, 8])),
    });
  const stateScore = async (on = ctx) => (await op('getArtisticState', {}, on)).performances[0];

  beforeEach(async () => {
    ctx = await station();
    id = competition(ctx);
    await op('setArtisticProfile', { profileId: CHOREO.id });
    await op('composeArtisticJury', { judgeIds: ['J1', 'J2'], presidentId: 'J1' });
  });
  afterEach(() => opened.splice(0).forEach(db => db.close()));

  it('proposée à la création, barème de saisie rendu par le contrat', async () => {
    const listed = (await invoke(ctx, 'listArtisticProfiles', {} as never)) as any[];
    expect(listed.find(p => p.id === CHOREO.id)).toMatchObject({
      discipline: 'laser_choreography',
      scoreFormulaId: 'weighted_sum',
    });
    const { profile } = await op('getArtisticState');
    expect(profile.definition.phraseCriteria).toHaveLength(3);
    expect(profile.definition.componentMax).toEqual({ n1: 20, n2: 10 });
    expect(profile.definition).not.toHaveProperty('phraseMarks');
  });

  it('bulletins, durée, carton, délibération, feuilles, public, autre poste', async () => {
    const performanceId = await register();
    const at = { performanceId };
    await submit(performanceId, 'J1', { actions: 3, moves: 3, gesture: 4 });
    await submit(performanceId, 'J2', { actions: 2, moves: 3, gesture: 3 });
    const stored = journal().filter(e => e.type === E.ballotSubmitted);
    expect(stored.map(e => [e.schemaVersion, e.payload.phrases[0].mark])).toEqual([
      [1, 10],
      [1, 8],
    ]);
    const mine = await op('getArtisticBallot', { ...at, program: 'single', judgeId: 'J2' });
    expect(mine.phrases[0].marks).toEqual({ actions: 2, moves: 3, gesture: 3 });
    for (const judgeId of ['J1', 'J2'])
      await op('closeArtisticBallot', { ...at, program: 'single', judgeId });

    // Durée : 15 s de trop, deux tranches entamées
    await op('setArtisticTime', {
      ...at,
      timekeeperId: 'T1',
      durationMs: 255_000,
      oppositionMs: 200_000,
    });
    const timing = await op('getArtisticTiming', at);
    expect(timing.limits.maxMs).toBe(240_000);
    expect(timing.timekeepers[0].proposals).toEqual([
      { decisionId: 'time:over_duration', points: 2, violation: 'duration_long', measure: 15_000 },
    ]);
    // Une proposition n'est pas une pénalité
    expect((await stateScore()).score.penalty).toBe(0);
    await op('decideArtisticPenalty', {
      ...at,
      decisionId: 'time:over_duration',
      timekeeperId: 'T1',
      points: 50,
    });
    expect(journal().slice(-1)[0]).toMatchObject({
      schemaVersion: 1,
      payload: { points: 2, reason: 'over_duration', measure: 15_000, eliminated: false },
    });

    // Carton : majorité stricte des deux juges
    const card = CHOREO.cards.find(c => c.color === 'yellow')!;
    const say = (authorId: string) =>
      op('reportArtisticPenalty', {
        ...at,
        program: 'single',
        reason: card.id,
        color: 'yellow',
        authorId,
      });
    const { incidentId } = await say('J1');
    const decide = () =>
      op('decideArtisticIncident', { ...at, incidentId, accepted: true, authorityId: 'J1' });
    await expect(decide()).rejects.toMatchObject({ code: 'artistic_incident_threshold_not_met' });
    await say('J2');
    await decide();

    // (20 + 8 + 16 + 8) / 2 − 2 − 0,5
    const { counters, formula, threshold } = await op('getArtisticDeliberation', at);
    expect([formula, threshold]).toEqual(['weighted_sum', 2]);
    expect(counters.final).toBeCloseTo(23.5, 9);
    expect(counters.provisional).toBe(true);

    for (const status of [
      'called',
      'ready',
      'running',
      'finished',
      'deliberating',
      'validated',
      'published',
    ])
      await op('changeArtisticPerformanceStatus', { ...at, status });
    const report = await op('getArtisticReport', { scope: 'published' });
    expect(report.rules).toMatchObject({ componentMax: { n1: 20, n2: 10 }, reasonLabels: {} });
    expect(report.rows[0]).toMatchObject({ rank: 1, meanN1: 18, meanN2: 8, provisional: true });
    expect(report.rows[0].penalties).toContainEqual({
      id: 'time:over_duration',
      points: 2,
      eliminated: false,
      reason: 'over_duration',
      color: 'red',
    });
    const file = await op('getArtisticResultsFile', { format: 'csv' });
    expect(Buffer.from(file.content, 'base64').toString('utf8')).toMatch(/23[.,]5/);
    const [shown] = publicViewOf(projectArtistic(journal())).results;
    expect([shown.final, shown.rank]).toEqual([null, null]);

    // Le journal seul suffit à un autre poste
    const other = await station();
    const source = (await stateScore()).score;
    const events = journal().filter(e => String(e.type).startsWith('Artistic'));
    id = competition(other);
    other.db.eventLog.append(
      id,
      events.map(e => ({ type: e.type, payload: e.payload })),
      { source: 'engine' }
    );
    expect((await stateScore(other)).score).toEqual(source);
  });

  it('pénalité à formule : écart exigé, second relevé remplaçant, zéro annule', async () => {
    const performanceId = await register();
    await submit(performanceId, 'J1', { actions: 3, moves: 3, gesture: 4 });
    const at = { performanceId };
    const decide = (extra: object) =>
      op('decideArtisticPenalty', { ...at, decisionId: 'time:over_duration', points: 1, ...extra });
    const time = (timekeeperId: string, durationMs: number) =>
      op('setArtisticTime', { ...at, timekeeperId, durationMs, oppositionMs: durationMs });
    await time('T1', 270_000);
    await time('T2', 245_000);
    await time('T3', 200_000);
    const before = journal().length;
    for (const extra of [{}, { timekeeperId: 'T3' }, { timekeeperId: 'T1', decisionId: 'time:x' }])
      await expect(decide(extra)).rejects.toMatchObject({
        code: 'artistic_penalty_reason_invalid',
      });
    expect(journal()).toHaveLength(before);
    const penalty = async () => (await stateScore()).score.penalty;
    await decide({ timekeeperId: 'T1' });
    expect(await penalty()).toBe(3);
    await decide({ timekeeperId: 'T2' });
    expect(await penalty()).toBe(1);
    await decide({ points: 0, eliminated: true });
    expect(await penalty()).toBe(0);
    expect(journal().slice(-1)[0].payload.eliminated).toBe(false);
    expect((await stateScore()).score.status).not.toBe('eliminated');
  });

  it('écart relevé mais non décidé : absent du rapport et du procès-verbal', async () => {
    const performanceId = await register();
    const at = { performanceId };
    for (const judgeId of ['J1', 'J2']) {
      await submit(performanceId, judgeId, { actions: 3, moves: 3, gesture: 4 });
      await op('closeArtisticBallot', { ...at, program: 'single', judgeId });
    }
    await op('setArtisticTime', {
      ...at,
      timekeeperId: 'T1',
      durationMs: 255_000,
      oppositionMs: 200_000,
    });
    expect((await op('getArtisticTiming', at)).timekeepers[0].proposals).toHaveLength(1);
    for (const status of [
      'called',
      'ready',
      'running',
      'finished',
      'deliberating',
      'validated',
      'published',
    ])
      await op('changeArtisticPerformanceStatus', { ...at, status });
    const [row] = (await op('getArtisticReport', { scope: 'published' })).rows;
    expect([row.penalties, row.incidents, row.penaltyTotal]).toEqual([[], [], 0]);
  });

  it('critère hors niveau ou absent : bulletin incomplet, clôture refusée', async () => {
    const performanceId = await register();
    for (const marks of [
      { actions: 3, moves: 3 },
      { actions: 3, moves: 3, gesture: 1 },
    ]) {
      await submit(performanceId, 'J1', marks);
      expect(journal().slice(-1)[0].payload.phrases[0].mark).toBeNull();
      await expect(
        op('closeArtisticBallot', { performanceId, program: 'single', judgeId: 'J1' })
      ).rejects.toMatchObject({ code: 'artistic_ballot_incomplete' });
    }
  });

  it('catégorie absente d’une copie du règlement : inscription refusée', async () => {
    const copy = (await invoke(ctx, 'duplicateRulesProfile', {
      profileId: CHOREO.id,
      name: 'Club',
    } as never)) as any;
    const document = {
      ...copy.document,
      categories: copy.document.categories.filter((c: any) => c.id !== 'ensemble'),
    };
    await invoke(ctx, 'updateRulesProfile', { document, expectedRevision: 1 } as never);
    await op('setArtisticProfile', { profileId: copy.id });
    await expect(register('ensemble')).rejects.toMatchObject({ code: 'artistic_config_refused' });
    await expect(register('battle')).resolves.toBeTruthy();
  });

  it('import `.chore` : catégorie absente du règlement laissée vide, `category_unknown`', async () => {
    const copy = (await invoke(ctx, 'duplicateRulesProfile', {
      profileId: CHOREO.id,
      name: 'Club',
    } as never)) as any;
    const document = {
      ...copy.document,
      categories: copy.document.categories.filter((c: any) => c.id !== 'battle'),
    };
    await invoke(ctx, 'updateRulesProfile', { document, expectedRevision: 1 } as never);
    await op('setArtisticProfile', { profileId: copy.id });
    const fighters = [1, 2, 3]
      .map(n => `<Combattant><ID>${n}</ID><NumeroLicence>L${n}</NumeroLicence></Combattant>`)
      .join('');
    const content = Buffer.from(
      '<ProjetChoregraphique><Titre>Mêlée</Titre><Duree>03m:00s</Duree>' +
        `<ListeCombattants>${fighters}</ListeCombattants></ProjetChoregraphique>`
    ).toString('base64');
    const out = await op('importArtisticChoreography', { content });
    expect(out.category).toBeNull();
    expect(out.warnings).toContain('category_unknown');
    expect((await stateScore()).category).toBeFalsy();
    expect(journal().slice(-1)[0].payload).not.toHaveProperty('category');
  });

  it('copie personnalisée : libellé propre d’une pénalité à formule au rapport', async () => {
    const copy = (await invoke(ctx, 'duplicateRulesProfile', {
      profileId: CHOREO.id,
      name: 'Club',
    } as never)) as any;
    const document = {
      ...copy.document,
      formulaPenalties: copy.document.formulaPenalties.map((p: any) =>
        p.id === 'over_duration' ? { ...p, label: 'Trop long (club)' } : p
      ),
    };
    await invoke(ctx, 'updateRulesProfile', { document, expectedRevision: 1 } as never);
    await op('setArtisticProfile', { profileId: copy.id });
    const report = await op('getArtisticReport', { scope: 'published' });
    expect(report.rules.reasonLabels).toMatchObject({ over_duration: 'Trop long (club)' });
  });

  it('profil publié : `marks` ignoré, décision du chronométrage inchangée', async () => {
    id = competition(ctx);
    await op('setArtisticProfile', { profileId: 'laser-asl-ffe-2026-2027' });
    await op('composeArtisticJury', { judgeIds: ['J1'] });
    const performanceId = await register();
    await submit(performanceId, 'J1', { actions: 3 });
    expect(journal().slice(-1)[0].payload.phrases).toEqual([
      { phraseId: 'p1', difficulty: 'advanced', mark: 1 },
    ]);
    await op('decideArtisticPenalty', {
      performanceId,
      decisionId: 'time:duration_long:T1',
      points: 1.5,
    });
    const { payload } = journal().slice(-1)[0];
    expect(payload).toEqual({
      performanceId,
      decisionId: 'time:duration_long:T1',
      points: 1.5,
      eliminated: false,
    });
  });
});
