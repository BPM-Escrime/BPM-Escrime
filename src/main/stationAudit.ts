/**
 * BPM - Escrime - Journal de sécurité du poste (docs/adr/0054 § 8)
 * <userData>/station-audit.log, JSON ligne à ligne : refus d'accès et changements de comptes, de
 * rôles et d'attributions. Rotation à 5 Mo (deux fichiers), conservation de 12 mois (supprimée à
 * la rotation et au démarrage, heure injectée). Une erreur d'écriture ne bloque jamais l'appelant.
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import path from 'path';
import { logger, LogCategory } from '../shared/services/logger';
import {
  AUDIT_MAX_BYTES,
  AUDIT_READ_MAX,
  auditLine,
  parseAuditLine,
  pruneAuditLines,
  type AuditEntry,
} from '../shared/domain/stations/audit';

const FILE = 'station-audit.log';
const OLD = 'station-audit.1.log';

export interface StationAudit {
  record(entry: AuditEntry): void;
  /** Entrées les plus récentes d'abord, au plus `limit` */
  list(limit?: number): AuditEntry[];
}

export function createStationAudit(
  userDataDir: () => string,
  now: () => number = Date.now,
  maxBytes: number = AUDIT_MAX_BYTES
): StationAudit {
  const file = () => path.join(userDataDir(), FILE);
  const old = () => path.join(userDataDir(), OLD);
  const readLines = (p: string): string[] => {
    try {
      return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean);
    } catch {
      return [];
    }
  };
  const write = (p: string, lines: string[]) =>
    fs.writeFileSync(p, lines.length ? `${lines.join('\n')}\n` : '', { mode: 0o600 });

  /** Supprime les lignes de plus de 12 mois des deux fichiers */
  const prune = () => {
    for (const p of [file(), old()]) {
      if (!fs.existsSync(p)) continue;
      const lines = readLines(p);
      const kept = pruneAuditLines(lines, now());
      if (kept.length !== lines.length) write(p, kept);
    }
  };

  const guard = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      logger.warn(
        LogCategory.SYSTEM,
        '[Audit] journal de sécurité inaccessible',
        undefined,
        e as Error
      );
    }
  };
  guard(prune);

  return {
    record(entry) {
      guard(() => {
        fs.mkdirSync(userDataDir(), { recursive: true });
        const size = fs.existsSync(file()) ? fs.statSync(file()).size : 0;
        if (size >= maxBytes) {
          // Rotation : le fichier courant devient l'ancien, qui est remplacé
          if (fs.existsSync(old())) fs.rmSync(old());
          fs.renameSync(file(), old());
          prune();
        }
        fs.appendFileSync(file(), `${auditLine(entry)}\n`, { mode: 0o600 });
      });
    },
    list(limit = 200) {
      const max = Math.min(Math.max(1, Math.floor(limit)), AUDIT_READ_MAX);
      const entries = [...readLines(old()), ...readLines(file())]
        .map(parseAuditLine)
        .filter((e): e is AuditEntry => e !== null);
      return entries.slice(-max).reverse();
    },
  };
}
