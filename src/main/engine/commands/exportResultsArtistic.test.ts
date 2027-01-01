/**
 * Épreuve artistique : aucun fichier de résultats sportif ni fédéral (docs/adr/0128 § 1, § 2 ;
 * docs/adr/0076 § 5). Export de l'agent, XML de l'écran et publication refusent avant toute
 * écriture ou tout envoi ; l'épreuve sportive est inchangée. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { ApiError } from '../../../shared/api/client';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import { CommandError, type CommandContext, type StationPort } from './context';
import { exportResults, type ResultsFormat } from './exportResults';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

const EXTENSION: Record<ResultsFormat, string> = {
  xml: 'xml',
  'xml-fie': 'xml',
  fff: 'fff',
  csv: 'csv',
  html: 'html',
  pdf: 'pdf',
  book: 'pdf',
};
const FORMATS = Object.keys(EXTENSION) as ResultsFormat[];
const FTP = { ftp: { url: 'ftp://ftp.club.fr/resultats', user: 'club', password: 'secret' } };

let db: DatabaseManager;
let ctx: CommandContext;
let dir: string;
let sent: string[];

/** Épreuve d'un tireur, à l'arme donnée ; artistique dès que son journal porte un profil */
async function competition(weapon: Weapon, profileId?: string): Promise<string> {
  const { id } = db.createCompetition({
    title: 'Coupe',
    date: new Date('2027-01-10'),
    location: 'Gymnase',
    weapon,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  });
  db.addFencer(id, { firstName: 'Paul', lastName: 'Dupont' } as never);
  if (profileId) await invoke(ctx, 'setArtisticProfile', { competitionId: id, profileId });
  return id;
}

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-artistic-'));
  sent = [];
  const send = (kind: string) => async () => {
    sent.push(kind);
    return { success: true };
  };
  ctx = {
    db,
    emitChange: () => {},
    station: {
      publication: { greg: send('greg'), remote: send('remote') },
    } as unknown as StationPort,
  };
});
afterEach(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const exportTo = (id: string, format: ResultsFormat) =>
  exportResults(ctx, id, {
    format,
    outputPath: path.join(dir, `resultats.${EXTENSION[format]}`),
    renderPdf: async () => Buffer.from('%PDF'),
  });

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (e: unknown) => e
  );

/** Un profil publié, un officiel générique : laser et arme à la carte (classique) */
const ARTISTIC = [
  ['laser', Weapon.LASER, 'laser-asl-ffe-2026-2027'],
  ['classique', Weapon.CUSTOM, 'classical-ffe-2024-v4.1'],
  ['Kata', Weapon.LASER, 'kata-laser-2026-2027'],
  // L'arme ne décide pas : seul le profil du journal compte
  ['à l’épée', Weapon.EPEE, 'classical-ffe-2024-v4.1'],
] as const;

d.each(ARTISTIC)('épreuve artistique %s', (_name, weapon, profileId) => {
  let id: string;
  beforeEach(async () => {
    id = await competition(weapon, profileId);
  });

  it.each(FORMATS)('export_results %s : refusé, rien d’écrit', async format => {
    const e = await failure(exportTo(id, format));
    expect(e).toBeInstanceOf(CommandError);
    expect((e as CommandError).code).toBe('unsupported_format');
    expect((e as CommandError).message).toContain('getArtisticResultsFile');
    expect((e as CommandError).message).toContain('getArtisticReport');
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it.each(['ffe', 'fie'] as const)('getResultsXml %s : refusé', async profile => {
    const e = await failure(invoke(ctx, 'getResultsXml', { competitionId: id, profile }));
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('unsupported_format');
  });

  it.each([
    ['GREG', 'greg'],
    ['FTP', FTP],
    ['FTP vers GREG', { ftp: { ...FTP.ftp, url: 'ftp://escrime-info.com/x' } }],
  ])('publishResults %s : refusé, rien d’envoyé', async (_target, target) => {
    const e = await failure(invoke(ctx, 'publishResults', { competitionId: id, target }));
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('unsupported_format');
    expect(sent).toEqual([]);
  });

  it('le fichier de résultats artistique reste disponible', async () => {
    const file = await invoke(ctx, 'getArtisticResultsFile', { competitionId: id, format: 'csv' });
    expect(file).toMatchObject({ fileName: expect.stringMatching(/\.csv$/) });
  });
});

d('épreuve sportive : inchangée', () => {
  it('Sabre Laser sans profil : XML écrit, servi et déposé', async () => {
    const id = await competition(Weapon.LASER);
    await exportTo(id, 'xml');
    expect(fs.readFileSync(path.join(dir, 'resultats.xml'), 'utf-8')).toContain('Nom="Dupont"');
    const { content } = (await invoke(ctx, 'getResultsXml', {
      competitionId: id,
      profile: 'fie',
    })) as { content: string };
    expect(content).toContain('Version="3.3"');
    await invoke(ctx, 'publishResults', { competitionId: id, target: FTP });
    expect(sent).toEqual(['remote']);
  });

  it('une épreuve artistique voisine ne la bloque pas', async () => {
    await competition(Weapon.LASER, 'laser-asl-ffe-2026-2027');
    const id = await competition(Weapon.EPEE);
    await exportTo(id, 'xml');
    expect(fs.readdirSync(dir)).toEqual(['resultats.xml']);
  });
});
