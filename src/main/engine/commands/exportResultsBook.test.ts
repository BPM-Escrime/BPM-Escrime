/**
 * Export du dossier complet par le moteur (format book, outil MCP export_results) : mêmes
 * sections que « PDF complet avec signatures » de l'écran, poules rangées par tour, feuille
 * d'appel du tour courant seulement s'il est tiré, classement final seulement s'il est acquis,
 * jamais filtré (ADR-0043 F4d), sans impression enregistrée (ADR-0064). Base SQLite réelle.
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
import { flatSettingsOf, type FormulaV2 } from '../../../shared/domain/formula/formulaV2';
import { applyOperationsV2 } from '../../../shared/domain/formula/formulaV2Operations';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { exportResults } from './exportResults';

// Horaire annoncé lu par le moteur (docs/adr/0079 §9, #2813) : null, sauf dans le test qui le règle
const announced = vi.hoisted(() => ({ schedule: null as unknown, asked: [] as string[] }));
vi.mock('./dayPlan', async orig => ({
  ...(await orig<typeof import('./dayPlan')>()),
  readAnnouncedSchedule: (_db: unknown, competitionId: string) => {
    announced.asked.push(competitionId);
    return announced.schedule;
  },
}));

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let dir: string;
/** HTML rendus, dans l'ordre (sections comptées puis dossier assemblé) */
let rendered: string[];

/** Rendu factice : un PDF d'une page par section, deux pour le dossier assemblé */
const renderPdf = async (html: string) => {
  rendered.push(html);
  const pages = html.includes('<div class="full-export-break">') ? 2 : 1;
  return Buffer.from('%PDF ' + '<< /Type /Page >> '.repeat(pages) + '<< /Type /Pages >>');
};

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-book-'));
  rendered = [];
  announced.schedule = null;
  announced.asked = [];
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const session = (id: string) => db.getSessionState(id) as Record<string, any>;

const weapon = Weapon.FOIL;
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

function competition(f: FormulaV2, count: number) {
  const comp = db.createCompetition({
    title: 'CD44 N°2 - FM11',
    date: new Date('2026-12-12'),
    location: 'Nantes',
    weapon,
    gender: Gender.MIXED,
    category: Category.U11,
    settings: {
      ...base,
      ...flatSettingsOf(f),
      formula: f,
      schedule: { checkIn: '14:00', scratch: '14:15', start: '14:30' },
    } as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${String(i + 1).padStart(2, '0')}`,
      firstName: `P${i + 1}`,
      gender: i % 2 === 0 ? Gender.MALE : Gender.FEMALE,
      club: `Club${i}`,
      license: `LIC${i + 1}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

/** Joue tous les matchs du tour courant : le mieux classé à l'entrée gagne */
async function playPools(competitionId: string) {
  for (const pool of session(competitionId).pools as Pool[]) {
    for (const m of pool.matches) {
      const a = Number(db.getFencer(m.fencerA!.id)!.lastName.slice(3));
      const b = Number(db.getFencer(m.fencerB!.id)!.lastName.slice(3));
      await call('recordScore', {
        competitionId,
        matchId: m.id,
        scoreA: a < b ? m.maxScore : 1,
        scoreB: a < b ? 1 : m.maxScore,
      });
    }
  }
}

const exportBook = (competitionId: string, extra: Record<string, unknown> = {}) =>
  exportResults(ctx, competitionId, {
    format: 'book',
    outputPath: path.join(dir, 'dossier.pdf'),
    overwrite: true,
    renderPdf,
    ...extra,
  });

/** Titres du sommaire du dossier assemblé (dernier rendu), apostrophe décodée */
const tocTitles = () =>
  [...rendered[rendered.length - 1].matchAll(/<span class="book-toc-title">([^<]*)<\/span>/g)].map(
    m => m[1].split('&#39;').join("'")
  );

d('export du dossier complet (format book)', () => {
  it('deux tours joués : appel et poules par tour, classement provisoire et final', async () => {
    const comp = competition(twoRoundsNoTableau(), 10);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    await call('closePoolRound', { competitionId: comp.id });
    await call('generatePools', { competitionId: comp.id });
    await playPools(comp.id);
    const revisionBefore = db.eventLog.getRevision(comp.id);

    const out = await exportBook(comp.id);

    expect(out.format).toBe('book');
    expect(out.path.endsWith('dossier.pdf')).toBe(true);
    expect(fs.readFileSync(out.path).toString('latin1').startsWith('%PDF')).toBe(true);
    const titles = tocTitles();
    // Une entrée par tour de poules : ses feuilles se suivent dans une même section
    expect(titles).toEqual([
      "Feuille d'appel — Tour 1",
      "Feuille d'appel — Tour 2",
      'Tour 1 — Poules',
      'Tour 2 — Poules',
      'Classement provisoire',
      'Classement final',
    ]);
    const book = rendered[rendered.length - 1];
    // Sommaire sur la page de garde, puis une page par section (rendu factice)
    expect(book).toContain('Page 2');
    expect(book).toContain(`Page ${1 + titles.length}`);
    expect(book).not.toContain(`Page ${2 + titles.length}`);
    // Page de garde : date, lieu et horaires de l'épreuve
    expect(book).toContain('<th>Date</th><td>Samedi 12 décembre 2026</td>');
    expect(book).toContain('<th>Lieu</th><td>Nantes</td>');
    expect(book).toContain('<th>Heure d&#39;appel</th><td>14:00</td>');
    expect(book).toContain('<th>Heure de scratch</th><td>14:15</td>');
    expect(book).toContain('<th>Heure de début</th><td>14:30</td>');
    // Feuilles de poule du tour 1 à la suite, jamais coupées ; licence sur l'appel
    expect(book.match(/class="book-pool"/g)).toHaveLength(4);
    expect(book).toContain('<th>Licence</th>');
    expect(book).toContain('<td>LIC1</td>');
    // L'agent n'imprime pas : aucun DocumentPrinted (ADR-0064)
    expect(db.eventLog.getRevision(comp.id)).toBe(revisionBefore);
  });

  it('heure annoncée du plan publié : poule 1 du tour courant seulement (ADR-0079 §9, #2813)', async () => {
    const comp = competition(twoRoundsNoTableau(), 10);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id);
    await call('closePoolRound', { competitionId: comp.id });
    await call('generatePools', { competitionId: comp.id });
    const start = new Date(2026, 11, 12, 15, 40).toISOString();
    announced.schedule = {
      competitionId: comp.id,
      version: 1,
      publishedAt: start,
      blocks: [{ id: `${comp.id}:pool:1`, kind: 'pool', index: 1, strips: [1], start, end: start }],
      event: null,
    };

    await exportBook(comp.id);

    expect(announced.asked).toEqual([comp.id]);
    const book = rendered[rendered.length - 1];
    // Poule 1 du tour 2 (tour courant) ; la poule 1 du tour 1, close, n'a pas de bloc
    expect(book.match(/12\/12\/2026 15:40/g)).toHaveLength(1);
  });

  it('tour suivant jamais tiré : ni feuille d’appel ni poule en double', async () => {
    const comp = competition(twoRoundsNoTableau(), 4);
    await call('generatePools', { competitionId: comp.id, poolCount: 1 });
    await playPools(comp.id);
    await call('closePoolRound', { competitionId: comp.id });
    expect(session(comp.id).currentPoolRound).toBe(2);

    await exportBook(comp.id);

    const titles = tocTitles();
    expect(titles.filter(t => t.includes('Poule'))).toEqual(['Poules']);
    expect(rendered[rendered.length - 1].match(/class="book-pool"/g)).toHaveLength(1);
    expect(titles.filter(t => t.startsWith("Feuille d'appel"))).toEqual([
      "Feuille d'appel — Tour 1",
    ]);
    // Dernier tour pas joué : pas de classement final
    expect(titles).not.toContain('Classement final');
  });

  it('refuse le filtre du classement, et sans rendu PDF', async () => {
    const comp = competition(twoRoundsNoTableau(), 4);
    await call('generatePools', { competitionId: comp.id, poolCount: 1 });
    await expect(exportBook(comp.id, { rankingFilter: { gender: 'F' } })).rejects.toMatchObject({
      code: 'ranking_filter_unavailable',
    });
    await expect(exportBook(comp.id, { renderPdf: undefined })).rejects.toMatchObject({
      code: 'pdf_unavailable',
    });
  });
});
