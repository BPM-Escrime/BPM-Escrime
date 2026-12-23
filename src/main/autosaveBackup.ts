/**
 * BPM - Escrime - Sauvegardes automatiques (toutes les 2 min, cf. main.ts)
 * Licensed under GPL-3.0
 *
 * - Base complète → dossier global (`resolveBackupDir`), fichier fixe.
 * - Épreuve avec un dossier propre sur ce poste (backup-settings.json, docs/adr/0030) → copie de
 *   cette seule épreuve dans ce dossier.
 * Chaque fichier est écrit en `.tmp` puis renommé : pas de fichier à moitié écrit.
 */
import fs from 'fs';
import path from 'path';
import {
  AUTOSAVE_FILE_NAME,
  competitionAutosaveName,
  readBackupSettings,
  resolveBackupDir,
} from './backupSettings';
import {
  DAILY_BACKUP_DIR,
  DAILY_BACKUP_KEEP,
  planDailyBackups,
} from '../shared/domain/stations/dailyBackups';

/** Sous-ensemble de DatabaseManager utilisé par les sauvegardes */
export interface AutosaveSource {
  exportToFile(filepath: string): Promise<void>;
  exportCompetitionToFile(competitionId: string, filepath: string): Promise<void>;
  getAllCompetitions(): { id: string; title?: string }[];
}

async function writeAtomic(target: string, write: (tmp: string) => Promise<void>): Promise<void> {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp`;
  fs.rmSync(tmp, { force: true });
  await write(tmp);
  fs.renameSync(tmp, target);
}

export interface AutosaveOptions {
  /** Serveur (`--server`) : copie quotidienne + rotation (docs/adr/0095 § 10) */
  daily?: boolean;
  /** Heure injectée (docs/adr/0002) */
  now?: () => Date;
}

/** Options de la sauvegarde automatique : rotation quotidienne seulement en `--server` (ADR-0095 § 10) */
export function autosaveOptionsFor(serverMode: boolean): AutosaveOptions {
  return { daily: serverMode };
}

/** Copie du jour du fichier fixe dans `quotidiennes/`, puis suppression des plus anciennes */
function rotateDaily(dir: string, source: string, now: Date): void {
  const dailyDir = path.join(dir, DAILY_BACKUP_DIR);
  fs.mkdirSync(dailyDir, { recursive: true });
  const plan = planDailyBackups(fs.readdirSync(dailyDir), now, DAILY_BACKUP_KEEP);
  if (plan.create) {
    const target = path.join(dailyDir, plan.create);
    fs.copyFileSync(source, `${target}.tmp`);
    fs.renameSync(`${target}.tmp`, target);
  }
  for (const name of plan.remove) fs.rmSync(path.join(dailyDir, name), { force: true });
}

export async function runBackupAutosave(
  db: AutosaveSource,
  userDataPath: string,
  documentsPath: string,
  options: AutosaveOptions = {}
): Promise<void> {
  const { dir } = resolveBackupDir(userDataPath, documentsPath);
  const main = path.join(dir, AUTOSAVE_FILE_NAME);
  await writeAtomic(main, tmp => db.exportToFile(tmp));
  if (options.daily) rotateDaily(dir, main, (options.now ?? (() => new Date()))());

  // Une compétition en échec (dossier supprimé, disque plein) n'empêche pas les autres
  const failures: string[] = [];
  const dirs = readBackupSettings(userDataPath).competitions ?? {};
  for (const comp of db.getAllCompetitions()) {
    const compDir = dirs[comp.id];
    if (!compDir) continue;
    const target = path.join(compDir, competitionAutosaveName(comp.title, comp.id));
    try {
      await writeAtomic(target, tmp => db.exportCompetitionToFile(comp.id, tmp));
    } catch (e) {
      failures.push(`${comp.id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (failures.length > 0) throw new Error(`Sauvegarde compétition(s) : ${failures.join(' ; ')}`);
}

/** Copies gardées avant mise à jour du serveur (ADR-0095 § 5 et 6) */
export const PRE_UPDATE_BACKUP_DIR = 'avant-mise-a-jour';
export const PRE_UPDATE_BACKUP_KEEP = 3;

/**
 * Sauvegarde dédiée avant une mise à jour du serveur : exporte la base dans un fichier daté, que
 * ni l'autosave (fichier fixe réécrit toutes les 2 min) ni la rotation quotidienne n'écrasent.
 * Les `PRE_UPDATE_BACKUP_KEEP` plus récentes sont gardées. Renvoie le chemin du fichier.
 */
export async function runPreUpdateBackup(
  db: AutosaveSource,
  userDataPath: string,
  documentsPath: string,
  now: () => Date = () => new Date()
): Promise<string> {
  const { dir } = resolveBackupDir(userDataPath, documentsPath);
  const target = path.join(
    dir,
    PRE_UPDATE_BACKUP_DIR,
    `BPM-Escrime-avant-mise-a-jour-${now().toISOString().replace(/[:.]/g, '-')}.bpm`
  );
  await writeAtomic(target, tmp => db.exportToFile(tmp));
  const old = fs
    .readdirSync(path.dirname(target))
    .filter(n => /^BPM-Escrime-avant-mise-a-jour-.*\.bpm$/.test(n))
    .sort()
    .slice(0, -PRE_UPDATE_BACKUP_KEEP);
  for (const name of old) fs.rmSync(path.join(path.dirname(target), name), { force: true });
  return target;
}
