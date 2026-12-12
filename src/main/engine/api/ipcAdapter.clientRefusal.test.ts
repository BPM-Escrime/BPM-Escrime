/**
 * Adaptateur IPC, poste client (#2725, docs/adr/0029) : une fonction du poste n'est jamais
 * relayée ; sur une épreuve du poste serveur, absente de la base locale, elle est refusée avec
 * sa raison (`unavailable`), pas par « Épreuve introuvable : <id> ».
 */
import { describe, it, expect, vi } from 'vitest';
import type { CommandContext } from '../commands/context';
import { DEFAULT_DURATION_CONFIG } from '../../../shared/domain/durations/matchDurations';
import type { ClientConnection, ClientStatus } from '../../client/clientConnection';
import { invokeLocal, relayed, SERVER_ONLY_MESSAGE } from './ipcAdapter';

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), on: vi.fn() } }));

function ctxWith(status: ClientStatus | null): CommandContext {
  const db = {
    getCompetition: (id: string) => (id === 'locale' ? { id: 'locale', title: 'Locale' } : null),
    getMatchTimings: () => [],
    settings: { getSetting: () => DEFAULT_DURATION_CONFIG, updateSettings: vi.fn() },
  };
  const client = status
    ? ({ state: () => ({ status }) } as unknown as ClientConnection)
    : undefined;
  return { db, client, emitChange: vi.fn() } as unknown as CommandContext;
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
    for (const status of ['connected', 'reconnecting'] as const) {
      const r = await invokeLocal(ctxWith(status), 'recordMatchDurationHistory', {
        competitionId: 'du-serveur',
      });
      expect(r).toEqual({
        ok: false,
        error: { code: 'unavailable', message: SERVER_ONLY_MESSAGE },
      });
    }
  });

  it('poste seul : épreuve absente → competition_not_found inchangé', async () => {
    for (const ctx of [ctxWith(null), ctxWith('disconnected')]) {
      const r = await invokeLocal(ctx, 'recordMatchDurationHistory', { competitionId: 'absente' });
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
