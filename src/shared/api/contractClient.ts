/**
 * BPM - Escrime - Poste client (#1982, docs/adr/0029, lot 4)
 * Connexion de ce poste à un poste serveur : empreinte du certificat, connexion par compte,
 * déconnexion, état du bandeau. Fonction du poste (docs/adr/0022) : droit station:admin,
 * toujours locale (jamais relayée ni servie sur le réseau), pas de journal, pas d'outil MCP.
 * Le mot de passe n'est ni retenu ni renvoyé ; le jeton reste dans le processus principal.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { command, query, subscription } from './contractDef';

const Url = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .describe('Adresse du poste serveur (https://ip:port)');

const ConnectionState = z.object({
  status: z.enum(['disconnected', 'connected', 'reconnecting']),
  url: z.string().optional(),
  login: z.string().optional(),
  insecure: z.boolean().optional(),
  closedByServer: z.boolean().optional(),
});

export const clientOperations = {
  listLanServers: query({
    description:
      'Postes serveurs annoncés sur le réseau de la salle (mDNS `_bpm-escrime._tcp`) : nom de la machine, adresse ; à confirmer ensuite par l’empreinte du certificat (docs/adr/0029).',
    input: z.object({}),
    output: z.array(z.object({ name: z.string(), url: z.string(), secure: z.boolean() })),
    permissions: ['station:admin'],
  }),
  getServerCertificate: query({
    description:
      'Certificat présenté par un poste serveur : empreinte SHA-256 (HTTPS), empreinte déjà retenue pour cette adresse, adresse en boucle locale.',
    input: z.object({ url: Url }),
    output: z.object({
      url: z.string(),
      secure: z.boolean(),
      loopback: z.boolean(),
      fingerprint: z.string().nullable(),
      pinned: z.enum(['none', 'match', 'mismatch']),
      lastUrl: z.string().optional(),
    }),
    permissions: ['station:admin'],
  }),
  connectServer: command({
    description:
      'Connecte ce poste à un poste serveur avec un compte : les opérations d’épreuve partent au serveur, celles du poste restent locales (docs/adr/0029).',
    input: z.object({
      url: Url,
      login: z.string().trim().min(1).max(40),
      password: z.string().min(1).max(200),
      confirmFingerprint: z.string().max(200).optional(),
      acceptInsecure: z.boolean().optional(),
    }),
    output: ConnectionState,
    permissions: ['station:admin'],
  }),
  disconnectServer: command({
    description: 'Déconnecte ce poste du poste serveur : il redevient un poste seul.',
    input: z.object({}),
    output: ConnectionState,
    permissions: ['station:admin'],
  }),
  getClientConnection: query({
    description: 'État de la connexion de ce poste à un poste serveur (bandeau du mode client).',
    input: z.object({}),
    output: ConnectionState,
    permissions: ['station:admin'],
  }),
  onClientConnection: subscription({
    description: 'Changement d’état de la connexion au poste serveur (connecté, coupé, fermé).',
    input: z.object({}),
    output: ConnectionState,
    permissions: ['station:admin'],
  }),
};
