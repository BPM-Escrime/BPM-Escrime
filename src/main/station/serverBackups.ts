/**
 * Sauvegardes du serveur Pi : liste et restauration par la console (docs/adr/0106, #2776).
 * Réservé à l'image (`BPM_ESCRIME_IMAGE=1`). Le client ne donne qu'un NOM de copie, relu dans la
 * liste du serveur : jamais de chemin. Restaure tout le contenu de la base sauf `app_settings`
 * (réglages du poste, gardés tels quels) ; copie de sécurité d'abord ; le moteur se termine avec
 * un code non nul que `Restart=on-failure` relance. Journal ordinaire, compte auteur, identifiants
 * seulement (docs/adr/0096 § 5). Sans import d'Electron : tout est injecté (testable).
 */
import {
  listServerBackups,
  pruneDatedBackups,
  resolveServerBackup,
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
  db: AutosaveSource & { replaceWithPlainCopy(copyFile: string): void };
  /** Épreuve ouverte ou servie aux tablettes, serveur distant actif : motif lisible, ou null */
  busyReason: () => string | null;
  sessions: () => ClientSessionInfo[];
  /** Termine le processus avec un code non nul (relance par systemd) */
  restart: () => void;
  /** Laisse la réponse partir avant le redémarrage */
  defer?: (fn: () => void) => void;
  now?: () => Date;
}

export interface RestoreCaller {
  /** Compte de la session appelante (identifiant seulement) et adresse de son poste */
  account: string | null;
  address: string | null;
}

export interface ServerBackups {
  list(): ServerBackupEntry[];
  restore(name: string, caller?: RestoreCaller): Promise<void>;
}

const ACCOUNT = /^[\w-]{1,64}$/;
const plain = (address: string | null) => (address ?? '').replace(/^::ffff:/, '');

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

  return {
    list() {
      guard();
      return listServerBackups(deps.userDataDir(), deps.documentsDir());
    },

    async restore(name, caller = { account: null, address: null }) {
      guard();
      const by = caller.account && ACCOUNT.test(caller.account) ? caller.account : 'inconnu';
      const refuse = (code: 'restore_refused' | 'restore_busy', message: string): never => {
        logger.warn(LogCategory.SYSTEM, `[Restauration] refusée (compte ${by}) : ${message}`);
        throw new CommandError(code, message);
      };
      if (running) refuse('restore_busy', 'Une restauration est déjà en cours.');
      const chosen = resolveServerBackup(deps.userDataDir(), deps.documentsDir(), name);
      if (!chosen) refuse('restore_refused', 'Copie inconnue : choisir une copie de la liste.');
      const busy = deps.busyReason();
      if (busy) refuse('restore_busy', busy);
      // Les autres sessions de la console et postes clients ; celle de l'appelant est exclue
      const others = deps
        .sessions()
        .filter(s => !(s.login === caller.account && plain(s.address) === plain(caller.address)));
      if (others.length > 0) {
        refuse(
          'restore_busy',
          `${others.length} autre(s) session(s) connectée(s) : les déconnecter avant de restaurer.`
        );
      }

      running = true;
      try {
        // Copie de sécurité AVANT tout remplacement ; si elle échoue, rien n'est remplacé
        try {
          await runPreRestoreBackup(deps.db, deps.userDataDir(), deps.documentsDir(), deps.now);
        } catch (e) {
          logger.error(
            LogCategory.SYSTEM,
            `[Restauration] copie de sécurité impossible : ${e instanceof Error ? e.message : String(e)}`
          );
          return refuse('restore_refused', 'Copie de sécurité impossible : rien n’a été remplacé.');
        }
        try {
          deps.db.replaceWithPlainCopy(chosen!.path);
        } catch (e) {
          if (e instanceof RestoreCopyError) return refuse('restore_refused', REASONS[e.reason]);
          // Échec après la fermeture de la base : le service est relancé sur l'ancien fichier
          logger.error(
            LogCategory.SYSTEM,
            `[Restauration] échec du remplacement (compte ${by}) : ${e instanceof Error ? e.message : String(e)}`
          );
          (deps.defer ?? defaultDefer)(deps.restart);
          throw new CommandError('internal', 'Restauration impossible : le serveur redémarre.');
        }
        // Rotation APRÈS le remplacement, sans jamais retirer la copie choisie
        try {
          pruneDatedBackups('restore', deps.userDataDir(), deps.documentsDir(), name);
        } catch {
          // la rotation ne remet pas en cause une restauration réussie
        }
        logger.info(
          LogCategory.SYSTEM,
          `[Restauration] copie « ${name} » restaurée par le compte ${by} : le serveur redémarre`
        );
        (deps.defer ?? defaultDefer)(deps.restart);
      } finally {
        running = false;
      }
    },
  };
}

function defaultDefer(fn: () => void): void {
  setTimeout(fn, 1000);
}
