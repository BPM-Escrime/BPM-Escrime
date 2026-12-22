/**
 * Escrime artistique : plusieurs tablettes, retransmission, révocation, reprise (docs/adr/0097 § 6,
 * EA-12b #2315). Les mécanismes du moteur (`commandId`, `expectedRevision`, journal) sont ceux de
 * tous les épreuves (ADR-0006, ADR-0007) : ce fichier prouve leur effet sur la saisie artistique.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { createStationAccounts } from '../../stationAccounts';
import { projectArtistic, standingsOf } from '../../../shared/domain/artistic';
import { invoke } from '../api/engine';
import type { CommandContext, StationPort } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const PASSWORD = 'mot-de-passe-1';

let db: DatabaseManager;
let dir: string;
let local: CommandContext;
let competitionId: string;
let perf: string;
const acc: Record<string, string> = {};

const as = (login: string): CommandContext => ({
  ...local,
  actor: { source: 'station', author: `${acc[login]}@session-1` },
});
const call = (ctx: CommandContext, op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

const CRIT = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const ballot = (judgeId: string, mark: number, extra: Record<string, unknown> = {}) => ({
  competitionId,
  performanceId: perf,
  program: 'single',
  judgeId,
  phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark }],
  criteria: CRIT,
  ...extra,
});
const revision = async () =>
  (await call(local, 'getCompetitionEvents', { competitionId })).revision as number;
const artisticEvents = async () =>
  (await call(local, 'getCompetitionEvents', { competitionId })).events.filter((e: any) =>
    String(e.type).startsWith('Artistic')
  ) as any[];

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-artistic-multi-'));
  db = new DatabaseManager(path.join(dir, 'bpm.db'));
  await db.open(path.join(dir, 'bpm.db'));
  local = {
    db,
    station: { accounts: createStationAccounts(() => dir) } as unknown as StationPort,
  };
  competitionId = db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2026-12-18'),
    location: 'Gymnase',
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
  for (const login of ['juge1', 'juge2', 'juge3']) {
    acc[login] = (
      await call(local, 'createStationAccount', { login, password: PASSWORD, role: 'assistant' })
    ).id;
  }
  await call(local, 'setArtisticProfile', {
    competitionId,
    profileId: 'laser-asl-ffe-2026-2027',
  });
  await call(local, 'composeArtisticJury', {
    competitionId,
    judgeIds: ['j1', 'j2', 'j3'],
    presidentId: 'j1',
    accounts: [
      { judgeId: 'j1', accountId: acc.juge1 },
      { judgeId: 'j2', accountId: acc.juge2 },
      { judgeId: 'j3', accountId: acc.juge3 },
    ],
  });
  perf = (
    await call(local, 'registerArtisticPerformance', {
      competitionId,
      title: 'A',
      order: 1,
      fencerIds: [],
    })
  ).performanceId;
});

afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

d('escrime artistique : plusieurs tablettes et reprise (docs/adr/0097 § 6)', () => {
  it('retransmission d’un bulletin (même commandId) : sans effet, une seule note au journal', async () => {
    const first = ballot('j1', 7, { commandId: 'cmd-b1' });
    await call(as('juge1'), 'submitArtisticBallot', first);
    const after = await revision();
    // Retransmission (Wi-Fi instable, double clic) : refus qui porte la révision existante (ADR-0007)
    await expect(call(as('juge1'), 'submitArtisticBallot', first)).rejects.toMatchObject({
      code: 'command_already_applied',
      data: { revision: after, commandId: 'cmd-b1' },
    });
    expect(await revision()).toBe(after);
    expect((await artisticEvents()).filter(e => e.type === 'ArtisticBallotSubmitted')).toHaveLength(
      1
    );
    const state = await call(local, 'getArtisticState', { competitionId });
    expect(state.performances[0].ballots.filter((b: any) => b.judgeId === 'j1')).toHaveLength(1);
  });

  it('retransmission d’un signalement de carton : jamais de double carton', async () => {
    const report = {
      competitionId,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'other',
      authorId: 'j2',
      commandId: 'cmd-c1',
    };
    await call(as('juge2'), 'reportArtisticPenalty', report);
    await expect(call(as('juge2'), 'reportArtisticPenalty', report)).rejects.toMatchObject({
      code: 'command_already_applied',
    });
    expect((await artisticEvents()).filter(e => e.type === 'ArtisticPenaltyReported')).toHaveLength(
      1
    );
  });

  it('deux tablettes, même révision attendue : la seconde reçoit un conflit sans notes des pairs, puis renvoie', async () => {
    const base = await revision();
    await call(as('juge1'), 'submitArtisticBallot', ballot('j1', 7, { expectedRevision: base }));
    let conflict: any;
    try {
      await call(as('juge2'), 'submitArtisticBallot', ballot('j2', 9, { expectedRevision: base }));
    } catch (e) {
      conflict = e;
    }
    expect(conflict).toMatchObject({ code: 'revision_conflict' });
    // Le conflit nomme la révision à relire ; aucune note de j1 n'est transmise à j2
    expect(conflict.data.revision).toBe(base + 1);
    const missing = JSON.stringify(conflict.data.missing);
    expect(missing).not.toMatch(/"mark":\s*7/);
    const peers = conflict.data.missing.filter((e: any) => e.type === 'ArtisticBallotSubmitted');
    expect(peers).toHaveLength(1);
    expect(peers[0].payload).toMatchObject({ judgeId: 'j1', phrases: [], criteria: {} });
    // Rien n'a été écrit par le refus ; après relecture, le renvoi passe
    expect(await revision()).toBe(base + 1);
    await call(
      as('juge2'),
      'submitArtisticBallot',
      ballot('j2', 9, { expectedRevision: base + 1 })
    );
    const state = await call(local, 'getArtisticState', { competitionId });
    expect(state.performances[0].ballots.map((b: any) => b.judgeId).sort()).toEqual(['j1', 'j2']);
  });

  it('deux juges sans révision attendue : les deux bulletins sont conservés, indépendants', async () => {
    await Promise.all([
      call(as('juge1'), 'submitArtisticBallot', ballot('j1', 6)),
      call(as('juge2'), 'submitArtisticBallot', ballot('j2', 8)),
    ]);
    const state = await call(local, 'getArtisticState', { competitionId });
    const marks = Object.fromEntries(
      state.performances[0].ballots.map((b: any) => [b.judgeId, b.ballotVersion])
    );
    expect(marks).toEqual({ j1: 1, j2: 1 });
  });

  it('même juge, deux tablettes : la seconde écriture est une version suivante, visible au journal', async () => {
    await call(as('juge1'), 'submitArtisticBallot', ballot('j1', 6));
    await call(as('juge1'), 'submitArtisticBallot', ballot('j1', 8));
    const events = (await artisticEvents()).filter(e => e.type === 'ArtisticBallotSubmitted');
    expect(events).toHaveLength(2);
    const state = await call(local, 'getArtisticState', { competitionId });
    expect(state.performances[0].ballots[0].ballotVersion).toBe(2);
  });

  it('accès révoqué : un compte supprimé ne saisit plus, même lié à un juge', async () => {
    await call(as('juge3'), 'submitArtisticBallot', ballot('j3', 7));
    const ctx = as('juge3');
    const { reportId } = await call(ctx, 'reportArtisticPenalty', {
      competitionId,
      performanceId: perf,
      program: 'single',
      color: 'yellow',
      reason: 'other',
      authorId: 'j3',
    });
    await call(local, 'deleteStationAccount', { accountId: acc.juge3 });
    const before = await revision();
    await expect(call(ctx, 'submitArtisticBallot', ballot('j3', 9))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    await expect(call(ctx, 'closeArtisticBallot', ballot('j3', 9))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    await expect(
      call(ctx, 'reportArtisticPenalty', {
        competitionId,
        performanceId: perf,
        program: 'single',
        color: 'yellow',
        reason: 'other',
        authorId: 'j3',
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    await expect(
      call(ctx, 'correctArtisticPenaltyReport', {
        competitionId,
        performanceId: perf,
        reportId,
        authorId: 'j3',
        withdrawn: true,
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    expect(await revision()).toBe(before);
    // Lecture refusée de même : ni bulletin, ni état, ni rapport
    for (const [op, input] of [
      [
        'getArtisticBallot',
        { competitionId, performanceId: perf, program: 'single', judgeId: 'j3' },
      ],
      ['getArtisticState', { competitionId }],
      ['getArtisticReport', { competitionId }],
      ['getCompetitionEvents', { competitionId }],
    ] as const)
      await expect(call(ctx, op, input as never)).rejects.toMatchObject({
        code: 'artistic_judge_forbidden',
      });
  });

  it('reprise : le journal exporté seul reconstitue notes et classement, sans la base', async () => {
    for (const [login, judge, mark] of [
      ['juge1', 'j1', 6],
      ['juge2', 'j2', 8],
      ['juge3', 'j3', 7],
    ] as const) {
      await call(as(login), 'submitArtisticBallot', ballot(judge, mark));
      await call(as(login), 'closeArtisticBallot', ballot(judge, mark));
    }
    const state = await call(local, 'getArtisticState', { competitionId });
    const exported = await call(local, 'getCompetitionEvents', { competitionId, since: 0 });
    // État du processus perdu : seul le journal exporté (JSON) subsiste
    const replayed = projectArtistic(
      JSON.parse(JSON.stringify(exported.events))
        .filter((e: any) => String(e.type).startsWith('Artistic'))
        .map((e: any) => ({ type: e.type, payload: e.payload, revision: e.revision }))
    );
    const standings = standingsOf(replayed);
    expect(standings.ranking.map(r => [r.id, r.rank, r.final])).toEqual(
      state.ranking.map((r: any) => [r.id, r.rank, r.final])
    );
    expect(standings.ranking[0].final).not.toBeNull();
    expect(
      standings.performances.map(p => [p.performanceId, p.score.final, p.score.status])
    ).toEqual(state.performances.map((p: any) => [p.performanceId, p.score.final, p.score.status]));
  });
});
