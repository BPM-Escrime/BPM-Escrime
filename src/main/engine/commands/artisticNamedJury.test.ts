/**
 * Jury nommé et président qui ne note pas (docs/adr/0127 § 8, 0098 §§ 2 et 5, 0090 § 8) sur une base
 * SQLite réelle : identifiants seuls au journal, refus, seuil, notes des juges clos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { JournalEventBodySchema } from '../../../shared/api/events';
import { ARTISTIC_EVENT as E } from '../../../shared/domain/artistic';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import { juryAuthorOf } from './artisticAccess';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const LASER = 'laser-asl-ffe-2026-2027';
const CLASSICAL = 'classical-ffe-2024-v4.1';
const CRIT = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const FREE = { scenario: 7, staging: 7, costumes: 7, theatrical: 7, physical: 7, space: 7 };

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: DatabaseManager;
let local: CommandContext;
let competitionId: string;
let perf: string;

const newCompetition = () =>
  db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2027-01-01'),
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
const as = (judgeId: string): CommandContext => ({
  ...local,
  actor: { source: 'tablet', author: juryAuthorOf(judgeId) },
});
const callAs = (ctx: CommandContext, op: string, input: Record<string, unknown> = {}) =>
  invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;
const call = (op: string, input: Record<string, unknown> = {}) => callAs(local, op, input);
const compose = (over: Record<string, unknown> = {}) =>
  call('composeArtisticJury', { judgeIds: ['j1', 'j2', 'j3'], presidentId: 'P', ...over });
const facts = () =>
  db.eventLog.getSince(competitionId).filter((e: { type: string }) => e.type === E.juryComposed);
const referees = async (...lastNames: string[]): Promise<string[]> =>
  (
    await call('registerReferees', {
      referees: lastNames.map((lastName, i) => ({
        lastName,
        firstName: 'Lou',
        license: `L77${i}`,
      })),
    })
  ).referees.map((r: any) => r.id);
const start = async (profileId: string) => {
  competitionId = newCompetition();
  await call('setArtisticProfile', { profileId });
  perf = (await call('registerArtisticPerformance', { title: 'A', order: 1, fencerIds: [] }))
    .performanceId;
};

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  local = { db };
  await start(LASER);
});
afterEach(() => db.close());

d('composeArtisticJury : referees', () => {
  it('journalise l’identifiant de l’arbitre, jamais son nom ni sa licence ; l’état le rend au poste', async () => {
    const [r1, r2] = await referees('SECRET', 'CACHÉ');
    await compose({
      referees: [
        { judgeId: 'j1', refereeId: r1 },
        { judgeId: 'j3', refereeId: r2 },
      ],
    });
    expect(facts()[0].payload).toEqual({
      judgeIds: ['j1', 'j2', 'j3'],
      presidentId: 'P',
      refereeIds: { j1: r1, j3: r2 },
    });
    expect(facts()[0].schemaVersion).toBe(1);
    expect(JournalEventBodySchema.safeParse(facts()[0]).success).toBe(true);
    const events = await call('getCompetitionEvents');
    const state = await call('getArtisticState');
    expect(state.jury.referees).toEqual([
      { judgeId: 'j1', refereeId: r1 },
      { judgeId: 'j3', refereeId: r2 },
    ]);
    expect(JSON.stringify([events, state])).not.toMatch(/SECRET|CACHÉ|L77/);
  });

  it('absent ou vide : juges sans nom, charge inchangée ; recomposer sans referees retire les noms', async () => {
    const [r1] = await referees('SECRET');
    await compose({ referees: [{ judgeId: 'j1', refereeId: r1 }] });
    for (const over of [{}, { referees: [] }]) {
      await compose(over);
      expect(facts().slice(-1)[0].payload).toEqual({
        judgeIds: ['j1', 'j2', 'j3'],
        presidentId: 'P',
      });
      expect((await call('getArtisticState')).jury.referees).toEqual([]);
    }
  });

  it('refus, simulation comprise, sans rien écrire : arbitre non inscrit, juge hors jury, doublons', async () => {
    const [r1, r2] = await referees('UN', 'DEUX');
    const here = competitionId;
    competitionId = newCompetition();
    const [elsewhere] = await referees('AILLEURS');
    competitionId = here;
    const link = (judgeId: string, refereeId: string) => ({ judgeId, refereeId });
    for (const [links, code] of [
      [[link('j1', 'inconnu')], 'referee_not_found'],
      [[link('j1', elsewhere)], 'referee_not_found'],
      [[link('j9', r1)], 'artistic_judge_not_in_jury'],
      // Lecture stricte : seul un juge est nommé, pas le président qui ne note pas
      [[link('P', r1)], 'artistic_judge_not_in_jury'],
      [[link('j1', r1), link('j1', r2)], 'artistic_jury_link_invalid'],
      [[link('j1', r1), link('j2', r1)], 'artistic_jury_link_invalid'],
    ] as const) {
      for (const dryRun of [true, false]) {
        await expect(compose({ referees: links, dryRun })).rejects.toMatchObject({ code });
      }
    }
    expect(await compose({ referees: [link('j1', r1)], dryRun: true })).toMatchObject({
      dryRun: true,
    });
    expect(facts()).toEqual([]);
  });

  it('la tablette du juré ne reçoit ni arbitre ni nom', async () => {
    const [r1] = await referees('SECRET');
    await compose({ referees: [{ judgeId: 'j1', refereeId: r1 }] });
    for (const judge of ['j1', 'j2', 'P']) {
      const state = await callAs(as(judge), 'getArtisticState');
      expect(state.jury.referees).toEqual([]);
      expect(JSON.stringify(state)).not.toContain(r1);
      // Journal et événements joints à un conflit : sans refereeIds (ADR-0097 § 3)
      const { events } = await callAs(as(judge), 'getCompetitionEvents');
      const stale = await callAs(as(judge), 'closeArtisticBallot', {
        performanceId: perf,
        program: 'single',
        judgeId: judge,
        expectedRevision: 0,
      }).catch(e => e);
      expect(stale.code).toBe('revision_conflict');
      for (const list of [events, stale.data.missing]) {
        expect(list.some((e: any) => e.type === E.juryComposed)).toBe(true);
        expect(JSON.stringify(list)).not.toMatch(new RegExp(`refereeIds|${r1}`));
      }
    }
    for (const op of ['getArtisticReport', 'getArtisticDeliberation']) {
      const input = op === 'getArtisticReport' ? {} : { performanceId: perf };
      expect(JSON.stringify(await call(op, input))).not.toMatch(new RegExp(`${r1}|SECRET`));
    }
  });
});

d('président qui ne note pas', () => {
  const submit = (judgeId: string, program = 'single', mark = 8) =>
    call('submitArtisticBallot', {
      performanceId: perf,
      program,
      judgeId,
      phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark }],
      criteria: program === 'single' ? CRIT : program === 'free' ? FREE : {},
    });
  const close = (judgeId: string, program = 'single') =>
    call('closeArtisticBallot', { performanceId: perf, program, judgeId });
  const deliberation = (ctx: CommandContext, viewerJudgeId?: string) =>
    callAs(ctx, 'getArtisticDeliberation', {
      performanceId: perf,
      ...(viewerJudgeId ? { viewerJudgeId } : {}),
    });
  const visible = (view: any) =>
    view.judges.filter((j: any) => j.scores !== null).map((j: any) => j.judgeId);

  it('sans bulletin à clore : notes des seuls juges clos, note finale une fois tous clos', async () => {
    await compose();
    for (const j of ['j1', 'j2', 'j3']) await submit(j);
    const none = await deliberation(as('P'));
    expect(visible(none)).toEqual([]);
    expect(none).toMatchObject({ viewerRestricted: true, counters: { final: null } });

    await close('j1');
    await close('j3');
    const some = await deliberation(as('P'));
    expect(visible(some)).toEqual(['j1', 'j3']);
    expect(some.judges[0].scores[0].score.total).not.toBeNull();
    expect(some).toMatchObject({ viewerRestricted: true, counters: { final: null } });

    await close('j2');
    const all = await deliberation(as('P'));
    expect(visible(all)).toEqual(['j1', 'j2', 'j3']);
    expect(all.viewerRestricted).toBe(false);
    expect(all.counters.final).not.toBeNull();

    // Une correction rouvre le bulletin : ses notes se masquent de nouveau
    await submit('j2', 'single', 9);
    expect(visible(await deliberation(as('P')))).toEqual(['j1', 'j3']);
  });

  it('deux programmes : un seul bulletin clos ne suffit pas', async () => {
    await start(CLASSICAL);
    await compose();
    for (const program of ['technique', 'free']) await submit('j1', program);
    await close('j1', 'technique');
    expect(visible(await deliberation(as('P')))).toEqual([]);
    await close('j1', 'free');
    expect(visible(await deliberation(as('P')))).toEqual(['j1']);
  });

  it('viewerJudgeId déclaré ignoré ; l’état ne lui donne aucune note', async () => {
    await compose();
    for (const j of ['j1', 'j2', 'j3']) await submit(j);
    await close('j1');
    expect(visible(await deliberation(as('P'), 'j1'))).toEqual(['j1']);
    const [p] = (await callAs(as('P'), 'getArtisticState')).performances;
    expect(p.score).toMatchObject({ judges: [], final: null, meanTotal: null });
  });

  it('président qui note : règle inchangée, rien avant sa propre clôture même si un pair a clos', async () => {
    await compose({ presidentId: 'j1' });
    for (const j of ['j1', 'j2', 'j3']) await submit(j);
    await close('j2');
    expect(visible(await deliberation(as('j1')))).toEqual(['j1']);
    await close('j1');
    expect(visible(await deliberation(as('j1')))).toEqual(['j1', 'j2', 'j3']);
  });

  it('sans feuille de notes : ni bulletin ni signalement ; les autres jurés restent refusés', async () => {
    await compose();
    const base = { performanceId: perf, program: 'single' };
    await expect(
      callAs(as('P'), 'submitArtisticBallot', {
        ...base,
        judgeId: 'P',
        phrases: [],
        criteria: CRIT,
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_not_in_jury' });
    await expect(
      callAs(as('P'), 'reportArtisticPenalty', {
        ...base,
        color: 'yellow',
        reason: 'other',
        authorId: 'P',
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_not_in_jury' });
    await expect(
      callAs(as('P'), 'getArtisticBallot', { ...base, judgeId: 'j1' })
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    await expect(deliberation(as('j1'))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
  });

  it('hors du seuil : compté sur les juges seuls ; il tranche, autorité à son nom', async () => {
    // Laser, majorité stricte : 2 sur 3 ; avec le président compté, il faudrait 3 sur 4
    await compose();
    const report = (authorId: string) =>
      call('reportArtisticPenalty', {
        performanceId: perf,
        program: 'single',
        phraseId: 'p1',
        color: 'yellow',
        reason: 'involuntary_contact',
        authorId,
      });
    const { incidentId } = await report('j1');
    const decide = () =>
      callAs(as('P'), 'decideArtisticIncident', {
        performanceId: perf,
        incidentId,
        accepted: true,
        authorityId: 'dt',
      });
    await expect(decide()).rejects.toMatchObject({ code: 'artistic_incident_threshold_not_met' });
    await report('j2');
    expect(await deliberation(as('P'))).toMatchObject({ juryCount: 3, threshold: 2 });
    expect(await decide()).toMatchObject({ outcome: 'accepted' });
    const ruled = db.eventLog
      .getSince(competitionId)
      .find((e: any) => e.type === E.incidentDecided);
    expect((ruled as any).payload.authorityId).toBe('jury:P');
  });

  it('sa place : président ; président remplacé, son accès est révoqué', async () => {
    await compose();
    expect(await callAs(as('P'), 'getArtisticSeat')).toEqual({
      kind: 'judge',
      judgeId: 'P',
      president: true,
    });
    for (const presidentId of ['j1', null]) {
      await compose({ presidentId });
      await expect(callAs(as('P'), 'getArtisticSeat')).rejects.toMatchObject({
        code: 'artistic_judge_forbidden',
      });
    }
  });
});
