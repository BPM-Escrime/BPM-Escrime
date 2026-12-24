/**
 * Sauvegardes du serveur Pi : liste et restauration par la console (docs/adr/0106, #2776).
 * Réservé à l'image (`BPM_ESCRIME_IMAGE=1`). Le client ne donne qu'un NOM de copie, relu dans la
 * liste du serveur : jamais de chemin. Restaure tout le contenu de la base sauf `app_settings`
 * (réglages du poste, gardés tels quels) ; copie de sécurité d'abord ; le moteur se termine avec
 * un code non nul que `Restart=on-failure` relance. Journal ordinaire, compte auteur, identifiants
 * seulement (docs/adr/0096 § 5). Sans import d'Electron : tout est injecté (testable).
 */
import {
  ensureManualBackupDir,
  listServerBackups,
  pruneDatedBackups,
  resolveServerBackup,
  runManualBackup,
  runPreRestoreBackup,
  type AutosaveSource,
  type ServerBackupEntry,
} from '../autosaveBackup';
import { RestoreCopyError } from '../../database/restoreCopy';
import { logger, LogCategory } from '../../shared/services/logger';
import { CommandError } from '../engine/commands/context';
import type { ClientSessionInfo } from './closeGuard';

export interface ServerBackupsDeps {
  enabled: boolean;
  userDataDir: () => string;
  documentsDir: () => string;
  db: AutosaveSource & { replaceWithPlainCopy(copyFile: string): void; saveAsync(): Promise<void> };
  /** Épreuve ouverte ou servie aux tablettes, serveur distant actif : motif lisible, ou null */
  busyReason: () => string | null;
  sessions: () => ClientSessionInfo[];
  /** Taille de la base (octets) et espace libre du volume du dossier de sauvegarde ; null : mesure indisponible (ADR-0107 § 3) */
  dbSize: () => number;
  freeBytes: (dir: string) => number | null;
  /** Termine le processus avec un code non nul (relance par systemd) */
  restart: () => void;
  /** Laisse la réponse partir avant le redémarrage */
  defer?: (fn: () => void) => void;
  now?: () => Date;
}

export interface RestoreCaller {
  /** Compte (identifiant seulement) et session de l'appelant : sa session est exclue du contrôle */
  account: string | null;
  sessionId: string | null;
}

export interface ServerBackups {
  list(): ServerBackupEntry[];
  /** Copie à la demande (ADR-0107) : retourne le nom de la copie créée */
  create(caller?: RestoreCaller): Promise<{ name: string }>;
  restore(name: string, caller?: RestoreCaller): Promise<void>;
}

const ACCOUNT = /^[\w-]{1,64}$/;

const REASONS: Record<RestoreCopyError['reason'], string> = {
  unreadable: 'Copie illisible ou endommagée : rien n’a été remplacé.',
  newer: 'Copie plus récente que cette version du serveur : rien n’a été remplacé.',
  settings: 'Copie sans réglages du poste : rien n’a été remplacé.',
};

export function createServerBackups(deps: ServerBackupsDeps): ServerBackups {
  const guard = () => {
    if (!deps.enabled) throw new CommandError('unavailable', 'Réservée à l’image Raspberry Pi');
  };
  let running = false;
  let creating = false;
  const prune = (protect: string) => {
    try {
      pruneDatedBackups('restore', deps.userDataDir(), deps.documentsDir(), protect);
    } catch {
      // la rotation ne remet pas en cause une restauration
    }
  };

  return {
    async create(caller = { account: null, sessionId: null }) {
      const by = caller.account && ACCOUNT.test(caller.account) ? caller.account : 'inconnu';
      const refuse = (message: string): never => {
        logger.warn(LogCategory.SYSTEM, `[Sauvegarde] refusée (compte ${by}) : ${message}`);
        throw new CommandError('restore_busy', message);
      };
      if (!deps.enabled) {
        logger.warn(LogCategory.SYSTEM, `[Sauvegarde] refusée (compte ${by}) : hors image`);
      }
      guard();
      if (running) refuse('Une restauration est en cours : réessayer ensuite.');
      if (creating) refuse('Une sauvegarde est déjà en cours.');
      creating = true;
      try {
        let name: string;
        try {
          // Dossier créé avant la mesure (Pi neuf) ; au moins trois fois la base de libre
          const dir = ensureManualBackupDir(deps.userDataDir(), deps.documentsDir());
          const free = deps.freeBytes(dir);
          if (free === null || free < 3 * deps.dbSize()) {
            throw new CommandError(
              'backup_no_space',
              'Espace disque insuffisant pour sauvegarder la base.'
            );
          }
          await deps.db.saveAsync();
          name = await runManualBackup(deps.db, deps.userDataDir(), deps.documentsDir(), deps.now);
        } catch (e) {
          if (e instanceof CommandError) {
            logger.warn(LogCategory.SYSTEM, `[Sauvegarde] refusée (compte ${by}) : ${e.message}`);
            throw e;
          }
          // Message d'exception : jamais journalisé tel quel (il peut contenir un chemin)
          logger.error(
            LogCategory.SYSTEM,
            `[Sauvegarde] échec (compte ${by}) : écriture impossible`
          );
          throw new CommandError('write_failed', 'Écriture de la sauvegarde impossible');
        }
        logger.info(LogCategory.SYSTEM, `[Sauvegarde] copie « ${name} » créée par le compte ${by}`);
        return { name };
      } finally {
        creating = false;
      }
    },

    list() {
      guard();
      return listServerBackups(deps.userDataDir(), deps.documentsDir());
    },

    async restore(name, caller = { account: null, sessionId: null }) {
      const by = caller.account && ACCOUNT.test(caller.account) ? caller.account : 'inconnu';
      if (!deps.enabled) {
        // Refus hors image journalisé : compte seulement, jamais le nom saisi par le client
        logger.warn(LogCategory.SYSTEM, `[Restauration] refusée (compte ${by}) : hors image`);
      }
      guard();
      const chosen = resolveServerBackup(deps.userDataDir(), deps.documentsDir(), name);
      // Le nom saisi par le client n'est journalisé que s'il figure dans la liste du serveur
      const copy = chosen ? ` (copie « ${name} »)` : '';
      const refuse = (code: 'restore_refused' | 'restore_busy', message: string): never => {
        logger.warn(
          LogCategory.SYSTEM,
          `[Restauration] refusée (compte ${by})${copy} : ${message}`
        );
        throw new CommandError(code, message);
      };
      // Autre session que celle de l'appelant ; sans identifiant d'appelant, toutes comptent
      const inUse = (): string | null => {
        const busy = deps.busyReason();
        if (busy) return busy;
        const others = deps
          .sessions()
          .filter(s => !(caller.sessionId && s.sessionId === caller.sessionId));
        return others.length > 0
          ? `${others.length} autre(s) session(s) connectée(s) : les déconnecter avant de restaurer.`
          : null;
      };
      if (running) refuse('restore_busy', 'Une restauration est déjà en cours.');
      if (creating) refuse('restore_busy', 'Une sauvegarde est en cours : réessayer ensuite.');
      if (!chosen) refuse('restore_refused', 'Copie inconnue : choisir une copie de la liste.');
      const busyNow = inUse();
      if (busyNow) refuse('restore_busy', busyNow);

      running = true;
      let safetyDone = false;
      try {
        // Copie de sécurité AVANT tout remplacement ; si elle échoue, rien n'est remplacé
        try {
          await runPreRestoreBackup(deps.db, deps.userDataDir(), deps.documentsDir(), deps.now);
        } catch (e) {
          logger.error(
            LogCategory.SYSTEM,
            `[Restauration] copie de sécurité impossible${copy} : ${e instanceof Error ? e.message : String(e)}`
          );
          return refuse('restore_refused', 'Copie de sécurité impossible : rien n’a été remplacé.');
        }
        safetyDone = true;
        // Une session ou une épreuve ouverte pendant la copie : relu juste avant de remplacer
        const busyAfter = inUse();
        if (busyAfter) return refuse('restore_busy', busyAfter);
        try {
          deps.db.replaceWithPlainCopy(chosen!.path);
        } catch (e) {
          if (e instanceof RestoreCopyError) return refuse('restore_refused', REASONS[e.reason]);
          // Échec après la fermeture de la base : le service est relancé sur l'ancien fichier
          logger.error(
            LogCategory.SYSTEM,
            `[Restauration] échec du remplacement (compte ${by})${copy} : ${e instanceof Error ? e.message : String(e)}`
          );
          (deps.defer ?? defaultDefer)(deps.restart);
          throw new CommandError('internal', 'Restauration impossible : le serveur redémarre.');
        }
        logger.info(
          LogCategory.SYSTEM,
          `[Restauration] copie « ${name} » restaurée par le compte ${by} : le serveur redémarre`
        );
        (deps.defer ?? defaultDefer)(deps.restart);
      } finally {
        // Rotation après le remplacement (ou le refus), jamais la copie choisie
        if (safetyDone) prune(name);
        running = false;
      }
    },
  };
}

function defaultDefer(fn: () => void): void {
  setTimeout(fn, 1000);
}
