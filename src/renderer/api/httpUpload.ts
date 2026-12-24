/**
 * BPM - Escrime - Envoi HTTP d'un gros fichier vers la console web (docs/adr/0110 § 9)
 * Corps : 4 octets (longueur du préambule), préambule JSON (l'entrée sans `content`), fichier brut.
 * Réponse : l'enveloppe du contrat ; toute autre réponse ou une coupure : `unavailable`.
 * Licensed under GPL-3.0
 */
import { ApiError, type ApiEnvelope } from '../../shared/api/client';
import {
  isTooLargeForUpload,
  UPLOAD_CLIENT_TIMEOUT_MS,
  UPLOAD_PATH_PREFIX,
} from '../../shared/api/upload';

/** Base64 → octets, par morceaux (un fichier de 100 Mio ne tient pas dans un seul appel) */
function fromBase64(content: string): Uint8Array<ArrayBuffer> {
  const raw = atob(content);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

const isEnvelope = (v: unknown): v is ApiEnvelope =>
  !!v && typeof v === 'object' && typeof (v as { ok?: unknown }).ok === 'boolean';

export type UploadFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface HttpUploadOptions {
  origin: string;
  fetchImpl?: UploadFetch;
  timeoutMs?: number;
}

/** Envoie l'opération par la route d'envoi et rend son enveloppe */
export async function uploadOperation(
  name: string,
  input: unknown,
  opts: HttpUploadOptions
): Promise<ApiEnvelope> {
  const { content, ...fields } = (input ?? {}) as { content?: string } & Record<string, unknown>;
  if (typeof content !== 'string') {
    throw new ApiError('invalid_input', 'Contenu du fichier manquant');
  }
  // Refus avant envoi : le contrat n'accepte pas plus de 100 Mio
  if (isTooLargeForUpload(content)) {
    throw new ApiError('invalid_input', 'Fichier trop volumineux (100 Mio au plus)');
  }
  const json = new TextEncoder().encode(JSON.stringify(fields));
  const preamble = new Uint8Array(new ArrayBuffer(json.length));
  preamble.set(json);
  const head = new Uint8Array(new ArrayBuffer(4));
  new DataView(head.buffer).setUint32(0, preamble.length, false);
  const body = new Blob([head, preamble, fromBase64(content)], {
    type: 'application/octet-stream',
  });
  const doFetch: UploadFetch = opts.fetchImpl ?? ((url, init) => fetch(url, init));
  const timeoutMs = opts.timeoutMs ?? UPLOAD_CLIENT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await doFetch(`${opts.origin}${UPLOAD_PATH_PREFIX}${encodeURIComponent(name)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/octet-stream' },
      body,
      signal: controller.signal,
    });
    let parsed: unknown = null;
    try {
      parsed = await res.json();
    } catch {
      parsed = null;
    }
    // Réponse non enveloppée (garde réseau, délai de Node sans corps) : serveur injoignable
    if (!isEnvelope(parsed)) {
      throw new ApiError('unavailable', `Serveur injoignable (envoi refusé, HTTP ${res.status})`);
    }
    return parsed;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('unavailable', 'Serveur injoignable (envoi interrompu)');
  } finally {
    clearTimeout(timer);
  }
}
