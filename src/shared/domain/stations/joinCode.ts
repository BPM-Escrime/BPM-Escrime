/**
 * BPM - Escrime - QR « Rejoindre la salle » (#2460, docs/adr/0029) : adresse HTTPS du poste
 * serveur et empreinte SHA-256 de son certificat, jamais de mot de passe ni de jeton.
 * Forme : `https://hôte:port/#bpm-join=<64 hexadécimaux>`. Règle pure.
 * Licensed under GPL-3.0
 */

export interface JoinCode {
  /** Origine HTTPS du poste serveur */
  url: string;
  /** Empreinte au format de Node (`AA:BB:…`) */
  fingerprint: string;
}

const PREFIX = '#bpm-join=';

const hexOf = (fingerprint: string): string | null => {
  const hex = fingerprint.replace(/:/g, '').toUpperCase();
  return /^[0-9A-F]{64}$/.test(hex) ? hex : null;
};

/** Deux écritures de la même empreinte (casse, deux-points) */
export const sameFingerprint = (a: string, b: string): boolean => {
  const hex = hexOf(a);
  return hex !== null && hex === hexOf(b);
};

/** Contenu du QR ; null hors HTTPS ou empreinte mal formée */
export function buildJoinCode(url: string, fingerprint: string): string | null {
  const hex = hexOf(fingerprint);
  const origin = /^https:\/\/[^/?#\s@]+/.exec(url)?.[0];
  return hex && origin ? `${origin}/${PREFIX}${hex}` : null;
}

/** QR lu ; null s'il n'est pas un QR « Rejoindre la salle » */
export function parseJoinCode(text: string): JoinCode | null {
  const match = /^(https:\/\/[^/?#\s@]+)\/#bpm-join=([0-9A-Fa-f]{64})$/.exec(text.trim());
  if (!match) return null;
  const hex = match[2].toUpperCase();
  return { url: match[1], fingerprint: hex.match(/../g)!.join(':') };
}
