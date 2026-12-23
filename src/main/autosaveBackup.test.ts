import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AUTOSAVE_FILE_NAME, competitionAutosaveName, writeBackupSettings } from './backupSettings';
import {
  autosaveOptionsFor,
  PRE_UPDATE_BACKUP_DIR,
  PRE_UPDATE_BACKUP_KEEP,
  runBackupAutosave,
  runPreUpdateBackup,
  type AutosaveSource,
} from './autosaveBackup';

const tmpDirs: string[] = [];
const makeTmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-autosave-'));
  tmpDirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of tmpDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** Base factice : chaque export écrit un fichier de contenu identifiable */
function fakeDb(
  comps: { id: string; title?: string; settings?: Record<string, unknown> }[]
): AutosaveSource & { exportCompetitionToFile: ReturnType<typeof vi.fn> } {
  return {
    exportToFile: vi.fn(async (p: string) => fs.writeFileSync(p, 'GLOBAL')),
    exportCompetitionToFile: vi.fn(async (id: string, p: string) =>
      fs.writeFileSync(p, `COMP ${id}`)
    ),
    getAllCompetitions: () => comps,
  };
}

describe('runBackupAutosave', () => {
  it('écrit la base complète dans le dossier global', async () => {
    const userData = makeTmp();
    const docs = makeTmp();
    await runBackupAutosave(fakeDb([]), userData, docs);
    const target = path.join(docs, 'BPM - Escrime', AUTOSAVE_FILE_NAME);
    expect(fs.readFileSync(target, 'utf8')).toBe('GLOBAL');
    expect(fs.existsSync(`${target}.tmp`)).toBe(false);
  });

  it('utilise le dossier global réglé par l’utilisateur', async () => {
    const userData = makeTmp();
    const global = makeTmp();
    writeBackupSettings(userData, { dir: global });
    await runBackupAutosave(fakeDb([]), userData, makeTmp());
    expect(fs.existsSync(path.join(global, AUTOSAVE_FILE_NAME))).toBe(true);
  });

  it('une épreuve avec un dossier propre sur le poste est copiée seule dans ce dossier (ADR-0030)', async () => {
    const userData = makeTmp();
    const dedicated = path.join(makeTmp(), 'Challenge');
    writeBackupSettings(userData, { competitions: { c1: dedicated } });
    const db = fakeDb([
      { id: 'c1', title: 'Challenge: M' },
      { id: 'c2', title: 'Sans dossier' },
    ]);
    await runBackupAutosave(db, userData, makeTmp());
    expect(db.exportCompetitionToFile).toHaveBeenCalledTimes(1);
    const file = path.join(dedicated, competitionAutosaveName('Challenge: M', 'c1'));
    expect(fs.readFileSync(file, 'utf8')).toBe('COMP c1');
  });

  it('l’ancien settings.backupDir de l’épreuve n’est plus lu', async () => {
    const legacy = path.join(makeTmp(), 'ancien');
    const db = fakeDb([{ id: 'c1', title: 'X', settings: { backupDir: legacy } }]);
    await runBackupAutosave(db, makeTmp(), makeTmp());
    expect(db.exportCompetitionToFile).not.toHaveBeenCalled();
  });

  it('un échec sur une compétition n’empêche pas les autres', async () => {
    const userData = makeTmp();
    const good = path.join(makeTmp(), 'ok');
    writeBackupSettings(userData, {
      competitions: { bad: path.join(makeTmp(), 'x'), good },
    });
    const db = fakeDb([
      { id: 'bad', title: 'B' },
      { id: 'good', title: 'G' },
    ]);
    db.exportCompetitionToFile.mockImplementationOnce(async () => {
      throw new Error('disque plein');
    });
    await expect(runBackupAutosave(db, userData, makeTmp())).rejects.toThrow(/disque plein/);
    expect(fs.existsSync(path.join(good, competitionAutosaveName('G', 'good')))).toBe(true);
  });
});

describe('competitionAutosaveName', () => {
  it('assainit le titre et ajoute un suffixe d’id', () => {
    expect(competitionAutosaveName('Coupe: 1/2 "Club"', 'abcdef123456')).toBe(
      'Coupe 12 Club-abcdef12-autosave.bpm'
    );
  });
  it('titre vide → « competition »', () => {
    expect(competitionAutosaveName('', 'id')).toBe('competition-id-autosave.bpm');
  });
});

describe('runBackupAutosave — sauvegardes quotidiennes (--server)', () => {
  const dailyDir = (docs: string): string => path.join(docs, 'BPM - Escrime', 'quotidiennes');

  it('copie du jour, une seule par jour, 7 gardées', async () => {
    const userData = makeTmp();
    const docs = makeTmp();
    for (let d = 1; d <= 9; d++) {
      const now = new Date(2026, 11, d, 12);
      await runBackupAutosave(fakeDb([]), userData, docs, { daily: true, now: () => now });
      await runBackupAutosave(fakeDb([]), userData, docs, { daily: true, now: () => now });
    }
    const files = fs.readdirSync(dailyDir(docs)).sort();
    expect(files).toHaveLength(7);
    expect(files[0]).toBe('BPM-Escrime-2026-12-03.bpm');
    expect(files[6]).toBe('BPM-Escrime-2026-12-09.bpm');
    expect(fs.readFileSync(path.join(dailyDir(docs), files[6]), 'utf8')).toBe('GLOBAL');
  });

  it('rien hors --server', async () => {
    const userData = makeTmp();
    const docs = makeTmp();
    await runBackupAutosave(fakeDb([]), userData, docs);
    expect(fs.existsSync(dailyDir(docs))).toBe(false);
  });
});

describe('autosaveOptionsFor', () => {
  it('rotation quotidienne en --server seulement', () => {
    expect(autosaveOptionsFor(true).daily).toBe(true);
    expect(autosaveOptionsFor(false).daily).toBe(false);
  });
});

describe('sauvegarde avant mise à jour du serveur (ADR-0095 § 5 et 6)', () => {
  it('copie datée, jamais écrasée par l’autosave ; les 3 plus récentes gardées', async () => {
    const userData = makeTmp();
    const docs = makeTmp();
    const db = fakeDb([]);
    const files: string[] = [];
    for (let h = 0; h < 5; h++) {
      files.push(
        await runPreUpdateBackup(db, userData, docs, () => new Date(`2026-12-23T1${h}:00:00Z`))
      );
      // L'autosave de la nouvelle version réécrit son fichier fixe : la copie datée reste
      await runBackupAutosave(db, userData, docs);
    }
    const dir = path.dirname(files[0]);
    expect(path.basename(dir)).toBe(PRE_UPDATE_BACKUP_DIR);
    const kept = fs.readdirSync(dir).sort();
    expect(kept).toHaveLength(PRE_UPDATE_BACKUP_KEEP);
    expect(kept[2]).toContain('2026-12-23T14-00-00');
    expect(fs.readFileSync(files[4], 'utf8')).toBe('GLOBAL');
    expect(fs.existsSync(files[0])).toBe(false);
  });

  it('export en échec : rien de partiel, erreur remontée', async () => {
    const userData = makeTmp();
    const db = {
      ...fakeDb([]),
      exportToFile: vi.fn(async () => {
        throw new Error('disque plein');
      }),
    };
    await expect(runPreUpdateBackup(db, userData, makeTmp())).rejects.toThrow('disque plein');
  });
});
