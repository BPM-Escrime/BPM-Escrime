/**
 * Écriture atomique des secrets (secretVault.ts) : deux écritures simultanées du même fichier
 * (jeton MCP créé au démarrage en --mcp-new-token) réussissent toutes les deux.
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { writeSecretFile } from './secretVault';

describe('writeSecretFile', () => {
  it('deux écritures simultanées du même fichier réussissent et laissent un contenu complet', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-secret-'));
    const file = path.join(dir, 'secret.bin');
    try {
      const writes = Array.from({ length: 8 }, (_, i) =>
        writeSecretFile(file, Buffer.from(`valeur-${i}`))
      );
      await expect(Promise.all(writes)).resolves.toBeDefined();
      expect(fs.readFileSync(file).toString()).toMatch(/^valeur-\d$/);
      expect(fs.readdirSync(dir)).toEqual(['secret.bin']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
