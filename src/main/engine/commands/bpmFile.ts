/**
 * BPM - Escrime - Lecture d'un contenu .bpm (clair ou chiffré) et fichier temporaire à côté de la
 * base, partagés par l'ouverture d'une épreuve (dataFiles) et l'import dans le Mode Club
 * (clubCompetitionImport, docs/adr/0100). Le mot de passe n'est jamais journalisé.
 * Licensed under GPL-3.0
 */
import * as fs from 'fs';
import * as path from 'path';
import { decryptBpmBuffer, isEncryptedBpmBuffer } from '../../bpmCrypto';
import { CommandError, type CommandContext } from './context';

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'ascii');

export const fromBase64 = (content: string): Buffer => Buffer.from(content, 'base64');

/**
 * Contenu d'un .bpm déchiffré si besoin, vérifié comme base SQLite.
 * Archive chiffrée sans mot de passe : password_required ; mot de passe faux : wrong_password ;
 * contenu qui n'est pas un .bpm : invalid_file.
 */
export async function decodeBpmContent(content: string, password?: string): Promise<Buffer> {
  let data: Buffer = fromBase64(content);
  if (isEncryptedBpmBuffer(data)) {
    if (!password)
      throw new CommandError('password_required', 'Archive chiffrée : mot de passe requis');
    try {
      data = await decryptBpmBuffer(data, password);
    } catch (e) {
      if (e instanceof Error && e.message === 'wrong_password') {
        throw new CommandError('wrong_password', 'Mot de passe faux ou archive altérée');
      }
      throw new CommandError('invalid_file', 'Archive chiffrée illisible');
    }
  }
  if (
    data.length < SQLITE_MAGIC.length ||
    !data.subarray(0, SQLITE_MAGIC.length).equals(SQLITE_MAGIC)
  ) {
    throw new CommandError(
      'invalid_file',
      "Ce fichier n'est pas une sauvegarde BPM - Escrime (.bpm)"
    );
  }
  return data;
}

/** Fichier temporaire à côté de la base (userData), supprimé avec ses compagnons SQLite */
export async function withTempFile<T>(
  ctx: CommandContext,
  prefix: string,
  fn: (tmp: string) => Promise<T>
): Promise<T> {
  const tmp = path.join(
    path.dirname(ctx.db.getPath()),
    `.${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}.bpm`
  );
  try {
    return await fn(tmp);
  } finally {
    for (const f of [tmp, `${tmp}-wal`, `${tmp}-shm`, `${tmp}-journal`]) {
      await fs.promises.unlink(f).catch(() => undefined);
    }
  }
}
