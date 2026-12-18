// @vitest-environment jsdom
/**
 * Envoi des notes d'un juge sur tablette (docs/adr/0097 § 7) : un seul commandId par action,
 * renvoi après coupure sans doublon, état d'envoi annoncé, rien de gardé hors de la page.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const { client, showToast } = vi.hoisted(() => ({
  client: { call: vi.fn() },
  showToast: vi.fn(),
}));
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => client }));
vi.mock('../components/Toast', () => ({ useToast: () => ({ showToast }) }));

import { SYNC_ATTEMPTS, useArtisticSync } from './useArtisticSync';

const apiError = (code: string) => Object.assign(new Error(code), { code });
const setup = () => {
  const reload = vi.fn(async () => undefined);
  const sleep = vi.fn(async () => undefined);
  const hook = renderHook(() =>
    useArtisticSync({ reload, errorText: e => (e as Error).message, sleep })
  );
  return { ...hook, reload, sleep };
};
const online = (value: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { value, configurable: true });

beforeEach(() => {
  client.call.mockReset();
  showToast.mockReset();
  online(true);
});
afterEach(() => online(true));

describe('useArtisticSync', () => {
  it('envoi confirmé : commandId joint, état « synced », état relu', async () => {
    client.call.mockResolvedValue({ revision: 5 });
    const { result, reload } = setup();
    let out: unknown;
    await act(async () => {
      out = await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
    });
    expect(out).toEqual({ revision: 5 });
    expect(client.call).toHaveBeenCalledWith(
      'submitArtisticBallot',
      expect.objectContaining({ competitionId: 'c1', commandId: expect.any(String) })
    );
    expect(result.current.state).toBe('synced');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('serveur injoignable puis revenu : même commandId à chaque essai, un seul envoi confirmé', async () => {
    client.call
      .mockRejectedValueOnce(apiError('unavailable'))
      .mockRejectedValueOnce(apiError('unavailable'))
      .mockResolvedValueOnce({ revision: 6 });
    const { result, sleep } = setup();
    await act(async () => {
      await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
    });
    const ids = client.call.mock.calls.map(c => (c[1] as { commandId: string }).commandId);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe('synced');
  });

  it('réponse perdue : « déjà appliquée » vaut confirmation, sans doublon', async () => {
    client.call
      .mockRejectedValueOnce(apiError('unavailable'))
      .mockRejectedValueOnce(apiError('command_already_applied'));
    const { result, reload } = setup();
    let out: unknown;
    await act(async () => {
      out = await result.current.run('closeArtisticBallot', { competitionId: 'c1' } as never);
    });
    expect(out).not.toBeNull();
    expect(result.current.state).toBe('synced');
    expect(reload).toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('serveur toujours injoignable : essais bornés, état « offline », rien de confirmé', async () => {
    client.call.mockRejectedValue(apiError('unavailable'));
    const { result } = setup();
    let out: unknown = 'x';
    await act(async () => {
      out = await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
    });
    expect(out).toBeNull();
    expect(client.call).toHaveBeenCalledTimes(SYNC_ATTEMPTS);
    expect(result.current.state).toBe('offline');
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('refus du moteur : aucun renvoi, état « error », texte du refus affiché', async () => {
    client.call.mockRejectedValue(apiError('artistic_judge_forbidden'));
    const { result } = setup();
    let out: unknown = 'x';
    await act(async () => {
      out = await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
    });
    expect(out).toBeNull();
    expect(client.call).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe('error');
    expect(showToast).toHaveBeenCalledWith('artistic_judge_forbidden', 'error');
  });

  it('hors ligne : rien n’est envoyé, état « offline » ; retour réseau : « synced »', async () => {
    online(false);
    const { result } = setup();
    expect(result.current.state).toBe('offline');
    let out: unknown = 'x';
    await act(async () => {
      out = await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
    });
    expect(out).toBeNull();
    expect(client.call).not.toHaveBeenCalled();
    online(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current.state).toBe('synced');
  });

  it('chaque action reçoit son propre commandId', async () => {
    client.call.mockResolvedValue({});
    const { result } = setup();
    await act(async () => {
      await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
      await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
    });
    const ids = client.call.mock.calls.map(c => (c[1] as { commandId: string }).commandId);
    expect(new Set(ids).size).toBe(2);
  });

  it('aucun brouillon persistant : ni stockage du navigateur, ni renvoi différé après un échec', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    client.call.mockRejectedValue(apiError('unavailable'));
    const { result } = setup();
    await act(async () => {
      await result.current.run('submitArtisticBallot', { competitionId: 'c1' } as never);
    });
    const calls = client.call.mock.calls.length;
    expect(setItem).not.toHaveBeenCalled();
    // Le retour du réseau ne rejoue rien : la note a été rendue au juge
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(client.call).toHaveBeenCalledTimes(calls);
    setItem.mockRestore();
  });
});
