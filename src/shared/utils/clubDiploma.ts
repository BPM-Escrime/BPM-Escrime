/**
 * BPM - Escrime - Mode Club : diplôme d'un maître d'armes, PDF ou image (#2918, docs/adr/0103)
 * Licensed under GPL-3.0
 */

export const MAX_DIPLOMA_BYTES = 5 * 1024 * 1024;
export const DIPLOMA_ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';

const DIPLOMA_RE = /^data:(application\/pdf|image\/jpeg|image\/png);base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_URL_LENGTH = Math.ceil((MAX_DIPLOMA_BYTES * 4) / 3) + 100;

/** Data URL acceptée, sinon undefined */
export function diplomaDataUrl(v: unknown): string | undefined {
  return typeof v === 'string' && v.length <= MAX_URL_LENGTH && DIPLOMA_RE.test(v) ? v : undefined;
}
