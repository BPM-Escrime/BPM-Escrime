/**
 * Passages par le moteur (docs/adr/0127 § 6) sur une base SQLite réelle : commande, refus, fait au
 * journal, état déduit, ordre par programme ; ce que lisent un compte du réseau, un juré par code,
 * la Vue DT et le public.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { artisticOperations } from '../../../shared/api/contractArtistic';
import { GROUPE_COMPETITION } from '../../../shared/api/contractDef';
import { JournalEventBodySchema } from '../../../shared/api/events';
import { ARTISTIC_EVENT as E } from '../../../shared/domain/artistic';
import { Category, Gender, Weapon } from '../../../shared/types';
import { artisticPublicPayload } from '../../remote/routes/artisticPublic';
import { createStationAccounts } from '../../stationAccounts';
import { invoke } from '../api/engine';
import { wsAccountRefusal } from '../api/wsAdapter';
import { juryAuthorOf } from './artisticAccess';
import { drawArtisticRunningOrder } from './artisticOrder';
import type { CommandContext, StationPort } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

/* eslint-disable @typescript-eslint/no-explicit-any */
d('changeArtisticPassageStatus et ordre par programme', () => {
  let db: DatabaseManager;
  let dir: string;
  let local: CommandContext;
  let competitionId: string;
  let a: string, b: string;
  const acc: Record<string, string> = {};

  const callAs = (ctx: CommandContext, op: string, input: Record<string, unknown> = {}) =>
    invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;
  const call = (op: string, input: Record<string, unknown> = {}) => callAs(local, op, input);
  const passage = (performanceId: string, program: string, status: string, over: object = {}) =>
    call('changeArtisticPassageStatus', { performanceId, program, status, ...over });
  const play = async (performanceId: string, program: string) => {
    for (const s of ['called', 'running', 'finished']) await passage(performanceId, program, s);
  };
  const status = (performanceId: string, s: string) =>
    call('changeArtisticPerformanceStatus', { performanceId, status: s });
  const perfOf = async (id: string, ctx = local) =>
    (await callAs(ctx, 'getArtisticState')).performances.find((p: any) => p.performanceId === id);
  const facts = (type: string) =>
    (db.eventLog.getSince(competitionId) as any[]).filter(e => e.type === type);
  const code = (c: string) => ({ code: c });
  const start = async (profileId: string) => {
    competitionId = db.createCompetition({
      title: 'Classique',
      date: new Date('2027-01-01'),
      weapon: Weapon.CUSTOM,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
    await call('setArtisticProfile', { profileId });
    await call('composeArtisticJury', {
      judgeIds: ['j1', 'j2'],
      presidentId: 'j1',
      accounts: [{ judgeId: 'j2', accountId: acc.juge2 }],
    });
    const add = async (title: string) =>
      (await call('registerArtisticPerformance', { title, fencerIds: [] })).performanceId as string;
    a = await add('A');
    b = await add('B');
  };

  beforeEach(async () => {
    db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-artistic-passage-'));
    local = {
      db,
      station: { accounts: createStationAccounts(() => dir) } as unknown as StationPort,
    };
    for (const [login, role] of [
      ['juge2', 'assistant'],
      ['dt', 'competitionDirector'],
    ] as const) {
      const made = await invoke(local, 'createStationAccount', {
        login,
        password: 'mot-de-passe-1',
        role,
      } as never);
      acc[login] = (made as any).id;
    }
    await start('classical-ffe-2024-v4.1');
  });
  afterEach(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('droit de composer l’épreuve ; un fait, identifiants et codes seulement ; simulation muette', async () => {
    expect(artisticOperations.changeArtisticPassageStatus.permissions).toEqual([
      GROUPE_COMPETITION,
    ]);
    expect(await passage(a, 'technique', 'called', { dryRun: true })).toMatchObject({
      dryRun: true,
    });
    expect(facts(E.passageStatusChanged)).toHaveLength(0);
    await passage(a, 'technique', 'called', { note: 'texte libre' });
    const [fact] = facts(E.passageStatusChanged);
    expect(fact.payload).toEqual({ performanceId: a, program: 'technique', status: 'called' });
    expect(JournalEventBodySchema.safeParse(fact).success).toBe(true);
    expect(facts(E.statusChanged)).toHaveLength(0);
  });

  it('rapport « order » : une liste par programme, état du passage, aucune note (docs/adr/0128 § 6)', async () => {
    await call('setArtisticRunningOrder', { performanceIds: [b, a], program: 'free' });
    await play(a, 'technique');
    await call('submitArtisticBallot', {
      performanceId: a,
      program: 'technique',
      judgeId: 'j1',
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 7 }],
      criteria: {},
    });
    const report = await call('getArtisticReport', { scope: 'order' });
    expect(artisticOperations.getArtisticReport.output.parse(report)).toEqual(report);
    expect(report.rows.map((r: any) => [r.program, r.order, r.performanceId, r.status])).toEqual([
      ['technique', 1, a, 'finished'],
      ['technique', 2, b, 'planned'],
      ['free', 1, b, 'planned'],
      ['free', 2, a, 'planned'],
    ]);
    for (const r of report.rows)
      expect(r).toMatchObject({ programs: [], meanTotal: null, final: null, penaltyTotal: null });
  });

  it('états du passage seuls : ni « prête », ni délibération, ni sortie', async () => {
    for (const s of ['planned', 'ready', 'deliberating', 'validated', 'withdrawn'])
      await expect(passage(a, 'technique', s)).rejects.toMatchObject(code('invalid_input'));
  });

  it('refus sans rien écrire : saut d’étape, programme hors règlement, prestation inconnue', async () => {
    await expect(passage(a, 'technique', 'running')).rejects.toMatchObject(
      code('artistic_status_refused')
    );
    await expect(passage(a, 'run1', 'called')).rejects.toMatchObject(
      code('artistic_program_invalid')
    );
    await expect(passage('x', 'technique', 'called')).rejects.toMatchObject(
      code('artistic_performance_not_found')
    );
    await status(b, 'called');
    await expect(passage(b, 'technique', 'called')).rejects.toMatchObject(
      code('artistic_status_refused')
    );
    await passage(a, 'technique', 'called');
    await expect(passage(a, 'free', 'called')).rejects.toMatchObject(
      code('artistic_status_refused')
    );
    expect(facts(E.passageStatusChanged)).toHaveLength(1);
  });

  it('règlement à un seul programme : aucun passage, aucun ordre par programme', async () => {
    await start('laser-asl-ffe-2026-2027');
    for (const program of ['single', 'technique']) {
      await expect(passage(a, program, 'called')).rejects.toMatchObject(
        code('artistic_program_invalid')
      );
      await expect(
        call('setArtisticRunningOrder', { performanceIds: [b, a], program })
      ).rejects.toMatchObject(code('artistic_program_invalid'));
      await expect(call('drawArtisticRunningOrder', { program })).rejects.toMatchObject(
        code('artistic_program_invalid')
      );
    }
    expect(await perfOf(a)).toMatchObject({ passages: [], byPassage: false });
  });

  it('état de la prestation déduit ; sa commande ne garde que la suite et les sorties', async () => {
    await passage(a, 'technique', 'called');
    expect(await perfOf(a)).toMatchObject({ status: 'called', nextStatus: null, byPassage: true });
    await expect(status(a, 'ready')).rejects.toMatchObject(code('artistic_status_refused'));
    await passage(a, 'technique', 'running');
    await expect(status(a, 'finished')).rejects.toMatchObject(code('artistic_status_refused'));
    await passage(a, 'technique', 'finished');
    expect(await perfOf(a)).toMatchObject({
      status: 'running',
      nextStatus: null,
      passages: [
        { program: 'technique', status: 'finished', nextStatus: null },
        { program: 'free', status: 'planned', nextStatus: 'called' },
      ],
    });
    await play(a, 'free');
    expect(await perfOf(a)).toMatchObject({ status: 'finished', nextStatus: 'deliberating' });
    for (const s of ['deliberating', 'validated', 'published']) await status(a, s);
    await passage(b, 'free', 'called');
    await status(b, 'withdrawn');
    await expect(passage(b, 'free', 'running')).rejects.toMatchObject(
      code('artistic_status_refused')
    );
  });

  it('ordre d’un programme : chaque prestation dont ce passage n’est pas appelé, elle seule', async () => {
    const set = (performanceIds: string[], program?: string) =>
      call('setArtisticRunningOrder', { performanceIds, ...(program ? { program } : {}) });
    await play(a, 'technique');
    const refused = code('artistic_order_invalid');
    await expect(set([b, a], 'technique')).rejects.toMatchObject(refused);
    await expect(set([b], 'free')).rejects.toMatchObject(refused);
    // Sans programme : prestations prévues, la règle du § 5
    await expect(set([b, a])).rejects.toMatchObject(refused);
    await set([b, a], 'free');
    const [fact] = facts(E.runningOrderSet);
    expect(fact.payload).toEqual({ performanceIds: [b, a], program: 'free' });
    expect(JournalEventBodySchema.safeParse(fact).success).toBe(true);
    expect((await perfOf(a)).passages.map((x: any) => x.order)).toEqual([1, 2]);
    expect((await perfOf(a)).order).toBe(1);
    await set([b]);
    expect(facts(E.runningOrderSet)[1].payload).toEqual({ performanceIds: [b] });
  });

  it('tirage d’un programme : hasard injecté, même événement', async () => {
    const out = drawArtisticRunningOrder(local, { competitionId, program: 'free' }, () => 0);
    expect(out).toEqual({ dryRun: false, performanceIds: [b, a] });
    expect(facts(E.runningOrderSet)[0].payload).toEqual({
      performanceIds: [b, a],
      program: 'free',
    });
  });

  it('public : suit le passage, sans programme, état ni juge', async () => {
    await play(a, 'technique');
    expect(artisticPublicPayload(db, competitionId)).toMatchObject({
      current: null,
      next: { title: 'B' },
    });
    await passage(b, 'technique', 'called');
    const shown = artisticPublicPayload(db, competitionId) as any;
    expect([shown.current.title, shown.next.title]).toEqual(['B', 'A']);
    expect(Object.keys(shown.current).sort()).toEqual([
      'category',
      'order',
      'participants',
      'title',
    ]);
    expect(JSON.stringify(shown)).not.toMatch(/technique|free|called|passage|j1/);
  });

  it('compte, juré par code, Vue DT : même passage lu, aucune note avec lui', async () => {
    await passage(a, 'free', 'called');
    const mine = await perfOf(a);
    const readers: CommandContext[] = [
      { ...local, actor: { source: 'station', author: `${acc.juge2}@s1` } },
      { ...local, actor: { source: 'station', author: `${acc.dt}@s1` } },
      { ...local, actor: { source: 'tablet', author: juryAuthorOf('j2') } },
      { ...local, dtViewer: true as const },
    ];
    for (const ctx of readers) {
      const p = await perfOf(a, ctx);
      expect(p.passages).toEqual(mine.passages);
      expect(Object.keys(p.passages[0]).sort()).toEqual([
        'nextStatus',
        'order',
        'program',
        'rank',
        'status',
      ]);
      const events = (await callAs(ctx, 'getCompetitionEvents')).events as any[];
      expect(events.find(e => e.type === E.passageStatusChanged).payload).toEqual({
        performanceId: a,
        program: 'free',
        status: 'called',
      });
    }
  });

  it('réseau : la conduite reste au poste (ADR-0127, Conséquences)', () => {
    const refusal = (login: string) =>
      wsAccountRefusal(
        'changeArtisticPassageStatus',
        { competitionId },
        local.station!.accounts!.get(acc[login])!,
        's1'
      )?.code;
    expect(refusal('juge2')).toBe('permission_denied');
    expect(refusal('dt')).toBe('lease_required');
  });
});
