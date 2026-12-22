/**
 * Message au webhook (ADR-0102) : mêmes contrôles d'URL que le test (https, hôte public).
 */
import { describe, expect, it, vi } from 'vitest';
import { createRemoteAdminPort } from './remotePort';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' }, net: {}, safeStorage: {} }));

describe('sendWebhookMessage', () => {
  const admin = createRemoteAdminPort({} as never);

  it('refuse http, l’hôte local et le réseau privé', async () => {
    for (const url of ['http://example.org/h', 'https://localhost/h', 'https://192.168.1.2/h']) {
      expect(await admin.sendWebhookMessage(url, 'Plan'), url).toMatchObject({
        success: false,
        error: 'invalid_url',
      });
    }
  });
});
