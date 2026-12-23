/**
 * Branchement réel de la mise à jour du serveur Pi (docs/adr/0095 § 5) : image, dossier de dépôt,
 * sauvegarde datée. Sans import d'Electron : réseau et version injectés (testable).
 */
import fs from 'fs';
import path from 'path';
import { runPreUpdateBackup, type AutosaveSource } from '../autosaveBackup';
import { createServerUpdate, type ServerUpdate, type ServerUpdateRelease } from './serverUpdate';

/** Base de l'image : dépôt `update/` lu par l'assistant root (`packaging/pi/bin/bpm-escrime-apply-update`) */
export const SERVER_UPDATE_BASE = '/var/lib/bpm-escrime';
export const SERVER_RELEASES_URL =
  'https://api.github.com/repos/BPM-Escrime/BPM-Escrime/releases?per_page=30';

export interface ServerUpdatePortOptions {
  env: Readonly<Record<string, string | undefined>>;
  db: AutosaveSource & { saveAsync(): Promise<void> };
  userDataDir: () => string;
  documentsDir: () => string;
  version: () => { version: string; build: number };
  getReleases: (url: string) => Promise<ServerUpdateRelease[] | null>;
  download: (url: string, dest: string) => Promise<void>;
}

export function createServerUpdatePort(opts: ServerUpdatePortOptions): ServerUpdate {
  return createServerUpdate({
    // Image Raspberry Pi seulement (BPM_ESCRIME_IMAGE=1, posé par l'unité du paquet)
    enabled: opts.env.BPM_ESCRIME_IMAGE === '1',
    dir: path.join(opts.env.BPM_UPDATE_BASE || SERVER_UPDATE_BASE, 'update'),
    current: opts.version,
    releases: () => opts.getReleases(SERVER_RELEASES_URL),
    download: opts.download,
    backup: async () => {
      await opts.db.saveAsync();
      // Copie datée dédiée : l'autosave (fichier fixe) serait réécrite par la nouvelle version
      await runPreUpdateBackup(opts.db, opts.userDataDir(), opts.documentsDir());
    },
  });
}

/** Dépôt de mise à jour non vide : l'assistant root ne l'a pas encore appliqué (docs/adr/0106 § 3) */
export function updatePending(env: Readonly<Record<string, string | undefined>>): boolean {
  const dir = path.join(env.BPM_UPDATE_BASE || SERVER_UPDATE_BASE, 'update');
  try {
    return fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}
