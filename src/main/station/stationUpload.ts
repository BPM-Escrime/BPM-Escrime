/**
 * BPM - Escrime - Envoi HTTP des gros fichiers de données de la console web (docs/adr/0110)
 * `POST /api/upload/:operation`, en `--server` seulement. Le corps est : 4 octets (longueur N du
 * préambule), N octets de JSON (le reste de l'entrée de l'opération), puis le fichier brut.
 * Contrôles dans l'ordre de l'ADR § 4, aucun octet du corps lu avant les six premiers ; la porte
 * est celle de Socket.IO (wsAdapter.accountGate) ; l'opération s'exécute par le moteur.
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import path from 'path';
import type express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { ApiError, type ApiEnvelope } from '../../shared/api/client';
import { MAX_DATA_FILE_BYTES } from '../../shared/api/contractFiles';
import { ARCHIVE_OPERATIONS, MAX_ARCHIVE_BYTES, UPLOAD_OPERATIONS } from '../../shared/api/upload';
import {
  accountGate,
  accountOutput,
  type AccountGateResult,
  type WsApiOptions,
  type WsPrincipal,
} from '../engine/api/wsAdapter';
import { invokeEnvelope } from '../engine/api/ipcAdapter';
import type { CommandContext } from '../engine/commands/context';
import { isAllowedOrigin } from '../remote/serverSetup';
import { logger, LogCategory } from '../../shared/services/logger';

/** Chemin de la route (ADR-0110 § 1) */
export const UPLOAD_PATH = '/api/upload/:operation';

export { UPLOAD_OPERATIONS };

/** Longueur maximale du préambule JSON (ADR-0110 § 4 étape 7) */
export const UPLOAD_PREAMBLE_MAX = 1024 * 1024;
/** Délais de la route (ADR-0110 § 6) : inactivité, durée maximale */
export const UPLOAD_IDLE_MS = 30_000;
export const UPLOAD_TOTAL_MS = 4 * 60_000;
/** Fichiers temporaires de la route : nom imposé par le serveur, purgés au démarrage (§ 7) */
export const UPLOAD_TMP_PREFIX = '.upload-';
/** Débit par IP de la route : 120 requêtes par minute, compté avant toute lecture (§ 6) */
export const UPLOAD_RATE_PER_MINUTE = 120;

export interface UploadDeps {
  /** Appelant du cookie de session, sinon null (comme la poignée de main de /api) */
  authenticate: (cookie: string | undefined) => WsPrincipal | null;
  /** Options de la porte, communes à Socket.IO */
  gateOptions: WsApiOptions;
  /** Contexte du serveur (db, port du poste) */
  ctx: CommandContext;
  /** Adresse du navigateur vue par le serveur (garde réseau) */
  addressOf?: (address: string | undefined) => string | undefined;
  /** Dossier des fichiers temporaires (dossier de la base) */
  tmpDir: string;
  idleMs?: number;
  totalMs?: number;
  /** Bornes de taille (tests) : 100 Mio de fichier, 50 Mio pour un ZIP ou un classeur */
  maxFileBytes?: number;
  maxArchiveBytes?: number;
  /** Requêtes par minute et par IP (tests) */
  ratePerMinute?: number;
}

const failure = (code: string, message: string): ApiEnvelope<never> => ({
  ok: false,
  error: new ApiError(code as never, message).toJSON(),
});

/** Supprime les fichiers temporaires d'un arrêt brutal (ADR-0110 § 7) */
export function purgeUploadTemp(dir: string): void {
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f.startsWith(UPLOAD_TMP_PREFIX)) fs.rmSync(path.join(dir, f), { force: true });
    }
  } catch {
    // dossier absent ou illisible : rien à purger
  }
}

/** Monte la route : à placer après le réseau autorisé et avant tout analyseur de corps */
export function registerUploadRoute(app: express.Application, deps: UploadDeps): void {
  const idleMs = deps.idleMs ?? UPLOAD_IDLE_MS;
  const totalMs = deps.totalMs ?? UPLOAD_TOTAL_MS;
  const maxFile = deps.maxFileBytes ?? MAX_DATA_FILE_BYTES;
  const maxArchive = deps.maxArchiveBytes ?? MAX_ARCHIVE_BYTES;
  let busy = false;

  purgeUploadTemp(deps.tmpDir);

  // Avant toute lecture du corps : un envoi valide compte pour une requête, quelle que soit sa durée
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: deps.ratePerMinute ?? UPLOAD_RATE_PER_MINUTE,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => {
      const remote = req.socket?.remoteAddress;
      return ipKeyGenerator((deps.addressOf ? deps.addressOf(remote) : remote) ?? 'unknown');
    },
    handler: (_req, res) => {
      res.set('Connection', 'close');
      res
        .status(429)
        .json(failure('upload_busy', 'Trop de requêtes d’envoi : réessayer dans une minute'));
    },
  });

  app.post(UPLOAD_PATH, limiter, (req, res) => {
    // Réponse sans lecture du corps : la connexion est fermée ensuite
    const reply = (status: number, envelope: ApiEnvelope) => {
      if (res.headersSent) return;
      res.set('Connection', 'close');
      res.status(status).json(envelope);
    };
    const operation = String(req.params.operation ?? '');

    // (1) session du cookie
    const principal = deps.authenticate(req.headers.cookie);
    if (!principal || principal.kind !== 'account') {
      return reply(401, failure('permission_denied', 'Session absente ou expirée'));
    }
    // (2) origine exigée : le cookie est ambiant (SameSite ignore le port)
    const origin = req.headers.origin;
    if (!origin || !isAllowedOrigin(origin, req.headers.host)) {
      return reply(403, failure('permission_denied', 'Origine refusée'));
    }
    // (3) type
    if (!String(req.headers['content-type'] ?? '').startsWith('application/octet-stream')) {
      return reply(415, failure('invalid_input', 'Type attendu : application/octet-stream'));
    }
    // (4) opération de la liste fermée
    if (!UPLOAD_OPERATIONS.has(operation)) {
      return reply(404, failure('unknown_operation', 'Opération non servie par cette route'));
    }
    const address = deps.addressOf
      ? deps.addressOf(req.socket?.remoteAddress)
      : req.socket?.remoteAddress;
    // (5) droit de l'opération, sans l'épreuve que le corps seul donne
    const first = accountGate(deps.gateOptions, deps.ctx, principal, operation, {}, address, true);
    if (first.refusal) {
      return reply(first.close ? 401 : 403, { ok: false, error: first.refusal.toJSON() });
    }
    // Taille annoncée : refus avant lecture
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > 4 + UPLOAD_PREAMBLE_MAX + maxFile) {
      return reply(413, failure('invalid_input', 'Fichier trop volumineux'));
    }
    // (6) un seul envoi à la fois
    if (busy) return reply(429, failure('upload_busy', 'Un autre envoi est en cours'));
    busy = true;

    const tmp = path.join(
      deps.tmpDir,
      `${UPLOAD_TMP_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
    let out: fs.WriteStream | null = null;
    let finished = false;
    let idle: NodeJS.Timeout | undefined;
    let total: NodeJS.Timeout | undefined;
    const release = () => {
      if (finished) return;
      finished = true;
      clearTimeout(idle);
      clearTimeout(total);
      busy = false;
      // Ouverture asynchrone encore en cours : le fichier peut naître après la suppression
      if (out) {
        const file = out;
        file.once('close', () => fs.rmSync(tmp, { force: true }));
        file.destroy();
      }
      // Supprimé avant la réponse : rien ne reste au moment où le client la reçoit
      fs.rmSync(tmp, { force: true });
    };
    // Réponse puis libération ; une coupure du client libère aussi
    const stop = (status: number, envelope: ApiEnvelope) => {
      release();
      reply(status, envelope);
      // Corps non lu davantage : `Connection: close` ferme la connexion après la réponse
      req.pause();
    };
    res.on('close', release);

    // Préambule, puis fichier sur disque
    let head = Buffer.alloc(0);
    let preambleLen = -1;
    let input: Record<string, unknown> | null = null;
    let fileBytes = 0;
    let writeFailed = false;
    const armIdle = () => {
      clearTimeout(idle);
      idle = setTimeout(
        () => stop(408, failure('invalid_input', 'Envoi interrompu : aucune donnée reçue')),
        idleMs
      );
    };
    total = setTimeout(() => stop(408, failure('invalid_input', 'Envoi trop long')), totalMs);
    armIdle();

    const onChunk = (chunk: Buffer) => {
      if (finished) return;
      armIdle();
      let rest = chunk;
      if (input === null) {
        head = Buffer.concat([head, rest]);
        if (preambleLen < 0 && head.length >= 4) {
          preambleLen = head.readUInt32BE(0);
          if (preambleLen > UPLOAD_PREAMBLE_MAX) {
            return stop(413, failure('invalid_input', 'Préambule trop volumineux'));
          }
        }
        if (preambleLen < 0 || head.length < 4 + preambleLen) return;
        // (7) préambule complet : JSON, sans `content`
        try {
          const parsed: unknown = JSON.parse(head.subarray(4, 4 + preambleLen).toString('utf8'));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
          input = parsed as Record<string, unknown>;
        } catch {
          return stop(400, failure('invalid_input', 'Préambule JSON invalide'));
        }
        if ('content' in input) {
          return stop(400, failure('invalid_input', 'Le champ content est réservé au fichier'));
        }
        // (8) porte complète avec l'entrée : épreuve, bail
        const gate = accountGate(deps.gateOptions, deps.ctx, principal, operation, input, address);
        if (gate.refusal) {
          return stop(gate.close ? 401 : 403, { ok: false, error: gate.refusal.toJSON() });
        }
        rest = head.subarray(4 + preambleLen);
        head = Buffer.alloc(0);
        out = fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600 });
        out.on('error', () => {
          writeFailed = true;
          stop(500, failure('write_failed', 'Écriture impossible'));
        });
      }
      fileBytes += rest.length;
      if (fileBytes > maxFile) {
        return stop(413, failure('invalid_input', 'Fichier trop volumineux'));
      }
      if (ARCHIVE_OPERATIONS.has(operation) && fileBytes > maxArchive) {
        return stop(413, failure('invalid_file', 'Archive trop volumineuse (50 Mio au plus)'));
      }
      if (rest.length > 0 && out && !out.write(rest)) {
        req.pause();
        out.once('drain', () => req.resume());
      }
    };

    const onEnd = () => {
      if (finished) return;
      if (input === null || !out) {
        return stop(400, failure('invalid_input', 'Corps incomplet'));
      }
      const file = out;
      // Corps entièrement reçu : les délais de l'envoi ne courent plus pendant l'exécution
      clearTimeout(idle);
      clearTimeout(total);
      // Fin d'écriture ou erreur (disque plein) : rien n'est exécuté sur un fichier tronqué
      file.once('finish', () => {
        if (finished || writeFailed) return;
        void execute(input as Record<string, unknown>).catch(e => {
          logger.error(LogCategory.NETWORK, '[StationUpload] exécution impossible', e as Error);
          stop(500, failure('internal', 'Envoi impossible'));
        });
      });
      file.end();
    };

    /** (9)-(10) fichier lu, puis session et porte de nouveau JUSTE avant l'exécution par le moteur */
    const execute = async (fields: Record<string, unknown>): Promise<void> => {
      const content = (await fs.promises.readFile(tmp)).toString('base64');
      if (finished || writeFailed) return;
      if (content.length === 0) {
        return stop(400, failure('invalid_input', 'Fichier vide'));
      }
      // Aucune attente entre ce contrôle et l'appel du moteur : une révocation pendant la lecture
      // du fichier est vue
      const again = deps.authenticate(req.headers.cookie);
      if (!again || again.kind !== 'account' || again.sessionId !== principal.sessionId) {
        return stop(401, failure('permission_denied', 'Session fermée'));
      }
      const gate: AccountGateResult = accountGate(
        deps.gateOptions,
        deps.ctx,
        again,
        operation,
        fields,
        address
      );
      if (gate.refusal) {
        return stop(gate.close ? 401 : 403, { ok: false, error: gate.refusal.toJSON() });
      }
      const envelope = await invokeEnvelope(gate.ctx, operation, { ...fields, content });
      stop(200, accountOutput(operation, envelope, gate));
    };

    req.on('data', onChunk);
    req.on('end', onEnd);
    req.on('error', release);
    req.on('aborted', release);
  });
}
