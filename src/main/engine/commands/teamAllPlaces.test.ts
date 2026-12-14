/**
 * « Toutes les places » en équipes par le moteur (docs/adr/0046) : rencontres de classement
 * créées au fil des scores (table_id `-c<première place>`), journal (TeamMatchScheduled.table)
 * et projection sans écart, réouverture, borne placesUpTo, classement final de
 * getCompetitionState, contrôles de formule et verrou S6. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { CardReason, Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import { type FormulaV2, type TeamMatchRule } from '../../../shared/domain/formula/formulaV2';
import type { CommandContext } from './context';
import { teamStateView } from './teams';
import { competitionResultsXml } from './exportResults';
import { fieXsdErrors } from '../../../shared/utils/__tests__/fieXsd';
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
const events = (id: string) => db.eventLog.getSince(id);
const stateOf = async (id: string) =>
  (await call('getCompetitionState', { competitionId: id })).state;
const match = (id: string) => db.teams.getTeamMatch(id)!;

const RULE: TeamMatchRule = { starters: 3, reserves: 1, relayStep: 5, relayOrder: 'fie' };

function competition(weapon = Weapon.EPEE, settings: Record<string, unknown> = {}) {
  return db.createCompetition({
    title: 'Coupe par équipes',
    date: new Date('2026-12-06'),
    location: 'Gymnase',
    weapon,
    gender: Gender.MIXED,
    category: Category.SENIOR,
    isTeamEvent: true,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
      minTeamSize: 3,
      ...settings,
    } as never,
  });
}

/** Formule d'équipe : un tour de poules (facultatif) puis un tableau */
function teamFormula(
  opts: {
    pool?: Record<string, unknown> | null;
    tableau?: Record<string, unknown>;
    rule?: Partial<TeamMatchRule>;
  } = {}
): FormulaV2 {
  const phases: FormulaV2['phases'] = [];
  if (opts.pool !== null)
    phases.push({
      kind: 'pool',
      id: 'pool-1',
      sizeMin: 3,
      sizeMax: 4,
      // Bornes du tour de poules (1 à 15) ; la cible d'une rencontre vient de la règle
      maxScore: 15,
      timerSeconds: 180,
      qualification: { mode: 'all' },
      seeding: 'previous_round',
      boutOrder: 'fie',
      ...(opts.pool ?? {}),
    } as never);
  phases.push({
    kind: 'tableau',
    id: 'tableau',
    maxScore: 45,
    timerSeconds: 180,
    thirdPlace: false,
    allPlaces: false,
    ...(opts.tableau ?? {}),
  } as never);
  return { version: 2, phases, general: { teamMatch: { ...RULE, ...opts.rule } } };
}

let fencerSeq = 0;
const fencer = (competitionId: string, name: string, ranking?: number) =>
  db.addFencer(competitionId, {
    lastName: name,
    firstName: `P${fencerSeq++}`,
    gender: Gender.MALE,
    status: FencerStatus.CHECKED_IN,
    ...(ranking !== undefined ? { ranking } : {}),
  } as never).id;

/** Équipes inscrites : `titulars` titulaires et `reserves` remplaçant(s) chacune */
async function teamsRegistered(
  competitionId: string,
  teams: Array<string | { name: string; ranking?: number; club?: string; fencerRanks?: number[] }>,
  titulars = 3,
  reserves = 1
) {
  const ids: string[] = [];
  for (const t of teams) {
    const spec = typeof t === 'string' ? { name: t } : t;
    const { team } = await call('registerTeam', {
      competitionId,
      name: spec.name,
      ...(spec.club ? { club: spec.club } : {}),
      ...(spec.ranking ? { ranking: spec.ranking } : {}),
    });
    ids.push(team.id);
    for (let k = 1; k <= titulars + reserves; k++) {
      await call('assignTeamFencer', {
        competitionId,
        teamId: team.id,
        fencerId: fencer(competitionId, `${spec.name}${k}`, spec.fencerRanks?.[k - 1]),
        teamOrder: k,
        isReserve: k > titulars,
      });
    }
  }
  return ids;
}

/** Journal rejoué comparé aux tables des équipes */
function divergences(competitionId: string) {
  const facts = projectCompetition(events(competitionId));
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

/** Rencontre jouée en entier : l'équipe A gagne chaque relais de `marginA` touches */
async function playMatch(competitionId: string, matchId: string, winner: 'A' | 'B' = 'A') {
  const n = match(matchId).bouts.length;
  for (let relay = 1; relay <= n; relay++)
    await call('recordRelayScore', {
      competitionId,
      matchId,
      relay,
      scoreA: winner === 'A' && relay === 1 ? 5 : 0,
      scoreB: winner === 'B' && relay === 1 ? 5 : 0,
    });
}

type MatchDTO = {
  id: string;
  status: string;
  teamAId: string;
  teamBId: string;
  winnerId: string | null;
};
type TableDTO = {
  id: string;
  firstPlace: number;
  size: number;
  placement: (string | null)[];
  matches: MatchDTO[];
};

/** Rencontres de tableau (principal et classement) pas encore terminées */
async function pending(competitionId: string): Promise<MatchDTO[]> {
  const teams = (await stateOf(competitionId)).teams;
  return [
    ...teams.tableauMatches,
    ...(teams.classificationTables ?? []).flatMap((t: TableDTO) => t.matches),
  ].filter((m: MatchDTO) => m.status !== 'finished');
}

/** Tableau joué jusqu'au bout : l'équipe A gagne chaque rencontre */
async function playOut(competitionId: string) {
  for (let guard = 0; guard < 100; guard++) {
    const todo = await pending(competitionId);
    if (todo.length === 0) return;
    for (const m of todo) await playMatch(competitionId, m.id, 'A');
  }
}

async function allPlacesCompetition(n: number, tableau: Record<string, unknown> = {}) {
  const comp = competition(Weapon.EPEE, {
    formula: teamFormula({ pool: null, tableau: { allPlaces: true, ...tableau } }),
  });
  const ids = await teamsRegistered(
    comp.id,
    Array.from({ length: n }, (_, i) => ({ name: `T${i + 1}`, ranking: i + 1 }))
  );
  await call('generateTeamTableau', { competitionId: comp.id });
  return { comp, ids };
}

d('« toutes les places » en équipes : rencontres de classement par le moteur (ADR-0046)', () => {
  it('8 équipes : tableau 5-8 créé à la fin des quarts, identifiants -c5, journal et projection', async () => {
    const { comp, ids } = await allPlacesCompetition(8);
    const quarters = await pending(comp.id);
    expect(quarters.map(m => m.id)).toEqual([0, 1, 2, 3].map(p => `${comp.id}-t4-${p}`));
    for (const m of quarters.slice(0, 3)) await playMatch(comp.id, m.id, 'A');
    expect((await stateOf(comp.id)).teams.classificationTables).toEqual([]);
    await playMatch(comp.id, quarters[3].id, 'B');
    const state = (await stateOf(comp.id)).teams;
    const c5 = state.classificationTables[0] as TableDTO;
    expect(c5).toMatchObject({ id: `${comp.id}-c5`, firstPlace: 5, size: 4 });
    expect(c5.matches.map(m => m.id)).toEqual([`${comp.id}-c5-t2-0`, `${comp.id}-c5-t2-1`]);
    expect(db.teams.getTeamMatch(`${comp.id}-c5-t2-0`)!.tableId).toBe(`${comp.id}-c5`);
    // Journal : TeamMatchScheduled porte `table` pour une rencontre de classement seulement
    const scheduled = events(comp.id).filter(e => e.type === 'TeamMatchScheduled') as any[];
    const c5Event = scheduled.find(e => e.payload.matchId === `${comp.id}-c5-t2-0`);
    expect(c5Event.payload.table).toBe(`${comp.id}-c5`);
    expect(scheduled.find(e => e.payload.matchId === `${comp.id}-t4-0`).payload).not.toHaveProperty(
      'table'
    );
    expect(divergences(comp.id)).toEqual([]);
    const facts = projectCompetition(events(comp.id));
    expect(facts.teams?.matches.find(m => m.matchId === `${comp.id}-c5-t2-1`)?.table).toBe(
      `${comp.id}-c5`
    );

    await playOut(comp.id);
    const end = (await stateOf(comp.id)).teams;
    expect(end.classificationTables.map((t: TableDTO) => t.id)).toEqual([
      `${comp.id}-c5`,
      `${comp.id}-c7`,
    ]);
    expect(end.tableauMatches.some((m: MatchDTO) => m.id === `${comp.id}-t1-1`)).toBe(true);
    expect(end.finalRanking.provisional).toBe(false);
    expect(end.finalRanking.rows.map((r: { rank: number }) => r.rank)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    expect(new Set(end.finalRanking.rows.map((r: { teamId: string }) => r.teamId))).toEqual(
      new Set(ids)
    );
    expect(divergences(comp.id)).toEqual([]);
    // XML publié (export, GREG, FTP, #2719) : tableau principal, une suite par tableau de
    // classement (5-8, 7-8), petite finale ; rangs 1 à 8
    const xml = competitionResultsXml(ctx, comp.id);
    expect(xml.match(/<SuiteDeTableaux ID="[^"]+" Titre="[^"]+"/g)).toEqual([
      '<SuiteDeTableaux ID="SuiteTab_A" Titre="Tableau principal"',
      '<SuiteDeTableaux ID="SuiteTab_B" Titre="Tableau pour la 5e place"',
      '<SuiteDeTableaux ID="SuiteTab_C" Titre="Match pour la 7e place"',
      '<SuiteDeTableaux ID="SuiteTab_D" Titre="Match pour la 3e place"',
    ]);
    for (let rank = 1; rank <= 8; rank++) expect(xml).toContain(`Classement="${rank}">`);
    // Profil FIE (docs/adr/0076) : valide contre le schéma FIE 3.3, mêmes suites
    const fie = competitionResultsXml(ctx, comp.id, { profile: 'fie' });
    expect(await fieXsdErrors(fie)).toEqual([]);
    expect(fie.match(/<SuiteDeTableaux ID="[^"]+" Titre="[^"]+"/g)).toEqual(
      xml.match(/<SuiteDeTableaux ID="[^"]+" Titre="[^"]+"/g)
    );
  });

  it('placesUpTo 4 : petite finale seule, perdants des quarts 5e à 8e, rangs distincts par place d’entrée (FIE o.98.3)', async () => {
    const { comp } = await allPlacesCompetition(8, { placesUpTo: 4 });
    await playOut(comp.id);
    const end = (await stateOf(comp.id)).teams;
    expect(end.classificationTables).toEqual([]);
    expect(end.finalRanking.rows.map((r: { rank: number }) => r.rank)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8,
    ]);
    // Au-delà de la borne : dans l'ordre d'entrée du tableau
    const seeds: string[] = end.tableauSeeds;
    const beyond = end.finalRanking.rows
      .slice(4)
      .map((r: { teamId: string }) => seeds.indexOf(r.teamId));
    expect(beyond.every((i: number) => i >= 0)).toBe(true);
    expect(beyond).toEqual([...beyond].sort((a, b) => a - b));
    expect(end.finalRanking.provisional).toBe(false);
  });

  it('5 équipes (exempts) : une seule perdante des quarts, exempte dans son tableau, 5e', async () => {
    const { comp } = await allPlacesCompetition(5);
    await playOut(comp.id);
    const end = (await stateOf(comp.id)).teams;
    const c5 = end.classificationTables[0] as TableDTO;
    expect(c5.placement.filter(Boolean)).toHaveLength(1);
    expect(c5.matches).toEqual([]);
    expect(end.finalRanking.rows.map((r: { rank: number }) => r.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(divergences(comp.id)).toEqual([]);
  });

  it('réouverture d’un quart : demi-finale et tableau 5-8 retirés ; refusée si une rencontre de classement est jouée', async () => {
    const { comp } = await allPlacesCompetition(8);
    const quarters = await pending(comp.id);
    for (const m of quarters) await playMatch(comp.id, m.id, 'A');
    expect((await stateOf(comp.id)).teams.classificationTables).toHaveLength(1);
    const out = await call('reopenRelay', { competitionId: comp.id, matchId: quarters[0].id });
    expect([...out.removedMatchIds].sort()).toEqual(
      [`${comp.id}-t2-0`, `${comp.id}-c5-t2-0`, `${comp.id}-c5-t2-1`].sort()
    );
    expect((await stateOf(comp.id)).teams.classificationTables).toEqual([]);
    expect(divergences(comp.id)).toEqual([]);
    // Rejouée : le tableau 5-8 revient ; une rencontre de classement commencée bloque
    await call('recordRelayScore', {
      competitionId: comp.id,
      matchId: quarters[0].id,
      relay: out.relay,
      scoreA: 0,
      scoreB: 0,
    });
    expect((await stateOf(comp.id)).teams.classificationTables).toHaveLength(1);
    await call('recordRelayScore', {
      competitionId: comp.id,
      matchId: `${comp.id}-c5-t2-0`,
      relay: 1,
      scoreA: 5,
      scoreB: 0,
    });
    await reject('reopenRelay', { competitionId: comp.id, matchId: quarters[1].id }).toMatchObject({
      code: 'next_match_played',
    });
    expect(divergences(comp.id)).toEqual([]);
  });

  it('rencontre de classement : remplaçant et cartons par les mêmes commandes, rejeu sans écart', async () => {
    const { comp } = await allPlacesCompetition(8);
    for (const m of await pending(comp.id)) await playMatch(comp.id, m.id, 'A');
    const id = `${comp.id}-c5-t2-0`;
    const m = db.teams.getTeamMatch(id)!;
    const team = db.getTeamsByCompetition(comp.id).find(t => t.id === m.teamAId)!;
    const out = await call('substituteTeamFencer', {
      competitionId: comp.id,
      matchId: id,
      teamId: team.id,
      outFencerId: m.bouts[0].fencerAId,
    });
    expect(out.relayIds.length).toBeGreaterThan(0);
    const card = await call('givePassivityCard', { competitionId: comp.id, matchId: id });
    expect(card).toBeTruthy();
    await playMatch(comp.id, id, 'A');
    expect(db.teams.getTeamMatch(id)!.status).toBe('finished');
    expect(divergences(comp.id)).toEqual([]);
  });

  it('sans « toutes les places » : ni tableau de classement ni champ `table` (épreuve existante)', async () => {
    const comp = competition(Weapon.EPEE, { formula: teamFormula({ pool: null }) });
    await teamsRegistered(
      comp.id,
      Array.from({ length: 8 }, (_, i) => ({ name: `T${i + 1}`, ranking: i + 1 }))
    );
    await call('generateTeamTableau', { competitionId: comp.id });
    await playOut(comp.id);
    const end = (await stateOf(comp.id)).teams;
    expect(end.classificationTables).toEqual([]);
    expect(end.finalRanking.rows.map((r: { rank: number }) => r.rank)).toEqual([
      1, 2, 3, 3, 5, 5, 5, 5,
    ]);
    const scheduled = events(comp.id).filter(e => e.type === 'TeamMatchScheduled') as any[];
    expect(scheduled.every(e => !('table' in e.payload))).toBe(true);
    // XML publié (export, GREG, FTP, #2719) : équipes au rang final du moteur, tableau tiré
    const xml = competitionResultsXml(ctx, comp.id);
    expect(xml).toContain('<CompetitionParEquipes ');
    expect(xml).toMatch(/<Equipe ID="1" Nom="T1"[^>]*Classement="1">/);
    expect(xml.match(/<Equipe ID="\d+" Nom=/g)).toHaveLength(8);
    expect(xml).toContain('<PhaseDeTableaux');
  });
});

d('Rejouer le tableau d’équipes, relais joués (ADR-0045 amendée le 2026-11-29)', () => {
  it('replace + seed : même tirage refait, tableau, classement, relais et cartons du tableau effacés, poules intactes, rejeu sans écart ; sans replace : bracket_has_scores', async () => {
    const comp = competition(Weapon.EPEE, {
      formula: teamFormula({ tableau: { allPlaces: true } }),
    });
    await teamsRegistered(
      comp.id,
      Array.from({ length: 8 }, (_, i) => ({ name: `T${i + 1}`, ranking: i + 1 }))
    );
    await call('generateTeamPools', { competitionId: comp.id });
    const poolIds = db.getTeamMatchesByCompetition(comp.id).map(m => m.id);
    const p1 = match(poolIds[0]);
    // Carton de relais en poule : il reste après le remplacement du tableau
    const poolCard = await call('giveRelayCard', {
      competitionId: comp.id,
      matchId: p1.id,
      relayId: p1.bouts[0].id,
      side: 'A',
      reason: CardReason.FIE_BODY_CONTACT,
    });
    for (const id of poolIds) await playMatch(comp.id, id, 'A');
    const poolsBefore = poolIds.map(match);

    const first = await call('generateTeamTableau', { competitionId: comp.id, seed: 11 });
    const order: string[] = (await stateOf(comp.id)).tableauDraw.order;
    const quarters = (await pending(comp.id)).map(m => m.id);
    for (const id of quarters) await playMatch(comp.id, id, 'A');
    expect((await stateOf(comp.id)).teams.classificationTables).toHaveLength(1);
    // Demi-finale commencée : remplaçant, carton P, carton de relais
    const semi = `${comp.id}-t2-0`;
    const s = match(semi);
    await call('substituteTeamFencer', {
      competitionId: comp.id,
      matchId: semi,
      teamId: s.teamAId,
      outFencerId: s.bouts[0].fencerAId,
    });
    await call('givePassivityCard', { competitionId: comp.id, matchId: semi });
    await call('giveRelayCard', {
      competitionId: comp.id,
      matchId: semi,
      relayId: s.bouts[0].id,
      side: 'B',
      reason: CardReason.FIE_BODY_CONTACT,
    });
    await call('recordRelayScore', {
      competitionId: comp.id,
      matchId: semi,
      relay: 1,
      scoreA: 3,
      scoreB: 1,
    });
    const given = db.teams.getTeamCardsByCompetition(comp.id);
    expect([given.passivityCards.length, given.boutCards.length]).toEqual([1, 2]);
    expect(divergences(comp.id)).toEqual([]);

    await reject('generateTeamTableau', { competitionId: comp.id, seed: 11 }).toMatchObject({
      code: 'bracket_has_scores',
    });
    const again = await call('generateTeamTableau', {
      competitionId: comp.id,
      seed: 11,
      replace: true,
    });
    expect(again.draw).toMatchObject({ seed: 11 });
    expect(again.slots).toEqual(first.slots);
    expect(again.matchIds).toEqual(first.matchIds);
    const state = (await stateOf(comp.id)).teams;
    expect((await stateOf(comp.id)).tableauDraw.order).toEqual(order);
    // Tableau refait : quarts seuls, aucun relais joué ; demi-finale et tableau 5-8 retirés
    expect(state.tableauMatches.map((m: MatchDTO) => m.id)).toEqual(quarters);
    for (const id of quarters) {
      expect(match(id).status).toBe('not_started');
      expect(match(id).bouts.every(b => b.status === 'not_started')).toBe(true);
    }
    expect(db.teams.getTeamMatch(semi)).toBeNull();
    expect(state.classificationTables).toEqual([]);
    expect(state.finalRanking.provisional).toBe(true);
    // Cartons du tableau effacés ; carton de poule et poules intacts
    const cards = db.teams.getTeamCardsByCompetition(comp.id);
    expect(cards.passivityCards).toEqual([]);
    expect(cards.boutCards.map(c => c.card.id)).toEqual([poolCard.card.id]);
    expect(poolIds.map(match)).toEqual(poolsBefore);
    expect(divergences(comp.id)).toEqual([]);
  });
});

d('Rejouer le tableau d’équipes : équipe retirée (ADR-0028 § 4, ADR-0045)', () => {
  /** Poules jouées entièrement, sauf les rencontres de l'équipe `without` (retirée) */
  async function playPools(competitionId: string, without?: string) {
    for (const m of db.getTeamMatchesByCompetition(competitionId))
      if (m.status !== 'finished' && m.teamAId !== without && m.teamBId !== without)
        await playMatch(competitionId, m.id, 'A');
  }
  const snapshot = async (competitionId: string) => ({
    tableau: (await stateOf(competitionId)).teams.tableauMatches.map((m: MatchDTO) => m.id),
    matches: db.getTeamTableauMatches(competitionId, competitionId).map(m => match(m.id)),
    events: events(competitionId).length,
  });

  it.each(['abandon', 'exclusion'] as const)(
    'équipe retirée (%s) sur une rencontre du tableau : replace refusé (team_withdrawn), dryRun compris, rien n’est effacé',
    async reason => {
      const comp = competition(Weapon.EPEE, { formula: teamFormula({ tableau: {} }) });
      await teamsRegistered(
        comp.id,
        Array.from({ length: 4 }, (_, i) => ({ name: `T${i + 1}`, ranking: i + 1 }))
      );
      await call('generateTeamPools', { competitionId: comp.id });
      await playPools(comp.id);
      await call('generateTeamTableau', { competitionId: comp.id, seed: 5 });
      const [semi1, semi2] = (await pending(comp.id)).map(m => match(m.id));
      await playMatch(comp.id, semi1.id, 'A');
      // Abandon, ou exclusion par carton noir de relais, d'une équipe sur l'autre demi-finale
      if (reason === 'abandon')
        await call('withdrawTeam', {
          competitionId: comp.id,
          matchId: semi2.id,
          teamId: semi2.teamAId,
          reason,
        });
      else
        await call('giveRelayCard', {
          competitionId: comp.id,
          matchId: semi2.id,
          relayId: semi2.bouts[0].id,
          side: 'A',
          reason: CardReason.FIE_VIOLENCE,
        });
      const before = await snapshot(comp.id);
      for (const extra of [{}, { dryRun: true }]) {
        await reject('generateTeamTableau', {
          competitionId: comp.id,
          seed: 5,
          replace: true,
          ...extra,
        }).toMatchObject({
          code: 'team_withdrawn',
          message: expect.stringContaining('pendant le tableau'),
        });
      }
      expect(await snapshot(comp.id)).toEqual(before);
      expect(divergences(comp.id)).toEqual([]);
    }
  );

  it('équipe retirée en poule seulement : replace accepté, tableau refait', async () => {
    const comp = competition(Weapon.EPEE, { formula: teamFormula({ tableau: {} }) });
    await teamsRegistered(
      comp.id,
      Array.from({ length: 6 }, (_, i) => ({ name: `T${i + 1}`, ranking: i + 1 }))
    );
    await call('generateTeamPools', { competitionId: comp.id });
    const pool = db.getTeamMatchesByCompetition(comp.id);
    const target = pool[0];
    await call('withdrawTeam', {
      competitionId: comp.id,
      matchId: target.id,
      teamId: target.teamAId,
      reason: 'abandon',
    });
    await playPools(comp.id, target.teamAId);
    const first = await call('generateTeamTableau', { competitionId: comp.id, seed: 9 });
    for (const m of await pending(comp.id)) await playMatch(comp.id, m.id, 'A');
    const again = await call('generateTeamTableau', {
      competitionId: comp.id,
      seed: 9,
      replace: true,
    });
    expect(again.slots).toEqual(first.slots);
    expect(again.draw).toMatchObject({ seed: 9 });
    expect((await pending(comp.id)).length).toBeGreaterThan(0);
    expect(divergences(comp.id)).toEqual([]);
  });
});

d(
  'formule d’équipe : « toutes les places » admis, borne verrouillée au tirage (ADR-0044, ADR-0041 amendées)',
  () => {
    it('allPlaces et placesUpTo acceptés ; stopAt refusé ; placesUpTo figé une fois le tableau tiré', async () => {
      const comp = competition(Weapon.EPEE, { formula: teamFormula({ pool: null }) });
      await teamsRegistered(
        comp.id,
        Array.from({ length: 4 }, (_, i) => ({ name: `T${i + 1}`, ranking: i + 1 }))
      );
      const setTableau = (settings: Record<string, unknown>) =>
        call('updateCompetitionFormula', {
          competitionId: comp.id,
          operations: [{ op: 'setPhase', phase: 'tableau', settings }],
        });
      await setTableau({ allPlaces: true, placesUpTo: 8 });
      await expect(setTableau({ stopAt: 2 })).rejects.toMatchObject({
        message: expect.stringContaining('tableau arrêté refusé'),
      });
      await call('generateTeamTableau', { competitionId: comp.id });
      await expect(setTableau({ placesUpTo: 16 })).rejects.toMatchObject({
        code: 'invalid_settings',
        message: expect.stringContaining('sa borne'),
      });
    });
  }
);
