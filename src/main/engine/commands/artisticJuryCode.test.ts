/**
 * Escrime artistique : juré connecté par code, sans compte (docs/adr/0098 § 5). L'acteur
 * `tablet` marqué `jury:<juge>` est lié à son seul juge : même garde-fous que l'ADR-0097 (bulletin
 * personnel, notes des pairs invisibles), sans registre des comptes ; commandes d'accès aux codes.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import type { CommandContext, JuryAccessPort } from './context';
import { juryAuthorOf } from './artisticAccess';
import { readJournal } from './eventLog';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let local: CommandContext;
let competitionId: string;
let perf: string;
let port: JuryAccessPort & { opened: string[][]; revoked: number };

const jury = (judgeId: string): CommandContext => ({
  ...local,
  actor: { source: 'tablet', author: juryAuthorOf(judgeId) },
});
const call = (ctx: CommandContext, op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

const CRIT = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const ballot = (judgeId: string, mark: number) => ({
  competitionId,
  performanceId: perf,
  program: 'single',
  judgeId,
  phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark }],
  criteria: CRIT,
});

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  let enabled = false;
  let judgeIds: string[] = [];
  port = {
    opened: [],
    revoked: 0,
    status: () => ({ enabled, judgeIds, connectedJudgeIds: ['j2'] }),
    open: ids => {
      port.opened.push([...ids]);
      enabled = true;
      judgeIds = [...ids];
      return ids.map(judgeId => ({ judgeId, code: `CODE-${judgeId}` }));
    },
    close: () => {
      enabled = false;
      judgeIds = [];
    },
    revokeCodes: () => {
      port.revoked++;
      judgeIds = [];
    },
  };
  local = { db, remote: { juryAccess: () => port } as unknown as CommandContext['remote'] };
  competitionId = db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2026-12-18'),
    location: 'Gymnase',
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;
  await call(local, 'setArtisticProfile', { competitionId, profileId: 'laser-asl-ffe-2026-2027' });
  await call(local, 'composeArtisticJury', {
    competitionId,
    judgeIds: ['j1', 'j2', 'j3'],
    presidentId: 'j1',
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

afterEach(() => db.close());

d('juré connecté par code (docs/adr/0098 § 5)', () => {
  it('son bulletin passe, au nom de son seul juge ; celui d’un autre est refusé', async () => {
    await call(jury('j2'), 'submitArtisticBallot', ballot('j2', 7));
    await expect(call(jury('j2'), 'submitArtisticBallot', ballot('j3', 7))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    await expect(call(jury('j2'), 'getArtisticBallot', ballot('j3', 7))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
  });

  it('chorégraphie déclarée (ADR-0127 § 4) : vue dans l’état, identifiants seulement', async () => {
    const declared = { durationMs: 1000, oppositionMs: null, phrases: 1, fighters: 0 };
    await call(local, 'declareArtisticChoreography', {
      competitionId,
      performanceId: perf,
      declared,
    });
    const state = await call(jury('j2'), 'getArtisticState', { competitionId });
    expect(state.performances[0]).toMatchObject({ declared, fencerIds: [] });
  });

  it('ne lit que ses propres signalements (ADR-0127 § 10)', async () => {
    const report = (judgeId: string, reason: string) =>
      call(jury(judgeId), 'reportArtisticPenalty', {
        competitionId,
        performanceId: perf,
        program: 'single',
        phraseId: 'p1',
        color: 'yellow',
        reason,
        authorId: judgeId,
      });
    const mine = await report('j2', 'late_call');
    await report('j1', 'involuntary_contact');
    const q = (judgeId: string) => ({
      competitionId,
      performanceId: perf,
      program: 'single',
      judgeId,
    });
    expect((await call(jury('j2'), 'getArtisticBallot', q('j2'))).reports).toEqual([
      {
        reportId: mine.reportId,
        phraseId: 'p1',
        elapsedMs: null,
        color: 'yellow',
        reason: 'late_call',
      },
    ]);
    expect((await call(jury('j3'), 'getArtisticBallot', q('j3'))).reports).toEqual([]);
    // Le président non plus, par la feuille : il a la délibération
    await expect(call(jury('j1'), 'getArtisticBallot', q('j2'))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    const state = await call(jury('j2'), 'getArtisticState', { competitionId });
    expect(JSON.stringify(state)).not.toMatch(/involuntary_contact|rep_/);
  });

  it('ne voit jamais les notes des pairs ; le poste les voit', async () => {
    await call(local, 'submitArtisticBallot', ballot('j1', 9));
    await call(jury('j2'), 'submitArtisticBallot', ballot('j2', 6));
    const judgesOf = (state: any) => state.performances[0].score.judges.map((j: any) => j.judgeId);
    expect(judgesOf(await call(jury('j2'), 'getArtisticState', { competitionId }))).toEqual(['j2']);
    expect(judgesOf(await call(local, 'getArtisticState', { competitionId }))).toEqual([
      'j1',
      'j2',
    ]);
  });

  it('les événements joints à un conflit de révision sont expurgés des notes des pairs', async () => {
    await call(local, 'submitArtisticBallot', ballot('j1', 9));
    const stale = await call(jury('j2'), 'submitArtisticBallot', {
      ...ballot('j2', 6),
      expectedRevision: 0,
    }).catch(e => e);
    expect(stale.code).toBe('revision_conflict');
    const notes = (stale.data.missing as any[])
      .filter(e => e.type === 'ArtisticBallotSubmitted')
      .map(e => [e.payload.judgeId, e.payload.phrases.length]);
    expect(notes).toEqual([['j1', 0]]);
  });

  it('ni note finale ni moyennes avant validation ; président : pairs visibles seulement après sa clôture', async () => {
    for (const j of ['j1', 'j2', 'j3']) await call(local, 'submitArtisticBallot', ballot(j, 8));
    const own = await call(jury('j2'), 'getArtisticState', { competitionId });
    expect(own.performances[0].score.final).toBeNull();
    expect(own.performances[0].score.meanTotal).toBeNull();
    expect(own.ranking).toEqual([]);

    const deliberation = (judge: string, viewerJudgeId?: string) =>
      call(jury(judge), 'getArtisticDeliberation', {
        competitionId,
        performanceId: perf,
        ...(viewerJudgeId ? { viewerJudgeId } : {}),
      });
    const peers = (d: any, self: string) =>
      d.judges.filter((j: any) => j.judgeId !== self && j.scores !== null).length;
    // j2 n'est pas président : la délibération lui est refusée, même en se déclarant j1
    await expect(deliberation('j2', 'j1')).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    // le président avant sa clôture : rien ; après : ses pairs
    expect(peers(await deliberation('j1'), 'j1')).toBe(0);
    await call(jury('j1'), 'closeArtisticBallot', {
      competitionId,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
    });
    expect(peers(await deliberation('j1'), 'j1')).toBe(2);
  });

  it('président : voit et tranche les incidents, autorité journalisée imposée ; un autre juré est refusé (ADR-0098 §§ 4-5)', async () => {
    const reportBy = (judgeId: string) =>
      call(jury(judgeId), 'reportArtisticPenalty', {
        competitionId,
        performanceId: perf,
        program: 'single',
        phraseId: 'p1',
        color: 'yellow',
        reason: 'involuntary_contact',
        authorId: judgeId,
      });
    const first = await reportBy('j2');
    await reportBy('j3');
    const decide = (judgeId: string, extra: Record<string, unknown> = {}) =>
      call(jury(judgeId), 'decideArtisticIncident', {
        competitionId,
        performanceId: perf,
        incidentId: first.incidentId,
        accepted: true,
        authorityId: 'dt',
        ...extra,
      });
    await expect(decide('j2')).rejects.toMatchObject({ code: 'artistic_judge_forbidden' });
    await expect(decide('j3', { accepted: false })).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    const done = await decide('j1');
    expect(done).toMatchObject({ outcome: 'accepted' });
    const view = await call(jury('j1'), 'getArtisticDeliberation', {
      competitionId,
      performanceId: perf,
    });
    expect(view.incidents[0].status).toBe('accepted');
    expect(view.counters.validatedPoints).toBeGreaterThan(0);
    // validation finale et réouverture : jamais au juré (hors liste blanche, ADR-0098 § 8)
  });

  it('autorité journalisée = jury:<président>, jamais la valeur envoyée', async () => {
    const r = await call(jury('j2'), 'reportArtisticPenalty', {
      competitionId,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'involuntary_contact',
      authorId: 'j2',
    });
    await call(jury('j3'), 'reportArtisticPenalty', {
      competitionId,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'involuntary_contact',
      authorId: 'j3',
    });
    await call(jury('j1'), 'decideArtisticIncident', {
      competitionId,
      performanceId: perf,
      incidentId: r.incidentId,
      accepted: false,
      authorityId: 'forged',
    });
    const journal = JSON.stringify(readJournal(local, competitionId));
    expect(journal).toContain('"authorityId":"jury:j1"');
    expect(journal).not.toContain('forged');
  });

  it('compte lié et code coexistent pour un même juge (ADR-0098 § 7)', async () => {
    await call(local, 'composeArtisticJury', {
      competitionId,
      judgeIds: ['j1', 'j2', 'j3'],
      presidentId: 'j1',
      accounts: [{ judgeId: 'j2', accountId: 'acc-j2' }],
    });
    const byAccount: CommandContext = {
      ...local,
      actor: { source: 'station', author: 'acc-j2@session-1' },
    };
    expect(await call(byAccount, 'getArtisticSeat', { competitionId })).toMatchObject({
      kind: 'judge',
      judgeId: 'j2',
    });
    expect(await call(jury('j2'), 'getArtisticSeat', { competitionId })).toMatchObject({
      kind: 'judge',
      judgeId: 'j2',
    });
    await call(byAccount, 'submitArtisticBallot', ballot('j2', 7));
    await call(jury('j2'), 'submitArtisticBallot', { ...ballot('j2', 8), commandId: 'c-2' });
    // Le compte lié ne passe pas au juge d'un autre par le code, ni l'inverse
    await expect(call(byAccount, 'submitArtisticBallot', ballot('j3', 7))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
    await expect(call(jury('j3'), 'submitArtisticBallot', ballot('j2', 7))).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
  });

  it('sa place : juge lié (président ou non), jamais « poste »', async () => {
    expect(await call(jury('j1'), 'getArtisticSeat', { competitionId })).toEqual({
      kind: 'judge',
      judgeId: 'j1',
      president: true,
    });
    expect(await call(jury('j3'), 'getArtisticSeat', { competitionId })).toMatchObject({
      kind: 'judge',
      judgeId: 'j3',
      president: false,
    });
  });

  it('juge retiré du jury (recomposition) : accès révoqué', async () => {
    await call(local, 'composeArtisticJury', { competitionId, judgeIds: ['j1', 'j3'] });
    await expect(call(jury('j2'), 'getArtisticSeat', { competitionId })).rejects.toMatchObject({
      code: 'artistic_judge_forbidden',
    });
  });

  it('acteur tablette sans marque jury: : comportement inchangé (poste, aucune restriction)', async () => {
    const tablet: CommandContext = { ...local, actor: { source: 'tablet', author: 'arene1' } };
    expect(await call(tablet, 'getArtisticSeat', { competitionId })).toMatchObject({
      kind: 'station',
    });
  });

  it('tablette sans marque : lit la délibération et garde l’autorité déclarée (ADR-0098 § 5)', async () => {
    const tablet: CommandContext = { ...local, actor: { source: 'tablet', author: 'arene1' } };
    const penalty = (authorId: string) => ({
      competitionId,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'involuntary_contact',
      authorId,
    });
    const r = await call(tablet, 'reportArtisticPenalty', penalty('j2'));
    await call(tablet, 'reportArtisticPenalty', penalty('j3'));
    expect(
      await call(tablet, 'getArtisticDeliberation', { competitionId, performanceId: perf })
    ).toMatchObject({ performanceId: perf });
    await call(tablet, 'decideArtisticIncident', {
      competitionId,
      performanceId: perf,
      incidentId: r.incidentId,
      accepted: true,
      authorityId: 'dt-tablette',
    });
    expect(JSON.stringify(readJournal(local, competitionId))).toContain(
      '"authorityId":"dt-tablette"'
    );
  });
});

d('commandes d’accès aux codes (docs/adr/0098 § 1, § 2)', () => {
  it('statut : serveur arrêté, puis ouvert ; jamais de code', async () => {
    const stopped: CommandContext = { db };
    expect(await call(stopped, 'getArtisticJuryAccessStatus', { competitionId })).toEqual({
      running: false,
      enabled: false,
      judgeIds: [],
      connectedJudgeIds: [],
    });
    await call(local, 'configureArtisticJuryAccess', { competitionId, enabled: true });
    const status = await call(local, 'getArtisticJuryAccessStatus', { competitionId });
    expect(status).toEqual({
      running: true,
      enabled: true,
      judgeIds: ['j1', 'j2', 'j3'],
      connectedJudgeIds: ['j2'],
    });
    expect(JSON.stringify(status)).not.toContain('CODE-');
  });

  it('ouvrir rend un code par juge du jury, une seule fois ; rouvrir sans régénérer n’en tire pas', async () => {
    const first = await call(local, 'configureArtisticJuryAccess', {
      competitionId,
      enabled: true,
    });
    expect(first.codes.map((c: any) => c.judgeId)).toEqual(['j1', 'j2', 'j3']);
    const again = await call(local, 'configureArtisticJuryAccess', {
      competitionId,
      enabled: true,
    });
    expect(again).toMatchObject({ enabled: true, codes: [] });
    expect(port.opened).toHaveLength(1);
    const regen = await call(local, 'configureArtisticJuryAccess', {
      competitionId,
      regenerate: true,
    });
    expect(regen.codes).toHaveLength(3);
    expect(port.opened).toHaveLength(2);
  });

  it('aucun code au journal de l’épreuve', async () => {
    await call(local, 'configureArtisticJuryAccess', { competitionId, enabled: true });
    const events = await call(local, 'getCompetitionEvents', { competitionId });
    expect(JSON.stringify(events)).not.toContain('CODE-');
  });

  it('fermer : plus d’accès, aucun code rendu', async () => {
    await call(local, 'configureArtisticJuryAccess', { competitionId, enabled: true });
    const closed = await call(local, 'configureArtisticJuryAccess', {
      competitionId,
      enabled: false,
    });
    expect(closed).toEqual({ dryRun: false, enabled: false, codes: [] });
  });

  it('simulation (dryRun) : rien n’est ouvert', async () => {
    const r = await call(local, 'configureArtisticJuryAccess', {
      competitionId,
      enabled: true,
      dryRun: true,
    });
    expect(r).toEqual({ dryRun: true, enabled: true, codes: [] });
    expect(port.opened).toHaveLength(0);
  });

  it('recomposer le jury invalide les codes', async () => {
    await call(local, 'configureArtisticJuryAccess', { competitionId, enabled: true });
    port.revoked = 0;
    await call(local, 'composeArtisticJury', { competitionId, judgeIds: ['j1', 'j2'] });
    expect(port.revoked).toBe(1);
  });

  it('jury non composé ou serveur arrêté : refus', async () => {
    const other = db.createCompetition({
      title: 'Autre',
      date: new Date('2026-12-18'),
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await expect(
      call(local, 'configureArtisticJuryAccess', { competitionId: other, enabled: true })
    ).rejects.toMatchObject({ code: 'artistic_jury_not_composed' });
    await expect(
      call({ db }, 'configureArtisticJuryAccess', { competitionId, enabled: true })
    ).rejects.toMatchObject({ code: 'remote_not_running' });
  });
});
