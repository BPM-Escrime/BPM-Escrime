/**
 * Mise à jour du serveur Raspberry Pi depuis la console (docs/adr/0095 § 5 et 7) : choix du paquet.
 * Règle pure : ni réseau, ni fichier. Le canal est toujours `stable` sur l'image (jamais `dev`).
 */

/** Canal unique de l'image : `dev` n'est jamais proposé (ADR-0095 § 7) */
export const SERVER_UPDATE_CHANNEL = 'stable' as const;

export interface ServerUpdateAsset {
  name: string;
  browser_download_url?: string | null;
  digest?: string | null;
}

export interface ServerUpdatePackage {
  name: string;
  url: string;
  /** SHA-256 hexadécimal minuscule publié avec l'asset */
  sha256: string;
}

/** `BPM-Escrime-X.Y.Z-linux-arm64.deb` (package.json) ou `<nom>_arm64.deb` */
const DEB_ARM64 = /^[\w.+~-]+[-_.](arm64|aarch64)\.deb$/i;
const DIGEST = /^sha256:([0-9a-f]{64})$/i;

/**
 * Paquet `.deb` arm64 de la release : refusé sans SHA-256 publié (ADR-0095 : jamais de mise à jour
 * sans vérification) ni URL. Un seul candidat attendu ; plusieurs : le premier par ordre de nom.
 */
export function selectServerUpdatePackage(
  assets: readonly ServerUpdateAsset[]
): ServerUpdatePackage | null {
  const candidates = assets
    .filter(a => DEB_ARM64.test(a.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const a of candidates) {
    const m = DIGEST.exec(a.digest ?? '');
    if (m && a.browser_download_url) {
      return { name: a.name, url: a.browser_download_url, sha256: m[1].toLowerCase() };
    }
  }
  return null;
}

/** Noms du dépôt lu par l'assistant root du paquet (`packaging/pi/bin/bpm-escrime-apply-update`) */
export const SERVER_UPDATE_DROP = {
  deb: 'pending.deb',
  sha256: 'pending.deb.sha256',
  backup: 'pending.backup',
} as const;
