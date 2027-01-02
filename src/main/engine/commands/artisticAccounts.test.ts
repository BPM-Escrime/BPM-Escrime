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
import { GROUPE_COMPETITION } from '../../../shared/api/contractDef';
import { xlsxToRows } from '../../xlsxToCsv';
import { invoke } from '../api/engine';
import { wsAccountRefusal } from '../api/wsAdapter';
import { juryAuthorOf } from './artisticAccess';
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
        judgeIds: ['j1', 'j2'],
        accounts: [
          { judgeId: 'j1', accountId: acc.juge1 },
          { judgeId: 'j1', accountId: acc.juge2 },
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

  it('chorégraphie déclarée (ADR-0127 § 4) : lue par un juge lié, sans nom ; écriture réservée au poste', async () => {
    await call(local, 'registerFencers', {
      competitionId,
      fencers: [{ lastName: 'SECRET', firstName: 'Lou', license: 'L77' }],
    });
    const fencerIds = [(await call(local, 'listFencers', { competitionId }))[0].id];
    const declared = { durationMs: 1000, oppositionMs: null, phrases: 1, fighters: 1 };
    const input = { competitionId, performanceId: perf, declared, fencerIds };
    await call(local, 'declareArtisticChoreography', input);
    for (const login of ['juge1', 'sans-lien']) {
      const state = await call(as(login), 'getArtisticState', { competitionId });
      expect(state.performances[0]).toMatchObject({ declared, fencerIds });
      const { events } = await call(as(login), 'getCompetitionEvents', { competitionId });
      const fact = events.find((e: any) => e.type === 'ArtisticChoreographyDeclared');
      expect(fact.payload).toEqual({ performanceId: perf, declared, fencerIds });
      expect(JSON.stringify([state, events])).not.toMatch(/SECRET|L77/);
    }
    const account = (login: string) => local.station!.accounts!.get(acc[login])!;
    for (const op of ['declareArtisticChoreography', 'importArtisticChoreography']) {
      expect(wsAccountRefusal(op, input, account('juge1'), 's')?.code).toBe('permission_denied');
      expect(wsAccountRefusal(op, input, account('dt'), 's')?.code).toBe('lease_required');
    }
  });

  it('jury nommé (ADR-0127 § 8) : aucun compte du réseau ne reçoit l’arbitre d’un juge par l’état, ni un nom par le journal', async () => {
    await call(local, 'registerReferees', {
      competitionId,
      referees: [{ lastName: 'SECRET', firstName: 'Lou', license: 'L77' }],
    });
    const refereeId = (await call(local, 'listReferees', { competitionId }))[0].id;
    await call(local, 'composeArtisticJury', {
      competitionId,
      judgeIds: ['j1', 'j2', 'j3'],
      presidentId: 'j1',
      accounts: [{ judgeId: 'j1', accountId: acc.juge1 }],
      referees: [{ judgeId: 'j1', refereeId }],
    });
    const named = await call(local, 'getArtisticState', { competitionId });
    expect(named.jury.referees).toEqual([{ judgeId: 'j1', refereeId }]);
    for (const login of ['juge1', 'sans-lien', 'dt']) {
      const state = await call(as(login), 'getArtisticState', { competitionId });
      expect(state.jury.referees).toEqual([]);
      const { events } = await call(as(login), 'getCompetitionEvents', { competitionId });
      expect(JSON.stringify([state, events])).not.toMatch(/SECRET|L77/);
    }
  });

  it('journal brut : refereeIds retiré pour tout compte, même révoqué ; poste local et reste inchangés (ADR-0097 § 3)', async () => {
    const [{ id: refereeId }] = (
      await call(local, 'registerReferees', {
        competitionId,
        referees: [{ lastName: 'SECRET', firstName: 'Lou', license: 'L77' }],
      })
    ).referees;
    const jury = {
      judgeIds: ['j1', 'j2', 'j3'],
      presidentId: 'j1',
      accountIds: { j1: acc.juge1 },
    };
    await call(local, 'composeArtisticJury', {
      competitionId,
      judgeIds: jury.judgeIds,
      presidentId: 'j1',
      accounts: [{ judgeId: 'j1', accountId: acc.juge1 }],
      referees: [{ judgeId: 'j1', refereeId }],
    });
    const last = (events: any[]) =>
      events.filter(e => e.type === 'ArtisticJuryComposed').slice(-1)[0].payload;
    const all = (await call(local, 'getCompetitionEvents', { competitionId })).events;
    expect(last(all)).toEqual({ ...jury, refereeIds: { j1: refereeId } });
    const stale = (ctx: CommandContext) =>
      call(ctx, 'composeArtisticJury', {
        competitionId,
        judgeIds: ['j1'],
        expectedRevision: 0,
      }).catch(e => e);
    expect(last((await stale(local)).data.missing)).toEqual(last(all));
    for (const login of ['juge1', 'sans-lien', 'dt']) {
      const { events } = await call(as(login), 'getCompetitionEvents', { competitionId });
      expect(last(events)).toEqual(jury);
      expect(events.map((e: any) => e.revision)).toEqual(all.map((e: any) => e.revision));
      const refused = await stale(as(login));
      expect(refused.code).toBe('revision_conflict');
      expect(last(refused.data.missing)).toEqual(jury);
      expect(JSON.stringify(refused.data.missing)).not.toContain(refereeId);
    }
    // Avant tout bulletin, un compte supprimé lit encore le journal (§ 6) : sans les arbitres
    const ghost = { ...local, actor: { source: 'station' as const, author: 'parti@s' } };
    const { events } = await call(ghost, 'getCompetitionEvents', { competitionId });
    expect(last(events)).toEqual(jury);
  });

  it('compte lié : ne lit que ses propres signalements (ADR-0127 § 10)', async () => {
    const report = (login: string, authorId: string, reason: string) =>
      call(as(login), 'reportArtisticPenalty', {
        competitionId,
        performanceId: perf,
        program: 'single',
        color: 'yellow',
        reason,
        authorId,
      });
    await report('juge1', 'j1', 'involuntary_contact');
    await report('juge2', 'j2', 'late_call');
    const read = (login: string, judgeId: string) =>
      call(as(login), 'getArtisticBallot', {
        competitionId,
        performanceId: perf,
        program: 'single',
        judgeId,
      });
    const reasons = (b: any) => b.reports.map((r: any) => r.reason);
    expect(reasons(await read('juge1', 'j1'))).toEqual(['involuntary_contact']);
    expect(reasons(await read('juge2', 'j2'))).toEqual(['late_call']);
    for (const login of ['juge1', 'sans-lien', 'dt']) {
      await expect(read(login, 'j2')).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    }
    const state = await call(as('juge2'), 'getArtisticState', { competitionId });
    expect(JSON.stringify(state)).not.toMatch(/involuntary_contact|rep_/);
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

    it('état : ni note finale ni classement avant validation (le pair se déduirait), puis visibles', async () => {
      const own = await call(as('juge2'), 'getArtisticState', { competitionId });
      expect(own.performances[0].score.final).toBeNull();
      expect(own.performances[0].score.meanTotal).toBeNull();
      expect(own.performances[0].score.meanN1).toBeNull();
      expect(own.performances[0].score.meanN2).toBeNull();
      expect(own.ranking).toEqual([]);
      const dt = await call(as('dt'), 'getArtisticState', { competitionId });
      expect(dt.performances[0].score.final).not.toBeNull();
      expect(dt.ranking).toHaveLength(1);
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
      const after = await call(as('juge2'), 'getArtisticState', { competitionId });
      const all = await call(local, 'getArtisticState', { competitionId });
      expect(after.performances[0].score.final).toBe(all.performances[0].score.final);
      expect(after.ranking).toEqual(all.ranking);
    });

    it('journal brut : le bulletin d’un autre juge perd ses notes, pas le sien', async () => {
      const notes = (events: any[]) =>
        events
          .filter(e => e.type === 'ArtisticBallotSubmitted')
          .map(e => [e.payload.judgeId, e.payload.phrases.length] as const);
      const all = await call(local, 'getCompetitionEvents', { competitionId });
      expect(notes(all.events)).toEqual([
        ['j1', 1],
        ['j2', 1],
        ['j3', 1],
      ]);
      const raw = (events: any[]) =>
        events.find(e => e.type === 'ArtisticBallotSubmitted' && e.payload.judgeId === 'j1');
      expect(Object.keys(raw(all.events).payload.criteria)).not.toHaveLength(0);
      const own = await call(as('juge2'), 'getCompetitionEvents', { competitionId });
      expect(raw(own.events).payload.criteria).toEqual({});
      expect(raw(own.events).payload.ballotVersion).toBe(raw(all.events).payload.ballotVersion);
      expect(own.events.filter((e: any) => e.type !== 'ArtisticBallotSubmitted')).toEqual(
        all.events.filter((e: any) => e.type !== 'ArtisticBallotSubmitted')
      );
      expect(notes(own.events)).toEqual([
        ['j1', 0],
        ['j2', 1],
        ['j3', 0],
      ]);
      const unlinked = await call(as('sans-lien'), 'getCompetitionEvents', { competitionId });
      expect(notes(unlinked.events).every(([, n]) => n === 0)).toBe(true);
      const dt = await call(as('dt'), 'getCompetitionEvents', { competitionId });
      expect(notes(dt.events)).toEqual(notes(all.events));
      // événements joints à un refus de révision : même filtre
      const stale = await call(as('juge2'), 'submitArtisticBallot', {
        ...ballot('j2', 9),
        expectedRevision: 0,
      }).catch(e => e);
      expect(stale.code).toBe('revision_conflict');
      expect(notes(stale.data.missing)).toEqual([
        ['j1', 0],
        ['j2', 1],
        ['j3', 0],
      ]);
    });

    it('extrêmes retirés : un juge ne voit que les siens dans « dropped »', async () => {
      const other = db.createCompetition({
        title: 'Cinq juges',
        date: new Date('2026-12-17'),
        weapon: Weapon.LASER,
        gender: Gender.MIXED,
        category: Category.SENIOR,
      }).id;
      await call(local, 'setArtisticProfile', {
        competitionId: other,
        profileId: 'laser-asl-ffe-2026-2027',
        dropExtremes: true,
      });
      const judges = ['j1', 'j2', 'j3', 'j4', 'j5'];
      await call(local, 'composeArtisticJury', {
        competitionId: other,
        judgeIds: judges,
        accounts: [
          { judgeId: 'j1', accountId: acc.juge1 },
          { judgeId: 'j3', accountId: acc.juge3 },
        ],
      });
      const p = (
        await call(local, 'registerArtisticPerformance', {
          competitionId: other,
          title: 'B',
          order: 1,
          fencerIds: [],
        })
      ).performanceId;
      for (const [i, j] of judges.entries()) {
        await call(local, 'submitArtisticBallot', {
          competitionId: other,
          performanceId: p,
          program: 'single',
          judgeId: j,
          phrases: phrases(2 + i * 2),
          criteria: CRIT,
        });
      }
      const dropped = async (ctx: CommandContext) =>
        (await call(ctx, 'getArtisticState', { competitionId: other })).performances[0].score
          .dropped;
      expect([...(await dropped(local))].sort()).toEqual(['j1', 'j5']);
      expect(await dropped(as('juge1'))).toEqual(['j1']);
      expect(await dropped(as('juge3'))).toEqual([]);
      expect(await dropped(as('sans-lien'))).toEqual([]);
    });

    it('Direction technique : un compte dont tous les droits d’épreuve sont retirés est un compte ordinaire', async () => {
      const id = (
        await call(local, 'createStationAccount', {
          login: 'dt-retire',
          password: PASSWORD,
          role: 'competitionDirector',
        })
      ).id;
      acc['dt-retire'] = id;
      const state = (c: CommandContext) =>
        call(c, 'getArtisticState', { competitionId }).then(
          (r: any) => r.performances[0].score.judges.length
        );
      expect(await state(as('dt-retire'))).toBe(3);
      for (const permission of GROUPE_COMPETITION) {
        local.station!.accounts!.addGrant(
          id,
          { kind: 'revoke', permission, scope: { type: 'station' } },
          'test'
        );
      }
      expect(await state(as('dt-retire'))).toBe(0);
    });

    it('rapport : un compte sans lien ne voit aucun juge, le DT tous', async () => {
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
      const judgesIn = (r: any) =>
        new Set(
          r.rows.flatMap((x: any) =>
            x.programs.flatMap((g: any) => g.judges.map((j: any) => j.judgeId))
          )
        );
      expect(judgesIn(await call(as('sans-lien'), 'getArtisticReport', { competitionId }))).toEqual(
        new Set()
      );
      expect(judgesIn(await call(as('dt'), 'getArtisticReport', { competitionId }))).toEqual(
        new Set(['j1', 'j2', 'j3'])
      );
    });

    it('ordre de passage : aucune note, à aucun lecteur, avant comme après validation (ADR-0128 § 6)', async () => {
      const rowsFor = async () =>
        Promise.all(
          [as('sans-lien'), as('juge1'), as('juge2'), as('dt'), local].map(
            async ctx =>
              (await call(ctx, 'getArtisticReport', { competitionId, scope: 'order' })).rows
          )
        );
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
        for (const rows of await rowsFor())
          expect(rows).toMatchObject([
            { status, programs: [], final: null, meanTotal: null, rank: null, scoreStatus: 'none' },
          ]);
      }
    });

    it('fichier de résultats publiés : permis à un compte lié', async () => {
      for (const status of [
        'called',
        'ready',
        'running',
        'finished',
        'deliberating',
        'validated',
        'published',
      ]) {
        await call(local, 'changeArtisticPerformanceStatus', {
          competitionId,
          performanceId: perf,
          status,
        });
      }
      const file = await call(as('juge2'), 'getArtisticResultsFile', {
        competitionId,
        format: 'csv_detail',
        scope: 'published',
      });
      const text = Buffer.from(file.content, 'base64').toString('utf8');
      expect(text).toContain('j2');
      expect(text).not.toMatch(/j1|j3/);
      // Classeur : même filtre (docs/adr/0128 § 4)
      const sheet = await call(as('juge2'), 'getArtisticResultsFile', {
        competitionId,
        format: 'xlsx_detail',
        scope: 'published',
      });
      const judges = (await xlsxToRows(Buffer.from(sheet.content, 'base64'))).map(r => r[3]);
      expect(judges).toEqual(['juge', 'j2']);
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
      for (const format of ['csv_detail', 'xlsx', 'xlsx_detail'])
        await expect(
          call(as('juge2'), 'getArtisticResultsFile', { competitionId, format })
        ).rejects.toMatchObject({ code: 'permission_denied' });
      await expect(
        call(as('dt'), 'getArtisticResultsFile', { competitionId, format: 'csv_detail' })
      ).resolves.toHaveProperty('content');
    });

    it('bulletins du rapport : chaque lecteur a les siens seuls, ni carton signalé ni voix (ADR-0127 § 14)', async () => {
      const incident = { performanceId: perf, program: 'single', phraseId: 'p1' };
      const { incidentId } = await call(local, 'openArtisticVote', {
        competitionId,
        ...incident,
        reason: 'involuntary_contact',
      });
      await call(local, 'castArtisticVote', {
        competitionId,
        performanceId: perf,
        incidentId,
        judgeId: 'j2',
        choice: 'abstain',
      });
      await call(local, 'decideArtisticIncident', {
        competitionId,
        performanceId: perf,
        incidentId,
        authorityId: 'j1',
        accepted: false,
      });
      for (const status of [
        'called',
        'ready',
        'running',
        'finished',
        'deliberating',
        'validated',
        'published',
      ]) {
        await call(local, 'changeArtisticPerformanceStatus', {
          competitionId,
          performanceId: perf,
          status,
        });
      }
      const sheets = (rows: any[]) =>
        Object.fromEntries(
          rows[0].programs[0].judges.map((j: any) => [j.judgeId, j.ballot.phrases[0].mark])
        );
      const all = { j1: expect.any(Number), j2: expect.any(Number), j3: expect.any(Number) };
      const jury = (judgeId: string): CommandContext => ({
        ...local,
        actor: { source: 'tablet', author: juryAuthorOf(judgeId) },
      });
      for (const [ctx, expected] of [
        [local, all],
        [as('dt'), all],
        [as('juge2'), { j2: expect.any(Number) }],
        [jury('j3'), { j3: expect.any(Number) }],
        [as('sans-lien'), {}],
      ] as const) {
        const report = await call(ctx, 'getArtisticReport', { competitionId });
        expect(sheets(report.rows)).toEqual(expected);
        const { content } = await call(ctx, 'getArtisticResultsFile', {
          competitionId,
          format: 'json',
          scope: 'published',
        });
        const text = Buffer.from(content, 'base64').toString('utf8');
        // Fichier et feuille ne divergent pas
        expect(sheets(JSON.parse(text).rows)).toEqual(expected);
        for (const out of [text, JSON.stringify(report)])
          expect(out).not.toMatch(/abstain|"choice"|"votes"|"reports"/);
      }
      // j3 remplacé depuis : son bulletin reste au rapport, donc au calcul (ADR-0092 § 3)
      await call(local, 'composeArtisticJury', {
        competitionId,
        judgeIds: ['j1', 'j2', 'j4'],
        presidentId: 'j1',
      });
      const { rows } = await call(local, 'getArtisticReport', { competitionId });
      expect(sheets(rows)).toEqual(all);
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
      expect(second.counters.final).not.toBeNull();
      expect(forged.counters.final).toBeNull();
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

  it('charge du journal : identifiants de compte seulement, jamais le login', async () => {
    const { events } = await call(local, 'getCompetitionEvents', { competitionId });
    const jury = events.filter((e: any) => e.type === 'ArtisticJuryComposed').at(-1);
    expect(jury.payload.accountIds).toEqual({ j1: acc.juge1, j2: acc.juge2 });
    expect(JSON.stringify(events)).not.toMatch(/juge1|juge2|sans-lien/);
  });

  it('Direction technique liée à un juge : saisit pour lui, jamais pour un autre', async () => {
    await call(local, 'composeArtisticJury', {
      competitionId,
      judgeIds: ['j1', 'j2', 'j3'],
      presidentId: 'j1',
      accounts: [{ judgeId: 'j3', accountId: acc.dt }],
    });
    await expect(call(as('dt'), 'submitArtisticBallot', ballot('j3', 7))).resolves.toBeTruthy();
    await expect(call(as('dt'), 'submitArtisticBallot', ballot('j2', 7))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
  });

  it('Direction technique : la portée compte, une autre épreuve ne donne pas la vue complète', async () => {
    const make = async (login: string, competitionIds: string[]) => {
      acc[login] = (
        await call(local, 'createStationAccount', {
          login,
          password: PASSWORD,
          role: 'competitionDirector',
          competitionIds,
        })
      ).id;
    };
    await make('dt-ici', [competitionId]);
    await make('dt-ailleurs', ['autre-epreuve']);
    await call(local, 'submitArtisticBallot', ballot('j2', 6));
    const count = async (login: string) =>
      (await call(as(login), 'getArtisticState', { competitionId })).performances[0].score.judges
        .length;
    expect(await count('dt-ici')).toBe(1);
    expect(await count('dt-ailleurs')).toBe(0);
  });

  it('classique : les moyennes de chaque programme sont masquées avant validation', async () => {
    const other = db.createCompetition({
      title: 'Classique',
      date: new Date('2026-12-17'),
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await call(local, 'setArtisticProfile', {
      competitionId: other,
      profileId: 'classical-ffe-2024-v4.1',
    });
    await call(local, 'composeArtisticJury', {
      competitionId: other,
      judgeIds: ['j1', 'j2'],
      accounts: [{ judgeId: 'j2', accountId: acc.juge2 }],
    });
    const p = (
      await call(local, 'registerArtisticPerformance', {
        competitionId: other,
        title: 'C',
        order: 1,
        fencerIds: [],
      })
    ).performanceId;
    const six = Object.fromEntries(
      ['scenario', 'staging', 'costumes', 'theatrical', 'physical', 'space'].map(k => [k, 7])
    );
    for (const judgeId of ['j1', 'j2']) {
      for (const program of ['technique', 'free']) {
        await call(local, 'submitArtisticBallot', {
          competitionId: other,
          performanceId: p,
          program,
          judgeId,
          phrases: phrases(judgeId === 'j1' ? 9 : 5),
          criteria: program === 'free' ? six : {},
        });
      }
    }
    const read = async (ctx: CommandContext) =>
      (await call(ctx, 'getArtisticState', { competitionId: other })).performances[0];
    const all = await read(local);
    expect(all.technique.score).not.toBeNull();
    expect(all.free.score).not.toBeNull();
    const own = await read(as('juge2'));
    expect(own.technique.score).toBeNull();
    expect(own.technique.meanTechnical).toBeNull();
    expect(own.free.score).toBeNull();
    expect(own.free.meanTechnical).toBeNull();
    expect(own.technique.judges.map((j: any) => j.judgeId)).toEqual(['j2']);
  });

  it('Kata : un juge lié lit ses seules notes, ni moyenne ni note finale avant validation', async () => {
    const other = db.createCompetition({
      title: 'Kata',
      date: new Date('2026-12-31'),
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await call(local, 'setArtisticProfile', {
      competitionId: other,
      profileId: 'kata-laser-2026-2027-r2',
    });
    await call(local, 'composeArtisticJury', {
      competitionId: other,
      judgeIds: ['j1', 'j2'],
      accounts: [{ judgeId: 'j2', accountId: acc.juge2 }],
    });
    const p = (
      await call(local, 'registerArtisticPerformance', {
        competitionId: other,
        title: 'K',
        order: 1,
        fencerIds: [],
      })
    ).performanceId;
    const ids = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
    const cellsOf = {
      run1: ids.map(cellId => ({ cellId, passes: Array.from({ length: 6 }, () => ({})) })),
      run2: ids.map(cellId => ({
        cellId,
        marks: { fluidity: 8, interpretation: 8, focus: 4 },
      })),
    };
    for (const judgeId of ['j1', 'j2'])
      for (const program of ['run1', 'run2'] as const)
        await call(local, 'submitArtisticBallot', {
          competitionId: other,
          performanceId: p,
          program,
          judgeId,
          phrases: [],
          criteria: {},
          cells: cellsOf[program],
        });
    const read = (ctx: CommandContext) => call(ctx, 'getArtisticState', { competitionId: other });
    const all = (await read(local)).performances[0];
    expect(all.score.meanTotal).not.toBeNull();
    expect(all.score.final).not.toBeNull();
    const state = await read(as('juge2'));
    const own = state.performances[0];
    for (const program of ['run1', 'run2'] as const) {
      expect(all[program].score).not.toBeNull();
      expect(own[program].score).toBeNull();
      expect(own[program].meanTechnical).toBeNull();
      expect(own[program].judges.map((j: any) => j.judgeId)).toEqual(['j2']);
    }
    expect(own.score).toMatchObject({ meanTotal: null, meanN1: null, meanN2: null, final: null });
    // Kata : une ligne par passage
    expect(new Set(own.score.judges.map((j: any) => j.judgeId))).toEqual(new Set(['j2']));
    expect(state.ranking).toEqual([]);
  });

  it('chronométreurs : non liés, le relevé reste au droit de saisie seul (ADR-0097 § 4)', async () => {
    const timed = (
      await call(local, 'registerArtisticPerformance', {
        competitionId,
        title: 'Duel',
        order: 2,
        category: 'duel',
        fencerIds: [],
      })
    ).performanceId;
    for (const login of ['juge1', 'sans-lien']) {
      await expect(
        call(as(login), 'markArtisticTime', {
          competitionId,
          performanceId: timed,
          timekeeperId: `t-${login}`,
          kind: 'performance_start',
        })
      ).resolves.toHaveProperty('at');
    }
  });

  it('le droit de saisie reste exigé par le transport : la liaison n’accorde rien', () => {
    const refusal = (role: 'assistant' | 'checkIn' | 'public') =>
      wsAccountRefusal(
        'submitArtisticBallot',
        { competitionId: 'c1' },
        { id: `compte-${role}`, role, competitionIds: [] },
        'poste'
      )?.code ?? 'ok';
    expect(refusal('assistant')).toBe('ok');
    expect(refusal('checkIn')).toBe('permission_denied');
    expect(refusal('public')).toBe('permission_denied');
  });

  it('un jury sans lien (composé avant l’ADR-0097) se rejoue et reste saisissable du poste', async () => {
    await call(local, 'composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2'] });
    const state = await call(local, 'getArtisticState', { competitionId });
    expect(state.jury.accounts).toEqual([]);
    await expect(call(local, 'submitArtisticBallot', ballot('j1', 8))).resolves.toBeTruthy();
  });
  it('écran de liaison : liste les comptes qui voient l’épreuve, sans ceux d’une autre épreuve (ADR-0097 § 5)', async () => {
    await call(local, 'createStationAccount', {
      login: 'autre-epreuve',
      password: PASSWORD,
      role: 'assistant',
      competitionIds: ['autre-competition'],
    });
    const list = await call(local, 'listArtisticJudgeAccounts', { competitionId });
    const logins = list.map((a: { login: string }) => a.login);
    expect(logins).toEqual(expect.arrayContaining(['juge1', 'juge2', 'juge3', 'sans-lien', 'dt']));
    expect(logins).not.toContain('autre-epreuve');
    // Identifiant et nom de connexion seulement : ni rôle, ni mot de passe, ni empreinte
    for (const a of list) expect(Object.keys(a).sort()).toEqual(['accountId', 'login']);
    expect(JSON.stringify(list)).not.toMatch(/role|password|hash|salt/i);
  });

  it('écran de liaison : jamais servi à un compte du réseau sans bail, ni au compte de saisie ni au public', () => {
    const refusal = (role: 'assistant' | 'checkIn' | 'public' | 'competitionDirector') =>
      wsAccountRefusal(
        'listArtisticJudgeAccounts',
        { competitionId: 'c1' },
        { id: `compte-${role}`, role, competitionIds: [] },
        'poste'
      )?.code ?? 'ok';
    expect(refusal('assistant')).toBe('permission_denied');
    expect(refusal('checkIn')).toBe('permission_denied');
    expect(refusal('public')).toBe('permission_denied');
    // Même la Direction technique : requête d'orchestration, réservée au poste (ADR-0054)
    expect(refusal('competitionDirector')).toBe('lease_required');
    // L'admin d'un poste en --server n'y échappe pas : pas de bail, comme composeArtisticJury
    for (const op of ['listArtisticJudgeAccounts', 'composeArtisticJury'])
      expect(
        wsAccountRefusal(
          op,
          { competitionId: 'c1' },
          { id: 'compte-admin', role: 'admin', competitionIds: [] },
          'poste',
          true
        )?.code
      ).toBe('lease_required');
  });

  it('écran de liaison : vide sans compte du réseau, et épreuve inconnue refusée', async () => {
    const bare: CommandContext = { db };
    await expect(call(bare, 'listArtisticJudgeAccounts', { competitionId })).resolves.toEqual([]);
    await expect(
      call(local, 'listArtisticJudgeAccounts', { competitionId: 'inconnue' })
    ).rejects.toMatchObject({ code: 'competition_not_found' });
  });
  it('place dans le jury : poste, juge lié, président, Direction liée ou non, compte sans lien (ADR-0097 § 7)', async () => {
    const seat = (ctx: CommandContext) => call(ctx, 'getArtisticSeat', { competitionId });
    await expect(seat(local)).resolves.toEqual({
      kind: 'station',
      judgeId: null,
      president: false,
    });
    await expect(seat(as('juge1'))).resolves.toEqual({
      kind: 'judge',
      judgeId: 'j1',
      president: true,
    });
    await expect(seat(as('juge2'))).resolves.toEqual({
      kind: 'judge',
      judgeId: 'j2',
      president: false,
    });
    await expect(seat(as('sans-lien'))).resolves.toEqual({
      kind: 'none',
      judgeId: null,
      president: false,
    });
    await expect(seat(as('dt'))).resolves.toEqual({
      kind: 'directorate',
      judgeId: null,
      president: false,
    });
    // Direction technique liée à un juge : sa place porte ce juge, sans lui retirer la Direction
    await call(local, 'composeArtisticJury', {
      competitionId,
      judgeIds: ['j1', 'j2', 'j3'],
      presidentId: 'j1',
      accounts: [{ judgeId: 'j3', accountId: acc.dt }],
    });
    await expect(seat(as('dt'))).resolves.toEqual({
      kind: 'directorate',
      judgeId: 'j3',
      president: false,
    });
    // Aucune note dans la réponse
    expect(Object.keys(await seat(as('dt'))).sort()).toEqual(['judgeId', 'kind', 'president']);
  });
});
