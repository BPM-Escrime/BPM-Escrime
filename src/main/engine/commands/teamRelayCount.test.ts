/**
 * Nombre de relais réglable, « matchs à suivre » (docs/adr/0044, amendée le 2026-12-11, #2667) :
 * épreuve jeunes M9 au fleuret, 2 titulaires, 2 relais à 2 touches en poule (rencontre en 4),
 * 2 relais à 3 touches au tableau (rencontre en 6). Règle par défaut inchangée (titulaires²),
 * contrôles de la formule par le contrat, saisie relais par relais, fin de rencontre, rejeu.
 * Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import type { FormulaV2, TeamMatchRule } from '../../../shared/domain/formula/formulaV2';
import type { CommandContext } from './context';
import { teamStateView } from './teams';
import { matchRelayRule } from './teamRelays';
import { invoke } from '../api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const reject = (op: string, input: Record<string, unknown>) => expect(call(op, input)).rejects;
const match = (id: string) => db.teams.getTeamMatch(id)!;

/** M9 : 2 titulaires, 1 remplaçant, 2 relais à 2 touches */
const M9: TeamMatchRule = {
  starters: 2,
  reserves: 1,
  relayStep: 2,
  relayOrder: 'rotation',
  relayCount: 2,
};

function formula(rule: Partial<TeamMatchRule>, tableau: Partial<TeamMatchRule> = {}): FormulaV2 {
  return {
    version: 2,
    phases: [
      {
        kind: 'pool',
        id: 'pool-1',
        sizeMin: 3,
        sizeMax: 4,
        maxScore: 4,
        timerSeconds: 120,
        qualification: { mode: 'all' },
        seeding: 'previous_round',
        boutOrder: 'fie',
      },
      {
        kind: 'tableau',
        id: 'tableau',
        maxScore: 6,
        timerSeconds: 120,
        thirdPlace: false,
        allPlaces: false,
        ...(Object.keys(tableau).length ? { teamMatch: tableau } : {}),
      },
    ] as never,
    general: { teamMatch: rule as TeamMatchRule },
  };
}

function competition(weapon: Weapon, f?: FormulaV2, minTeamSize = 2) {
  return db.createCompetition({
    title: 'Challenge des Titans M9',
    date: new Date('2026-12-11'),
    location: 'Gymnase',
    weapon,
    gender: Gender.MIXED,
    category: Category.U9,
    isTeamEvent: true,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.FOIL, category: Category.U9 }),
      minTeamSize,
      ...(f ? { formula: f } : {}),
    } as never,
  });
}

let seq = 0;
/** Équipes de `titulars` titulaires et 1 remplaçant ; ids des titulaires par équipe, dans l'ordre */
async function teams(competitionId: string, names: string[], titulars = 2) {
  const out = new Map<string, string[]>();
  for (const name of names) {
    const { team } = await call('registerTeam', { competitionId, name });
    const ids: string[] = [];
    for (let k = 1; k <= titulars + 1; k++) {
      const id = db.addFencer(competitionId, {
        lastName: `${name}${k}`,
        firstName: `P${seq++}`,
        gender: Gender.MALE,
        status: FencerStatus.CHECKED_IN,
      } as never).id;
      await call('assignTeamFencer', {
        competitionId,
        teamId: team.id,
        fencerId: id,
        teamOrder: k,
        isReserve: k > titulars,
      });
      if (k <= titulars) ids.push(id);
    }
    out.set(team.id, ids);
  }
  return out;
}

const relay = (competitionId: string, matchId: string, n: number, a: number, b: number) =>
  call('recordRelayScore', { competitionId, matchId, relay: n, scoreA: a, scoreB: b });

/** Journal rejoué comparé aux tables des équipes */
function divergences(competitionId: string) {
  const facts = projectCompetition(db.eventLog.getSince(competitionId));
  const comp = db.getCompetition(competitionId)!;
  const statuses = Object.fromEntries(
    db.getFencersByCompetition(competitionId).map(f => [f.id, f.status as string])
  );
  return compareWithState(
    facts,
    { ...stateView({}, comp.settings), teams: teamStateView(ctx, comp) },
    statuses
  );
}

d('Nombre de relais réglable (ADR-0044 amendée le 2026-12-11, #2667)', () => {
  it('contrat : relayCount admis à 2 titulaires ; refusé à 3 titulaires en fleuret (o.99.3)', async () => {
    const comp = competition(Weapon.FOIL, formula(M9));
    await call('updateCompetitionFormula', {
      competitionId: comp.id,
      operations: [
        { op: 'setGeneral', settings: { teamMatch: M9 } },
        { op: 'setPhase', phase: 'tableau', settings: { teamMatch: { relayStep: 3 } } },
      ],
      dryRun: true,
    });
    await reject('updateCompetitionFormula', {
      competitionId: comp.id,
      operations: [
        { op: 'setGeneral', settings: { teamMatch: { ...M9, starters: 3, relayOrder: 'fie' } } },
      ],
    }).toMatchObject({
      code: 'invalid_settings',
      message: expect.stringMatching(/\[formule\].*9 relais, relayCount 2 refusé/),
    });
    // Phase : 3 titulaires hérités du nombre de relais général (2) : refusé sur la phase
    await reject('updateCompetitionFormula', {
      competitionId: comp.id,
      operations: [{ op: 'setPhase', phase: 'tableau', settings: { teamMatch: { starters: 3 } } }],
    }).toMatchObject({
      code: 'invalid_settings',
      message: expect.stringMatching(/\[tableau\].*9 relais/),
    });
    await reject('updateCompetitionFormula', {
      competitionId: comp.id,
      operations: [{ op: 'setGeneral', settings: { teamMatch: { ...M9, relayCount: 17 } } }],
    }).toMatchObject({
      code: 'invalid_settings',
      message: expect.stringMatching(/relayCount entre 1 et 16/),
    });
    // Sabre Laser à 3 titulaires, rotation : hors o.99.3, 2 relais admis
    const laser = competition(Weapon.LASER, formula({ ...M9, starters: 3 }), 3);
    await call('updateCompetitionFormula', {
      competitionId: laser.id,
      operations: [{ op: 'setGeneral', settings: { teamMatch: { ...M9, starters: 3 } } }],
      dryRun: true,
    });
  });

  it('poule : 2 relais A1–B1 puis A2–B2, palier 2, cible 4 ; saisie relais par relais', async () => {
    const comp = competition(Weapon.FOIL, formula(M9, { relayStep: 3 }));
    const roster = await teams(comp.id, ['Aigles', 'Busards', 'Condors']);
    const out = await call('generateTeamPools', { competitionId: comp.id });
    // 1 poule de 3 : 3 rencontres de 2 relais
    expect(out.matchIds).toHaveLength(3);
    expect(out.relayCount).toBe(3 * 2);
    const id = out.matchIds[0];
    const m = match(id);
    const [a1, a2] = roster.get(m.teamAId)!;
    const [b1, b2] = roster.get(m.teamBId)!;
    expect(m.bouts.map(b => [b.boutOrder, b.fencerAId, b.fencerBId, b.maxScore])).toEqual([
      [1, a1, b1, 2],
      [2, a2, b2, 2],
    ]);
    expect(matchRelayRule(db.getCompetition(comp.id)!, m)).toMatchObject({
      stepSize: 2,
      target: 4,
    });
    // Relais 1 : palier 2 ; au-delà refusé
    await reject('recordRelayScore', {
      competitionId: comp.id,
      matchId: id,
      relay: 1,
      scoreA: 3,
      scoreB: 0,
    }).toMatchObject({ code: 'score_above_max' });
    expect(await relay(comp.id, id, 1, 2, 1)).toMatchObject({ matchFinished: false });
    // Relais 2 : cible 4 ; au-delà refusé
    await reject('recordRelayScore', {
      competitionId: comp.id,
      matchId: id,
      relay: 2,
      scoreA: 3,
      scoreB: 0,
    }).toMatchObject({ code: 'score_above_max' });
    // Dernier relais : rencontre terminée à la cible
    const last = await relay(comp.id, id, 2, 2, 1);
    expect(last).toMatchObject({
      scoreA: 4,
      scoreB: 2,
      matchFinished: true,
      winnerTeamId: m.teamAId,
    });
    expect(match(id)).toMatchObject({ status: 'finished', winnerId: m.teamAId });
    expect(divergences(comp.id)).toEqual([]);
  });

  it('tableau : 2 relais à 3 touches, cible 6 ; rencontre terminée au dernier relais', async () => {
    const comp = competition(Weapon.FOIL, formula(M9, { relayStep: 3 }));
    await teams(comp.id, ['Aigles', 'Busards', 'Condors', 'Dauphins']);
    await call('generateTeamPools', { competitionId: comp.id });
    for (const pm of db.getTeamMatchesByCompetition(comp.id)) {
      await relay(comp.id, pm.id, 1, 2, 0);
      await relay(comp.id, pm.id, 2, 2, 1);
    }
    await call('generateTeamTableau', { competitionId: comp.id });
    const [first] = db.getTeamTableauMatches(comp.id, comp.id);
    const m = match(first.id);
    expect(m.bouts.map(b => b.maxScore)).toEqual([3, 3]);
    expect(matchRelayRule(db.getCompetition(comp.id)!, m)).toMatchObject({
      stepSize: 3,
      target: 6,
    });
    await relay(comp.id, m.id, 1, 3, 1);
    // Cumul 7 au-delà de la cible 6 : refusé
    await reject('recordRelayScore', {
      competitionId: comp.id,
      matchId: m.id,
      relay: 2,
      scoreA: 4,
      scoreB: 0,
    }).toMatchObject({ code: 'score_above_max' });
    // Fin du temps du dernier relais sous la cible : rencontre terminée aussi
    const last = await relay(comp.id, m.id, 2, 2, 2);
    expect(last).toMatchObject({
      scoreA: 5,
      scoreB: 3,
      matchFinished: true,
      winnerTeamId: m.teamAId,
    });
    expect(match(m.id)).toMatchObject({ status: 'finished', winnerId: m.teamAId });
    expect(divergences(comp.id)).toEqual([]);
  });

  it('règle par défaut inchangée : sans relayCount, titulaires² relais (4 à 2 titulaires)', async () => {
    const { relayCount: _n, ...rule } = M9;
    const comp = competition(Weapon.FOIL, formula({ ...rule, relayStep: 5 }));
    await teams(comp.id, ['Aigles', 'Busards', 'Condors']);
    const out = await call('generateTeamPools', { competitionId: comp.id });
    expect(out.relayCount).toBe(3 * 4);
    const m = match(out.matchIds[0]);
    expect(m.bouts).toHaveLength(4);
    expect(matchRelayRule(db.getCompetition(comp.id)!, m)).toMatchObject({ target: 20 });
  });
});
