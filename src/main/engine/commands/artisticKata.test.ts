/**
 * Kata noté de bout en bout sur une base réelle (docs/adr/0125 § 6, 0088, 0089, 0090, 0092) :
 * création, import .chore, deux passages, connexions, cartons, délibération, rapport, fichiers, vue
 * publique, rejeu sur un autre poste.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import type { OperationName } from '../../../shared/api/contract';
import {
  ARTISTIC_EVENT as E,
  KATA_LASER_2026_2027 as PLAIN,
  KATA_LASER_2026_2027_R2 as KATA,
  projectArtistic,
  publicViewOf,
} from '../../../shared/domain/artistic';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import { redactArtisticEvents } from './artistic';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const CELLS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
const STEPS = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated', 'published'];

/** Fichier : « F2+ » est une cellule de forme 2 suivie d'une connexion. */
const chore = (...forms: string[]) => {
  const seq = forms.flatMap(f => [
    `<BpmType>cell</BpmType><BpmForme>${f.slice(0, 2)}</BpmForme>`,
    ...(f.endsWith('+') ? ['<BpmType>connection</BpmType>'] : []),
  ]);
  return Buffer.from(
    '<ProjetChoregraphique><Titre>Dulon</Titre><BpmDiscipline>laserTechnical</BpmDiscipline>' +
      '<ChoregraphieSections>' +
      seq.map((s, i) => `<PhraseDArmes><Numero>${i + 1}</Numero>${s}</PhraseDArmes>`).join('') +
      '</ChoregraphieSections></ProjetChoregraphique>'
  ).toString('base64');
};

/* eslint-disable @typescript-eslint/no-explicit-any */
d('Kata de bout en bout', () => {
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
      title: 'Open kata',
      date: new Date('2026-12-31'),
      location: 'Gymnase',
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
  const journal = () => ctx.db.eventLog.getSince(id) as any[];
  const clean = Array.from({ length: 6 }, () => ({}));
  const submit = (performanceId: string, judgeId: string, program: string, cells: object[]) =>
    op('submitArtisticBallot', {
      performanceId,
      program,
      judgeId,
      phrases: [],
      criteria: {},
      cells,
    });
  const passes = (first: object = {}) =>
    CELLS.map((cellId, i) => ({ cellId, passes: i === 0 ? [first, ...clean.slice(1)] : clean }));
  const marks = (extra: Record<string, unknown> = {}) =>
    CELLS.map(cellId => ({
      cellId,
      marks: { fluidity: 8, interpretation: 8, focus: 4 },
      ...(cellId in extra ? { connection: extra[cellId] } : {}),
    }));
  const first = async (on = ctx) => (await op('getArtisticState', {}, on)).performances[0];
  const register = async () =>
    (await op('registerArtisticPerformance', { title: 'Dulon', fencerIds: [] }))
      .performanceId as string;
  const noteAll = async (performanceId: string, judges = ['J1', 'J2']) => {
    for (const judgeId of judges) {
      await submit(performanceId, judgeId, 'run1', passes());
      await submit(performanceId, judgeId, 'run2', marks());
      for (const program of ['run1', 'run2'])
        await op('closeArtisticBallot', { performanceId, program, judgeId });
    }
  };
  const accept = async (
    performanceId: string,
    reason: string,
    color: string,
    phraseId?: string
  ) => {
    const report = {
      performanceId,
      program: 'run1',
      reason,
      color,
      ...(phraseId ? { phraseId } : {}),
    };
    const { incidentId } = await op('reportArtisticPenalty', { ...report, authorId: 'J1' });
    const decide = () =>
      op('decideArtisticIncident', {
        performanceId,
        incidentId,
        accepted: true,
        authorityId: 'J1',
      });
    await expect(decide()).rejects.toMatchObject({ code: 'artistic_incident_threshold_not_met' });
    await op('reportArtisticPenalty', { ...report, authorId: 'J2' });
    await decide();
    return incidentId as string;
  };

  beforeEach(async () => {
    ctx = await station();
    id = competition(ctx);
    await op('setArtisticProfile', { profileId: KATA.id });
    await op('composeArtisticJury', { judgeIds: ['J1', 'J2'], presidentId: 'J1' });
  });
  afterEach(() => opened.splice(0).forEach(db => db.close()));

  it('les deux règlements proposés à la création, barème rendu par le contrat', async () => {
    const listed = (await invoke(ctx, 'listArtisticProfiles', {} as never)) as any[];
    for (const p of [PLAIN, KATA])
      expect(listed.find(x => x.id === p.id)).toMatchObject({
        discipline: 'laser_kata',
        scoreFormulaId: 'kata_two_runs',
        programs: ['run1', 'run2'],
        kata: { connection: p === KATA ? { notAssessed: true } : null },
      });
  });

  it('import, deux passages, connexions, cartons, rapport, fichiers, public, autre poste', async () => {
    const out = await op('importArtisticChoreography', {
      content: chore('F2+', 'F1+', 'F3', 'F4', 'F5', 'F6'),
    });
    expect(out.category).toBeNull();
    expect(out.warnings).not.toContain('kata_not_scored');
    expect(out.warnings).not.toContain('forms_unusable');
    const performanceId = (await first()).performanceId as string;
    const at = { performanceId };

    // J1 : une faute de forme, une posture ; J2 : sans faute. Connexions : 2 et −1, puis non évalué
    await submit(performanceId, 'J1', 'run1', passes({ faults: { form: 1, posture: 2, zz: 4 } }));
    await submit(performanceId, 'J2', 'run1', passes());
    await submit(performanceId, 'J1', 'run2', marks({ c2: 2, c1: -1, c3: 2 }));
    await submit(performanceId, 'J2', 'run2', marks({ c2: 'not_assessed', c1: 'not_assessed' }));
    const stored = journal().filter(e => e.type === E.ballotSubmitted);
    expect(stored.map(e => [e.schemaVersion, e.payload.phrases, e.payload.criteria])).toEqual(
      Array(4).fill([1, [], {}])
    );
    expect(stored[0].payload.cells[0].passes[0]).toEqual({ faults: { form: 1, posture: 2 } });
    // c3 n'a pas de connexion déclarée : écartée
    expect(stored[2].payload.cells.map((c: any) => c.connection)).toEqual([
      -1,
      2,
      ...Array(4).fill(undefined),
    ]);
    const mine = await op('getArtisticBallot', { ...at, program: 'run2', judgeId: 'J1' });
    expect(mine.cells).toEqual(stored[2].payload.cells);
    for (const judgeId of ['J1', 'J2'])
      for (const program of ['run1', 'run2'])
        await op('closeArtisticBallot', { ...at, program, judgeId });

    const n1 = (72.5 + 75) / 2;
    const n2 = ((121 / 154) * 25 + 20) / 2;
    const noted = await first();
    expect(noted.score.meanN1).toBeCloseTo(n1, 9);
    expect(noted.score.meanN2).toBeCloseTo(n2, 9);
    // docs/adr/0092 § 3 : la moyenne d'un Kata est sur 100, la note finale sur 20
    expect(noted.score.meanTotal).toBeCloseTo(n1 + n2, 9);
    expect(noted.score.final).toBeCloseTo((n1 + n2) / 5, 9);
    expect(noted.run1.judges.map((j: any) => j.n2)).toEqual([null, null]);
    expect(noted.run1.judges[0].n1).toBeCloseTo(72.5, 9);

    // Carton d'une cellule, à la majorité stricte des deux juges
    const incidentId = await accept(performanceId, 'blade_ground_hit', 'yellow', 'c2');
    expect(incidentId).toBe('inc:run1:c2:blade_ground_hit');
    const { formula, threshold, counters } = await op('getArtisticDeliberation', at);
    expect([formula, threshold, counters.provisional]).toEqual(['kata_two_runs', 2, true]);

    for (const status of STEPS) await op('changeArtisticPerformanceStatus', { ...at, status });
    const report = await op('getArtisticReport', { scope: 'published' });
    expect(report.rules).toMatchObject({ componentMax: { n1: 75, n2: 25 } });
    const [row] = report.rows;
    expect(row.programs.map((p: any) => p.program)).toEqual(['run1', 'run2']);
    // Bulletins du rapport : ceux du journal, cellule par cellule (docs/adr/0092 § 1)
    expect(row.programs.flatMap((p: any) => p.judges.map((j: any) => j.ballot.cells))).toEqual(
      stored.map(e => e.payload.cells)
    );
    expect(row.incidents[0]).toMatchObject({ program: 'run1', phraseId: 'c2', points: 0.5 });
    expect(row.final).toBeCloseTo((n1 + n2) / 5 - 0.5, 9);
    expect(row.meanTotal).toBeCloseTo(n1 + n2, 9);
    const file = async (format: string) =>
      Buffer.from((await op('getArtisticResultsFile', { format })).content, 'base64').toString(
        'utf8'
      );
    expect(await file('csv')).toContain('Dulon');
    expect(await file('json')).toContain('Dulon');
    const [shown] = publicViewOf(projectArtistic(journal())).results;
    expect([shown.final, shown.rank]).toEqual([null, null]);

    // Le journal seul suffit à un autre poste
    const other = await station();
    const source = await first();
    const events = journal().filter(e => String(e.type).startsWith('Artistic'));
    id = competition(other);
    other.db.eventLog.append(
      id,
      events.map(e => ({ type: e.type, payload: e.payload })),
      { source: 'engine' }
    );
    const copy = await first(other);
    expect([copy.score, copy.run1, copy.run2]).toEqual([source.score, source.run1, source.run2]);
  });

  it('formes inutilisables : ordre du règlement, avertissement, aucune connexion à noter', async () => {
    const out = await op('importArtisticChoreography', { content: chore('F2+', 'F1') });
    expect(out.warnings).toContain('forms_unusable');
    const { performanceId } = await first();
    await submit(performanceId, 'J1', 'run2', marks({ c2: 2 }));
    expect(JSON.stringify(journal().slice(-1)[0].payload.cells)).not.toContain('connection');
  });

  it('bulletin partiel enregistré, clôture refusée ; phrases reçues écartées', async () => {
    const performanceId = await register();
    await op('submitArtisticBallot', {
      performanceId,
      program: 'run1',
      judgeId: 'J1',
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 5 }],
      criteria: { x: 3 },
      cells: [passes()[0], { cellId: 'zz', passes: clean }],
    });
    const { payload } = journal().slice(-1)[0];
    expect([payload.phrases, payload.criteria]).toEqual([[], {}]);
    expect(payload.cells.map((c: any) => c.cellId)).toEqual(CELLS);
    expect(payload.cells[1].passes).toEqual(Array(6).fill(null));
    await expect(
      op('closeArtisticBallot', { performanceId, program: 'run1', judgeId: 'J1' })
    ).rejects.toMatchObject({ code: 'artistic_ballot_incomplete' });
  });

  it('toute catégorie refusée, rien n’est écrit ; autre programme refusé', async () => {
    const before = journal().length;
    await expect(
      op('registerArtisticPerformance', { title: 'X', fencerIds: [], category: 'duel' })
    ).rejects.toMatchObject({ code: 'artistic_config_refused' });
    expect(journal()).toHaveLength(before);
    const performanceId = await register();
    await expect(submit(performanceId, 'J1', 'single', [])).rejects.toMatchObject({
      code: 'artistic_program_invalid',
    });
  });

  it('sans chronométrage : ni limite, ni pénalité de durée', async () => {
    const performanceId = await register();
    const relayed = { performanceId, timekeeperId: 'T1' };
    await op('setArtisticTime', { ...relayed, durationMs: 900_000, oppositionMs: 0 }).catch(
      () => undefined
    );
    const timing = await op('getArtisticTiming', { performanceId });
    expect(timing.limits ?? null).toBeNull();
    expect(timing.timekeepers.flatMap((t: any) => t.proposals)).toEqual([]);
    await expect(
      op('decideArtisticPenalty', { ...relayed, decisionId: 'time:over_duration', points: 5 })
    ).rejects.toBeDefined();
    expect((await first()).score.penalty).toBe(0);
  });

  it('quatre sorties de l’espace : la dernière est acceptée, à 0 point au rapport', async () => {
    const performanceId = await register();
    await noteAll(performanceId);
    const last: string[] = [];
    for (const cell of ['c1', 'c2', 'c3', 'c4'])
      last.push(await accept(performanceId, 'area_exit', 'yellow', cell));
    // 95 − 3 × 5, sur 20
    const { score } = await first();
    expect(score.penalty).toBeCloseTo(3, 9);
    expect(score.final).toBeCloseTo(16, 9);
    for (const status of STEPS)
      await op('changeArtisticPerformanceStatus', { performanceId, status });
    const [row] = (await op('getArtisticReport', { scope: 'published' })).rows;
    expect(row.incidents.map((i: any) => i.points)).toEqual([1, 1, 1, 0]);
    expect(row.penalties.map((p: any) => p.points)).toEqual([1, 1, 1, 0]);
    expect(row.incidents.map((i: any) => i.incidentId)).toEqual(last);
  });

  it('cellules des pairs effacées pour un juge du réseau (docs/adr/0097)', async () => {
    const performanceId = await register();
    await submit(performanceId, 'J1', 'run1', passes({ faults: { form: 1 } }));
    const network = { ...ctx, actor: { source: 'station', author: 'compte@1' } } as CommandContext;
    const { cells, judgeId } = redactArtisticEvents(network, id, journal()).find(
      e => e.type === E.ballotSubmitted
    )!.payload;
    expect([judgeId, cells]).toEqual(['J1', []]);
  });

  it('une épreuve de Chorégraphie ne journalise jamais de cellules', async () => {
    id = competition(ctx);
    await op('setArtisticProfile', { profileId: 'choreo-laser-2026-2027-r2' });
    await op('composeArtisticJury', { judgeIds: ['J1'], presidentId: 'J1' });
    const performanceId = await register();
    await submit(performanceId, 'J1', 'single', passes());
    expect(journal().slice(-1)[0].payload).not.toHaveProperty('cells');
    const out = await op('importArtisticChoreography', { content: chore('F1') });
    expect(out.warnings).toContain('kata_not_scored');
  });
});
