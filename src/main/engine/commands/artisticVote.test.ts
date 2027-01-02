/**
 * Vote collégial sur un incident (docs/adr/0127 § 11, 0090 §§ 2 et 3) sur une base SQLite réelle :
 * ouverture, voix, seuil, décision, réouverture ; secret des voix pour chaque voie de lecture
 * (ADR-0097 § 3, 0098 § 4).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { JournalEventBodySchema } from '../../../shared/api/events';
import { ARTISTIC_EVENT as E, projectArtistic } from '../../../shared/domain/artistic';
import { Category, Gender, Weapon } from '../../../shared/types';
import { createStationAccounts } from '../../stationAccounts';
import { invoke } from '../api/engine';
import { wsAccountRefusal } from '../api/wsAdapter';
import { juryAuthorOf } from './artisticAccess';
import type { CommandContext, StationPort } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const LASER = 'laser-asl-ffe-2026-2027';
const KATA = 'kata-laser-2026-2027-r2';
const CHOREO = 'choreo-laser-2026-2027-r2';
const CONTACT = { program: 'single', phraseId: 'p1', reason: 'involuntary_contact' };
const INC = 'inc:single:p1:involuntary_contact';

/* eslint-disable @typescript-eslint/no-explicit-any */
let db: DatabaseManager;
let dir: string;
let local: CommandContext;
let competitionId: string;
let perf: string;
const acc: Record<string, string> = {};

const callAs = (ctx: CommandContext, op: string, input: Record<string, unknown> = {}) =>
  invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;
const call = (op: string, input: Record<string, unknown> = {}) => callAs(local, op, input);
const on = (op: string, input: Record<string, unknown> = {}, ctx = local) =>
  callAs(ctx, op, { performanceId: perf, ...input });
const jury = (judgeId: string): CommandContext => ({
  ...local,
  actor: { source: 'tablet', author: juryAuthorOf(judgeId) },
});
const account = (login: string): CommandContext => ({
  ...local,
  actor: { source: 'station', author: `${acc[login]}@session-1` },
});
const compose = (over: Record<string, unknown> = {}) =>
  call('composeArtisticJury', {
    judgeIds: ['j1', 'j2', 'j3'],
    presidentId: 'j1',
    accounts: [
      { judgeId: 'j1', accountId: acc.president },
      { judgeId: 'j2', accountId: acc.juge2 },
      { judgeId: 'j3', accountId: acc.dt },
    ],
    ...over,
  });
const start = async (profileId: string) => {
  competitionId = db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2027-01-01'),
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
  await call('setArtisticProfile', { profileId });
  await compose();
  perf = (await call('registerArtisticPerformance', { title: 'A', order: 1, fencerIds: [] }))
    .performanceId;
};
const open = (over: Record<string, unknown> = {}, ctx = local) =>
  on('openArtisticVote', { ...CONTACT, ...over }, ctx);
const cast = (judgeId: string, choice: string, ctx = local, incidentId = INC) =>
  on('castArtisticVote', { incidentId, judgeId, choice }, ctx);
const report = (authorId: string) =>
  on('reportArtisticPenalty', { ...CONTACT, color: 'yellow', authorId });
const decide = (accepted: boolean, over: Record<string, unknown> = {}) =>
  on('decideArtisticIncident', { incidentId: INC, accepted, authorityId: 'dt', ...over });
const incident = async (ctx = local, over: Record<string, unknown> = {}) =>
  (await on('getArtisticDeliberation', over, ctx)).incidents[0];
const votes = (judgeId: string, ctx = local, program = 'single') =>
  on('getArtisticBallot', { program, judgeId }, ctx).then(b => b.votes);
const penalties = async () => (await call('getArtisticState')).performances[0].penalties;
const facts = (type: string) =>
  db.eventLog.getSince(competitionId).filter((e: { type: string }) => e.type === type) as any[];
const code = (c: string) => ({ code: c });

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-artistic-vote-'));
  local = {
    db,
    station: { accounts: createStationAccounts(() => dir) } as unknown as StationPort,
  };
  for (const [login, role] of [
    ['president', 'assistant'],
    ['juge2', 'assistant'],
    ['sans-lien', 'assistant'],
    ['dt', 'competitionDirector'],
  ] as const) {
    acc[login] = (
      (await invoke(local, 'createStationAccount', {
        login,
        password: 'mot-de-passe-1',
        role,
      } as never)) as any
    ).id;
  }
  await start(LASER);
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

d('ouverture du vote (ADR-0127 § 11)', () => {
  it('crée l’incident sans signalement : un fait, identifiants et codes seulement', async () => {
    expect(await open()).toMatchObject({ dryRun: false, incidentId: INC });
    const [fact] = facts(E.voteOpened);
    expect(fact).toMatchObject({ schemaVersion: 1, payload: { performanceId: perf, ...CONTACT } });
    expect(Object.keys(fact.payload).sort()).toEqual([
      'performanceId',
      'phraseId',
      'program',
      'reason',
    ]);
    expect(JournalEventBodySchema.safeParse(fact).success).toBe(true);
    expect(await incident()).toMatchObject({
      incidentId: INC,
      status: 'proposed',
      // Couleur du motif au catalogue, sans signalement
      color: 'yellow',
      authors: [],
      supporters: 0,
      thresholdMet: false,
      vote: { open: true, tally: { for: 0, against: 0, abstain: 0 } },
    });
  });

  it('hors phrase : même incident que le signalement hors phrase', async () => {
    expect((await open({ phraseId: undefined })).incidentId).toBe(
      'inc:single:-:involuntary_contact'
    );
    expect(facts(E.voteOpened)[0].payload.phraseId).toBeNull();
  });

  it('refus, simulation comprise, sans rien écrire : programme, motif, prestation', async () => {
    for (const dryRun of [true, false]) {
      await expect(open({ program: 'free', dryRun })).rejects.toMatchObject(
        code('artistic_program_invalid')
      );
      await expect(open({ reason: 'inconnu', dryRun })).rejects.toMatchObject(
        code('artistic_penalty_reason_invalid')
      );
    }
    await expect(open({ performanceId: 'absente' })).rejects.toMatchObject(
      code('artistic_performance_not_found')
    );
    expect(await open({ dryRun: true })).toMatchObject({ dryRun: true, incidentId: INC });
    expect(facts(E.voteOpened)).toEqual([]);
  });

  it('pas sur un incident accepté : on le rejette d’abord', async () => {
    await report('j1');
    await report('j2');
    await decide(true);
    for (const dryRun of [true, false])
      await expect(open({ dryRun })).rejects.toMatchObject(code('artistic_vote_refused'));
    expect(await penalties()).toHaveLength(1);
    await decide(false);
    await open();
    expect(await incident()).toMatchObject({ status: 'proposed', vote: { open: true } });
    expect(await penalties()).toEqual([]);
  });

  it('rouvrir efface les voix', async () => {
    await open();
    await cast('j1', 'for');
    await cast('j2', 'for');
    await open();
    expect((await incident()).vote.tally).toEqual({ for: 0, against: 0, abstain: 0 });
    await expect(decide(true)).rejects.toMatchObject(code('artistic_incident_threshold_not_met'));
  });

  it('par code : le président du jury seul, qu’il note ou non', async () => {
    await expect(open({}, jury('j2'))).rejects.toMatchObject(code('artistic_judge_forbidden'));
    expect(facts(E.voteOpened)).toEqual([]);
    await open({}, jury('j1'));
    expect(facts(E.voteOpened)[0].author).toBe('jury:j1');
    await compose({ presidentId: 'P' });
    await open({}, jury('P'));
    const state = await callAs(jury('P'), 'getArtisticState');
    expect(state.performances[0].awaitedProgram).toBeNull();
    await expect(open({}, jury('j1'))).rejects.toMatchObject(code('artistic_judge_forbidden'));
  });
});

d('voix et seuil (ADR-0127 § 11, ADR-0090 § 3)', () => {
  it('la dernière voix d’un juge remplace la précédente', async () => {
    await open();
    await cast('j1', 'for');
    await cast('j1', 'against');
    expect((await incident()).vote.tally).toEqual({ for: 0, against: 1, abstain: 0 });
    expect(facts(E.voteCast).map(e => e.payload)).toEqual([
      { performanceId: perf, incidentId: INC, judgeId: 'j1', choice: 'for' },
      { performanceId: perf, incidentId: INC, judgeId: 'j1', choice: 'against' },
    ]);
    expect(facts(E.voteCast)[0].schemaVersion).toBe(1);
    expect(JournalEventBodySchema.safeParse(facts(E.voteCast)[0]).success).toBe(true);
  });

  it('comptent : signalement ou voix pour ; ni contre, ni abstention, ni juge muet', async () => {
    await report('j1');
    await open();
    await cast('j2', 'abstain');
    // j3 muet : 1 sur 2
    expect(await incident()).toMatchObject({ supporters: 1, thresholdMet: false });
    await cast('j2', 'against');
    expect(await incident()).toMatchObject({ supporters: 1, thresholdMet: false });
    await expect(decide(true)).rejects.toMatchObject(code('artistic_incident_threshold_not_met'));
    await cast('j2', 'for');
    expect(await incident()).toMatchObject({ supporters: 2, thresholdMet: true });
    // Signaler et voter pour : un seul juge
    await cast('j1', 'for');
    expect((await incident()).supporters).toBe(2);
  });

  it('la voix prime sur le signalement', async () => {
    await report('j1');
    await report('j2');
    expect(await incident()).toMatchObject({ supporters: 2, thresholdMet: true });
    await open();
    for (const choice of ['against', 'abstain']) {
      await cast('j2', choice);
      expect(await incident()).toMatchObject({ authors: ['j1', 'j2'], supporters: 1 });
      await expect(decide(true)).rejects.toMatchObject(code('artistic_incident_threshold_not_met'));
    }
  });

  it('voix pour seules : acceptée au seuil, déduite une fois ; jamais avant la décision', async () => {
    await open();
    await cast('j1', 'for');
    await cast('j2', 'for');
    expect(await penalties()).toEqual([]);
    expect(await decide(true)).toMatchObject({ outcome: 'accepted', points: 0.5 });
    expect(await penalties()).toEqual([{ id: INC, points: 0.5, eliminated: false }]);
    expect(await incident()).toMatchObject({
      status: 'accepted',
      vote: { open: false, tally: { for: 2, against: 0, abstain: 0 } },
    });
  });

  it('poste local : décompte même en regardant comme un juge ; procès-verbal : signalants seuls', async () => {
    await report('j1');
    await open();
    await cast('j2', 'for');
    expect(await incident(local, { viewerJudgeId: 'j2' })).toMatchObject({
      vote: { tally: { for: 1, against: 0, abstain: 0 } },
    });
    await decide(true);
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
      await on('changeArtisticPerformanceStatus', { status });
    // j2 a seulement voté : le procès-verbal compte le seul signalant (docs/adr/0092 § 2)
    expect((await call('getArtisticReport')).rows[0].incidents).toMatchObject([
      { outcome: 'accepted', reporters: 1 },
    ]);
  });

  it('état : vote attendu pour le juge qui lit et n’a pas voté, pour lui seul', async () => {
    const awaited = async (ctx: CommandContext) =>
      (await callAs(ctx, 'getArtisticState')).performances[0].awaitedProgram;
    await open();
    expect(await awaited(jury('j2'))).toBe('single');
    expect(await awaited(account('juge2'))).toBe('single');
    expect(await awaited(local)).toBeNull();
    await cast('j2', 'abstain');
    expect(await awaited(jury('j2'))).toBeNull();
    expect(await awaited(jury('j3'))).toBe('single');
  });

  it('signalements tous retirés : la déduction reste avec une voix pour, tombe sans', async () => {
    const withdraw = async (authorId: string, reportId: string) =>
      on('correctArtisticPenaltyReport', { reportId, authorId, withdrawn: true });
    const r1 = (await report('j1')).reportId;
    const r2 = (await report('j2')).reportId;
    await open();
    await cast('j3', 'for');
    await decide(true);
    await withdraw('j1', r1);
    await withdraw('j2', r2);
    expect(await penalties()).toHaveLength(1);

    await start(LASER);
    const r3 = (await report('j1')).reportId;
    const r4 = (await report('j2')).reportId;
    await open();
    await cast('j3', 'against');
    await decide(true);
    await withdraw('j1', r3);
    await withdraw('j2', r4);
    expect(await penalties()).toEqual([]);
    // L'incident est éteint : un nouveau vote repart sans la décision passée
    await open();
    await cast('j3', 'for');
    expect(await penalties()).toEqual([]);
    expect(await incident()).toMatchObject({ status: 'proposed', supporters: 1 });
  });

  it('plus de voix après la décision, ni sans vote ouvert ; rejeter annule le vote', async () => {
    await expect(cast('j1', 'for')).rejects.toMatchObject(code('artistic_incident_not_found'));
    await report('j1');
    await expect(cast('j1', 'for')).rejects.toMatchObject(code('artistic_vote_refused'));
    await open();
    await cast('j1', 'for');
    await cast('j2', 'for');
    await decide(true);
    await expect(cast('j3', 'for')).rejects.toMatchObject(code('artistic_vote_refused'));
    await decide(false);
    await expect(cast('j3', 'for')).rejects.toMatchObject(code('artistic_vote_refused'));
    // Vote annulé : les deux voix pour ne comptent plus, reste le signalement de j1
    expect(await incident()).toMatchObject({ status: 'rejected', supporters: 1 });
    await expect(decide(true)).rejects.toMatchObject(code('artistic_incident_threshold_not_met'));
  });

  it('juges du jury seuls : ni inconnu, ni président qui ne note pas', async () => {
    await compose({ presidentId: 'P' });
    await open();
    for (const [judge, ctx] of [
      ['j9', local],
      ['P', local],
      ['P', jury('P')],
    ] as const)
      await expect(cast(judge, 'for', ctx)).rejects.toMatchObject(
        code('artistic_judge_not_in_jury')
      );
    expect(await cast('j1', 'for', local)).toMatchObject({ dryRun: false });
  });

  it('simulation : rien au journal ; choix fermé', async () => {
    await open();
    expect(
      await on('castArtisticVote', { incidentId: INC, judgeId: 'j1', choice: 'for', dryRun: true })
    ).toMatchObject({ dryRun: true });
    await expect(cast('j1', 'peut-être')).rejects.toMatchObject(code('invalid_input'));
    expect(facts(E.voteCast)).toEqual([]);
  });

  it('prestation validée : ni ouverture, ni voix ; le vote n’est plus proposé au juge', async () => {
    await open();
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
      await on('changeArtisticPerformanceStatus', { status });
    await expect(open()).rejects.toMatchObject(code('artistic_performance_closed'));
    await expect(cast('j1', 'for')).rejects.toMatchObject(code('artistic_performance_closed'));
    expect(await votes('j1')).toEqual([]);
  });

  it('règlement générique : motif du vote gardé au calcul, cellule d’un Kata', async () => {
    for (const [profileId, program] of [
      [CHOREO, 'single'],
      [KATA, 'run2'],
    ]) {
      await start(profileId);
      const { reasons } = await on('getArtisticDeliberation');
      const reason = reasons.find((r: any) => r.points > 0).code;
      const phraseId = profileId === KATA ? 'c1' : 'p1';
      const { incidentId } = await open({ program, phraseId, reason });
      expect(incidentId).toBe(`inc:${program}:${phraseId}:${reason}`);
      await cast('j1', 'for', local, incidentId);
      await cast('j2', 'for', local, incidentId);
      const { points } = await decide(true, { incidentId });
      expect(points).toBeGreaterThan(0);
      const view = await on('getArtisticDeliberation');
      expect(view.counters.validatedPoints).toBeCloseTo(points);
    }
  });

  it('rejeu : le journal seul redonne le même vote', async () => {
    await report('j1');
    await open();
    await cast('j2', 'for');
    const [p] = projectArtistic(db.eventLog.getSince(competitionId) as never).performances;
    expect(p.votes).toEqual([{ ...CONTACT, voices: [{ judgeId: 'j2', choice: 'for' }] }]);
  });
});

d('secret des voix (ADR-0127 § 11, ADR-0097 § 3)', () => {
  const voices = (events: any[]) =>
    events.filter(e => e.type === E.voteCast).map(e => [e.payload.judgeId, e.payload.choice]);
  const journal = async (ctx: CommandContext) =>
    (await callAs(ctx, 'getCompetitionEvents')).events as any[];
  const missing = async (ctx: CommandContext, judgeId: string) => {
    const stale = await on(
      'castArtisticVote',
      { incidentId: INC, judgeId, choice: 'for', expectedRevision: 0 },
      ctx
    ).catch(e => e);
    expect(stale.code).toBe('revision_conflict');
    return stale.data.missing as any[];
  };
  beforeEach(async () => {
    await report('j3');
    await open();
    await cast('j1', 'for');
    await cast('j2', 'against');
    await cast('j3', 'abstain');
  });

  it('écriture : chacun pour son juge, par compte ou par code, Direction comprise', async () => {
    for (const [ctx, own, other] of [
      [jury('j2'), 'j2', 'j1'],
      [jury('j1'), 'j1', 'j2'],
      [account('juge2'), 'j2', 'j1'],
      [account('dt'), 'j3', 'j1'],
    ] as const) {
      await expect(cast(other, 'for', ctx)).rejects.toMatchObject(code('artistic_judge_forbidden'));
      await expect(votes(other, ctx)).rejects.toMatchObject(code('artistic_judge_forbidden'));
      expect(await cast(own, 'for', ctx)).toMatchObject({ dryRun: false });
    }
    await expect(cast('j1', 'for', account('sans-lien'))).rejects.toMatchObject(
      code('artistic_judge_forbidden')
    );
  });

  it('bulletin : votes ouverts avec sa seule voix, vus de tout programme, retirés à la décision', async () => {
    for (const [judge, choice] of [
      ['j1', 'for'],
      ['j2', 'against'],
    ])
      expect(await votes(judge, jury(judge))).toEqual([{ incidentId: INC, ...CONTACT, choice }]);
    await decide(false);
    expect(await votes('j1', jury('j1'))).toEqual([]);

    await start(KATA);
    const { reasons } = await on('getArtisticDeliberation');
    await open({ program: 'run1', phraseId: 'c1', reason: reasons[0].code });
    expect(await votes('j2', jury('j2'), 'run2')).toMatchObject([
      { program: 'run1', choice: null },
    ]);
  });

  it('journal brut et événements joints à un conflit : sa voix seule hors du poste local', async () => {
    const all = [
      ['j1', 'for'],
      ['j2', 'against'],
      ['j3', 'abstain'],
    ];
    expect(voices(await journal(local))).toEqual(all);
    const only = (judge: string | null) => all.map(([j, c]) => [j, j === judge ? c : undefined]);
    for (const [ctx, judge] of [
      [jury('j1'), 'j1'],
      [jury('j2'), 'j2'],
      [account('president'), 'j1'],
      [account('juge2'), 'j2'],
      [account('dt'), 'j3'],
      [account('sans-lien'), null],
      [{ ...local, dtViewer: true as const }, null],
    ] as const) {
      const events = await journal(ctx);
      expect(voices(events)).toEqual(only(judge));
      // Le reste de la voix et du journal est inchangé
      expect(events.map(e => e.revision)).toEqual((await journal(local)).map(e => e.revision));
      if (judge) expect(voices(await missing(ctx, judge))).toEqual(only(judge));
    }
    // Décision prise : la règle ne se relâche pas
    await decide(false);
    expect(voices(await journal(jury('j2')))).toEqual(only('j2'));
  });

  it('accès révoqué : aucune voix lue, même sans bulletin au journal', async () => {
    const ghost = account('juge2');
    await call('deleteStationAccount', { accountId: acc.juge2 }).catch(() => undefined);
    local.station!.accounts!.get = (() => null) as never;
    await expect(journal(ghost)).rejects.toMatchObject(code('artistic_judge_forbidden'));
  });

  it('délibération : décompte au président et à la Direction seuls, jamais qui a voté quoi', async () => {
    const tally = { for: 1, against: 1, abstain: 1 };
    for (const [ctx, over] of [
      [local, {}],
      [local, { viewerJudgeId: 'j1' }],
      [jury('j1'), {}],
      [account('president'), {}],
      [account('dt'), {}],
    ] as const) {
      const i = await incident(ctx, over);
      expect(i).toMatchObject({ supporters: 1, vote: { open: true, tally } });
      expect(JSON.stringify(i)).not.toMatch(/"choice"|"voices"/);
    }
    for (const [ctx, over] of [
      [account('juge2'), {}],
      [account('juge2'), { viewerJudgeId: 'j1' }],
      [account('sans-lien'), {}],
    ] as const)
      expect(await incident(ctx, over)).toMatchObject({
        supporters: null,
        vote: { open: true, tally: null },
      });
    await expect(on('getArtisticDeliberation', {}, jury('j2'))).rejects.toMatchObject(
      code('artistic_judge_forbidden')
    );
  });

  it('président qui note, compte Direction lié à un juge : décompte après leur propre voix', async () => {
    await open();
    await cast('j2', 'for');
    const readers = [
      [jury('j1'), 'j1'],
      [account('president'), 'j1'],
      [account('dt'), 'j3'],
    ] as const;
    for (const [ctx] of readers) {
      // Seuil calculé sur le signalement de j3 seul
      expect(await incident(ctx)).toMatchObject({
        supporters: null,
        thresholdMet: false,
        vote: { open: true, tally: null },
      });
      // Déclarer un autre regardant n'y change rien
      expect((await incident(ctx, { viewerJudgeId: 'P' })).vote.tally).toBeNull();
    }
    // Poste local, regardant déclaré compris : inchangé
    for (const over of [{}, { viewerJudgeId: 'j1' }])
      expect((await incident(local, over)).vote.tally).toEqual({ for: 1, against: 0, abstain: 0 });
    // Chaque voix, abstention comprise, ouvre le décompte à son juge seul
    await cast('j1', 'abstain', jury('j1'));
    const after = { for: 1, against: 0, abstain: 1 };
    expect((await incident(jury('j1'))).vote.tally).toEqual(after);
    expect(await incident(account('president'))).toMatchObject({
      supporters: 2,
      thresholdMet: true,
      vote: { tally: after },
    });
    expect((await incident(account('dt'))).vote.tally).toBeNull();
    await cast('j3', 'against', account('dt'));
    expect((await incident(account('dt'))).vote.tally).toEqual({ for: 1, against: 1, abstain: 1 });
    // Rouvrir efface leur voix : de nouveau masqué
    await open();
    for (const [ctx] of readers) expect((await incident(ctx)).vote.tally).toBeNull();
  });

  it('vote clos sans leur voix : le décompte reste masqué', async () => {
    await open();
    await cast('j2', 'for');
    await decide(true);
    for (const ctx of [jury('j1'), account('dt')])
      expect(await incident(ctx)).toMatchObject({
        status: 'accepted',
        supporters: null,
        vote: { open: false, tally: null },
      });
  });

  it('Direction sans juge, président qui ne note pas : décompte sans voter', async () => {
    await compose({
      presidentId: 'P',
      accounts: [{ judgeId: 'j2', accountId: acc.juge2 }],
    });
    await open();
    await cast('j2', 'for');
    for (const ctx of [jury('P'), account('dt')])
      expect(await incident(ctx)).toMatchObject({
        supporters: 2,
        thresholdMet: true,
        vote: { open: true, tally: { for: 1, against: 0, abstain: 0 } },
      });
    expect(await decide(true, { dryRun: true }).then(r => r.outcome)).toBe('accepted');
    expect(
      await on(
        'decideArtisticIncident',
        { incidentId: INC, accepted: true, authorityId: 'x' },
        jury('P')
      )
    ).toMatchObject({ outcome: 'accepted' });
  });

  it('accepter ne sert pas de sonde : voix d’abord, seuil atteint ou non ; rejeter reste permis', async () => {
    const accept = (ctx: CommandContext, over: Record<string, unknown> = {}) =>
      on(
        'decideArtisticIncident',
        { incidentId: INC, accepted: true, authorityId: 'x', ...over },
        ctx
      );
    await open();
    for (const voice of [null, 'for'])
      for (const dryRun of [true, false])
        for (const ctx of [jury('j1'), account('dt')]) {
          if (voice) await cast('j2', voice);
          await expect(accept(ctx, { dryRun })).rejects.toMatchObject(
            code('artistic_vote_refused')
          );
        }
    expect(await accept(jury('j1'), { accepted: false, dryRun: true })).toMatchObject({
      outcome: 'rejected',
    });
    await cast('j1', 'against', jury('j1'));
    expect(await accept(jury('j1'))).toMatchObject({ outcome: 'accepted' });
  });

  it('le seuil ne trahit pas les voix à un compte sans décompte', async () => {
    await cast('j2', 'for');
    expect(await incident()).toMatchObject({ supporters: 2, thresholdMet: true });
    expect(await incident(account('juge2'))).toMatchObject({
      authors: ['j3'],
      thresholdMet: false,
    });
  });

  it('ni l’état, ni le rapport, ni le fichier de résultats ne portent une voix', async () => {
    await decide(false);
    for (const ctx of [jury('j2'), account('juge2'), local]) {
      expect(JSON.stringify(await callAs(ctx, 'getArtisticState'))).not.toMatch(/vote|abstain/i);
    }
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
      await on('changeArtisticPerformanceStatus', { status });
    const report = await call('getArtisticReport');
    // Procès-verbal : juges qui ont signalé, pas le décompte des voix
    expect(report.rows[0].incidents).toMatchObject([{ outcome: 'rejected', reporters: 1 }]);
    const { content } = await call('getArtisticResultsFile', { format: 'json' });
    expect(Buffer.from(content, 'base64').toString()).not.toMatch(/vote|voices|abstain/i);
  });

  it('réseau : la voix est une saisie, l’ouverture reste au poste (ADR-0127, Conséquences)', () => {
    const refusal = (op: string, login: string) =>
      wsAccountRefusal(
        op,
        { competitionId },
        local.station!.accounts!.get(acc[login])!,
        'session-1'
      )?.code;
    expect(refusal('castArtisticVote', 'juge2')).toBeUndefined();
    expect(refusal('openArtisticVote', 'juge2')).toBe('permission_denied');
    expect(refusal('openArtisticVote', 'dt')).toBe('lease_required');
  });
});
