/**
 * Escrime artistique : comptes du réseau liés aux juges (docs/adr/0097, EA-12a #2315).
 * Matrice : poste local, compte lié, compte non lié, compte de la Direction technique, président.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { createStationAccounts } from '../../stationAccounts';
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
const phrases = (mark: number | null) => [{ phraseId: 'p1', difficulty: 'advanced', mark }];

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-artistic-accounts-'));
  local = {
    db,
    station: { accounts: createStationAccounts(() => dir) } as unknown as StationPort,
  };
  competitionId = db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2026-12-17'),
    location: 'Gymnase',
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
  for (const [login, role] of [
    ['juge1', 'assistant'],
    ['juge2', 'assistant'],
    ['juge3', 'assistant'],
    ['sans-lien', 'assistant'],
    ['dt', 'competitionDirector'],
  ] as const) {
    acc[login] = (
      await call(local, 'createStationAccount', { login, password: PASSWORD, role })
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

const ballot = (judgeId: string, mark: number) => ({
  competitionId,
  performanceId: perf,
  program: 'single',
  judgeId,
  phrases: phrases(mark),
  criteria: CRIT,
});

d('comptes du réseau liés aux juges (docs/adr/0097)', () => {
  it('lie les juges aux comptes, refuse doublon et juge étranger', async () => {
    const state = await call(local, 'getArtisticState', { competitionId });
    expect(state.jury.accounts).toEqual([
      { judgeId: 'j1', accountId: acc.juge1 },
      { judgeId: 'j2', accountId: acc.juge2 },
    ]);
    await expect(
      call(local, 'composeArtisticJury', {
        competitionId,
        judgeIds: ['j1', 'j2'],
        accounts: [
          { judgeId: 'j1', accountId: acc.juge1 },
          { judgeId: 'j2', accountId: acc.juge1 },
        ],
      })
    ).rejects.toMatchObject({ code: 'artistic_jury_link_invalid' });
    await expect(
      call(local, 'composeArtisticJury', {
        competitionId,
        judgeIds: ['j1'],
        accounts: [{ judgeId: 'j9', accountId: acc.juge1 }],
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_not_in_jury' });
  });

  it('un compte écrit et clôt son bulletin, jamais celui d’un autre juge', async () => {
    await call(as('juge1'), 'submitArtisticBallot', ballot('j1', 8));
    await call(as('juge1'), 'closeArtisticBallot', {
      competitionId,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
    });
    await expect(call(as('juge1'), 'submitArtisticBallot', ballot('j2', 10))).rejects.toMatchObject(
      { code: 'artistic_judge_forbidden' }
    );
    await expect(
      call(as('juge1'), 'closeArtisticBallot', {
        competitionId,
        performanceId: perf,
        program: 'single',
        judgeId: 'j2',
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    await expect(
      call(as('juge1'), 'getArtisticBallot', {
        competitionId,
        performanceId: perf,
        program: 'single',
        judgeId: 'j2',
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
  });

  it('juge sans lien et compte non lié : seul le poste local saisit pour lui', async () => {
    await expect(
      call(as('sans-lien'), 'submitArtisticBallot', ballot('j3', 8))
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    await expect(call(as('juge1'), 'submitArtisticBallot', ballot('j3', 8))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    await expect(call(local, 'submitArtisticBallot', ballot('j3', 8))).resolves.toMatchObject({
      ballotVersion: 1,
    });
  });

  it('signalement de carton : au nom de son juge seulement', async () => {
    await expect(
      call(as('juge2'), 'reportArtisticPenalty', {
        competitionId,
        performanceId: perf,
        program: 'single',
        color: 'yellow',
        reason: 'other',
        authorId: 'j1',
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    const ok = await call(as('juge2'), 'reportArtisticPenalty', {
      competitionId,
      performanceId: perf,
      program: 'single',
      color: 'yellow',
      reason: 'other',
      authorId: 'j2',
    });
    await expect(
      call(as('juge1'), 'correctArtisticPenaltyReport', {
        competitionId,
        performanceId: perf,
        reportId: ok.reportId,
        authorId: 'j2',
        color: 'red',
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
  });

  describe('confidentialité des notes individuelles', () => {
    beforeEach(async () => {
      for (const [j, m] of [
        ['j1', 8],
        ['j2', 6],
        ['j3', 10],
      ] as const) {
        await call(local, 'submitArtisticBallot', ballot(j, m));
      }
    });

    const judgesOf = (state: any) => state.performances[0].score.judges.map((j: any) => j.judgeId);

    it('état : poste et Direction voient tout, un juge lié sa note, un compte non lié aucune', async () => {
      expect(judgesOf(await call(local, 'getArtisticState', { competitionId }))).toEqual([
        'j1',
        'j2',
        'j3',
      ]);
      expect(judgesOf(await call(as('dt'), 'getArtisticState', { competitionId }))).toEqual([
        'j1',
        'j2',
        'j3',
      ]);
      expect(judgesOf(await call(as('juge2'), 'getArtisticState', { competitionId }))).toEqual([
        'j2',
      ]);
      expect(judgesOf(await call(as('sans-lien'), 'getArtisticState', { competitionId }))).toEqual(
        []
      );
    });

    it('état : les moyennes (agrégats) restent visibles', async () => {
      const own = await call(as('juge2'), 'getArtisticState', { competitionId });
      const all = await call(local, 'getArtisticState', { competitionId });
      expect(own.performances[0].score.final).toBe(all.performances[0].score.final);
    });

    it('rapport et fichier de résultats non publiés refusés au juge, permis au DT', async () => {
      for (const status of [
        'called',
        'ready',
        'running',
        'finished',
        'deliberating',
        'validated',
      ]) {
        await call(local, 'changeArtisticPerformanceStatus', {
          competitionId,
          performanceId: perf,
          status,
        });
      }
      const report = await call(as('juge2'), 'getArtisticReport', { competitionId });
      const judges = report.rows.flatMap((r: any) =>
        r.programs.flatMap((g: any) => g.judges.map((j: any) => j.judgeId))
      );
      expect(new Set(judges)).toEqual(new Set(['j2']));
      await expect(
        call(as('juge2'), 'getArtisticResultsFile', { competitionId, format: 'csv_detail' })
      ).rejects.toMatchObject({ code: 'permission_denied' });
      await expect(
        call(as('dt'), 'getArtisticResultsFile', { competitionId, format: 'csv_detail' })
      ).resolves.toHaveProperty('content');
    });

    it('délibération : le viewerJudgeId d’un compte est ignoré, seul le président clos voit ses pairs', async () => {
      const deliberation = (ctx: CommandContext, viewerJudgeId?: string) =>
        call(ctx, 'getArtisticDeliberation', {
          competitionId,
          performanceId: perf,
          ...(viewerJudgeId ? { viewerJudgeId } : {}),
        });
      const peers = (d: any, self: string) =>
        d.judges.filter((j: any) => j.judgeId !== self && j.scores !== null).length;

      // j2 se déclare président : ignoré, son bulletin n'est pas clos
      const forged = await deliberation(as('juge2'), 'j1');
      expect(forged.viewerRestricted).toBe(true);
      expect(peers(forged, 'j2')).toBe(0);
      // compte sans lien : aucune note de ses pairs, même en se déclarant juge
      const unlinked = await deliberation(as('sans-lien'), 'j3');
      expect(unlinked.viewerRestricted).toBe(true);
      expect(peers(unlinked, '')).toBe(0);
      // la Direction voit tout
      expect(peers(await deliberation(as('dt')), '')).toBe(3);

      // j2 clôt son bulletin : sa note finale se débloque, pas les notes de ses pairs
      await call(as('juge2'), 'closeArtisticBallot', {
        competitionId,
        performanceId: perf,
        program: 'single',
        judgeId: 'j2',
      });
      const second = await deliberation(as('juge2'));
      expect(second.viewerRestricted).toBe(false);
      expect(peers(second, 'j2')).toBe(0);

      // le président clôt le sien : il voit ses pairs
      await call(as('juge1'), 'closeArtisticBallot', {
        competitionId,
        performanceId: perf,
        program: 'single',
        judgeId: 'j1',
      });
      expect(peers(await deliberation(as('juge1')), 'j1')).toBe(2);
    });

    it('le poste local garde la règle de l’ADR-0090 (juge clos voit ses pairs)', async () => {
      await call(local, 'closeArtisticBallot', {
        competitionId,
        performanceId: perf,
        program: 'single',
        judgeId: 'j2',
      });
      const d = await call(local, 'getArtisticDeliberation', {
        competitionId,
        performanceId: perf,
        viewerJudgeId: 'j2',
      });
      expect(d.judges.filter((j: any) => j.scores !== null)).toHaveLength(3);
    });
  });

  it('un jury sans lien (composé avant l’ADR-0097) se rejoue et reste saisissable du poste', async () => {
    await call(local, 'composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2'] });
    const state = await call(local, 'getArtisticState', { competitionId });
    expect(state.jury.accounts).toEqual([]);
    await expect(call(local, 'submitArtisticBallot', ballot('j1', 8))).resolves.toBeTruthy();
  });
});
