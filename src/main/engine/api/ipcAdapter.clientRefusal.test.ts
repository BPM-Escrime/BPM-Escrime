/**
 * Adaptateur IPC, poste client (#2725, docs/adr/0029) : une fonction du poste n'est jamais
 * relayée ; sur une épreuve du poste serveur, absente de la base locale, elle est refusée avec
 * sa raison (`unavailable`), pas par « Épreuve introuvable : <id> ». Identifiant inconnu du
 * serveur aussi : `competition_not_found` inchangé (ADR-0030, ADR-0070 §2).
 */
import { describe, it, expect, vi } from 'vitest';
import type { CommandContext } from '../commands/context';
import type { ApiEnvelope } from '../../../shared/api/client';
import { DEFAULT_DURATION_CONFIG } from '../../../shared/domain/durations/matchDurations';
import type { ClientConnection, ClientRelay } from '../../client/clientConnection';
import { invokeLocal, relayed, SERVER_ONLY_MESSAGE } from './ipcAdapter';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }));

/** Épreuves du poste serveur, lues par le relais (`getCompetition`) */
const SERVER = new Set(['du-serveur']);

function ctxWith(status: 'connected' | 'reconnecting' | 'disconnected' | null): CommandContext {
  const db = {
    getCompetition: (id: string) => (id === 'locale' ? { id: 'locale', title: 'Locale' } : null),
    getMatchTimings: () => [],
    settings: { getSetting: () => DEFAULT_DURATION_CONFIG, updateSettings: vi.fn() },
  };
  const relay: ClientRelay = {
    invoke: vi.fn(async (name: string, input: unknown): Promise<ApiEnvelope> => {
      const id = (input as { competitionId: string }).competitionId;
      if (name !== 'getCompetition') throw new Error(`relais inattendu : ${name}`);
      return SERVER.has(id)
        ? { ok: true, data: { id } }
        : { ok: false, error: { code: 'competition_not_found', message: 'Épreuve introuvable' } };
    }),
    subscribe: vi.fn(),
  };
  const client = status
    ? ({
        state: () => ({ status }),
        relay: () => (status === 'disconnected' ? null : relay),
      } as unknown as ClientConnection)
    : undefined;
  // Services du poste : dossier de sauvegarde de l'épreuve (ADR-0030)
  const station = { backup: { competitionDir: () => null } };
  return { db, client, station, emitChange: vi.fn() } as unknown as CommandContext;
}

describe('adaptateur IPC : fonctions du poste sur un poste client (#2725)', () => {
  it('fonctions du poste à épreuve : jamais relayées (ADR-0029)', () => {
    for (const op of [
      'getCompetitionFile',
      'getFencersArchive',
      'getCompetitionBackupDir',
      'recordMatchDurationHistory',
      'getCompetitionStripDevices',
      'getMatchSchedule',
      'listBusyElsewhere',
    ]) {
      expect(relayed(op)).toBe(false);
    }
  });

  it('poste client connecté : épreuve du serveur → unavailable, avec sa raison', async () => {
    for (const [status, op] of [
      ['connected', 'recordMatchDurationHistory'],
      ['reconnecting', 'recordMatchDurationHistory'],
      ['connected', 'getCompetitionBackupDir'],
    ] as const) {
      const r = await invokeLocal(ctxWith(status), op, { competitionId: 'du-serveur' });
      expect(r).toEqual({
        ok: false,
        error: { code: 'unavailable', message: SERVER_ONLY_MESSAGE },
      });
    }
  });

  it('poste client : identifiant inconnu du serveur aussi → competition_not_found (ADR-0030)', async () => {
    for (const op of ['recordMatchDurationHistory', 'getCompetitionBackupDir']) {
      const r = await invokeLocal(ctxWith('connected'), op, { competitionId: 'inconnue' });
      expect(!r.ok && r.error.code).toBe('competition_not_found');
    }
  });

  it('poste client : serveur injoignable → competition_not_found inchangé', async () => {
    const ctx = ctxWith('reconnecting');
    vi.mocked(ctx.client!.relay()!.invoke).mockRejectedValueOnce(new Error('coupure'));
    const r = await invokeLocal(ctx, 'recordMatchDurationHistory', { competitionId: 'du-serveur' });
    expect(!r.ok && r.error.code).toBe('competition_not_found');
  });

  it('poste seul : épreuve absente → competition_not_found inchangé', async () => {
    for (const ctx of [ctxWith(null), ctxWith('disconnected')]) {
      const r = await invokeLocal(ctx, 'recordMatchDurationHistory', {
        competitionId: 'du-serveur',
      });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.error.code).toBe('competition_not_found');
    }
  });

  it('poste client : épreuve présente en local → exécutée', async () => {
    const r = await invokeLocal(ctxWith('connected'), 'recordMatchDurationHistory', {
      competitionId: 'locale',
    });
    expect(r).toEqual({ ok: true, data: { samples: 0, keys: 0 } });
  });
});
