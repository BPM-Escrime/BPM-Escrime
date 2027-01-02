// @vitest-environment node
/**
 * Fichiers d'une épreuve artistique (docs/adr/0128 § 3, § 4) : classeur aux mêmes lignes que le CSV,
 * nombres natifs, aucune formule ; `.bpm` complet, sans rien des autres épreuves. Base réelle.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import JSZip from 'jszip';
import { DatabaseManager } from '../../../database';
import { Category, Gender, Weapon } from '../../../shared/types';
import { xlsxToRows } from '../../xlsxToCsv';
import { invoke } from '../api/engine';
import { wsAccountRefusal } from '../api/wsAdapter';
import type { CommandContext } from './context';

let dir: string;
let db: DatabaseManager;
let ctx: CommandContext;
let id: string;
const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

const CRITERIA = { story: 8, scenography: 7.5, space: 8, harmony: 8, interpretation: 8 };

const competition = (title: string, lastName: string) => {
  const c = db.createCompetition({
    title,
    date: new Date('2027-01-10'),
    weapon: Weapon.LASER,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  } as never).id;
  const fencer = db.addFencer(c, { firstName: 'Léa', lastName } as never);
  return { c, fencerId: fencer.id };
};

/** Prestation validée ; `mark` nul : phrase sans note, donc ni N1 ni note finale */
async function validated(title: string, fencerIds: string[], mark: number | null) {
  const { performanceId } = await call('registerArtisticPerformance', {
    competitionId: id,
    title,
    fencerIds,
  });
  await call('submitArtisticBallot', {
    competitionId: id,
    performanceId,
    program: 'single',
    judgeId: 'J1',
    phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark }],
    criteria: CRITERIA,
  });
  for (const status of ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'])
    await call('changeArtisticPerformanceStatus', { competitionId: id, performanceId, status });
  return performanceId;
}

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-artistic-files-'));
  db = new DatabaseManager(path.join(dir, 'bellepoule.db'));
  await db.open();
  ctx = { db, emitChange: () => {} };
  const { c, fencerId } = competition('Chorégraphies', 'Dupont');
  id = c;
  await call('setArtisticProfile', { competitionId: id, profileId: 'laser-asl-ffe-2026-2027' });
  await call('composeArtisticJury', { competitionId: id, judgeIds: ['J1'], presidentId: 'J1' });
  await validated('=1+1', [fencerId], 7.55);
  await validated('Sans note', [], null);
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const fileOf = async (format: string, scope?: string) => {
  const f = await call('getArtisticResultsFile', { competitionId: id, format, scope });
  return { name: f.fileName as string, bytes: Buffer.from(f.content, 'base64') };
};
/** Lignes du CSV : sans BOM, apostrophe de protection retirée (propre au CSV, ADR-0091 § 6) */
const csvRows = (bytes: Buffer) =>
  bytes
    .toString('utf8')
    .slice(1)
    .trimEnd()
    .split('\r\n')
    .map(l => l.split(';').map(c => c.replace(/^'/, '')));
const padded = (rows: string[][]) => {
  const width = Math.max(...rows.map(r => r.length));
  return rows.map(r => [...r, ...Array(width - r.length).fill('')]);
};

describe('classeur des résultats (docs/adr/0128 § 4)', () => {
  it.each([
    ['csv', 'xlsx', /^Resultats_artistique-validated_.*\.xlsx$/],
    ['csv_detail', 'xlsx_detail', /^Resultats_artistique-validated-detail_.*\.xlsx$/],
  ])('%s et %s : mêmes lignes', async (csv, xlsx, name) => {
    const sheet = await fileOf(xlsx);
    expect(sheet.name).toMatch(name);
    const rows = csvRows((await fileOf(csv)).bytes);
    expect(rows.length).toBeGreaterThan(2);
    expect(padded(await xlsxToRows(sheet.bytes))).toEqual(rows);
  });

  it('feuille nommée « Resultats »', async () => {
    const zip = await JSZip.loadAsync((await fileOf('xlsx')).bytes);
    expect(await zip.file('xl/workbook.xml')!.async('string')).toContain('name="Resultats"');
  });

  it('nombres natifs, textes en ligne, aucune formule ; note absente : aucune valeur', async () => {
    const { bytes } = await fileOf('xlsx');
    const xml = await (
      await JSZip.loadAsync(bytes)
    )
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    const [, head, scored, unscored] = xml.split('<row ');
    expect(xml).not.toContain('<f');
    expect(head).toContain('<t xml:space="preserve">note_finale</t>');
    // Titre « =1+1 » : texte, sans apostrophe ajoutée
    expect(scored).toMatch(/<c r="C2" t="inlineStr"><is><t xml:space="preserve">=1\+1<\/t>/);
    const report = await call('getArtisticReport', { competitionId: id });
    expect(typeof report.rows[0].final).toBe('number');
    expect(scored).toContain(`<c r="I2"><v>${report.rows[0].final}</v></c>`);
    expect(report.rows[1].final).toBeNull();
    expect(unscored).not.toContain('r="I3"');
  });

  it('portée « published » : ni prestation ni note validée seulement', async () => {
    const rows = await xlsxToRows((await fileOf('xlsx', 'published')).bytes);
    expect(rows).toHaveLength(1);
    expect(await xlsxToRows((await fileOf('xlsx_detail', 'published')).bytes)).toHaveLength(1);
  });
});

describe('.bpm d’une épreuve artistique (docs/adr/0128 § 3)', () => {
  it('règlement et journal compris, rouverts à l’identique ; rien d’une autre épreuve', async () => {
    const other = competition('Autre tournoi', 'Zweiteperson');
    await call('setArtisticProfile', {
      competitionId: other.c,
      profileId: 'kata-laser-2026-2027',
    });
    const before = await call('getArtisticState', { competitionId: id });
    const { content } = await call('getCompetitionFile', { competitionId: id });
    const bytes = Buffer.from(content, 'base64');
    for (const secret of ['Zweiteperson', 'Autre tournoi', other.c])
      expect(bytes.includes(secret), secret).toBe(false);

    db.deleteCompetition(id);
    expect((await call('openCompetitionFile', { content })).competitionIds).toEqual([id]);
    expect(await call('getArtisticState', { competitionId: id })).toEqual(before);
    expect(before.performances).toHaveLength(2);
  });
});

describe('.bpm et secret des notes (docs/adr/0097 § 3)', () => {
  const admin = { id: 'a1', role: 'admin' as const, competitionIds: [] };

  it.each([
    ['getCompetitionFile', undefined],
    ['getEncryptedCompetitionFile', 'motdepasse'],
    ['getEventFile', undefined],
    ['getEncryptedEventFile', 'motdepasse'],
  ])('%s : voix et refereeIds compris, servi à l’admin en --server', async (op, password) => {
    await call('registerReferees', {
      competitionId: id,
      referees: [{ lastName: 'Martin', firstName: 'Lou', license: 'L77' }],
    });
    const refereeId = (await call('listReferees', { competitionId: id }))[0].id;
    await call('composeArtisticJury', {
      competitionId: id,
      judgeIds: ['J1'],
      presidentId: 'J1',
      referees: [{ judgeId: 'J1', refereeId }],
    });
    const { performanceId } = await call('registerArtisticPerformance', {
      competitionId: id,
      title: 'Vote',
      fencerIds: [],
    });
    const incident = { competitionId: id, performanceId, program: 'single', phraseId: 'p1' };
    const { incidentId } = await call('openArtisticVote', {
      ...incident,
      reason: 'involuntary_contact',
    });
    await call('castArtisticVote', {
      competitionId: id,
      performanceId,
      incidentId,
      judgeId: 'J1',
      choice: 'abstain',
    });

    const day = db.eventDays.createDay({ name: 'Samedi', date: '2027-01-10', stripCount: 2 });
    db.eventDays.setCompetitionDay(id, day.id);
    const source = op.includes('Event') ? { dayIds: [day.id] } : { competitionId: id };
    const input = { ...source, ...(password && { password }) };
    expect(wsAccountRefusal(op, input, admin, 's', true)).toBeNull();
    // lu par l'acteur du compte admin, comme sur le réseau : aucun filtre à la sortie
    ctx = { ...ctx, actor: { source: 'station', author: `${admin.id}@session-1` } };
    const { content } = await call(op, input);
    ctx = { db, emitChange: () => {} };
    db.deleteCompetition(id);
    await call('openCompetitionFile', { content, ...(password && { password }) });
    const { events } = await call('getCompetitionEvents', { competitionId: id });
    expect(JSON.stringify(events)).toContain(`"J1":"${refereeId}"`);
    expect(JSON.stringify(events)).toContain('"choice":"abstain"');
  });
});
