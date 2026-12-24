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
  try {
    await write(tmp);
    fs.renameSync(tmp, target);
  } catch (e) {
    // Aucun fichier partiel ne reste (copie datée : le nom ne sera jamais réécrit)
    fs.rmSync(tmp, { force: true });
    throw e;
  }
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
/** Copies gardées avant restauration (ADR-0106 § 4) */
export const PRE_RESTORE_BACKUP_DIR = 'avant-restauration';
export const PRE_RESTORE_BACKUP_KEEP = 3;

/** Copies créées à la demande depuis la console (ADR-0107 § 2) */
export const MANUAL_BACKUP_DIR = 'a-la-demande';
export const MANUAL_BACKUP_KEEP = 10;

export type ServerBackupKind = 'update' | 'restore' | 'manual';

const KINDS: Record<ServerBackupKind, { dir: string; prefix: string; keep: number }> = {
  update: {
    dir: PRE_UPDATE_BACKUP_DIR,
    prefix: 'BPM-Escrime-avant-mise-a-jour-',
    keep: PRE_UPDATE_BACKUP_KEEP,
  },
  restore: {
    dir: PRE_RESTORE_BACKUP_DIR,
    prefix: 'BPM-Escrime-avant-restauration-',
    keep: PRE_RESTORE_BACKUP_KEEP,
  },
  manual: {
    dir: MANUAL_BACKUP_DIR,
    prefix: 'BPM-Escrime-a-la-demande-',
    keep: MANUAL_BACKUP_KEEP,
  },
};
const dateStamp = (now: Date) => now.toISOString().replace(/[:.]/g, '-');
const isDated = (kind: ServerBackupKind, name: string) =>
  name.startsWith(KINDS[kind].prefix) && /^[\w.-]+\.bpm$/.test(name);

/** Copie datée de la base : jamais écrasée, jamais de chemin donné par l'appelant */
async function writeDatedBackup(
  kind: ServerBackupKind,
  db: AutosaveSource,
  userDataPath: string,
  documentsPath: string,
  now: Date
): Promise<string> {
  const { dir } = resolveBackupDir(userDataPath, documentsPath);
  const target = path.join(dir, KINDS[kind].dir, `${KINDS[kind].prefix}${dateStamp(now)}.bpm`);
  await writeAtomic(target, tmp => db.exportToFile(tmp));
  return target;
}

/** Garde les `keep` plus récentes ; `protect` (copie choisie pour une restauration) n'est jamais retirée */
export function pruneDatedBackups(
  kind: ServerBackupKind,
  userDataPath: string,
  documentsPath: string,
  protect?: string
): void {
  const folder = path.join(resolveBackupDir(userDataPath, documentsPath).dir, KINDS[kind].dir);
  if (!fs.existsSync(folder)) return;
  const names = fs
    .readdirSync(folder)
    .filter(n => isDated(kind, n))
    .sort();
  if (kind === 'manual') {
    // ADR-0107 § 2 : la copie créée compte dans les `keep` et n'est jamais retirée, même la plus
    // ancienne par son nom (horloge reculée)
    const others = names.filter(n => n !== protect);
    const room = KINDS[kind].keep - (protect && names.includes(protect) ? 1 : 0);
    for (const name of others.slice(0, Math.max(0, others.length - Math.max(0, room)))) {
      fs.rmSync(path.join(folder, name), { force: true });
    }
    return;
  }
  // ADR-0106 § 4 : les `keep` plus récentes ; la copie choisie n'est jamais retirée
  const old = names.slice(0, Math.max(0, names.length - KINDS[kind].keep));
  for (const name of old) {
    if (name !== protect) fs.rmSync(path.join(folder, name), { force: true });
  }
}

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
  const target = await writeDatedBackup('update', db, userDataPath, documentsPath, now());
  pruneDatedBackups('update', userDataPath, documentsPath);
  return target;
}

/**
 * Copie de sécurité avant une restauration (ADR-0106 § 4), SANS rotation : elle se fait après le
 * remplacement (`pruneDatedBackups`), pour ne jamais supprimer la copie choisie.
 */
export function runPreRestoreBackup(
  db: AutosaveSource,
  userDataPath: string,
  documentsPath: string,
  now: () => Date = () => new Date()
): Promise<string> {
  return writeDatedBackup('restore', db, userDataPath, documentsPath, now());
}

/** Dossier des copies à la demande, créé s'il manque (Pi neuf : la mesure d'espace en a besoin, ADR-0107 § 3) */
export function ensureManualBackupDir(userDataPath: string, documentsPath: string): string {
  const dir = path.join(resolveBackupDir(userDataPath, documentsPath).dir, MANUAL_BACKUP_DIR);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Copie à la demande (ADR-0107 § 2) : fichier daté, puis rotation (les `MANUAL_BACKUP_KEEP` plus
 * récentes) qui protège la copie créée, même si l'horloge a reculé. Renvoie son nom.
 */
export async function runManualBackup(
  db: AutosaveSource,
  userDataPath: string,
  documentsPath: string,
  now: () => Date = () => new Date()
): Promise<string> {
  ensureManualBackupDir(userDataPath, documentsPath);
  const target = await writeDatedBackup('manual', db, userDataPath, documentsPath, now());
  const name = path.basename(target);
  try {
    pruneDatedBackups('manual', userDataPath, documentsPath, name);
  } catch {
    // la copie est écrite : une rotation en échec ne la remet pas en cause
  }
  return name;
}

export interface ServerBackupEntry {
  name: string;
  kind: ServerBackupKind;
  /** Date de la copie (ISO, heure de modification) */
  date: string;
  size: number;
}

/** Copies des trois dossiers, les plus récentes d'abord. Seul un nom de cette liste est restaurable. */
export function listServerBackups(
  userDataPath: string,
  documentsPath: string
): ServerBackupEntry[] {
  const base = resolveBackupDir(userDataPath, documentsPath).dir;
  const out: ServerBackupEntry[] = [];
  for (const kind of Object.keys(KINDS) as ServerBackupKind[]) {
    const folder = path.join(base, KINDS[kind].dir);
    if (!fs.existsSync(folder)) continue;
    for (const name of fs.readdirSync(folder)) {
      if (!isDated(kind, name)) continue;
      const stat = fs.lstatSync(path.join(folder, name));
      if (!stat.isFile()) continue;
      out.push({ name, kind, date: stat.mtime.toISOString(), size: stat.size });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.name.localeCompare(a.name));
}

/** Chemin d'une copie nommée dans la liste ; null si le nom n'y figure pas (jamais un chemin client) */
export function resolveServerBackup(
  userDataPath: string,
  documentsPath: string,
  name: string
): { path: string; kind: ServerBackupKind } | null {
  const entry = listServerBackups(userDataPath, documentsPath).find(e => e.name === name);
  if (!entry) return null;
  const base = resolveBackupDir(userDataPath, documentsPath).dir;
  return { path: path.join(base, KINDS[entry.kind].dir, entry.name), kind: entry.kind };
}
