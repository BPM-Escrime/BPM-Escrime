/**
 * BPM - Escrime - Port du poste (#1981 lot 2, docs/adr/0022)
 * Branche sur le CommandContext ce que les opérations du poste ne peuvent pas faire seules :
 * thèmes d'écrans (<userData>/themes.json), réglages RGPD (<userData>/privacy-settings.json),
 * serveur MCP, pistes de la journée en temps réel (serveurs distants des épreuves), dossiers
 * par défaut de l'agent, recherche de lieu (docs/adr/0026), bibliothèque de logos
 * (<userData>/logos.json), proxy réseau (session Electron, fourni par main.ts), données du rapport
 * de diagnostic, publication des résultats (GREG, dépôt FTP / HTTP). Remplace les canaux `settings:*`, `themes:*`, `eventDay:*`, `privacy:*`,
 * `mcp:*`, `proxy:*`, `app:getLogos`, `app:saveLogos`, `diagnostic:exportReport`,
 * `greg:publish` et `ftp:publish` migrés.
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import path from 'path';
import type { DatabaseManager } from '../database';
import type { StationPort } from './engine/commands/context';
import { createThemesStore } from './themesStore';
import {
  readPrivacySettings,
  sanitizePrivacySettings,
  writePrivacySettings,
} from './privacySettings';
import { setNameMasking } from './remote/publicDto';
import { createDayStripService, type DayStripServiceContext } from './remote/dayStripService';
import type { createMcpController } from './mcp/mcpController';
import {
  competitionBackupDir,
  resolveBackupDir,
  setCompetitionBackupDir,
  updateBackupSettings,
} from './backupSettings';
import { createPlaceSearch } from './placeSearch';
import { createLogoLibraryStore } from './logoLibraryStore';
import { createUpdaterPort } from './updaterPort';
import { parseGregRequest, publishToGreg } from './publication/gregUpload';
import { parseFtpRequest, publishRemote } from './publication/ftpUpload';
import { createStationAccounts, registerStationAccounts } from './stationAccounts';
import { createStationAudit } from './stationAudit';
import { measureDisk } from './diskMeasure';
import type { ServerUpdateRelease } from './station/serverUpdate';
import { createServerUpdatePort, updatePending } from './station/serverUpdatePort';
import { createServerBackups } from './station/serverBackups';
import type { ClientSessionInfo } from './station/closeGuard';
import { downloadToFile, getJson } from './updateHttp';
import { getVersionInfo } from './versionInfo';
import { createSetupPort } from './station/stationSetup';
import { activeLanInterfaces } from './remote/network';

export interface StationPortOptions {
  db: DatabaseManager;
  userDataDir: () => string;
  /** Poste lancé avec --server (ADR-0060) : compte admin utilisable */
  serverMode?: boolean;
  /** Documents de l'utilisateur : dossier de sauvegarde par défaut */
  documentsDir: () => string;
  defaultAgentFolders: string[];
  /** Contrôleur du serveur MCP, créé après le port : lu à l'appel */
  mcp: () => ReturnType<typeof createMcpController>;
  /** Épreuve ouverte à l'écran ou servie aux tablettes (#1882) */
  isCompetitionBusy: (competitionId: string) => boolean;
  getServer: DayStripServiceContext['getServer'];
  /** Proxy réseau appliqué à la session Electron (proxySession.ts) */
  proxy: StationPort['proxy'];
  /** Données techniques du rapport de diagnostic (diagnosticInput.ts) */
  diagnostics: StationPort['diagnostics'];
  /** Serveur du mode Client-Serveur (station/stationServer.ts, docs/adr/0029) */
  server?: StationPort['server'] & { sessions?: () => ClientSessionInfo[] };
  /** Termine le processus avec un code non nul : systemd relance le service (ADR-0106 § 5) */
  restart?: () => void;
  /** Un serveur distant (épreuve, entraînement…) est actif : refus de restaurer (ADR-0106 § 3) */
  remoteServerActive?: () => boolean;
}

export interface StationServices {
  port: StationPort;
  /** Arrêt de l'affectation automatique des pistes (avant fermeture de l'application) */
  stop(): void;
}

export function createStationPort(opts: StationPortOptions): StationServices {
  const dayStrips = createDayStripService({ db: opts.db, getServer: opts.getServer });
  // Comptes du multi-poste : aussi lus par le serveur du mode Client-Serveur (docs/adr/0029)
  const audit = createStationAudit(opts.userDataDir);
  const accounts = createStationAccounts(opts.userDataDir, undefined, {
    serverMode: opts.serverMode,
    audit: entry => audit.record(entry),
  });
  registerStationAccounts(accounts);
  const port: StationPort = {
    accounts,
    audit,
    server: opts.server,
    defaultAgentFolders: () => opts.defaultAgentFolders,
    themes: createThemesStore(opts.userDataDir),
    privacy: {
      settings: () => readPrivacySettings(opts.userDataDir()),
      update: input => {
        const settings = sanitizePrivacySettings(input, readPrivacySettings(opts.userDataDir()));
        writePrivacySettings(opts.userDataDir(), settings);
        setNameMasking(settings.nameMasking);
        return settings;
      },
      isCompetitionBusy: opts.isCompetitionBusy,
    },
    mcp: {
      status: () => opts.mcp().status(),
      update: input => opts.mcp().update(input),
      regenerateToken: () => opts.mcp().regenerateAndApply(),
      log: () => opts.mcp().log(),
    },
    setup: createSetupPort(opts.userDataDir, activeLanInterfaces),
    disk: { usage: () => measureDisk(opts.userDataDir()) },
    update: createServerUpdatePort({
      env: process.env,
      db: opts.db,
      userDataDir: opts.userDataDir,
      documentsDir: opts.documentsDir,
      version: () => {
        const { version, build } = getVersionInfo();
        return { version, build };
      },
      getReleases: url => getJson<ServerUpdateRelease[]>(url),
      download: (url, dest) => downloadToFile(url, dest),
    }),
    backups: createServerBackups({
      enabled: process.env.BPM_ESCRIME_IMAGE === '1',
      userDataDir: opts.userDataDir,
      documentsDir: opts.documentsDir,
      db: opts.db,
      busyReason: () =>
        opts.remoteServerActive?.() ||
        opts.db.getAllCompetitions().some(c => opts.isCompetitionBusy(c.id))
          ? 'Une épreuve est ouverte ou servie aux tablettes, ou un serveur distant est actif : les fermer avant de restaurer.'
          : updatePending(process.env)
            ? 'Une mise à jour du serveur est en attente : la laisser se terminer avant de restaurer.'
            : null,
      sessions: () => opts.server?.sessions?.() ?? [],
      dbSize: () => {
        // Base et journal WAL : la copie lit les deux (ADR-0107 § 3)
        const file = path.join(opts.userDataDir(), 'bellepoule.db');
        try {
          let size = fs.statSync(file).size;
          try {
            size += fs.statSync(`${file}-wal`).size;
          } catch {
            // pas de journal WAL
          }
          return size;
        } catch {
          return Number.MAX_SAFE_INTEGER; // base introuvable : mesure inutilisable, refus par espace
        }
      },
      freeBytes: dir => measureDisk(dir)?.freeBytes ?? null,
      restart: opts.restart ?? (() => process.exit(75)),
    }),
    backup: {
      info: () => resolveBackupDir(opts.userDataDir(), opts.documentsDir()),
      set: dir => {
        updateBackupSettings(opts.userDataDir(), current => ({ ...current, dir }));
        return resolveBackupDir(opts.userDataDir(), opts.documentsDir());
      },
      reset: () => {
        // Dossiers propres des épreuves gardés
        updateBackupSettings(opts.userDataDir(), ({ dir: _dir, ...rest }) => rest);
        return resolveBackupDir(opts.userDataDir(), opts.documentsDir());
      },
      competitionDir: id => competitionBackupDir(opts.userDataDir(), id),
      setCompetitionDir: (id, dir) => setCompetitionBackupDir(opts.userDataDir(), id, dir),
    },
    places: { search: createPlaceSearch() },
    // Requête revérifiée (nom de fichier, taille du XML, champs) avant tout envoi
    publication: {
      greg: async raw => {
        const request = parseGregRequest(raw);
        return typeof request === 'string'
          ? { success: false, error: request }
          : publishToGreg(request);
      },
      remote: async raw => {
        const request = parseFtpRequest(raw);
        return typeof request === 'string'
          ? { success: false, error: request }
          : publishRemote(request);
      },
    },
    logos: createLogoLibraryStore(opts.userDataDir),
    proxy: opts.proxy,
    updater: createUpdaterPort(opts.userDataDir),
    diagnostics: opts.diagnostics,
    dayStrips,
  };
  return { port, stop: () => dayStrips.dispose() };
}
