/**
 * Mise à jour du serveur Raspberry Pi depuis la console (docs/adr/0095 § 5 et 7).
 *
 * Le moteur (utilisateur `bpm`, sans droit root) cherche la release stable, télécharge le `.deb`
 * arm64, vérifie URL de confiance et SHA-256, fait la sauvegarde, puis dépose le fichier dans
 * `update/` : l'assistant root du paquet (`bpm-escrime-apply-update`) l'installe. Le fichier
 * `pending.deb` est déposé en dernier (l'unité `path` se déclenche dessus). Le moteur n'installe rien.
 */
import fs from 'fs';
import path from 'path';
import {
  SERVER_UPDATE_CHANNEL,
  SERVER_UPDATE_DROP,
  selectServerUpdatePackage,
  type ServerUpdateAsset,
} from '../../shared/domain/stations/serverUpdate';
import { logger, LogCategory } from '../../shared/services/logger';
import { CommandError } from '../engine/commands/context';
import { isTrustedDownloadUrl, verifyFileSha256 } from '../updateIntegrity';
import {
  isNewerRelease,
  parseReleaseBuild,
  parseReleaseVersion,
  pickLatestRelease,
  type ReleaseLike,
} from '../updateReleases';

export type ServerUpdateRelease = ReleaseLike & { assets?: ServerUpdateAsset[] };

export interface ServerUpdateInfo {
  /** Poste de l'image Raspberry Pi : seul cas où la mise à jour est offerte */
  supported: boolean;
  channel: typeof SERVER_UPDATE_CHANNEL;
  current: { version: string; build: number };
  /** Version stable plus récente, ou null */
  available: { version: string | null; build: number; fileName: string } | null;
  /** Dépôt en cours de traitement par l'assistant root */
  pending: boolean;
}

export interface ServerUpdateDeps {
  /** Poste de l'image (BPM_ESCRIME_IMAGE=1) */
  enabled: boolean;
  /** Dépôt lu par l'assistant root : `/var/lib/bpm-escrime/update` */
  dir: string;
  current: () => { version: string; build: number };
  /** Releases publiées ; null : dépôt injoignable */
  releases: () => Promise<ServerUpdateRelease[] | null>;
  /** Télécharge vers `dest` (URL de confiance contrôlée avant par ce module) */
  download: (url: string, dest: string) => Promise<void>;
  /** Sauvegarde automatique avant la mise à jour (ADR-0095 : jamais sans sauvegarde préalable) */
  backup: () => Promise<void>;
  now?: () => Date;
}

export interface ServerUpdate {
  /** `check` : interroge le dépôt des versions (sinon aucune requête réseau) */
  info(check?: boolean): Promise<ServerUpdateInfo>;
  /** Télécharge, vérifie, sauvegarde, dépose. Renvoie la version déposée. */
  /** `account` : identifiant du compte auteur, écrit au journal et dans le marqueur (ADR-0096 § 5) */
  install(account?: string | null): Promise<{ version: string | null; build: number }>;
}

export function createServerUpdate(deps: ServerUpdateDeps): ServerUpdate {
  let installing = false;
  const drop = (name: string) => path.join(deps.dir, name);

  const requireImage = () => {
    if (!deps.enabled) {
      throw new CommandError(
        'unavailable',
        'Mise à jour du serveur : réservée à l’image Raspberry Pi'
      );
    }
  };

  /** Release stable plus récente avec un `.deb` arm64 vérifiable, sinon null */
  const latest = async () => {
    const releases = await deps.releases();
    if (!releases) {
      logger.warn(LogCategory.SYSTEM, '[Mise à jour] dépôt des versions injoignable');
      throw new CommandError('update_unreachable', 'Dépôt des versions injoignable');
    }
    // Canal stable : pré-releases exclues (jamais `dev`, ADR-0095 § 7)
    const release = pickLatestRelease(releases, false);
    if (!release || !isNewerRelease(release, deps.current())) return null;
    const pkg = selectServerUpdatePackage(release.assets ?? []);
    if (!pkg) {
      throw new CommandError(
        'update_refused',
        'Release stable sans paquet arm64 ou sans empreinte SHA-256 publiée : mise à jour refusée'
      );
    }
    return { release, pkg };
  };

  return {
    async info(check = false) {
      const current = deps.current();
      const base = {
        supported: deps.enabled,
        channel: SERVER_UPDATE_CHANNEL,
        current,
        pending: fs.existsSync(drop(SERVER_UPDATE_DROP.deb)),
      };
      if (!deps.enabled || !check) return { ...base, available: null };
      const found = await latest();
      return {
        ...base,
        available: found
          ? {
              version: parseReleaseVersion(found.release),
              build: parseReleaseBuild(found.release),
              fileName: found.pkg.name,
            }
          : null,
      };
    },

    async install(account = null) {
      requireImage();
      if (installing || fs.existsSync(drop(SERVER_UPDATE_DROP.deb))) {
        throw new CommandError('update_refused', 'Une mise à jour est déjà en cours');
      }
      installing = true;
      const tmp = drop('download.tmp');
      try {
        const found = await latest();
        if (!found) throw new CommandError('update_none', 'Aucune mise à jour du canal stable');
        const { release, pkg } = found;
        if (!isTrustedDownloadUrl(pkg.url)) {
          throw new CommandError('update_refused', 'Adresse de téléchargement non fiable');
        }
        fs.mkdirSync(deps.dir, { recursive: true });
        // Dépôt remis à zéro : jamais de reste d'une tentative précédente
        for (const name of Object.values(SERVER_UPDATE_DROP))
          fs.rmSync(drop(name), { force: true });
        fs.rmSync(tmp, { force: true });
        await deps.download(pkg.url, tmp);
        // SHA-256 du paquet reçu, publié avec la release : écart = rien n'est déposé
        if (!(await verifyFileSha256(tmp, pkg.sha256))) {
          throw new CommandError('update_refused', 'Empreinte SHA-256 du paquet incorrecte');
        }
        // Sauvegarde AVANT le dépôt : sans elle, aucune mise à jour (ADR-0095 interdit)
        try {
          await deps.backup();
        } catch {
          throw new CommandError('update_refused', 'Sauvegarde avant mise à jour impossible');
        }
        const at = (deps.now ?? (() => new Date()))().toISOString();
        fs.writeFileSync(drop(SERVER_UPDATE_DROP.sha256), `${pkg.sha256}  pending.deb\n`, {
          mode: 0o644,
        });
        // Compte auteur relu par l'assistant root pour son journal : identifiants seulement
        const by = account && /^[\w-]{1,64}$/.test(account) ? account : 'inconnu';
        fs.writeFileSync(drop(SERVER_UPDATE_DROP.backup), `${at} ${by}\n`, { mode: 0o644 });
        // En dernier : l'unité `path` de l'assistant root se déclenche sur ce fichier
        fs.renameSync(tmp, drop(SERVER_UPDATE_DROP.deb));
        logger.info(
          LogCategory.SYSTEM,
          `[Mise à jour] préparée par le compte ${by} : ${parseReleaseVersion(release) ?? '?'} (build ${parseReleaseBuild(release)})`
        );
        return { version: parseReleaseVersion(release), build: parseReleaseBuild(release) };
      } catch (e) {
        fs.rmSync(tmp, { force: true });
        for (const name of [SERVER_UPDATE_DROP.sha256, SERVER_UPDATE_DROP.backup]) {
          if (!fs.existsSync(drop(SERVER_UPDATE_DROP.deb))) fs.rmSync(drop(name), { force: true });
        }
        // Détail pour l'opérateur dans le journal du serveur ; l'écran traduit le code (ADR-0009)
        logger.warn(
          LogCategory.SYSTEM,
          `[Mise à jour] refusée (compte ${account && /^[\w-]{1,64}$/.test(account) ? account : 'inconnu'}) : ${e instanceof Error ? e.message : String(e)}`
        );
        if (e instanceof CommandError) throw e;
        throw new CommandError('update_refused', 'Téléchargement de la mise à jour impossible');
      } finally {
        installing = false;
      }
    },
  };
}
