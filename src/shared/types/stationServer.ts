/**
 * BPM - Escrime - Mode Client-Serveur du poste (#1982, docs/adr/0029)
 * Réglages et état du serveur unique des postes clients : désactivé par défaut, port 8065
 * (port libre suivant s'il est pris), HTTPS par défaut.
 * Licensed under GPL-3.0
 */
import type { ApiErrorCode } from '../api/errors';

export interface StationServerSettings {
  enabled: boolean;
  /** Port demandé ; le port libre suivant est pris s'il est occupé */
  port: number;
  useHttps: boolean;
  /** Mode serveur activé à chaque démarrage de l'application */
  startAtLaunch: boolean;
}

export interface StationServerStatus extends StationServerSettings {
  running: boolean;
  /** Port effectivement écouté (en marche) */
  actualPort?: number;
  /** Adresse à saisir sur le poste client (en marche) */
  url?: string;
  /** Empreinte SHA-256 du certificat (HTTPS en marche) */
  fingerprint?: string;
  /** Démarrage impossible : code du catalogue (ADR-0009) */
  error?: Extract<ApiErrorCode, 'port_in_use' | 'tls_cert_failed' | 'internal'>;
}
