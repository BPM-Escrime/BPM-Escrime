/**
 * Client d'envoi HTTP (docs/adr/0110 § 9) : bascule au-dessus de 512 Kio, refus avant envoi
 * au-dessus de 100 Mio, réponses non enveloppées et coupures traduites en `unavailable`.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('socket.io-client', () => ({
  io: () => ({
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    connected: true,
    disconnect: vi.fn(),
  }),
}));
import { ApiError } from '../../shared/api/client';
import {
  base64Bytes,
  goesByUpload,
  UPLOAD_CLIENT_TIMEOUT_MS,
  UPLOAD_THRESHOLD_BYTES,
} from '../../shared/api/upload';
import { uploadOperation, type UploadFetch } from './httpUpload';
import { createWsClient, WsClient, type WsSocket } from './WsClient';
import {
  ARCHIVE_OPERATIONS,
  MAX_ARCHIVE_BYTES,
  MAX_UPLOAD_FILE_BYTES,
} from '../../shared/api/upload';
import { MAX_DATA_FILE_BYTES } from '../../shared/api/contractFiles';

const b64 = (n: number) => Buffer.alloc(n, 1).toString('base64');
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('goesByUpload', () => {
  it('liste fermée et seuil de 512 Kio', () => {
    const big = b64(UPLOAD_THRESHOLD_BYTES + 1);
    const small = b64(UPLOAD_THRESHOLD_BYTES);
    expect(goesByUpload('openCompetitionFile', { content: big })).toBe(true);
    expect(goesByUpload('openCompetitionFile', { content: small })).toBe(false);
    expect(goesByUpload('listFederalFiles', { content: big })).toBe(false);
    expect(goesByUpload('getCompetition', { competitionId: 'x' })).toBe(false);
    expect(base64Bytes(b64(1000))).toBe(1000);
  });
});

describe('uploadOperation', () => {
  it('corps : longueur du préambule, JSON sans content, fichier brut', async () => {
    let sent: Blob | null = null;
    let url = '';
    const fetchImpl: UploadFetch = async (u, init) => {
      url = u;
      sent = init.body as Blob;
      expect(init.credentials).toBe('include');
      expect((init.headers as Record<string, string>)['Content-Type']).toBe(
        'application/octet-stream'
      );
      return json(200, { ok: true, data: { done: 1 } });
    };
    const env = await uploadOperation(
      'importFencersArchive',
      { competitionId: 'c1', content: b64(10) },
      { origin: 'https://pi', fetchImpl }
    );
    expect(env).toEqual({ ok: true, data: { done: 1 } });
    expect(url).toBe('https://pi/api/upload/importFencersArchive');
    const buf = Buffer.from(await (sent as unknown as Blob).arrayBuffer());
    const n = buf.readUInt32BE(0);
    const pre = JSON.parse(buf.subarray(4, 4 + n).toString('utf8'));
    expect(pre).toEqual({ competitionId: 'c1' });
    expect(buf.subarray(4 + n).equals(Buffer.alloc(10, 1))).toBe(true);
    // Rien d'identifiant dans l'URL : pas de mot de passe ni d'entrée
    expect(url).not.toMatch(/competitionId|password/);
  });

  it('mode cors par défaut et cookie ; l’application ne pose pas Referrer-Policy: no-referrer', async () => {
    let init: RequestInit | undefined;
    await uploadOperation(
      'openCompetitionFile',
      { content: b64(5) },
      {
        origin: 'x',
        fetchImpl: async (_u, i) => {
          init = i;
          return json(200, { ok: true, data: null });
        },
      }
    );
    expect(init?.mode === undefined || init.mode === 'cors').toBe(true);
    expect(init?.referrerPolicy).toBeUndefined();
    const fs = await import('fs');
    for (const f of ['src/main/station/stationServer.ts', 'src/main/station/stationWeb.ts']) {
      expect(fs.readFileSync(f, 'utf8')).not.toMatch(/no-referrer/i);
    }
  });

  it('refuse avant envoi un fichier de plus de 100 Mio', async () => {
    const fetchImpl = vi.fn();
    const huge = 'A'.repeat(Math.ceil((100 * 1024 * 1024 + 10) / 3) * 4);
    await expect(
      uploadOperation('openCompetitionFile', { content: huge }, { origin: 'x', fetchImpl })
    ).rejects.toMatchObject({ code: 'invalid_input' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('réponse non enveloppée (garde réseau, 408 de Node) : unavailable', async () => {
    for (const res of [
      json(403, { success: false, error: 'permission_denied' }),
      new Response('', { status: 408 }),
    ]) {
      await expect(
        uploadOperation(
          'openCompetitionFile',
          { content: b64(5) },
          { origin: 'x', fetchImpl: async () => res }
        )
      ).rejects.toMatchObject({ code: 'unavailable' });
    }
  });

  it('délai de l’appel : 5 min par défaut ; dépassé, l’envoi est coupé en unavailable', async () => {
    expect(UPLOAD_CLIENT_TIMEOUT_MS).toBe(5 * 60_000);
    const err = await uploadOperation(
      'openCompetitionFile',
      { content: b64(5) },
      {
        origin: 'x',
        timeoutMs: 20,
        fetchImpl: (_u, init) =>
          new Promise((_resolve, reject) =>
            init.signal?.addEventListener('abort', () => reject(new DOMException('abort')))
          ),
      }
    ).catch(e => e);
    expect(err.code).toBe('unavailable');
  });

  it('coupure en cours d’envoi : unavailable', async () => {
    const err = await uploadOperation(
      'openCompetitionFile',
      { content: b64(5) },
      {
        origin: 'x',
        fetchImpl: async () => {
          throw new TypeError('Failed to fetch');
        },
      }
    ).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('unavailable');
  });

  it('enveloppe d’erreur du serveur rendue telle quelle (429 upload_busy)', async () => {
    const env = await uploadOperation(
      'openCompetitionFile',
      { content: b64(5) },
      {
        origin: 'x',
        fetchImpl: async () =>
          json(429, { ok: false, error: { code: 'upload_busy', message: 'occupé' } }),
      }
    );
    expect(env).toMatchObject({ ok: false, error: { code: 'upload_busy' } });
  });
});

describe('WsClient : bascule HTTP / Socket.IO', () => {
  const socket = () => {
    const emit = vi.fn((_e: string, _n: string, _i: unknown, cb: (env: unknown) => void) =>
      cb({ ok: true, data: 'socket' })
    );
    return { emit, on: vi.fn(), off: vi.fn(), connected: true, disconnect: vi.fn() };
  };

  it('gros fichier : HTTP ; petit fichier et autres opérations : Socket.IO', async () => {
    const s = socket();
    const upload = vi.fn(async () => ({ ok: true as const, data: 'http' }));
    const client = new WsClient(s as unknown as WsSocket, { upload });
    expect(
      await client.call(
        'openCompetitionFile' as never,
        { content: b64(UPLOAD_THRESHOLD_BYTES + 1) } as never
      )
    ).toBe('http');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(s.emit).not.toHaveBeenCalled();
    expect(await client.call('openCompetitionFile' as never, { content: b64(100) } as never)).toBe(
      'socket'
    );
    expect(
      await client.call(
        'listFederalFiles' as never,
        { content: b64(UPLOAD_THRESHOLD_BYTES + 1) } as never
      )
    ).toBe('socket');
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('erreur de l’envoi rendue comme celle de Socket.IO', async () => {
    const s = socket();
    const client = new WsClient(s as unknown as WsSocket, {
      upload: async () => ({ ok: false, error: { code: 'upload_busy', message: 'occupé' } }),
    });
    await expect(
      client.call(
        'openCompetitionFile' as never,
        { content: b64(UPLOAD_THRESHOLD_BYTES + 1) } as never
      )
    ).rejects.toMatchObject({ code: 'upload_busy' });
  });
});

describe('câblage réel de la console et bornes d’archive', () => {
  it('createWsClient envoie un gros fichier par HTTP vers /api/upload/<opération> (fetch réel)', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(json(200, { ok: true, data: 'http' }));
    try {
      const client = createWsClient('https://pi.local');
      const out = await client.call(
        'openCompetitionFile' as never,
        { content: b64(UPLOAD_THRESHOLD_BYTES + 1) } as never
      );
      expect(out).toBe('http');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy.mock.calls[0][0]).toBe('https://pi.local/api/upload/openCompetitionFile');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('ZIP, classeurs et .bpclub : 50 Mio ; les .bpm seulement 100 Mio', () => {
    expect(MAX_ARCHIVE_BYTES).toBe(50 * 1024 * 1024);
    expect([...ARCHIVE_OPERATIONS].sort()).toEqual(
      ['importClubBackup', 'importClubPhotos', 'importFencerPhotos', 'importFencersArchive'].sort()
    );
  });
});

it('borne de 100 Mio recopiée : égale à celle du contrat', () => {
  expect(MAX_UPLOAD_FILE_BYTES).toBe(MAX_DATA_FILE_BYTES);
});
