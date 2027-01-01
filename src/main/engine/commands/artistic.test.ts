/**
 * Escrime artistique par le moteur (docs/adr/0088, 0087) sur une base SQLite réelle : état rejoué
 * du journal, profil figé, N3 refusé, bulletins versionnés, pénalités décidées, états de prestation,
 * classement, rejeu identique.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { ARTISTIC_EVENT } from '../../../shared/domain/artistic';
import { invoke } from '../api/engine';
import { artisticOperations } from '../../../shared/api/contractArtistic';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db };
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

const competition = () =>
  db.createCompetition({
    title: 'Chorégraphie',
    date: new Date('2026-12-17'),
    location: 'Gymnase',
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  }).id;

const CRIT = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const phrases = (mark: number | null) => [
  { phraseId: 'p1', difficulty: 'advanced', mark },
  { phraseId: 'p2', difficulty: 'simple', mark },
];

d('escrime artistique (docs/adr/0088)', () => {
  it('profils listés, N3 absent', async () => {
    const profiles = await call('listArtisticProfiles', {});
    expect(profiles.map((p: any) => p.id).sort()).toEqual([
      'choreo-laser-2026-2027-r2',
      'classical-ffe-2024-v4.1',
      'classical-ffe-v4.1-r2',
      'kata-laser-2026-2027',
      'kata-laser-2026-2027-r2',
      'laser-art-proposal-2026',
      'laser-asl-ffe-2026-2027',
    ]);
    expect(profiles.every((p: any) => !p.allowsN3)).toBe(true);
    const art = profiles.find((p: any) => p.id === 'laser-art-proposal-2026');
    expect([art.criterionStep, art.technicalMax]).toEqual([0.5, 5]);
  });

  it('éléments annoncés : déclarés, notés /20, figés au premier bulletin (ADR-0124)', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-art-proposal-2026' });
    const { performanceId } = await call('registerArtisticPerformance', {
      competitionId: id,
      title: 'Solo',
      fencerIds: [],
    });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['J1'] });
    const declare = (baseValue: number) =>
      call('declareArtisticElements', {
        competitionId: id,
        performanceId,
        elements: [{ type: 'full_cell', cells: [4], baseValue }],
        format: 'solo_short',
      });
    await expect(declare(3)).rejects.toMatchObject({ code: 'artistic_elements_invalid' });
    await declare(2);
    await declare(2); // remplace : toujours un seul élément
    // Journal : identifiants et valeurs seulement, un texte libre envoyé n'y entre pas (ADR-0124)
    await call('declareArtisticElements', {
      competitionId: id,
      performanceId,
      elements: [{ type: 'full_cell', cells: [4], baseValue: 2, label: 'Jean Dupont' }],
      note: 'texte libre',
      format: 'solo_short',
    });
    const [declared] = db.eventLog
      .getSince(id)
      .filter(e => e.type === ARTISTIC_EVENT.elementsDeclared)
      .reverse() as unknown as Array<{ payload: unknown }>;
    expect(declared.payload).toEqual({
      performanceId,
      elements: [{ elementId: 'e1', type: 'full_cell', cells: [4], baseValue: 2 }],
      format: 'solo_short',
    });
    await call('submitArtisticBallot', {
      competitionId: id,
      performanceId,
      program: 'single',
      judgeId: 'J1',
      phrases: [{ phraseId: 'e1', difficulty: 'simple', mark: 70 }],
      criteria: {
        composition: 2,
        musicality: 2,
        interpretation: 2,
        flow: 2,
        visualSpace: 2,
      },
    });
    await expect(declare(2)).rejects.toMatchObject({ code: 'artistic_elements_locked' });
    const state = await call('getArtisticState', { competitionId: id });
    expect(state.performances[0].elements).toHaveLength(1);
    expect(state.performances[0].canDeclareElements).toBe(false);
    expect(state.performances[0].format).toBe('solo_short');
    expect(state.performances[0].score.final).toBeCloseTo(11.4);
    expect(state.performances[0].score.provisional).toBe(true);
  });

  it('éléments annoncés : clôture, carton, feuilles et exports réutilisés (ADR-0124)', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-art-proposal-2026' });
    const { performanceId } = await call('registerArtisticPerformance', {
      competitionId: id,
      title: 'Duo',
      fencerIds: [],
    });
    const base = { competitionId: id, performanceId };
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['J1'] });
    await call('declareArtisticElements', {
      ...base,
      elements: [{ type: 'full_cell', cells: [1], baseValue: 2 }],
    });
    await call('submitArtisticBallot', {
      ...base,
      program: 'single',
      judgeId: 'J1',
      phrases: [{ phraseId: 'e1', difficulty: 'simple', mark: 100 }],
      criteria: { composition: 3, musicality: 3, interpretation: 3, flow: 3, visualSpace: 3 },
    });
    await call('closeArtisticBallot', { ...base, program: 'single', judgeId: 'J1' });
    const { incidentId } = await call('reportArtisticPenalty', {
      ...base,
      program: 'single',
      phraseId: 'e1',
      color: 'red',
      reason: 'fall',
      authorId: 'J1',
    });
    await call('decideArtisticIncident', {
      ...base,
      incidentId,
      accepted: true,
      authorityId: 'dt',
    });
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated']) {
      await call('changeArtisticPerformanceStatus', { ...base, status });
    }
    const report = await call('getArtisticReport', { competitionId: id });
    expect(report.rows[0]).toMatchObject({ rank: 1, penaltyTotal: 1, provisional: true });
    expect(report.rows[0].final).toBeCloseTo(16);
    const file = await call('getArtisticResultsFile', { competitionId: id, format: 'csv' });
    expect(Buffer.from(file.content, 'base64').toString('utf8')).toContain('Duo');
    // ADR-0088 : le rejeu sportif ignore la déclaration comme les autres faits artistiques
    const events = db.eventLog.getSince(id);
    expect(events.map(e => e.type)).toContain(ARTISTIC_EVENT.elementsDeclared);
    expect(projectCompetition(events as never).rounds).toHaveLength(0);
  });

  it('éléments annoncés : refus selon le profil et l’état de la prestation (ADR-0124)', async () => {
    const setup = async (profileId: string) => {
      const id = competition();
      await call('setArtisticProfile', { competitionId: id, profileId });
      const { performanceId } = await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'Solo',
        fencerIds: [],
      });
      const declare = () =>
        call('declareArtisticElements', { competitionId: id, performanceId, elements: [] });
      const to = async (...steps: string[]) => {
        for (const status of steps) {
          await call('changeArtisticPerformanceStatus', {
            competitionId: id,
            performanceId,
            status,
          });
        }
      };
      return { declare, to };
    };
    const other = await setup('laser-asl-ffe-2026-2027');
    await expect(other.declare()).rejects.toMatchObject({ code: 'artistic_elements_unavailable' });
    const started = await setup('laser-art-proposal-2026');
    await started.to('called', 'ready', 'running');
    await expect(started.declare()).rejects.toMatchObject({ code: 'artistic_elements_locked' });
    const closed = await setup('laser-art-proposal-2026');
    await closed.to('withdrawn');
    await expect(closed.declare()).rejects.toMatchObject({ code: 'artistic_performance_closed' });
  });

  it('refuse N3, profil inconnu et prestation sans profil', async () => {
    const id = competition();
    await expect(
      call('setArtisticProfile', {
        competitionId: id,
        profileId: 'laser-asl-ffe-2026-2027',
        n3Enabled: true,
      })
    ).rejects.toMatchObject({ code: 'artistic_config_refused' });
    await expect(
      call('setArtisticProfile', { competitionId: id, profileId: 'nope' })
    ).rejects.toMatchObject({ code: 'artistic_profile_unknown' });
    await expect(
      call('registerArtisticPerformance', {
        competitionId: id,
        title: 'T',
        order: 1,
        fencerIds: [],
      })
    ).rejects.toMatchObject({ code: 'artistic_profile_not_set' });
  });

  it('laser : bulletins, note finale, pénalité décidée, classement', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1', 'j2'] });
    const a = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'A',
        order: 1,
        fencerIds: ['f1'],
      })
    ).performanceId;
    const b = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'B',
        order: 2,
        fencerIds: ['f2'],
      })
    ).performanceId;
    for (const [perf, mark] of [
      [a, 10],
      [b, 6],
    ] as const) {
      for (const judgeId of ['j1', 'j2']) {
        await call('submitArtisticBallot', {
          competitionId: id,
          performanceId: perf,
          program: 'single',
          judgeId,
          phrases: phrases(mark),
          criteria: CRIT,
        });
      }
    }
    let state = await call('getArtisticState', { competitionId: id });
    // N1 = (10×1 + 10×0,8)/2 = 9 ; N2 = 8 ; NFJ = 26
    expect(state.performances[0].score.final).toBeCloseTo(26, 9);
    expect(state.ranking.map((r: any) => r.id)).toEqual([a, b]);
    await call('decideArtisticPenalty', { competitionId: id, performanceId: a, points: 1 });
    state = await call('getArtisticState', { competitionId: id });
    expect(state.performances[0].score.final).toBeCloseTo(25, 9);
  });

  it('bulletin : version incrémentée, brouillon ≠ zéro, juge hors jury et programme refusés', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1'] });
    const p = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'A',
        order: 1,
        fencerIds: [],
      })
    ).performanceId;
    const base = {
      competitionId: id,
      performanceId: p,
      program: 'single',
      judgeId: 'j1',
      criteria: CRIT,
    };
    expect(
      (await call('submitArtisticBallot', { ...base, phrases: phrases(null) })).ballotVersion
    ).toBe(1);
    let s = await call('getArtisticState', { competitionId: id });
    expect(s.performances[0].score.status).toBe('incomplete');
    expect(s.performances[0].score.final).toBeNull();
    expect(
      (await call('submitArtisticBallot', { ...base, phrases: phrases(0) })).ballotVersion
    ).toBe(2);
    s = await call('getArtisticState', { competitionId: id });
    expect(s.performances[0].score.status).toBe('complete');
    // anciennes versions conservées au journal
    const versions = db.eventLog
      .getSince(id)
      .filter(e => e.type === 'ArtisticBallotSubmitted')
      .map(e => (e.payload as { ballotVersion: number }).ballotVersion);
    expect(versions).toEqual([1, 2]);
    await expect(
      call('submitArtisticBallot', { ...base, judgeId: 'x', phrases: phrases(1) })
    ).rejects.toMatchObject({ code: 'artistic_judge_not_in_jury' });
    await expect(
      call('submitArtisticBallot', { ...base, program: 'free', phrases: phrases(1) })
    ).rejects.toMatchObject({ code: 'artistic_program_invalid' });
  });

  it('profil figé après la première prestation ; états une étape à la fois ; validée = fermée', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    const p = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'A',
        order: 1,
        fencerIds: [],
      })
    ).performanceId;
    await expect(
      call('setArtisticProfile', { competitionId: id, profileId: 'classical-ffe-2024-v4.1' })
    ).rejects.toMatchObject({ code: 'artistic_profile_locked' });
    await expect(
      call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: p,
        status: 'finished',
      })
    ).rejects.toMatchObject({ code: 'artistic_status_refused' });
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated']) {
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: p,
        status,
      });
    }
    await expect(
      call('submitArtisticBallot', {
        competitionId: id,
        performanceId: p,
        program: 'single',
        judgeId: 'j1',
        phrases: phrases(1),
        criteria: CRIT,
      })
    ).rejects.toMatchObject({ code: 'artistic_performance_closed' });
    await expect(
      call('decideArtisticPenalty', { competitionId: id, performanceId: p, points: 1 })
    ).rejects.toMatchObject({ code: 'artistic_performance_closed' });
  });

  it('sans jury composé, aucun bulletin', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    const p = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'A',
        order: 1,
        fencerIds: [],
      })
    ).performanceId;
    await expect(
      call('submitArtisticBallot', {
        competitionId: id,
        performanceId: p,
        program: 'single',
        judgeId: 'j1',
        phrases: phrases(1),
        criteria: CRIT,
      })
    ).rejects.toMatchObject({ code: 'artistic_judge_not_in_jury' });
  });

  it('profil : même repose refusée après la première prestation', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('registerArtisticPerformance', {
      competitionId: id,
      title: 'A',
      order: 1,
      fencerIds: [],
    });
    await expect(
      call('setArtisticProfile', {
        competitionId: id,
        profileId: 'laser-asl-ffe-2026-2027',
        dropExtremes: true,
      })
    ).rejects.toMatchObject({ code: 'artistic_profile_locked' });
  });

  it('dryRun n’écrit rien ; le rejeu sportif ignore les événements artistiques', async () => {
    const id = competition();
    await call('setArtisticProfile', {
      competitionId: id,
      profileId: 'laser-asl-ffe-2026-2027',
      dryRun: true,
    });
    expect(db.eventLog.getSince(id)).toHaveLength(0);
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1'] });
    const p = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'A',
        order: 1,
        fencerIds: [],
      })
    ).performanceId;
    await call('submitArtisticBallot', {
      competitionId: id,
      performanceId: p,
      program: 'single',
      judgeId: 'j1',
      phrases: phrases(1),
      criteria: CRIT,
    });
    await call('closeArtisticBallot', {
      competitionId: id,
      performanceId: p,
      program: 'single',
      judgeId: 'j1',
    });
    await call('decideArtisticPenalty', { competitionId: id, performanceId: p, points: 1 });
    await call('changeArtisticPerformanceStatus', {
      competitionId: id,
      performanceId: p,
      status: 'called',
    });
    // Départage du jury (docs/adr/0127 § 12) : ignoré lui aussi par le rejeu sportif
    const journal = db.eventLog.getSince(id);
    const tie = {
      ...journal[journal.length - 1],
      type: ARTISTIC_EVENT.tieDecided,
      payload: { performanceIds: [p, 'autre'], authorityId: 'dt', schemaVersion: 1 },
    };
    expect(projectCompetition([...journal, tie] as never)).toEqual(
      projectCompetition(journal as never)
    );
    // Ordre de passage (docs/adr/0127 § 5) : de même
    const order = {
      ...tie,
      type: ARTISTIC_EVENT.runningOrderSet,
      payload: { performanceIds: [p] },
    };
    expect(projectCompetition([...journal, order] as never)).toEqual(
      projectCompetition(journal as never)
    );
    // Vote collégial (docs/adr/0127 § 11) : de même
    const fault = { performanceId: p, program: 'single', phraseId: null, reason: 'other' };
    const voice = { incidentId: 'inc:single:-:other', judgeId: 'j1', choice: 'for' };
    const voted = [
      { ...tie, type: ARTISTIC_EVENT.voteOpened, payload: fault },
      { ...tie, type: ARTISTIC_EVENT.voteCast, payload: { performanceId: p, ...voice } },
    ];
    expect(projectCompetition([...journal, ...voted] as never)).toEqual(
      projectCompetition(journal as never)
    );
    // Chorégraphie déclarée (docs/adr/0127 § 4) : de même
    const declared = {
      ...tie,
      type: ARTISTIC_EVENT.choreographyDeclared,
      payload: {
        performanceId: p,
        declared: { durationMs: null, oppositionMs: null, phrases: 0, fighters: 0 },
      },
    };
    expect(projectCompetition([...journal, declared] as never)).toEqual(
      projectCompetition(journal as never)
    );
    // Passage (docs/adr/0127 § 6) : de même
    const passage = {
      ...tie,
      type: ARTISTIC_EVENT.passageStatusChanged,
      payload: { performanceId: p, program: 'free', status: 'called' },
    };
    expect(projectCompetition([...journal, passage] as never)).toEqual(
      projectCompetition(journal as never)
    );
    // 7 types de l'ADR-0088 déjà posés ; le 8e (relevé de temps) est ajouté ensuite
    expect(new Set(db.eventLog.getSince(id).map(e => e.type)).size).toBe(7);
    const facts = projectCompetition(db.eventLog.getSince(id) as never);
    expect(Object.keys(ARTISTIC_EVENT)).toHaveLength(21);
    expect(facts.rounds).toHaveLength(0);
  });

  it('numéro de passage attribué à la suite, étape suivante donnée par le moteur', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('registerArtisticPerformance', { competitionId: id, title: 'A', fencerIds: [] });
    const b = (
      await call('registerArtisticPerformance', { competitionId: id, title: 'B', fencerIds: [] })
    ).performanceId;
    await call('changeArtisticPerformanceStatus', {
      competitionId: id,
      performanceId: b,
      status: 'called',
    });
    const s = await call('getArtisticState', { competitionId: id });
    expect(s.performances.map((p: any) => [p.title, p.order, p.nextStatus])).toEqual([
      ['A', 1, 'called'],
      ['B', 2, 'ready'],
    ]);
  });

  it('prestation interrompue : étape suivante = reprise', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    const p = (
      await call('registerArtisticPerformance', { competitionId: id, title: 'A', fencerIds: [] })
    ).performanceId;
    for (const status of ['called', 'ready', 'running', 'interrupted']) {
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: p,
        status,
      });
    }
    const s = await call('getArtisticState', { competitionId: id });
    expect(s.performances[0].nextStatus).toBe('running');
  });

  it('bulletin relu : version 0 vide, phrases et annotation « manquante » conservées', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1', 'j2'] });
    const p = (
      await call('registerArtisticPerformance', { competitionId: id, title: 'A', fencerIds: [] })
    ).performanceId;
    const q = { competitionId: id, performanceId: p, program: 'single', judgeId: 'j1' };
    expect(await call('getArtisticBallot', q)).toEqual({
      ballotVersion: 0,
      closed: false,
      phrases: [],
      criteria: {},
      reports: [],
      votes: [],
    });
    await call('submitArtisticBallot', {
      ...q,
      phrases: [
        { phraseId: 'p1', difficulty: 'simple', mark: 7 },
        { phraseId: 'p2', difficulty: 'complex', mark: 0, missing: true },
        { phraseId: 'p3', difficulty: 'simple', mark: null },
      ],
      criteria: { story: 5, scenography: null },
    });
    const b = await call('getArtisticBallot', q);
    expect(b.ballotVersion).toBe(1);
    expect(b.phrases[1]).toEqual({ phraseId: 'p2', difficulty: 'complex', mark: 0, missing: true });
    expect(b.phrases[2].mark).toBeNull();
    expect(b.criteria).toEqual({ story: 5, scenography: null });
    // l'autre juge ne voit pas la feuille de j1 comme la sienne
    expect((await call('getArtisticBallot', { ...q, judgeId: 'j2' })).ballotVersion).toBe(0);
  });

  it('profils : barème de saisie exposé', async () => {
    const laser = (await call('listArtisticProfiles', {})).find(
      (x: any) => x.id === 'laser-asl-ffe-2026-2027'
    );
    expect(laser.difficultyCoefficients).toEqual({ simple: 0.8, complex: 0.9, advanced: 1 });
    expect(laser.phraseMax).toBe(10);
    expect(laser.artisticCriterionMax).toBe(10);
  });

  it('annotation « manquante » : même note finale qu’un zéro simple', async () => {
    const scoreOf = async (missing: boolean) => {
      const id = competition();
      await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
      await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1'] });
      const p = (
        await call('registerArtisticPerformance', { competitionId: id, title: 'A', fencerIds: [] })
      ).performanceId;
      await call('submitArtisticBallot', {
        competitionId: id,
        performanceId: p,
        program: 'single',
        judgeId: 'j1',
        phrases: [
          { phraseId: 'p1', difficulty: 'simple', mark: 8 },
          { phraseId: 'p2', difficulty: 'simple', mark: 0, ...(missing ? { missing: true } : {}) },
        ],
        criteria: CRIT,
      });
      return (await call('getArtisticState', { competitionId: id })).performances[0].score;
    };
    const [a, b] = [await scoreOf(false), await scoreOf(true)];
    expect(b.final).toBe(a.final);
    expect(b.status).toBe('complete');
  });

  it('clôture du bulletin : refusée si inconnu ou incomplet, versionnée, rouverte par une correction', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1', 'j2'] });
    const p = (
      await call('registerArtisticPerformance', { competitionId: id, title: 'A', fencerIds: [] })
    ).performanceId;
    const q = { competitionId: id, performanceId: p, program: 'single', judgeId: 'j1' };
    await expect(call('closeArtisticBallot', q)).rejects.toMatchObject({
      code: 'artistic_ballot_not_found',
    });
    await call('submitArtisticBallot', {
      ...q,
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: null }],
      criteria: CRIT,
    });
    await expect(call('closeArtisticBallot', q)).rejects.toMatchObject({
      code: 'artistic_ballot_incomplete',
    });
    await call('submitArtisticBallot', {
      ...q,
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 7 }],
      criteria: CRIT,
    });
    expect((await call('closeArtisticBallot', { ...q, dryRun: true })).dryRun).toBe(true);
    expect((await call('getArtisticBallot', q)).closed).toBe(false);
    const scoreBeforeClose = (await call('getArtisticState', { competitionId: id })).performances[0]
      .score;
    expect((await call('closeArtisticBallot', q)).ballotVersion).toBe(2);
    expect((await call('getArtisticBallot', q)).closed).toBe(true);
    // idem : sans effet, aucun second événement
    await call('closeArtisticBallot', q);
    const closedEvents = () =>
      db.eventLog.getSince(id).filter(e => e.type === 'ArtisticBallotClosed').length;
    expect(closedEvents()).toBe(1);
    let s = await call('getArtisticState', { competitionId: id });
    expect(s.performances[0].ballots[0].closed).toBe(true);
    // le calcul ne dépend pas de la clôture : même note qu'avant la clôture
    const before = s.performances[0].score.judges[0].n1;
    expect(scoreBeforeClose).toEqual(s.performances[0].score);
    // correction : version 3, plus clôturé
    await call('submitArtisticBallot', {
      ...q,
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 8 }],
      criteria: CRIT,
    });
    expect((await call('getArtisticBallot', q)).closed).toBe(false);
    s = await call('getArtisticState', { competitionId: id });
    expect(s.performances[0].ballots[0].closed).toBe(false);
    expect(s.performances[0].score.judges[0].n1).not.toBe(before);
    // l'autre juge n'est pas touché ; clôture refusée une fois la prestation validée
    expect((await call('getArtisticBallot', { ...q, judgeId: 'j2' })).closed).toBe(false);
    await call('closeArtisticBallot', q);
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated']) {
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: p,
        status,
      });
    }
    await expect(call('closeArtisticBallot', q)).rejects.toMatchObject({
      code: 'artistic_performance_closed',
    });
    // rejeu identique : la clôture se reconstruit du journal
    expect(closedEvents()).toBe(2);
  });

  it('clôture refusée pour une prestation publiée, retirée, exclue ou annulée ; la note ne bouge pas', async () => {
    for (const exit of ['withdrawn', 'excluded', 'cancelled', 'published']) {
      const id = competition();
      await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
      await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1'] });
      const p = (
        await call('registerArtisticPerformance', { competitionId: id, title: 'A', fencerIds: [] })
      ).performanceId;
      const q = { competitionId: id, performanceId: p, program: 'single', judgeId: 'j1' };
      await call('submitArtisticBallot', {
        ...q,
        phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 7 }],
        criteria: CRIT,
      });
      const path =
        exit === 'published'
          ? ['called', 'ready', 'running', 'finished', 'deliberating', 'validated', 'published']
          : [exit];
      for (const status of path) {
        await call('changeArtisticPerformanceStatus', {
          competitionId: id,
          performanceId: p,
          status,
        });
      }
      const noteBefore = (await call('getArtisticState', { competitionId: id })).performances[0]
        .score;
      await expect(call('closeArtisticBallot', q)).rejects.toMatchObject({
        code: 'artistic_performance_closed',
      });
      expect((await call('getArtisticState', { competitionId: id })).performances[0].score).toEqual(
        noteBefore
      );
    }
  });

  describe('chronométrage laser (#2313)', () => {
    const setup = async (category?: string, profileId = 'laser-asl-ffe-2026-2027') => {
      const id = competition();
      await call('setArtisticProfile', { competitionId: id, profileId });
      const p = (
        await call('registerArtisticPerformance', {
          competitionId: id,
          title: 'A',
          fencerIds: [],
          ...(category ? { category } : {}),
        })
      ).performanceId;
      return { id, p, base: { competitionId: id, performanceId: p } };
    };

    afterEach(() => vi.useRealTimers());

    it('relevés sur l’horloge du moteur : durée, opposition, chrono qui survit à un rafraîchissement', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
      const { base } = await setup('duel');
      const mark = (kind: string, extra: object = {}) =>
        call('markArtisticTime', { ...base, timekeeperId: 'T1', kind, ...extra });
      await mark('performance_start');
      vi.advanceTimersByTime(10_000);
      await mark('opposition_start', { fighters: 2 });
      vi.advanceTimersByTime(60_000);
      await mark('opposition_stop');
      // « rafraîchissement » : relecture en cours de performance, sans retour à zéro
      vi.advanceTimersByTime(20_000);
      let t = await call('getArtisticTiming', base);
      expect(t.timekeepers[0]).toMatchObject({
        state: 'running',
        durationMs: 90_000,
        oppositionMs: 65_000,
      });
      expect(t.serverNow).toBe(Date.parse('2026-12-17T10:01:30Z'));
      expect(t.timekeepers[0].violations).toEqual([]);
      vi.advanceTimersByTime(90_000);
      await mark('performance_end');
      t = await call('getArtisticTiming', base);
      const k = t.timekeepers[0];
      expect(k).toMatchObject({ state: 'ended', durationMs: 180_000, oppositionMs: 65_000 });
      // 65 s sur 180 s = 36 % < 60 % : proposition, aucun point déduit
      expect(k.violations.map((v: any) => v.kind)).toEqual(['opposition_low']);
      expect(k.proposals[0]).toMatchObject({ decisionId: 'time:opposition_low:T1', points: 4 });
      expect(t.provisional).toBe(true);
      const s = await call('getArtisticState', { competitionId: base.competitionId });
      expect(s.performances[0].category).toBe('duel');
      expect(s.performances[0].penalties).toEqual([]);
      expect(s.performances[0].penalties).toHaveLength(0);
    });

    it('séquence refusée, sans catégorie ou profil sans chronométrage refusés', async () => {
      const { base } = await setup('duel');
      const mark = (kind: string, timekeeperId = 'T1') =>
        call('markArtisticTime', { ...base, timekeeperId, kind });
      await expect(mark('performance_end')).rejects.toMatchObject({
        code: 'artistic_time_mark_invalid',
      });
      await mark('performance_start');
      await expect(mark('performance_start')).rejects.toMatchObject({
        code: 'artistic_time_mark_invalid',
      });
      // un autre chronométreur a sa propre séquence
      await mark('performance_start', 'T2');
      const none = await setup();
      await expect(
        call('markArtisticTime', { ...none.base, timekeeperId: 'T1', kind: 'performance_start' })
      ).rejects.toMatchObject({ code: 'artistic_timing_unavailable' });
      const classical = await setup(undefined, 'classical-ffe-2024-v4.1');
      await expect(
        call('markArtisticTime', {
          ...classical.base,
          timekeeperId: 'T1',
          kind: 'performance_start',
        })
      ).rejects.toMatchObject({ code: 'artistic_timing_unavailable' });
    });

    it('profil classique même avec catégorie : refusé ; un « at » envoyé par le client est ignoré', async () => {
      const classical = await setup('duel', 'classical-ffe-2024-v4.1');
      await expect(
        call('markArtisticTime', {
          ...classical.base,
          timekeeperId: 'T1',
          kind: 'performance_start',
        })
      ).rejects.toMatchObject({ code: 'artistic_timing_unavailable' });
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
      const { base } = await setup('duel');
      const out = await call('markArtisticTime', {
        ...base,
        timekeeperId: 'T1',
        kind: 'performance_start',
        at: 5,
      } as never);
      expect(out.at).toBe(Date.parse('2026-12-17T10:00:00Z'));
    });

    it('annulation : « last » retire le dernier relevé, « all » remet à zéro, le journal garde tout', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-30T10:00:00Z'));
      const { base } = await setup('duel');
      const one = { ...base, timekeeperId: 'T1' };
      const sheets = async () => (await call('getArtisticTiming', base)).timekeepers;
      await expect(call('voidArtisticTimeMarks', { ...one, scope: 'last' })).rejects.toMatchObject({
        code: 'artistic_time_mark_invalid',
      });
      await call('markArtisticTime', { ...one, kind: 'performance_start' });
      await call('markArtisticTime', { ...base, timekeeperId: 'T2', kind: 'performance_start' });
      vi.advanceTimersByTime(30_000);
      await call('markArtisticTime', { ...one, kind: 'performance_end' });
      await call('voidArtisticTimeMarks', { ...one, scope: 'last' });
      vi.advanceTimersByTime(30_000);
      expect((await sheets())[0]).toMatchObject({ state: 'running', durationMs: 60_000 });
      await call('voidArtisticTimeMarks', { ...one, scope: 'all' });
      expect((await sheets()).map((k: any) => k.timekeeperId)).toEqual(['T2']);
    });

    it('saisie à la main : retenue telle quelle, mêmes contrôles, refusée avec relevés actifs', async () => {
      const { base } = await setup('duel');
      const one = { ...base, timekeeperId: 'T1' };
      const enter = (durationMs: number, oppositionMs: number) =>
        call('setArtisticTime', { ...one, durationMs, oppositionMs });
      const invalid = { code: 'artistic_time_mark_invalid' };
      await expect(enter(1_000, 2_000)).rejects.toMatchObject(invalid);
      await enter(180_000, 65_000);
      let t = await call('getArtisticTiming', base);
      expect(t.timekeepers[0]).toMatchObject({
        state: 'ended',
        manual: true,
        durationMs: 180_000,
        oppositionMs: 65_000,
      });
      expect(t.timekeepers[0].proposals[0]).toMatchObject({
        decisionId: 'time:opposition_low:T1',
        points: 4,
      });
      await expect(enter(180_000, 65_000)).rejects.toMatchObject(invalid);
      await expect(
        call('markArtisticTime', { ...one, kind: 'performance_start' })
      ).rejects.toMatchObject(invalid);
      // une pénalité décidée survit à la correction ; le jury la remet à 0
      const decide = (points: number) =>
        call('decideArtisticPenalty', { ...base, decisionId: 'time:opposition_low:T1', points });
      const penalties = async () =>
        (await call('getArtisticState', { competitionId: base.competitionId })).performances[0]
          .penalties;
      await decide(4);
      await call('voidArtisticTimeMarks', { ...one, scope: 'last' });
      t = await call('getArtisticTiming', base);
      expect(t.timekeepers).toEqual([]);
      expect(await penalties()).toMatchObject([{ points: 4 }]);
      await decide(0);
      expect(await penalties()).toMatchObject([{ points: 0 }]);
      expect(await penalties()).toHaveLength(1);
    });

    it('corrections refusées sans chronométrage ou sur une prestation retirée', async () => {
      const none = await setup();
      const enter = (base: object) =>
        call('setArtisticTime', {
          ...(base as any),
          timekeeperId: 'T1',
          durationMs: 1_000,
          oppositionMs: 0,
        });
      await expect(enter(none.base)).rejects.toMatchObject({ code: 'artistic_timing_unavailable' });
      const { base } = await setup('duel');
      await call('changeArtisticPerformanceStatus', { ...base, status: 'withdrawn' });
      await expect(enter(base)).rejects.toMatchObject({ code: 'artistic_performance_closed' });
      await expect(
        call('voidArtisticTimeMarks', { ...base, timekeeperId: 'T1', scope: 'all' })
      ).rejects.toMatchObject({ code: 'artistic_performance_closed' });
    });

    it('corrections : dryRun sans écriture, journal conservé, rejeu sportif inchangé', async () => {
      const { id, base } = await setup('duel');
      const one = { ...base, timekeeperId: 'T1' };
      const types = () => db.eventLog.getSince(id).map(e => e.type);
      const entry = { ...one, durationMs: 1_000, oppositionMs: 0 };
      let before = types();
      await call('setArtisticTime', { ...entry, dryRun: true });
      expect(types()).toEqual(before);
      await call('setArtisticTime', entry);
      before = types();
      await call('voidArtisticTimeMarks', { ...one, scope: 'all', dryRun: true });
      expect(types()).toEqual(before);
      await call('voidArtisticTimeMarks', { ...one, scope: 'all' });
      expect(types()).toEqual([...before, ARTISTIC_EVENT.timeMarksVoided]);
      expect(types()).toContain(ARTISTIC_EVENT.timeEntered);
      const events = db.eventLog.getSince(id) as never[];
      const artistic = new Set<string>(Object.values(ARTISTIC_EVENT));
      // seule la révision (rang dans le journal) change
      const sport = (list: never[]) => ({ ...projectCompetition(list), revision: 0 });
      expect(sport(events)).toEqual(
        sport(events.filter((e: any) => !artistic.has(e.type)) as never[])
      );
    });

    it('saisie à la main en bataille : sans contrôle des combattants, divergence calculée', async () => {
      const { base } = await setup('battle');
      const enter = (timekeeperId: string, durationMs: number, oppositionMs: number) =>
        call('setArtisticTime', { ...base, timekeeperId, durationMs, oppositionMs });
      await enter('T1', 300_000, 180_000);
      await enter('T2', 302_000, 175_000);
      const t = await call('getArtisticTiming', base);
      expect(t.timekeepers[0]).toMatchObject({ oppositionMs: 180_000, violations: [] });
      expect(t.divergence).toEqual({ durationMs: 2_000, oppositionMs: 5_000 });
    });

    it('relevés divergents conservés côte à côte, jamais écrasés', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
      const { base } = await setup('duel');
      const mark = (t: string, kind: string) =>
        call('markArtisticTime', { ...base, timekeeperId: t, kind });
      await mark('T1', 'performance_start');
      vi.advanceTimersByTime(1_000);
      await mark('T2', 'performance_start');
      vi.advanceTimersByTime(179_000);
      await mark('T1', 'performance_end');
      vi.advanceTimersByTime(3_000);
      await mark('T2', 'performance_end');
      const t = await call('getArtisticTiming', base);
      expect(t.timekeepers.map((k: any) => [k.timekeeperId, k.durationMs])).toEqual([
        ['T1', 180_000],
        ['T2', 182_000],
      ]);
      expect(t.divergence).toEqual({ durationMs: 2_000, oppositionMs: 0 });
    });

    it('combattants engagés : bornes 1 et 20 acceptées, 0 et 21 refusées ; le rejeu sportif ignore les relevés', async () => {
      const { id, base } = await setup('battle');
      await call('markArtisticTime', { ...base, timekeeperId: 'T1', kind: 'performance_start' });
      const op = (fighters: number) =>
        call('markArtisticTime', {
          ...base,
          timekeeperId: 'T1',
          kind: 'opposition_start',
          fighters,
        });
      await expect(op(0)).rejects.toBeDefined();
      await expect(op(21)).rejects.toBeDefined();
      await op(20);
      await call('markArtisticTime', { ...base, timekeeperId: 'T1', kind: 'opposition_stop' });
      await op(1);
      const facts = projectCompetition(db.eventLog.getSince(id) as never);
      expect(facts.rounds).toHaveLength(0);
    });

    it('simulation (dryRun) et prestation sortie : rien n’est écrit', async () => {
      const { id, base } = await setup('duel');
      const out = await call('markArtisticTime', {
        ...base,
        timekeeperId: 'T1',
        kind: 'performance_start',
        dryRun: true,
      });
      expect(out).toMatchObject({ dryRun: true, at: null });
      expect(db.eventLog.getSince(id).filter(e => e.type === 'ArtisticTimeMarked')).toHaveLength(0);
      await call('changeArtisticPerformanceStatus', { ...base, status: 'cancelled' });
      await expect(
        call('markArtisticTime', { ...base, timekeeperId: 'T1', kind: 'performance_start' })
      ).rejects.toMatchObject({ code: 'artistic_performance_closed' });
    });
  });

  describe('import d’un .chore (docs/adr/0089)', () => {
    const fighter = (id: number, license: string) =>
      `<Combattant><ID>${id}</ID><Nom>SECRET${id}</Nom><Prenom>Prenom${id}</Prenom><NumeroLicence>${license}</NumeroLicence></Combattant>`;
    const chore = (extra = '', title = 'Duel des ombres') =>
      Buffer.from(
        `<?xml version="1.0" encoding="utf-8"?><ProjetChoregraphique><Titre>${title}</Titre>` +
          `<NomDuClub>CLUBSECRET</NomDuClub><Intrigue>INTRIGUESECRETE</Intrigue>` +
          `<Duree>03m:00s</Duree><DureeOposition>01m:50s</DureeOposition>` +
          `<ListeCombattants>${fighter(1, '123456')}${fighter(2, '999999')}</ListeCombattants>` +
          `<ChoregraphieSections><PhraseDArmes><Numero>1</Numero><ListeActions/></PhraseDArmes></ChoregraphieSections>` +
          `${extra}</ProjetChoregraphique>`,
        'utf8'
      ).toString('base64');

    const setup = async () => {
      const id = competition();
      await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
      db.addFencer(id, {
        lastName: 'DUPONT',
        firstName: 'Jean',
        gender: Gender.MALE,
        club: 'ASL',
        license: '123456',
      } as never);
      return id;
    };

    it('inscrit la prestation : titre, catégorie, valeurs déclarées, tireur retrouvé par licence', async () => {
      const id = await setup();
      const fencerId = db.getFencersByCompetition(id)[0].id;
      const out = await call('importArtisticChoreography', {
        competitionId: id,
        content: chore(),
      });
      expect(out).toMatchObject({
        dryRun: false,
        title: 'Duel des ombres',
        category: 'duel',
        matchedFighters: 1,
        unmatchedFighters: 1,
        warnings: ['fighters_unmatched'],
        declared: { durationMs: 180_000, oppositionMs: 110_000, phrases: 1, fighters: 2 },
      });
      const s = await call('getArtisticState', { competitionId: id });
      expect(s.performances[0]).toMatchObject({
        title: 'Duel des ombres',
        category: 'duel',
        fencerIds: [fencerId],
        declared: { durationMs: 180_000, phrases: 1, fighters: 2 },
      });
      // le chronométrage est disponible sans autre geste
      const t = await call('getArtisticTiming', {
        competitionId: id,
        performanceId: out.performanceId,
      });
      expect(t.category).toBe('duel');
    });

    it('ni tireur créé, ni note, ni pénalité, ni proposition modifiés ; passe à la suite', async () => {
      const id = await setup();
      const before = db.getFencersByCompetition(id).length;
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'Première',
        fencerIds: [],
      });
      const out = await call('importArtisticChoreography', { competitionId: id, content: chore() });
      expect(db.getFencersByCompetition(id)).toHaveLength(before);
      const s = await call('getArtisticState', { competitionId: id });
      const imported = s.performances.find((p: any) => p.performanceId === out.performanceId);
      expect(imported.order).toBe(2);
      expect(imported.penalties).toEqual([]);
      expect(imported.score.final ?? null).toBeNull();
      const t = await call('getArtisticTiming', {
        competitionId: id,
        performanceId: out.performanceId,
      });
      expect(t.timekeepers).toEqual([]);
      expect(t.divergence).toBeNull();
    });

    it('valeurs déclarées hors règle (10 s) : ni proposition, ni pénalité, ni violation', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
      const id = await setup();
      const short = Buffer.from(
        '<ProjetChoregraphique><Titre>Court</Titre><Duree>10s</Duree><DureeOposition>1s</DureeOposition>' +
          `<ListeCombattants>${fighter(1, '123456')}${fighter(2, '9')}</ListeCombattants></ProjetChoregraphique>`
      ).toString('base64');
      const out = await call('importArtisticChoreography', { competitionId: id, content: short });
      const base = { competitionId: id, performanceId: out.performanceId };
      const mark = (kind: string) =>
        call('markArtisticTime', { ...base, timekeeperId: 'T1', kind });
      await mark('performance_start');
      vi.advanceTimersByTime(180_000);
      await mark('performance_end');
      const t = await call('getArtisticTiming', base);
      // durée mesurée 180 s : conforme à la règle du duel, malgré les 10 s déclarées
      expect(t.timekeepers[0].violations.map((v: any) => v.kind)).not.toContain('duration_short');
      expect(t.timekeepers[0].proposals.map((p: any) => p.violation)).not.toContain(
        'duration_short'
      );
      const s = await call('getArtisticState', { competitionId: id });
      expect(s.performances[0].penalties).toEqual([]);
      expect(s.performances[0].declared.durationMs).toBe(10_000);
      vi.useRealTimers();
    });

    it('aucun nom ni licence du fichier n’entre dans le journal', async () => {
      const id = await setup();
      await call('importArtisticChoreography', { competitionId: id, content: chore() });
      const journal = JSON.stringify(db.eventLog.getSince(id));
      expect(journal).not.toContain('SECRET');
      expect(journal).not.toContain('CLUBSECRET');
      expect(journal).not.toContain('INTRIGUESECRETE');
      expect(journal).not.toContain('Prenom');
      expect(journal).not.toContain('999999');
    });

    it('Kata, difficulté, programme : déclarés dans l’état, sans note ; codes seuls au journal', async () => {
      const id = await setup();
      const seq = (n: number, tags: string) =>
        `<PhraseDArmes><Numero>${n}</Numero><DescriptionSection>TEXTESECRET</DescriptionSection>${tags}</PhraseDArmes>`;
      const kata = Buffer.from(
        '<ProjetChoregraphique><Titre>Kata</Titre><BpmDiscipline>laserTechnical</BpmDiscipline>' +
          `<ListeCombattants>${fighter(1, '123456')}</ListeCombattants><ChoregraphieSections>` +
          seq(1, '<BpmDifficulte>compound</BpmDifficulte><BpmProgramme>free</BpmProgramme>') +
          seq(2, '<BpmType>cell</BpmType><BpmForme>F2</BpmForme>') +
          seq(3, '<BpmType>connection</BpmType>') +
          seq(4, '<BpmType>cell</BpmType><BpmForme>F1</BpmForme>') +
          '</ChoregraphieSections></ProjetChoregraphique>'
      ).toString('base64');
      const declared = {
        durationMs: null,
        oppositionMs: null,
        phrases: 4,
        fighters: 1,
        phraseList: [{ difficulty: 'complex', program: 'free' }],
        cells: [
          { form: 'F2', connected: true },
          { form: 'F1', connected: false },
        ],
      };
      const out = await call('importArtisticChoreography', { competitionId: id, content: kata });
      expect(out).toMatchObject({
        category: null,
        matchedFighters: 1,
        warnings: ['kata_not_scored', 'duration_missing'],
        declared,
      });
      const [p] = (await call('getArtisticState', { competitionId: id })).performances;
      expect(p.declared).toEqual(declared);
      expect(p.ballots).toEqual([]);
      expect(p.score.final ?? null).toBeNull();
      expect(JSON.stringify(db.eventLog.getSince(id))).not.toContain('SECRET');
    });

    it('solo dans une épreuve classique : inscrit sans avertissement de Kata', async () => {
      const id = competition();
      await call('setArtisticProfile', { competitionId: id, profileId: 'classical-ffe-2024-v4.1' });
      const solo = Buffer.from(
        '<ProjetChoregraphique><Titre>Solo</Titre><Duree>90s</Duree>' +
          '<BpmDiscipline>artistic</BpmDiscipline>' +
          `<ListeCombattants>${fighter(1, '1')}</ListeCombattants></ProjetChoregraphique>`
      ).toString('base64');
      const out = await call('importArtisticChoreography', { competitionId: id, content: solo });
      expect(out).toMatchObject({ category: null, warnings: ['fighters_unmatched'] });
    });

    it('plusieurs fichiers : une prestation par fichier, à la suite ; un refus n’annule pas les autres', async () => {
      const id = await setup();
      const add = (content: string) =>
        call('importArtisticChoreography', { competitionId: id, content });
      await add(chore('', 'Un'));
      await expect(add('PEF1dHJlLz4=')).rejects.toMatchObject({ code: 'invalid_file' });
      await add(chore('', 'Deux'));
      const s = await call('getArtisticState', { competitionId: id });
      expect(s.performances.map((p: any) => [p.order, p.title])).toEqual([
        [1, 'Un'],
        [2, 'Deux'],
      ]);
    });

    it('simulation : rien n’est écrit ; titre de remplacement', async () => {
      const id = await setup();
      const dry = await call('importArtisticChoreography', {
        competitionId: id,
        content: chore(),
        title: 'Autre titre',
        dryRun: true,
      });
      expect(dry).toMatchObject({ dryRun: true, performanceId: null, title: 'Autre titre' });
      expect(
        db.eventLog.getSince(id).filter(e => e.type === 'ArtisticPerformanceRegistered')
      ).toHaveLength(0);
    });

    it('fichier illisible : invalid_file ; profil requis', async () => {
      const id = await setup();
      for (const bad of ['<Autre/>', '<ProjetChoregraphique>', 'pas du xml']) {
        await expect(
          call('importArtisticChoreography', {
            competitionId: id,
            content: Buffer.from(bad).toString('base64'),
          })
        ).rejects.toMatchObject({ code: 'invalid_file' });
      }
      const sans = competition();
      await expect(
        call('importArtisticChoreography', { competitionId: sans, content: chore() })
      ).rejects.toMatchObject({ code: 'artistic_profile_not_set' });
    });

    it('rejeu identique et ignoré par le rejeu sportif', async () => {
      const id = await setup();
      await call('importArtisticChoreography', { competitionId: id, content: chore() });
      const a = await call('getArtisticState', { competitionId: id });
      const b = await call('getArtisticState', { competitionId: id });
      expect(b).toEqual(a);
      expect(projectCompetition(db.eventLog.getSince(id) as never).rounds).toHaveLength(0);
    });
  });
});

d('délibération et cartons (docs/adr/0090)', () => {
  const setup = async (judges = ['j1', 'j2', 'j3']) => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: judges });
    const perf = (
      await call('registerArtisticPerformance', { competitionId: id, title: 'A', fencerIds: [] })
    ).performanceId;
    return { id, perf };
  };
  const report = (
    id: string,
    perf: string,
    authorId: string,
    extra: Record<string, unknown> = {}
  ) =>
    call('reportArtisticPenalty', {
      competitionId: id,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'involuntary_contact',
      authorId,
      ...extra,
    });
  const delib = (id: string, perf: string, extra: Record<string, unknown> = {}) =>
    call('getArtisticDeliberation', { competitionId: id, performanceId: perf, ...extra });

  it('signalement : 0 point tant que non décidé ; seuil laser = majorité', async () => {
    const { id, perf } = await setup();
    const r1 = await report(id, perf, 'j1');
    await report(id, perf, 'j1');
    let d1 = await delib(id, perf);
    expect(d1.threshold).toBe(2);
    expect(d1.incidents).toHaveLength(1);
    expect(d1.incidents[0].thresholdMet).toBe(false);
    expect(d1.counters.validatedPoints).toBe(0);
    await expect(
      call('decideArtisticIncident', {
        competitionId: id,
        performanceId: perf,
        incidentId: r1.incidentId,
        accepted: true,
        authorityId: 'dt',
      })
    ).rejects.toMatchObject({ code: 'artistic_incident_threshold_not_met' });
    await report(id, perf, 'j2');
    d1 = await delib(id, perf);
    expect(d1.incidents[0].thresholdMet).toBe(true);
    expect(d1.incidents[0].proposed).toMatchObject({ points: 0.5 });
    expect(d1.counters.validatedPoints).toBe(0);
    await call('decideArtisticIncident', {
      competitionId: id,
      performanceId: perf,
      incidentId: r1.incidentId,
      accepted: true,
      authorityId: 'dt',
    });
    d1 = await delib(id, perf);
    expect(d1.counters.validatedPoints).toBeCloseTo(0.5, 9);
    expect(d1.incidents[0].status).toBe('accepted');
  });

  it('rejet : aucune déduction ; motif libre exige des points', async () => {
    const { id, perf } = await setup(['j1', 'j2']);
    const a = await report(id, perf, 'j1');
    await report(id, perf, 'j2');
    await call('decideArtisticIncident', {
      competitionId: id,
      performanceId: perf,
      incidentId: a.incidentId,
      accepted: false,
      authorityId: 'dt',
    });
    expect((await delib(id, perf)).counters.validatedPoints).toBe(0);
    const o = await report(id, perf, 'j1', { reason: 'other', phraseId: null });
    await report(id, perf, 'j2', { reason: 'other', phraseId: null });
    await expect(
      call('decideArtisticIncident', {
        competitionId: id,
        performanceId: perf,
        incidentId: o.incidentId,
        accepted: true,
        authorityId: 'dt',
      })
    ).rejects.toMatchObject({ code: 'artistic_incident_points_required' });
  });

  it('refus : juge hors jury, motif inconnu, correction d’un autre juge, incident inconnu', async () => {
    const { id, perf } = await setup();
    await expect(report(id, perf, 'zz')).rejects.toMatchObject({
      code: 'artistic_judge_not_in_jury',
    });
    await expect(report(id, perf, 'j1', { reason: 'nope' })).rejects.toMatchObject({
      code: 'artistic_penalty_reason_invalid',
    });
    const r = await report(id, perf, 'j1');
    await expect(
      call('correctArtisticPenaltyReport', {
        competitionId: id,
        performanceId: perf,
        reportId: r.reportId,
        authorId: 'j2',
        withdrawn: true,
      })
    ).rejects.toMatchObject({ code: 'artistic_report_forbidden' });
    await expect(
      call('correctArtisticPenaltyReport', {
        competitionId: id,
        performanceId: perf,
        reportId: r.reportId,
        authorId: 'j1',
        reason: 'nope',
      })
    ).rejects.toMatchObject({ code: 'artistic_penalty_reason_invalid' });
    await expect(
      call('correctArtisticPenaltyReport', {
        competitionId: id,
        performanceId: perf,
        reportId: 'rep_x',
        authorId: 'j1',
        withdrawn: true,
      })
    ).rejects.toMatchObject({ code: 'artistic_report_not_found' });
    await expect(
      call('decideArtisticIncident', {
        competitionId: id,
        performanceId: perf,
        incidentId: 'inc:none',
        accepted: false,
        authorityId: 'dt',
      })
    ).rejects.toMatchObject({ code: 'artistic_incident_not_found' });
  });

  it('retrait d’un signalement : sous le seuil, pas de seconde pénalité au changement de couleur', async () => {
    const { id, perf } = await setup(['j1', 'j2']);
    const a = await report(id, perf, 'j1');
    const b = await report(id, perf, 'j2');
    await call('decideArtisticIncident', {
      competitionId: id,
      performanceId: perf,
      incidentId: a.incidentId,
      accepted: true,
      authorityId: 'dt',
    });
    await call('correctArtisticPenaltyReport', {
      competitionId: id,
      performanceId: perf,
      reportId: b.reportId,
      authorId: 'j2',
      color: 'red',
    });
    const d2 = await delib(id, perf);
    expect(d2.incidents).toHaveLength(1);
    expect(d2.counters.validatedPoints).toBeCloseTo(0.5, 9);
    await call('correctArtisticPenaltyReport', {
      competitionId: id,
      performanceId: perf,
      reportId: b.reportId,
      authorId: 'j2',
      withdrawn: true,
    });
    expect((await delib(id, perf)).incidents[0].thresholdMet).toBe(false);
  });

  it('prestation validée : signalement refusé ; réouverture seulement depuis validée', async () => {
    const { id, perf } = await setup(['j1']);
    await expect(
      call('reopenArtisticPerformance', {
        competitionId: id,
        performanceId: perf,
        reasonCode: 'judge_error',
        authorityId: 'dt',
      })
    ).rejects.toMatchObject({ code: 'artistic_reopen_refused' });
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated']) {
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: perf,
        status,
      });
    }
    await expect(report(id, perf, 'j1')).rejects.toBeTruthy();
    expect(
      (
        await call('reopenArtisticPerformance', {
          competitionId: id,
          performanceId: perf,
          reasonCode: 'judge_error',
          authorityId: 'dt',
          dryRun: true,
        })
      ).dryRun
    ).toBe(true);
    expect((await delib(id, perf)).status).toBe('validated');
    await call('reopenArtisticPerformance', {
      competitionId: id,
      performanceId: perf,
      reasonCode: 'judge_error',
      authorityId: 'dt',
    });
    expect((await delib(id, perf)).status).toBe('deliberating');
    await expect(report(id, perf, 'j1')).resolves.toBeTruthy();
  });

  it('indépendance : un juge sans bulletin clos ne voit pas les notes des pairs ; journal sans texte', async () => {
    const { id, perf } = await setup(['j1', 'j2']);
    const q = { competitionId: id, performanceId: perf, program: 'single' };
    for (const judgeId of ['j1', 'j2']) {
      await call('submitArtisticBallot', {
        ...q,
        judgeId,
        phrases: phrases(7),
        criteria: CRIT,
      });
    }
    await call('closeArtisticBallot', { ...q, judgeId: 'j1' });
    const mine = await delib(id, perf, { viewerJudgeId: 'j2' });
    expect(mine.viewerRestricted).toBe(true);
    expect(mine.counters.final).toBeNull();
    const outsider = await delib(id, perf, { viewerJudgeId: 'dt-unknown' });
    expect(outsider.viewerRestricted).toBe(false);
    expect(mine.judges.find((j: any) => j.judgeId === 'j1').scores).toBeNull();
    expect(mine.judges.find((j: any) => j.judgeId === 'j2').scores).not.toBeNull();
    const free = await delib(id, perf);
    expect(free.viewerRestricted).toBe(false);
    expect(free.counters.final).not.toBeNull();
    expect(free.judges.every((j: any) => j.scores !== null)).toBe(true);
    await report(id, perf, 'j1');
    const json = JSON.stringify(db.eventLog.getSince(id));
    expect(json).toContain('ArtisticPenaltyReported');
    expect(json).not.toContain('Chorégraphie');
  });

  it('rejeu identique, dryRun sans écriture, décision manuelle sur identifiant d’incident refusée', async () => {
    const { id, perf } = await setup(['j1']);
    const before = db.eventLog.getSince(id).length;
    const dry = await report(id, perf, 'j1', { dryRun: true });
    expect(dry).toMatchObject({ dryRun: true, reportId: null });
    expect(db.eventLog.getSince(id)).toHaveLength(before);
    const r = await report(id, perf, 'j1');
    await call('decideArtisticIncident', {
      competitionId: id,
      performanceId: perf,
      incidentId: r.incidentId,
      accepted: true,
      authorityId: 'dt',
    });
    const a = await call('getArtisticState', { competitionId: id });
    expect(await call('getArtisticState', { competitionId: id })).toEqual(a);
    await expect(
      call('decideArtisticPenalty', {
        competitionId: id,
        performanceId: perf,
        points: 1,
        decisionId: r.incidentId,
      })
    ).rejects.toMatchObject({ code: 'artistic_config_refused' });
    expect(projectCompetition(db.eventLog.getSince(id) as never).rounds).toHaveLength(0);
  });

  it('seconde décision : remplace la première ; rejet permis sous le seuil ; catalogue prime sur l’entrée', async () => {
    const { id, perf } = await setup(['j1', 'j2', 'j3']);
    const r = await report(id, perf, 'j1');
    const decide = (input: Record<string, unknown>) =>
      call('decideArtisticIncident', {
        competitionId: id,
        performanceId: perf,
        incidentId: r.incidentId,
        authorityId: 'dt',
        ...input,
      });
    // 1 signalement sur 3 : sous le seuil, rejet permis
    await decide({ accepted: false });
    await report(id, perf, 'j2');
    // catalogue : jaune 0,5 ; points et élimination fournis sont ignorés
    expect(await decide({ accepted: true, points: 9, eliminated: true })).toMatchObject({
      points: 0.5,
      eliminated: false,
    });
    expect((await delib(id, perf)).counters.validatedPoints).toBeCloseTo(0.5, 9);
    await decide({ accepted: true });
    expect((await delib(id, perf)).counters.validatedPoints).toBeCloseTo(0.5, 9);
    await decide({ accepted: false });
    expect((await delib(id, perf)).counters.validatedPoints).toBe(0);
    const d1 = await delib(id, perf);
    expect(d1.open).toBe(true);
    expect(d1.reasons.some((x: any) => x.code === 'other')).toBe(true);
  });

  it('prestation fermée (validée, publiée, retirée, exclue, annulée) : signalement, correction et décision refusés', async () => {
    const run = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'];
    for (const closing of [
      run,
      [...run, 'published'],
      ['withdrawn'],
      ['excluded'],
      ['cancelled'],
    ]) {
      const { id, perf } = await setup(['j1']);
      const r = await report(id, perf, 'j1');
      for (const status of closing) {
        await call('changeArtisticPerformanceStatus', {
          competitionId: id,
          performanceId: perf,
          status,
        });
      }
      const closed = { code: 'artistic_performance_closed' };
      await expect(report(id, perf, 'j1')).rejects.toMatchObject(closed);
      await expect(
        call('correctArtisticPenaltyReport', {
          competitionId: id,
          performanceId: perf,
          reportId: r.reportId,
          authorId: 'j1',
          withdrawn: true,
        })
      ).rejects.toMatchObject(closed);
      await expect(
        call('decideArtisticIncident', {
          competitionId: id,
          performanceId: perf,
          incidentId: r.incidentId,
          accepted: true,
          authorityId: 'dt',
        })
      ).rejects.toMatchObject(closed);
      expect((await delib(id, perf)).open).toBe(false);
      if (closing[closing.length - 1] === 'published') {
        await expect(
          call('reopenArtisticPerformance', {
            competitionId: id,
            performanceId: perf,
            reasonCode: 'protest',
            authorityId: 'dt',
          })
        ).rejects.toMatchObject({ code: 'artistic_reopen_refused' });
      }
    }
  });

  it('réouverture : seuls les 4 motifs fermés sont admis ; canReopen suit l’état', async () => {
    const { id, perf } = await setup(['j1']);
    expect((await delib(id, perf)).canReopen).toBe(false);
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated']) {
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: perf,
        status,
      });
    }
    expect((await delib(id, perf)).canReopen).toBe(true);
    await expect(
      call('reopenArtisticPerformance', {
        competitionId: id,
        performanceId: perf,
        reasonCode: 'libre',
        authorityId: 'dt',
      })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    for (const reasonCode of ['judge_error', 'entry_error', 'protest', 'other']) {
      await call('reopenArtisticPerformance', {
        competitionId: id,
        performanceId: perf,
        reasonCode,
        authorityId: 'dt',
      });
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: perf,
        status: 'validated',
      });
    }
  });

  it('pénalités de durée : hors catalogue, décidées par decideArtisticPenalty (time:) ; décision de carton non défaite par un retrait ultérieur', async () => {
    const { id, perf } = await setup(['j1', 'j2']);
    const reasons = (await delib(id, perf)).reasons.map((r: any) => r.code);
    expect(reasons.some((c: string) => /duration|opposition/.test(c))).toBe(false);
    await call('decideArtisticPenalty', {
      competitionId: id,
      performanceId: perf,
      points: 4,
      decisionId: 'time:opposition_low:T1',
    });
    expect((await delib(id, perf)).counters.validatedPoints).toBe(4);
    // décision acceptée à 2/2, puis un juge retire : la décision tient (l'autorité la rejette)
    const a = await report(id, perf, 'j1');
    const b = await report(id, perf, 'j2');
    await call('decideArtisticIncident', {
      competitionId: id,
      performanceId: perf,
      incidentId: a.incidentId,
      accepted: true,
      authorityId: 'dt',
    });
    await call('correctArtisticPenaltyReport', {
      competitionId: id,
      performanceId: perf,
      reportId: b.reportId,
      authorId: 'j2',
      withdrawn: true,
    });
    expect((await delib(id, perf)).counters.validatedPoints).toBeCloseTo(4.5, 9);
    expect((await delib(id, perf)).incidents[0].thresholdMet).toBe(false);
  });

  it('rapport typé : participants nommés, incidents tranchés seulement, portée respectée', async () => {
    const { id, perf } = await setup(['j1']);
    await call('submitArtisticBallot', {
      competitionId: id,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
      phrases: phrases(8),
      criteria: CRIT,
    });
    await call('reportArtisticPenalty', {
      competitionId: id,
      performanceId: perf,
      program: 'single',
      phraseId: null,
      color: 'yellow',
      reason: 'other',
      authorId: 'j1',
    });
    const none = await call('getArtisticReport', { competitionId: id });
    expect(none.rows).toEqual([]);
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: perf,
        status,
      });
    const validated = await call('getArtisticReport', { competitionId: id });
    expect(validated.scope).toBe('validated');
    expect(validated.rows).toHaveLength(1);
    // signalement non tranché : jamais dans le rapport
    expect(validated.rows[0].incidents).toEqual([]);
    expect(
      (await call('getArtisticReport', { competitionId: id, scope: 'published' })).rows
    ).toEqual([]);
  });

  it('fichier de résultats : portée publiée sans prestation non publiée, pénalités décidées, rejeu identique', async () => {
    const { id, perf } = await setup(['j1']);
    const other = (
      await call('registerArtisticPerformance', { competitionId: id, title: 'B', fencerIds: [] })
    ).performanceId;
    await call('submitArtisticBallot', {
      competitionId: id,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
      phrases: phrases(8),
      criteria: CRIT,
    });
    await call('decideArtisticPenalty', { competitionId: id, performanceId: perf, points: 1 });
    const path = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'];
    for (const status of path)
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: perf,
        status,
      });
    const text = async (format: string, scope?: string) => {
      const f = await call('getArtisticResultsFile', { competitionId: id, format, scope });
      return Buffer.from(f.content, 'base64').toString('utf8');
    };
    // validée mais non publiée : absente de la portée publiée, présente en validée
    expect(JSON.parse(await text('json', 'published')).rows).toEqual([]);
    const validated = JSON.parse(await text('json'));
    expect(validated.rows).toHaveLength(1);
    expect(validated.rows[0].penalties).toEqual([
      { id: expect.any(String), points: 1, eliminated: false },
    ]);
    expect(validated.rows[0].programs[0].judges[0].judgeId).toBe('j1');
    expect(await text('json')).toBe(await text('json'));
    // la prestation non validée n'apparaît jamais
    expect(JSON.stringify(validated)).not.toContain(other);
    const csv = await text('csv');
    expect(csv.startsWith('\uFEFFrang;passage;titre')).toBe(true);
    expect((await text('csv_detail')).startsWith('\uFEFF')).toBe(true);
    expect((await text('csv_detail')).split('\r\n')[1]).toContain(';single;j1;');
    const f = await call('getArtisticResultsFile', { competitionId: id, format: 'csv_detail' });
    expect(f.fileName).toMatch(/^Resultats_artistique-validated-detail_.*\.csv$/);
    await expect(
      call('getArtisticResultsFile', { competitionId: id, format: 'xml' })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });
});

d('fichiers de résultats : une épreuve, un classement (docs/adr/0091)', () => {
  it('deux épreuves ne fusionnent pas leur classement', async () => {
    const make = async (title: string) => {
      const id = competition();
      await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
      await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1'] });
      const perf = (
        await call('registerArtisticPerformance', { competitionId: id, title, fencerIds: [] })
      ).performanceId;
      await call('submitArtisticBallot', {
        competitionId: id,
        performanceId: perf,
        program: 'single',
        judgeId: 'j1',
        phrases: phrases(7),
        criteria: CRIT,
      });
      for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
        await call('changeArtisticPerformanceStatus', {
          competitionId: id,
          performanceId: perf,
          status,
        });
      return id;
    };
    const a = await make('Alpha');
    const b = await make('Beta');
    const rows = async (id: string) =>
      JSON.parse(
        Buffer.from(
          (await call('getArtisticResultsFile', { competitionId: id, format: 'json' })).content,
          'base64'
        ).toString('utf8')
      ).rows;
    expect((await rows(a)).map((r: any) => r.title)).toEqual(['Alpha']);
    expect((await rows(b)).map((r: any) => r.title)).toEqual(['Beta']);
    expect((await rows(a))[0].rank).toBe(1);
  });

  it('participants nommés par le moteur dans le CSV et le JSON', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1'] });
    db.addFencer(id, {
      lastName: 'DUPONT',
      firstName: 'Jean',
      gender: Gender.MALE,
      club: 'ASL',
    } as never);
    const fencerId = db.getFencersByCompetition(id)[0].id;
    const perf = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'Duel',
        fencerIds: [fencerId],
      })
    ).performanceId;
    await call('submitArtisticBallot', {
      competitionId: id,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
      phrases: phrases(8),
      criteria: CRIT,
    });
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: perf,
        status,
      });
    const read = async (format: string) =>
      Buffer.from(
        (await call('getArtisticResultsFile', { competitionId: id, format })).content,
        'base64'
      ).toString('utf8');
    expect(await read('csv')).toContain('Jean DUPONT');
    expect(JSON.parse(await read('json')).rows[0].participants).toEqual(['Jean DUPONT']);
  });

  it('rapport typé : mêmes lignes que le fichier JSON, participants nommés, incident tranché issu du catalogue', async () => {
    const id = competition();
    await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
    await call('composeArtisticJury', { competitionId: id, judgeIds: ['j1'] });
    db.addFencer(id, {
      lastName: 'DUPONT',
      firstName: 'Jean',
      gender: Gender.MALE,
      club: 'ASL',
    } as never);
    const fencerId = db.getFencersByCompetition(id)[0].id;
    const perf = (
      await call('registerArtisticPerformance', {
        competitionId: id,
        title: 'Duel',
        fencerIds: [fencerId],
      })
    ).performanceId;
    await call('submitArtisticBallot', {
      competitionId: id,
      performanceId: perf,
      program: 'single',
      judgeId: 'j1',
      phrases: phrases(8),
      criteria: CRIT,
    });
    const rep = await call('reportArtisticPenalty', {
      competitionId: id,
      performanceId: perf,
      program: 'single',
      phraseId: 'p1',
      color: 'yellow',
      reason: 'involuntary_contact',
      authorId: 'j1',
    });
    await call('decideArtisticIncident', {
      competitionId: id,
      performanceId: perf,
      incidentId: rep.incidentId,
      accepted: true,
      authorityId: 'dt',
    });
    for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
      await call('changeArtisticPerformanceStatus', {
        competitionId: id,
        performanceId: perf,
        status,
      });
    const report = await call('getArtisticReport', { competitionId: id });
    expect(report.competitionTitle).toBeTruthy();
    expect(report.rows[0].participants).toEqual(['Jean DUPONT']);
    expect(report.rows[0].incidents).toHaveLength(1);
    expect(report.rows[0].incidents[0]).toMatchObject({
      reason: 'involuntary_contact',
      color: 'yellow',
      reporters: 1,
      outcome: 'accepted',
    });
    // même source que le fichier : aucune divergence possible
    const file = JSON.parse(
      Buffer.from(
        (await call('getArtisticResultsFile', { competitionId: id, format: 'json' })).content,
        'base64'
      ).toString('utf8')
    );
    expect(file.rows).toEqual(report.rows);
    expect(file.provisional).toBe(report.provisional);
    // les types de sortie sont des schémas zod stricts du contrat
    expect(artisticOperations.getArtisticReport.output.safeParse(report).success).toBe(true);
  });
});
