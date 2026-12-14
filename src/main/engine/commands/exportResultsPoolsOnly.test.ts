/**
 * Export des résultats d'une formule sans tableau (poules seules) : le classement final est celui
 * du dernier tour de poules une fois tous ses matchs réglés, comme à l'écran (ResultsView) et à
 * l'onglet Salle (ADR-0067 §4, amendement du 2026-12-13). Classement dérivé filtré à l'export
 * (ADR-0043 F4d, amendée le 2026-12-13). Base SQLite réelle, par le contrat.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import {
  Category,
  FencerStatus,
  Gender,
  Weapon,
  type CompetitionSettings,
  type Pool,
} from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import {
  flatSettingsOf,
  formulaOf,
  type FormulaV2,
} from '../../../shared/domain/formula/formulaV2';
import { applyOperationsV2 } from '../../../shared/domain/formula/formulaV2Operations';
import type { RankingFilter } from '../../../shared/domain/ranking/rankingFilters';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { exportResults, type ResultsFormat } from './exportResults';
import { resultsData } from './sport';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let dir: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-pools-only-'));
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const session = (id: string) => db.getSessionState(id) as Record<string, any>;

const weapon = Weapon.EPEE;
const base = buildDefaultCompetitionSettings({
  weapon,
  category: Category.U11,
}) as CompetitionSettings;
const fctx = { weapon, category: Category.U11, settings: base };
let n = 0;
const newId = () => `ph-${++n}`;

/** Deux tours de poules, sans tableau (CD44 n°2, FM11) */
const twoRoundsNoTableau = (): FormulaV2 => {
  const f = applyOperationsV2(fctx, [{ op: 'insertPhase', brick: 'pool', at: 1 }], newId);
  return { ...f, phases: f.phases.filter(p => p.kind === 'pool') };
};

function competition(f: FormulaV2, count: number, gender = Gender.MIXED) {
  const comp = db.createCompetition({
    title: 'FM11',
    date: new Date('2026-12-13'),
    weapon,
    gender,
    category: Category.U11,
    settings: { ...base, ...flatSettingsOf(f), formula: f } as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${String(i + 1).padStart(2, '0')}`,
      firstName: `P${i + 1}`,
      gender: i % 2 === 0 ? Gender.MALE : Gender.FEMALE,
      // Classements dérivés (ADR-0043, F4d) : M11 / M13, niveaux 1 à 3, un HANDI
      category: i % 3 === 0 ? Category.U13 : Category.U11,
      level: (i % 3) + 1,
      handicap: i === 3,
      club: `Club${i}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

/** Joue les matchs du tour courant (le mieux classé à l'entrée gagne) ; `limit` : les premiers seulement */
async function playPools(competitionId: string, limit = Infinity) {
  let played = 0;
  for (const pool of session(competitionId).pools as Pool[]) {
    for (const m of pool.matches) {
      if (played++ >= limit) return;
      const a = Number(db.getFencer(m.fencerA!.id)!.lastName.slice(3));
      const b = Number(db.getFencer(m.fencerB!.id)!.lastName.slice(3));
      await call('recordScore', {
        competitionId,
        matchId: m.id,
        scoreA: a < b ? m.maxScore : (a + b) % m.maxScore,
        scoreB: a < b ? (a + b) % m.maxScore : m.maxScore,
      });
    }
  }
}

const exportAs = (competitionId: string, format: ResultsFormat, rankingFilter?: RankingFilter) =>
  exportResults(ctx, competitionId, {
    format,
    outputPath: path.join(dir, `r-${format}.${format}`),
    overwrite: true,
    rankingFilter,
  });

d('export des résultats d’une formule sans tableau', () => {
  it('deux tours de poules : refusé avant la fin du dernier tour, puis fff et html', async () => {
    const comp = competition(twoRoundsNoTableau(), 10);
    expect(formulaOf({ ...fctx, settings: db.getCompetition(comp.id)!.settings }).phases).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ kind: 'tableau' })])
    );
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    // Tour 1 réglé, mais un tour suit : pas de classement final
    await expect(exportAs(comp.id, 'fff')).rejects.toMatchObject({ code: 'no_final_results' });

    await call('closePoolRound', { competitionId: comp.id });
    await call('generatePools', { competitionId: comp.id });
    expect(session(comp.id).currentPoolRound).toBe(2);
    await playPools(comp.id, 1);
    // Dernier tour en cours : toujours refusé
    for (const format of ['fff', 'html', 'pdf'] as const) {
      await expect(exportAs(comp.id, format)).rejects.toMatchObject({ code: 'no_final_results' });
    }

    await playPools(comp.id);
    const data = resultsData(ctx, comp.id);
    expect(data.finalResults).toHaveLength(0);
    expect(data.finalRanking.length).toBeGreaterThan(0);

    const fff = await exportAs(comp.id, 'fff');
    const lines = fs.readFileSync(fff.path, 'latin1').split(/\r?\n/);
    const ranked = lines.filter(l => /^NOM\d\d,/.test(l)).map(l => l.slice(0, 5));
    // Classement final de l'écran : l'ordre de finalRanking, sans les exclus
    expect(ranked).toEqual(
      data.finalRanking
        .filter(r => r.fencer.status !== FencerStatus.EXCLUDED)
        .map(r => r.fencer.lastName)
    );
    const html = await exportAs(comp.id, 'html');
    expect(fs.readFileSync(html.path, 'utf8')).toContain('NOM01');
    // PDF : garde franchie, rendu absent du test
    await expect(exportAs(comp.id, 'pdf')).rejects.toMatchObject({ code: 'pdf_unavailable' });
  });

  it('formule avec tableau : poules terminées, tableau non tiré → toujours refusé', async () => {
    const comp = competition(formulaOf(fctx), 8);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    await expect(exportAs(comp.id, 'fff')).rejects.toMatchObject({ code: 'no_final_results' });
    await expect(exportAs(comp.id, 'html')).rejects.toMatchObject({ code: 'no_final_results' });
    // CSV (classement après poules) : disponible
    await expect(exportAs(comp.id, 'csv')).resolves.toMatchObject({ format: 'csv' });
  });
});

/** Un tour de poules sans tableau ; `filters` : réglage `rankingFilters` de la formule */
const oneRoundNoTableau = (filters?: FormulaV2['general']['rankingFilters']): FormulaV2 => {
  const f = formulaOf(fctx);
  return {
    ...f,
    general: { ...f.general, ...(filters ? { rankingFilters: filters } : {}) },
    phases: f.phases.filter(p => p.kind === 'pool'),
  };
};

/** Épreuve jouée (un tour, 9 tireurs, une poule) : classement final des poules disponible */
async function played(f: FormulaV2, gender = Gender.MIXED) {
  const comp = competition(f, 9, gender);
  await call('generatePools', { competitionId: comp.id, poolCount: 1 });
  await playPools(comp.id);
  return comp.id;
}

/** Lignes classées du FFF : [nom, rang] ; en-tête ligne 2 */
function readFff(file: string) {
  const lines = fs.readFileSync(file, 'latin1').split(/\r?\n/);
  return {
    header: lines[1].split(';'),
    rows: lines
      .filter(l => /^NOM\d\d,/.test(l))
      .map(l => [l.slice(0, 5), l.split(';')[3].replace(/,$/, '')]),
  };
}

d('classement dérivé filtré à l’export (docs/adr/0043, F4d, amendée le 2026-12-13)', () => {
  it('épreuve mixte, sans rankingFilters : FFF par sexe, en-tête F, rangs depuis 1', async () => {
    const id = await played(oneRoundNoTableau());
    const full = readFff((await exportAs(id, 'fff')).path);
    expect(full.header[2]).toBe('X');
    expect(full.rows).toHaveLength(9);

    const women = readFff((await exportAs(id, 'fff', { gender: Gender.FEMALE })).path);
    expect(women.header[2]).toBe('F');
    // Catégorie de l'épreuve inchangée sans critère catégorie
    expect(women.header[3]).toBe(full.header[3]);
    const femaleNames = full.rows
      .map(([name]) => name)
      .filter(
        name => db.getFencersByCompetition(id).find(f => f.lastName === name)!.gender === 'F'
      );
    expect(women.rows.map(([name]) => name)).toEqual(femaleNames);
    expect(women.rows.map(([, rank]) => rank)).toEqual(['1', '2', '3', '4']);

    const html = await exportAs(id, 'html', { gender: Gender.MALE });
    const text = fs.readFileSync(html.path, 'utf8');
    expect(text).toContain('FM11 — Masculin');
    expect(text).not.toContain('NOM02');
  });

  it('catégorie, niveau, HANDI : seulement s’ils sont dans rankingFilters de la formule', async () => {
    const plain = await played(oneRoundNoTableau());
    for (const filter of [{ category: 'U13' }, { level: 2 }, { handicap: true }]) {
      await expect(exportAs(plain, 'fff', filter)).rejects.toMatchObject({
        code: 'ranking_filter_unavailable',
      });
    }

    const id = await played(oneRoundNoTableau(['category', 'level', 'handicap']));
    const competitionsBefore = db.getAllCompetitions().length;
    const u13 = readFff((await exportAs(id, 'fff', { category: Category.U13 })).path);
    // En-tête : catégorie retenue (m13), sexe de l'épreuve
    expect(u13.header.slice(2, 4)).toEqual(['X', 'm13']);
    expect(u13.rows.map(([name]) => name)).toEqual(['NOM01', 'NOM04', 'NOM07']);
    expect(u13.rows.map(([, rank]) => rank)).toEqual(['1', '2', '3']);

    const level2 = readFff((await exportAs(id, 'fff', { level: 2 })).path);
    expect(level2.header.slice(2, 4)).toEqual(['X', 'm11']);
    expect(level2.rows.map(([name]) => name)).toEqual(['NOM02', 'NOM05', 'NOM08']);

    const handi = readFff((await exportAs(id, 'fff', { handicap: true })).path);
    expect(handi.rows).toEqual([['NOM04', '1']]);
    // Niveau et HANDI : en-tête de l'épreuve inchangé
    expect(handi.header).toEqual(readFff((await exportAs(id, 'fff')).path).header);
    expect(level2.header).toEqual(handi.header);
    // Un affichage : ni compétition fille, ni tireur ajouté (ADR-0043 F4d)
    expect(db.getAllCompetitions()).toHaveLength(competitionsBefore);
    expect(db.getFencersByCompetition(id)).toHaveLength(9);

    const both = await exportAs(id, 'html', { category: Category.U13, gender: Gender.MALE });
    expect(fs.readFileSync(both.path, 'utf8')).toContain('FM11 — M13 · Masculin');
  });

  it('lignes FFF des tireurs inchangées, rang filtré ; PDF filtré, titre suivi des critères', async () => {
    const id = await played(oneRoundNoTableau(['category']));
    const linesOf = (file: string) =>
      fs
        .readFileSync(file, 'latin1')
        .split(/\r?\n/)
        .filter(l => /^NOM\d\d,/.test(l));
    const full = linesOf((await exportAs(id, 'fff')).path);
    const u13 = linesOf((await exportAs(id, 'fff', { category: Category.U13 })).path);
    // Ligne du tireur : identique au FFF complet, hors rang (dernier champ)
    const withoutRank = (l: string) => l.split(';').slice(0, 3).join(';');
    for (const line of u13) {
      const same = full.find(f => f.slice(0, 5) === line.slice(0, 5))!;
      expect(withoutRank(line)).toBe(withoutRank(same));
    }
    expect(u13.map(l => l.split(';')[3])).toEqual(['1,', '2,', '3,']);

    // PDF : même HTML que l'export html, filtré, rendu par la fenêtre cachée (injectée)
    let rendered = '';
    const pdf = await exportResults(ctx, id, {
      format: 'pdf',
      outputPath: path.join(dir, 'r-filtre.pdf'),
      rankingFilter: { gender: Gender.FEMALE, category: Category.U13 },
      renderPdf: async html => {
        rendered = html;
        return Buffer.from('%PDF');
      },
    });
    expect(pdf.format).toBe('pdf');
    expect(rendered).toContain('FM11 — M13 · Féminin');
    // U13 et F : NOM04 seulement (U13 : NOM01, NOM04, NOM07 ; F : rangs pairs)
    expect(rendered).toContain('NOM04');
    expect(rendered).not.toContain('NOM01');
    expect(rendered).not.toContain('NOM07');
  });

  it('refus : xml, csv, épreuve non mixte, valeur inconnue, aucun classé', async () => {
    const id = await played(oneRoundNoTableau(['handicap']));
    for (const format of ['xml', 'csv'] as const) {
      await expect(exportAs(id, format, { gender: Gender.FEMALE })).rejects.toMatchObject({
        code: 'ranking_filter_unavailable',
      });
    }
    for (const bad of [{ gender: 'Z' }, { level: 0 }, { handicap: 'oui' }, { sexe: 'F' }]) {
      await expect(exportAs(id, 'fff', bad as RankingFilter)).rejects.toMatchObject({
        code: 'ranking_filter_unavailable',
      });
    }
    // Critères proposés par la formule, valeur hors des admises : refus au contrôle de valeur
    const all = await played(oneRoundNoTableau(['category', 'level', 'handicap']));
    for (const bad of [{ category: 'U99' }, { level: 0 }, { level: 1.5 }, { level: '2' }]) {
      await expect(exportAs(all, 'fff', bad as RankingFilter)).rejects.toMatchObject({
        code: 'ranking_filter_unavailable',
        message: expect.stringMatching(/^(Catégorie inconnue|Niveau invalide)/),
      });
    }
    // HANDI à faux : aucun filtre, même en xml
    await expect(exportAs(id, 'xml', { handicap: false })).resolves.toMatchObject({
      format: 'xml',
    });
    const men = await played(oneRoundNoTableau(), Gender.MALE);
    await expect(exportAs(men, 'fff', { gender: Gender.FEMALE })).rejects.toMatchObject({
      code: 'ranking_filter_unavailable',
    });
    // Filtre vide : classement complet
    await expect(exportAs(men, 'fff', {})).resolves.toMatchObject({ format: 'fff' });
    // Plus aucun HANDI : classement filtré vide, refusé
    db.updateFencer(db.getFencersByCompetition(id).find(f => f.handicap)!.id, {
      handicap: false,
    } as never);
    await expect(exportAs(id, 'fff', { handicap: true })).rejects.toMatchObject({
      code: 'ranking_filter_unavailable',
    });
  });
});

d('phase relue d’une formule sans tableau (docs/adr/0073)', () => {
  const phaseOf = async (id: string) =>
    (await call('getCompetitionState', { competitionId: id })).state.currentPhase;
  const progressOf = async (id: string) =>
    (await call('listCompetitionProgress', {})).find((r: any) => r.competitionId === id);

  it('dernier tour réglé : « résultats » relue, jamais écrite ; un score effacé la ramène aux poules', async () => {
    const comp = competition(twoRoundsNoTableau(), 10);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    // Tour 1 réglé, un tour suit : toujours en poules
    expect(await phaseOf(comp.id)).toBe(2);

    await call('closePoolRound', { competitionId: comp.id });
    await call('generatePools', { competitionId: comp.id });
    await playPools(comp.id);
    expect(await phaseOf(comp.id)).toBe(6);
    expect((await progressOf(comp.id)).phase).toEqual({ kind: 'finished' });
    // Phase écrite inchangée : aucune commande ne l'écrit
    expect(session(comp.id).currentPhase).toBe(2);
    // Export : le classement final reste disponible une fois la phase relue « finie »
    await expect(exportAs(comp.id, 'fff')).resolves.toMatchObject({ format: 'fff' });

    const last = (session(comp.id).pools as Pool[])[0].matches[0];
    await call('clearScore', { competitionId: comp.id, matchId: last.id });
    expect(await phaseOf(comp.id)).toBe(2);
    expect((await progressOf(comp.id)).phase).toEqual({ kind: 'pools', round: 2 });
    await expect(exportAs(comp.id, 'fff')).rejects.toMatchObject({ code: 'no_final_results' });
  });

  it('formule avec tableau : poules réglées, phase relue « poules »', async () => {
    const comp = competition(formulaOf(fctx), 8);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    expect(await phaseOf(comp.id)).toBe(2);
    expect((await progressOf(comp.id)).phase).toEqual({ kind: 'pools', round: 1 });
  });
});

d('phase relue : retrait et réintégration (docs/adr/0073)', () => {
  it('dernier match réglé par un retrait : « résultats » ; tireur réintégré : retour aux poules', async () => {
    const comp = competition(oneRoundNoTableau(), 9);
    await call('generatePools', { competitionId: comp.id, poolCount: 1 });
    const matches = (session(comp.id).pools as Pool[])[0].matches;
    await playPools(comp.id, matches.length - 1);
    const phaseOf = async () =>
      (await call('getCompetitionState', { competitionId: comp.id })).state.currentPhase;
    expect(await phaseOf()).toBe(2);

    const lastMatch = matches[matches.length - 1];
    const fencerId = lastMatch.fencerA!.id;
    await call('withdrawFencer', { competitionId: comp.id, fencerId, reason: 'abandon' });
    expect(await phaseOf()).toBe(6);
    await call('reinstateFencer', { competitionId: comp.id, fencerId });
    expect(await phaseOf()).toBe(2);
  });
});
