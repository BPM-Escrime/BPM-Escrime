/**
 * Restauration de la base depuis une copie en clair (docs/adr/0106 § 2 et 5) : tout le contenu de
 * la copie, sauf `app_settings` qui garde ses valeurs en cours. Le fichier préparé est écrit à côté
 * de la base puis renommé ; il est chiffré à la réouverture (`openDatabaseFile`).
 */
import Database from 'better-sqlite3-multiple-ciphers';
import * as fs from 'fs';

/** Copie inutilisable : refus sans toucher à la base courante */
export class RestoreCopyError extends Error {
  constructor(
    message: string,
    readonly reason: 'unreadable' | 'newer' | 'settings'
  ) {
    super(message);
    this.name = 'RestoreCopyError';
  }
}

export interface SettingRow {
  key: string;
  value: string;
  updated_at: string;
}

/**
 * Prépare `target` (copie de `source`, `app_settings` remplacés par `settings`). Refuse une copie
 * illisible, sans `app_settings`, ou dont le schéma est plus récent que `maxVersion`.
 * N'écrit jamais dans `source`.
 */
export function prepareRestoredCopy(
  source: string,
  target: string,
  settings: SettingRow[],
  maxVersion: number
): void {
  fs.rmSync(target, { force: true });
  fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
  let ok = false;
  try {
    const copy = new Database(target);
    try {
      try {
        const check = copy.pragma('integrity_check', { simple: true });
        if (check !== 'ok') throw new Error(String(check));
      } catch {
        throw new RestoreCopyError('Copie illisible ou endommagée', 'unreadable');
      }
      const version = (() => {
        try {
          const row = copy.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as
            { v: number | null } | undefined;
          return row?.v ?? 0;
        } catch {
          throw new RestoreCopyError('Copie sans historique de migrations', 'unreadable');
        }
      })();
      if (version > maxVersion) {
        throw new RestoreCopyError('Copie plus récente que cette version du serveur', 'newer');
      }
      const hasSettings = copy
        .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'app_settings'")
        .get();
      if (!hasSettings) throw new RestoreCopyError('Copie sans réglages du poste', 'settings');
      copy.transaction(() => {
        copy.prepare('DELETE FROM app_settings').run();
        const insert = copy.prepare(
          'INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)'
        );
        for (const r of settings) insert.run(r.key, r.value, r.updated_at);
      })();
      copy.pragma('journal_mode = DELETE');
      ok = true;
    } finally {
      copy.close();
    }
  } finally {
    if (!ok) fs.rmSync(target, { force: true });
  }
}
