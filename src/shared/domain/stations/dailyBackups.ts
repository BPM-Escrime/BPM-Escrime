/**
 * Rotation des sauvegardes quotidiennes du serveur (docs/adr/0095 § 10) : règle pure,
 * la date est injectée (docs/adr/0002).
 */
export const DAILY_BACKUP_KEEP = 7;
export const DAILY_BACKUP_DIR = 'quotidiennes';

const NAME = /^BPM-Escrime-(\d{4}-\d{2}-\d{2})\.bpm$/;

/** Date locale AAAA-MM-JJ */
export function dayStamp(now: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function dailyBackupName(now: Date): string {
  return `BPM-Escrime-${dayStamp(now)}.bpm`;
}

export interface DailyBackupPlan {
  /** Nom à créer aujourd'hui, null s'il existe déjà */
  create: string | null;
  /** Noms à supprimer : au-delà des `keep` plus récentes (noms étrangers jamais touchés) */
  remove: string[];
}

export function planDailyBackups(existing: string[], now: Date, keep: number): DailyBackupPlan {
  const today = dailyBackupName(now);
  const create = existing.includes(today) ? null : today;
  const names = new Set(existing.filter(n => NAME.test(n)));
  if (create) names.add(create);
  const sorted = [...names].sort().reverse(); // récentes d'abord (ordre ISO)
  const remove = sorted.slice(Math.max(1, keep)).filter(n => n !== today);
  return { create, remove };
}
