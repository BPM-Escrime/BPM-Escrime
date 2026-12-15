/**
 * Consolante par le moteur (docs/adr/0078) : création au bon moment, scores, correction,
 * abandon, fin de phase qui l'attend, rejeu sans écart, classement officiel et exports
 * inchangés, contrôles de formule, refus en équipes, verrou S6. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import type { CommandContext } from './context';
import { listMatches, resultsData } from './sport';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { competitionResultsXml, exportResults } from './exportResults';
import { competitionState } from './competitionState';
import { exportResultsToFFF } from '../../../shared/utils/fencerExport';
import type { Competition } from '../../../shared/types';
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

type Session = Record<string, any>;
const session = (id: string) => (db.getSessionState(id) ?? {}) as Session;
const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const events = (id: string) => db.eventLog.getSince(id);

function setup(count: number) {
  const weapon = Weapon.EPEE;
  const comp = db.createCompetition({
    title: 'Consolante',
    date: new Date('2026-12-14'),
    weapon,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }) as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${String(i).padStart(2, '0')}`,
      firstName: `P${i}`,
      gender: Gender.MALE,
      club: ['Paris', 'Lyon', 'Nice', 'Lille'][i % 4],
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

async function formula(competitionId: string, operations: Array<Record<string, unknown>>) {
  await call('updateCompetitionFormula', { competitionId, operations });
}

/** 12 tireurs, 8 qualifiés : 4 éliminés des poules */
async function poolsThen(competitionId: string, plate: Record<string, unknown> | null) {
  await formula(competitionId, [
    {
      op: 'setPhase',
      phase: 'pool-0',
      settings: { qualification: { mode: 'fixed_count', count: 8 } },
    },
    ...(plate ? [{ op: 'setPhase', phase: 'tableau', settings: { plate } }] : []),
  ]);
  await call('generatePools', { competitionId, poolCount: 2 });
  await playAll(competitionId, m => m.kind === 'pool');
}

async function playAll(
  competitionId: string,
  which: (m: { kind: string; matchId: string; bracket?: string | null }) => boolean
) {
  for (let guard = 0; guard < 400; guard++) {
    const ready = listMatches(ctx, competitionId, { state: 'ready' }).filter(which);
    if (ready.length === 0) return;
    for (const [i, m] of ready.entries())
      await call('recordScore', {
        competitionId,
        matchId: m.matchId,
        scoreA: m.kind === 'pool' ? 5 : 15,
        scoreB: i % 4,
      });
  }
}
const isMain = (m: { kind: string; bracket?: string | null }) =>
  m.kind === 'bracket' && m.bracket !== 'Consolante';
const isPlate = (m: { bracket?: string | null }) => m.bracket === 'Consolante';

function divergences(competitionId: string) {
  const facts = projectCompetition(events(competitionId));
  const statuses = Object.fromEntries(
    db.getFencersByCompetition(competitionId).map(f => [f.id, f.status as string])
  );
  return compareWithState(facts, stateView(session(competitionId)), statuses);
}

d('consolante : création, scores, fin de phase (ADR-0078)', () => {
  it('pool : créée au tirage avec les 4 éliminés ; la phase Résultats l’attend', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const plate = session(comp.id).plate;
    expect(plate.size).toBe(4);
    expect(plate.entrants).toHaveLength(4);
    expect(plate.matches.every((m: { id: string }) => m.id.startsWith('plate-'))).toBe(true);
    // Éliminés des poules seulement : aucun qualifié dans la consolante
    const qualified = new Set(
      (
        session(comp.id).tableauMatches as Array<{
          fencerA?: { id: string };
          fencerB?: { id: string };
        }>
      )
        .flatMap(m => [m.fencerA?.id, m.fencerB?.id])
        .filter(Boolean)
    );
    expect(plate.entrants.some((id: string) => qualified.has(id))).toBe(false);

    await playAll(comp.id, isMain);
    // Tableau principal fini, consolante en cours : pas de classement final
    expect(session(comp.id).finalResults ?? []).toEqual([]);
    expect(session(comp.id).currentPhase).not.toBe(6);
    expect(events(comp.id).some(e => e.type === 'TableauCompleted')).toBe(false);

    await playAll(comp.id, isPlate);
    const s = session(comp.id);
    expect(s.plate.isComplete).toBe(true);
    expect(s.currentPhase).toBe(6);
    expect(s.finalResults).toHaveLength(8);
    expect(divergences(comp.id)).toEqual([]);

    // État servi : consolante et son classement à part
    const state = competitionState(s, db.getCompetition(comp.id)!)!;
    expect(state.plate?.isComplete).toBe(true);
    expect(state.plateRanking?.map(r => r.rank)).toEqual([1, 2, 3, 3]);
  });

  it('firstRound : créée à la fin du premier tour, avec petite finale', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'firstRound', thirdPlace: true });
    await call('generateTableau', { competitionId: comp.id });
    expect(session(comp.id).plate).toBeUndefined();
    const first = listMatches(ctx, comp.id, { state: 'ready' }).filter(isMain);
    for (const [i, m] of first.slice(0, -1).entries())
      await call('recordScore', {
        competitionId: comp.id,
        matchId: m.matchId,
        scoreA: 15,
        scoreB: i,
      });
    expect(session(comp.id).plate).toBeUndefined();
    const last = first[first.length - 1];
    await call('recordScore', {
      competitionId: comp.id,
      matchId: last.matchId,
      scoreA: 15,
      scoreB: 3,
    });
    const plate = session(comp.id).plate;
    expect(plate.size).toBe(4);
    expect(plate.matches.some((m: { round: number }) => m.round === 3)).toBe(true);

    // Consolante non commencée : la correction du premier tour passe, la consolante suit
    const loserOf = (scoreA: number) => (scoreA > 3 ? last.fencerB!.id : last.fencerA!.id);
    expect(plate.entrants).toContain(loserOf(15));
    await call('recordScore', {
      competitionId: comp.id,
      matchId: last.matchId,
      scoreA: 3,
      scoreB: 15,
    });
    expect(session(comp.id).plate.entrants).toContain(loserOf(3));
    expect(session(comp.id).plate.entrants).not.toContain(loserOf(15));
    // Score effacé : premier tour incomplet, la consolante se retire
    await call('clearScore', { competitionId: comp.id, matchId: last.matchId });
    expect(session(comp.id).plate ?? null).toBeNull();
    await call('recordScore', {
      competitionId: comp.id,
      matchId: last.matchId,
      scoreA: 15,
      scoreB: 3,
    });
    expect(session(comp.id).plate.entrants).toEqual(plate.entrants);

    // Commencée (un match joué) : entrants figés, correction du premier tour refusée
    const [pm] = listMatches(ctx, comp.id, { state: 'ready' }).filter(isPlate);
    await call('recordScore', {
      competitionId: comp.id,
      matchId: pm.matchId,
      scoreA: 15,
      scoreB: 1,
    });
    await expect(
      call('clearScore', { competitionId: comp.id, matchId: last.matchId })
    ).rejects.toMatchObject({ code: 'next_match_played' });
    await expect(
      call('recordScore', { competitionId: comp.id, matchId: last.matchId, scoreA: 3, scoreB: 15 })
    ).rejects.toMatchObject({ code: 'next_match_played' });
    // Scores de la consolante effacés d'abord : la correction repasse
    await call('clearScore', { competitionId: comp.id, matchId: pm.matchId });
    await call('recordScore', {
      competitionId: comp.id,
      matchId: last.matchId,
      scoreA: 3,
      scoreB: 15,
    });
    expect(session(comp.id).plate.entrants).toContain(loserOf(3));
    expect(divergences(comp.id)).toEqual([]);
  });

  it('réintégration au premier tour : admise avant le premier match de la consolante, refusée après', async () => {
    const start = async () => {
      const comp = setup(12);
      await poolsThen(comp.id, { entrants: 'firstRound', thirdPlace: false });
      await call('generateTableau', { competitionId: comp.id });
      const first = listMatches(ctx, comp.id, { state: 'ready' }).filter(isMain);
      // Abandon au premier tour : l'adversaire passe
      const [x, ...rest] = first;
      await call('withdrawFencer', {
        competitionId: comp.id,
        fencerId: x.fencerB!.id,
        reason: 'abandon',
        matchId: x.matchId,
      });
      for (const [i, m] of rest.entries())
        await call('recordScore', {
          competitionId: comp.id,
          matchId: m.matchId,
          scoreA: 15,
          scoreB: i,
        });
      expect(session(comp.id).plate.entrants).toContain(x.fencerB!.id);
      return { comp, retired: x.fencerB!.id };
    };
    // Consolante non commencée : la réintégration rouvre le match, la consolante se retire
    const a = await start();
    await call('reinstateFencer', { competitionId: a.comp.id, fencerId: a.retired });
    expect(session(a.comp.id).plate ?? null).toBeNull();
    // Commencée : entrants figés, réintégration refusée
    const b = await start();
    const [pm] = listMatches(ctx, b.comp.id, { state: 'ready' }).filter(isPlate);
    await call('recordScore', {
      competitionId: b.comp.id,
      matchId: pm.matchId,
      scoreA: 15,
      scoreB: 2,
    });
    await expect(
      call('reinstateFencer', { competitionId: b.comp.id, fencerId: b.retired })
    ).rejects.toMatchObject({ code: 'next_match_played' });
  });

  it('both : perdants du premier tour puis éliminés des poules', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'both', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const first = listMatches(ctx, comp.id, { state: 'ready' }).filter(isMain);
    for (const [i, m] of first.entries())
      await call('recordScore', {
        competitionId: comp.id,
        matchId: m.matchId,
        scoreA: 15,
        scoreB: i,
      });
    const plate = session(comp.id).plate;
    expect(plate.entrants).toHaveLength(8);
    expect(plate.size).toBe(8);
  });

  it('score corrigé et annulé dans la consolante ; abandon : l’adversaire passe', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const [a, b] = listMatches(ctx, comp.id, { state: 'ready' }).filter(isPlate);
    await call('recordScore', {
      competitionId: comp.id,
      matchId: a.matchId,
      scoreA: 15,
      scoreB: 4,
    });
    await call('clearScore', { competitionId: comp.id, matchId: a.matchId });
    let pm = session(comp.id).plate.matches.find((m: { id: string }) => m.id === a.matchId);
    expect(pm.winner).toBeNull();
    await call('recordScore', {
      competitionId: comp.id,
      matchId: a.matchId,
      scoreA: 4,
      scoreB: 15,
    });
    pm = session(comp.id).plate.matches.find((m: { id: string }) => m.id === a.matchId);
    expect(pm.winner.id).toBe(pm.fencerB.id);
    // Abandon dans la consolante : l'adversaire gagne
    const loser = session(comp.id).plate.matches.find((m: { id: string }) => m.id === b.matchId)
      .fencerA.id;
    await call('withdrawFencer', {
      competitionId: comp.id,
      fencerId: loser,
      reason: 'abandon',
      matchId: b.matchId,
    });
    const pb = session(comp.id).plate.matches.find((m: { id: string }) => m.id === b.matchId);
    expect(pb.winner.id).not.toBe(loser);
    expect(divergences(comp.id)).toEqual([]);
  });

  it('score maximum du tableau ; forfait : l’adversaire passe', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const [a, b] = listMatches(ctx, comp.id, { state: 'ready' }).filter(isPlate);
    await expect(
      call('recordScore', { competitionId: comp.id, matchId: a.matchId, scoreA: 16, scoreB: 2 })
    ).rejects.toMatchObject({ code: 'score_above_max' });
    const absent = session(comp.id).plate.matches.find((m: { id: string }) => m.id === b.matchId)
      .fencerB.id;
    await call('withdrawFencer', {
      competitionId: comp.id,
      fencerId: absent,
      reason: 'forfait',
      matchId: b.matchId,
    });
    const pb = session(comp.id).plate.matches.find((m: { id: string }) => m.id === b.matchId);
    expect(pb.winner.id).not.toBe(absent);
    expect(divergences(comp.id)).toEqual([]);
  });

  it('arbitre et piste d’un match de la consolante (assignMatches)', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const referee = db.createReferee(comp.id, { name: 'ARBITRE Un' });
    const [a] = listMatches(ctx, comp.id, { state: 'ready' }).filter(isPlate);
    await call('assignMatches', {
      competitionId: comp.id,
      matches: [{ matchId: a.matchId, strip: 3, refereeId: referee.id }],
    });
    const pm = session(comp.id).plate.matches.find((m: { id: string }) => m.id === a.matchId);
    expect(pm.arena).toBe(3);
    expect(pm.referee?.id).toBe(referee.id);
    const listed = listMatches(ctx, comp.id, {}).find(m => m.matchId === a.matchId)!;
    expect(listed).toMatchObject({ bracket: 'Consolante', strip: 3 });
  });

  it('arbitre changé sur un match de la consolante (assignReferee : tablette, MCP)', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const first = db.createReferee(comp.id, { name: 'ARBITRE Un' });
    const second = db.createReferee(comp.id, { name: 'ARBITRE Deux' });
    const [a] = listMatches(ctx, comp.id, { state: 'ready' }).filter(isPlate);
    const pm = () => session(comp.id).plate.matches.find((m: { id: string }) => m.id === a.matchId);
    const out = await call('assignReferee', {
      competitionId: comp.id,
      matchId: a.matchId,
      refereeId: first.id,
    });
    expect(out).toMatchObject({ matchId: a.matchId, poolNumber: null });
    expect(pm().referee?.id).toBe(first.id);
    await call('assignReferee', {
      competitionId: comp.id,
      matchId: a.matchId,
      refereeId: second.id,
    });
    expect(pm().referee?.id).toBe(second.id);
    expect(pm().referees.map((r: { id: string }) => r.id)).toEqual([second.id]);
    await call('assignReferee', { competitionId: comp.id, matchId: a.matchId, refereeId: null });
    expect(pm().referee).toBeNull();
  });

  it('rejeu : consolante non jouée jetée du cache, signalée puis recréée (ADR-0017 §1)', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const before = session(comp.id).plate;
    const { plate: _p, ...rest } = session(comp.id);
    db.saveSessionState(comp.id, rest);
    const dry = await call('rebuildCompetitionState', { competitionId: comp.id, dryRun: true });
    expect(dry.divergences).toEqual([{ kind: 'plate', id: 'plate' }]);
    expect(session(comp.id).plate).toBeUndefined();
    const done = await call('rebuildCompetitionState', { competitionId: comp.id });
    expect(done.repaired).toEqual([{ kind: 'plate', id: 'plate' }]);
    expect(done.remaining).toEqual([]);
    expect(session(comp.id).plate.entrants).toEqual(before.entrants);
    expect(session(comp.id).plate.matches.map((m: { id: string }) => m.id)).toEqual(
      before.matches.map((m: { id: string }) => m.id)
    );
    // Sans réglage, rien n'est attendu
    const plain = setup(12);
    await poolsThen(plain.id, null);
    await call('generateTableau', { competitionId: plain.id });
    const none = await call('rebuildCompetitionState', { competitionId: plain.id, dryRun: true });
    expect(none.divergences.filter((x: { kind: string }) => x.kind === 'plate')).toEqual([]);
  });

  it('rejeu : rebuildCompetitionState retrouve la consolante', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: false });
    await call('generateTableau', { competitionId: comp.id });
    const [a] = listMatches(ctx, comp.id, { state: 'ready' }).filter(isPlate);
    await call('recordScore', {
      competitionId: comp.id,
      matchId: a.matchId,
      scoreA: 15,
      scoreB: 2,
    });
    // État altéré : décision effacée hors journal
    const s = session(comp.id);
    const altered = {
      ...s,
      plate: {
        ...s.plate,
        matches: s.plate.matches.map((m: { id: string }) =>
          m.id === a.matchId ? { ...m, winner: null, scoreA: null, scoreB: null } : m
        ),
      },
    };
    db.saveSessionState(comp.id, altered);
    expect(divergences(comp.id).map(x => x.kind)).toContain('bracket_result');
    await call('rebuildCompetitionState', { competitionId: comp.id });
    expect(divergences(comp.id)).toEqual([]);
    const pm = session(comp.id).plate.matches.find((m: { id: string }) => m.id === a.matchId);
    expect(pm.winner).not.toBeNull();
  });

  it('rejeu : consolante jouée jetée du cache, recréée avec ses scores (ADR-0017 §1)', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: true });
    await call('generateTableau', { competitionId: comp.id });
    await playAll(comp.id, isPlate);
    const played = session(comp.id).plate;
    expect(played.isComplete).toBe(true);
    const { plate: _p, ...rest } = session(comp.id);
    db.saveSessionState(comp.id, rest);
    expect(divergences(comp.id).map(x => x.kind)).toContain('bracket_result');
    await call('rebuildCompetitionState', { competitionId: comp.id });
    const rebuilt = session(comp.id).plate;
    const winners = (p: { matches: Array<{ id: string; winner: { id: string } | null }> }) =>
      p.matches.map(m => [m.id, m.winner?.id ?? null]);
    expect(winners(rebuilt)).toEqual(winners(played));
    expect(rebuilt.isComplete).toBe(true);
    expect(divergences(comp.id)).toEqual([]);
  });

  it('classement officiel, XML et .fff identiques avec et sans consolante', async () => {
    const comp = setup(12);
    await poolsThen(comp.id, { entrants: 'pool', thirdPlace: true });
    await call('generateTableau', { competitionId: comp.id });
    await playAll(comp.id, m => m.kind === 'bracket');
    // Exports du moteur (export_results) : xml, xml-fie, fff, csv, html, pdf (source HTML)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-plate-'));
    const exported = async (format: string) => {
      let pdfSource = '';
      const out = await exportResults(ctx, comp.id, {
        format,
        outputPath: path.join(dir, `r-${format}.${format === 'xml-fie' ? 'xml' : format}`),
        overwrite: true,
        renderPdf: async (html: string) => {
          pdfSource = html;
          return new Uint8Array([1]);
        },
      } as never);
      return format === 'pdf' ? pdfSource : fs.readFileSync(out.path, 'latin1');
    };
    const read = async () => {
      const data = resultsData(ctx, comp.id);
      const files: Record<string, string> = {};
      for (const f of ['xml', 'xml-fie', 'fff', 'csv', 'html', 'pdf']) files[f] = await exported(f);
      return {
        ranking: data.finalRanking.map(r => [r.rank, r.fencer.id]),
        xml: competitionResultsXml(ctx, comp.id),
        xmlFie: competitionResultsXml(ctx, comp.id, { profile: 'fie' }),
        fff: exportResultsToFFF(data.competition as Competition, data.finalRanking),
        files,
      };
    };
    const withPlate = await read();
    expect(session(comp.id).plate.isComplete).toBe(true);
    expect(withPlate.ranking).toHaveLength(12);
    // Les éliminés des poules gardent leurs places officielles (9 à 12), pas celles de la consolante
    const plateIds = new Set<string>(session(comp.id).plate.entrants);
    expect(
      withPlate.ranking.filter(([, id]) => plateIds.has(id as string)).map(([rank]) => rank)
    ).toEqual([9, 10, 11, 12]);
    // Même épreuve, consolante retirée de l'état : exports inchangés
    const { plate: _plate, ...rest } = session(comp.id);
    db.saveSessionState(comp.id, rest);
    const without = await read();
    expect(withPlate).toEqual(without);
    expect(withPlate.xml).not.toContain('plate-');
    expect(withPlate.xmlFie).not.toContain('plate-');
    expect(withPlate.files.pdf).toContain('<html');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

d('consolante : contrôles de formule (ADR-0078)', () => {
  it('forme, tableau arrêté, toutes les places, poules avant ; S6 une fois tiré', async () => {
    const comp = setup(12);
    const set = (settings: Record<string, unknown>) =>
      formula(comp.id, [{ op: 'setPhase', phase: 'tableau', settings }]);
    await expect(set({ plate: { entrants: 'x', thirdPlace: false } })).rejects.toMatchObject({
      code: 'invalid_settings',
    });
    await expect(
      set({ allPlaces: true, plate: { entrants: 'firstRound', thirdPlace: false } })
    ).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringContaining('consolante'),
    });
    await set({ allPlaces: true, plate: { entrants: 'pool', thirdPlace: false } });
    await set({ allPlaces: false, plate: null });
    expect(db.getCompetition(comp.id)!.settings?.formula?.phases[1]).not.toHaveProperty('plate');
    await set({ plate: { entrants: 'pool', thirdPlace: true } });
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playAll(comp.id, m => m.kind === 'pool');
    await call('generateTableau', { competitionId: comp.id });
    await expect(set({ plate: { entrants: 'pool', thirdPlace: false } })).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringContaining('consolante'),
    });
  });

  it('tableau arrêté : consolante refusée sur lui et sur le tableau qui le suit', async () => {
    const comp = setup(16);
    await expect(
      formula(comp.id, [
        {
          op: 'setPhase',
          phase: 'tableau',
          settings: { stopAt: 8, plate: { entrants: 'pool', thirdPlace: false } },
        },
      ])
    ).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringContaining('consolante'),
    });
  });

  it('tableau direct (sans poule) : entrants pool refusés, firstRound admis', async () => {
    const comp = setup(8);
    await formula(comp.id, [{ op: 'removePhase', phase: 'pool-0' }]);
    await expect(
      formula(comp.id, [
        {
          op: 'setPhase',
          phase: 'tableau',
          settings: { plate: { entrants: 'pool', thirdPlace: false } },
        },
      ])
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    await formula(comp.id, [
      {
        op: 'setPhase',
        phase: 'tableau',
        settings: { plate: { entrants: 'firstRound', thirdPlace: false } },
      },
    ]);
  });
});

d('consolante des tableaux séparés (ADR-0078, ADR-0024)', () => {
  /** Épreuve mixte, 6 tireuses et 6 tireurs, tableau par sexe après les poules */
  function mixed() {
    const weapon = Weapon.EPEE;
    const comp = db.createCompetition({
      title: 'Consolante par groupe',
      date: new Date('2026-12-15'),
      weapon,
      gender: Gender.MIXED,
      category: Category.SENIOR,
      settings: {
        ...buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }),
        postPoolSplitCriteria: 'gender',
      } as never,
    });
    for (let i = 0; i < 12; i++)
      db.addFencer(comp.id, {
        lastName: `NOM${String(i).padStart(2, '0')}`,
        firstName: `P${i}`,
        gender: i % 2 === 0 ? Gender.FEMALE : Gender.MALE,
        club: ['Paris', 'Lyon', 'Nice', 'Lille'][i % 4],
        ranking: i + 1,
        status: FencerStatus.CHECKED_IN,
      });
    return comp;
  }

  it('consolante du groupe : identifiants préfixés, entrants du groupe, classement à part', async () => {
    const comp = mixed();
    await formula(comp.id, [
      {
        op: 'setPhase',
        phase: 'tableau',
        settings: { plate: { entrants: 'firstRound', thirdPlace: false } },
      },
    ]);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playAll(comp.id, m => m.kind === 'pool');
    await call('generateTableau', { competitionId: comp.id, group: 'F' });
    await playAll(comp.id, m => isMain(m) && m.matchId.startsWith('F:'));
    const group = session(comp.id).groupTableaux.F;
    const plate = group.plate;
    expect(plate.id).toBe('F:plate');
    expect(plate.matches.every((m: { id: string }) => m.id.startsWith('F:plate-'))).toBe(true);
    const women = new Set(
      db
        .getFencersByCompetition(comp.id)
        .filter(f => f.gender === Gender.FEMALE)
        .map(f => f.id)
    );
    expect(plate.entrants.length).toBeGreaterThanOrEqual(2);
    expect(plate.entrants.every((id: string) => women.has(id))).toBe(true);
    // Pas de consolante à la racine ni dans le groupe des garçons, pas encore tiré
    expect(session(comp.id).plate ?? null).toBeNull();

    // Phase du groupe terminée seulement avec sa consolante
    expect(group.finalResults ?? []).toEqual([]);
    await playAll(comp.id, m => isPlate(m) && m.matchId.startsWith('F:'));
    const state = competitionState(session(comp.id), db.getCompetition(comp.id)!)!;
    const f = state.groupTableaux!.F;
    expect(f.plate?.isComplete).toBe(true);
    expect(f.plateRanking?.[0].rank).toBe(1);
    expect(f.finalResults.length).toBeGreaterThan(0);
    expect(state.plate).toBeUndefined();
    expect(divergences(comp.id)).toEqual([]);
  });
});
