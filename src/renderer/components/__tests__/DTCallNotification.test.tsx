// @vitest-environment jsdom
/**
 * DTCallNotification (docs/adr/0059 §3) : appels relus par listDtCalls, suivis par onDtCalls,
 * acquittés par acknowledgeDtCall ; nom du tireur résolu dans l'épreuve ; une seule alerte
 * sonore par appel. Abandon signalé par l'appareil (#2000), rapport de carton noir (#2190).
 */
import '@testing-library/jest-dom';
import { describe, it, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import DTCallNotification from '../DTCallNotification';
import { DtCallsProvider } from '../../contexts/DtCallsContext';
import { DT_BLACK_CARD_REPORT_EVENT, DT_CONFIRM_ABANDON_EVENT } from '../../services/dtCallEvents';
import type { DtBlackCardReportDetail, DtConfirmAbandonDetail } from '../../services/dtCallEvents';
import type { DtCall } from '../../../shared/domain/dtCalls/dtCalls';
import { eventfulBridge } from '../../testUtils/stationBridge';
import { ApiError } from '../../../shared/api/client';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));

const abandonCall: DtCall = {
  id: 'dt-1-1',
  competitionId: 'c1',
  arenaId: 'arena1',
  arenaNumber: 1,
  matchNumber: 4,
  timestamp: 1_700_000_000_000,
  reason: 'abandon',
  fencerId: 'f9',
};

const ABANDON_TEXT = 'Abandon — DUPONT Alice (à confirmer par le DT)';

describe('DTCallNotification (ADR-0059 §3)', () => {
  let emit: (name: string, event: unknown) => void;
  let acknowledge: Mock<(input: Record<string, unknown>) => Promise<unknown>>;
  let listed: DtCall[];
  let listDtCalls: Mock<(input: Record<string, unknown>) => Promise<DtCall[]>>;
  let beeps: number;

  const raise = (call: DtCall) => act(() => emit('onDtCalls', { change: 'raised', call }));
  const show = async (ids: string[] = ['c1']) => {
    render(
      <DtCallsProvider competitionIds={ids}>
        <DTCallNotification />
      </DtCallsProvider>
    );
    await act(async () => undefined);
  };

  beforeEach(() => {
    listed = [];
    beeps = 0;
    acknowledge = vi.fn(async () => undefined);
    listDtCalls = vi.fn(async ({ competitionId }) =>
      listed.filter(c => c.competitionId === competitionId)
    );
    const bridge = eventfulBridge({
      listDtCalls,
      acknowledgeDtCall: acknowledge,
      listFencers: async () => [{ id: 'f9', lastName: 'DUPONT', firstName: 'Alice' }],
    });
    emit = bridge.emit;
    (window as unknown as { electronAPI: unknown }).electronAPI = { api: bridge.api };
    // Alerte sonore : un oscillateur par appel sonné
    class FakeAudio {
      currentTime = 0;
      destination = {};
      createOscillator() {
        beeps += 1;
        return {
          connect: () => undefined,
          frequency: { setValueAtTime: () => undefined },
          start: () => undefined,
          stop: () => undefined,
        };
      }
      createGain() {
        return {
          connect: () => undefined,
          gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
        };
      }
    }
    vi.stubGlobal('AudioContext', FakeAudio);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('relit au montage les appels en cours (poste arrivé après l’appel), nom résolu dans l’épreuve', async () => {
    listed = [abandonCall];
    await show();
    expect(listDtCalls).toHaveBeenCalledWith({ competitionId: 'c1' });
    expect(screen.getByText(ABANDON_TEXT)).toBeInTheDocument();
    expect(screen.getByText("Enregistrer l'abandon")).toBeInTheDocument();
  });

  it.each(['material', 'other'] as const)('motif « %s » affiché (ADR-0105)', async reason => {
    await show();
    raise({ ...abandonCall, reason, fencerId: null });
    await act(async () => undefined);
    expect(
      screen.getByText(reason === 'material' ? /matériel/i : /exceptionnel/i)
    ).toBeInTheDocument();
  });

  it('appel levé (onDtCalls) : affiché, une seule alerte sonore par appel', async () => {
    await show();
    raise(abandonCall);
    raise(abandonCall);
    await act(async () => undefined);
    expect(screen.getByText(ABANDON_TEXT)).toBeInTheDocument();
    expect(beeps).toBe(1);
    raise({ ...abandonCall, id: 'dt-2-2', arenaId: 'arena2' });
    expect(beeps).toBe(2);
  });

  it('relecture à la reconnexion : pas de nouvelle alerte pour un appel déjà connu', async () => {
    listed = [abandonCall];
    await show();
    expect(beeps).toBe(1);
    await act(async () => emit('onClientConnection', { status: 'connected' }));
    expect(listDtCalls).toHaveBeenCalledTimes(2);
    expect(beeps).toBe(1);
    expect(screen.getByText(ABANDON_TEXT)).toBeInTheDocument();
  });

  it('annulé par la tablette ou acquitté ailleurs : retiré', async () => {
    await show();
    raise(abandonCall);
    act(() => emit('onDtCalls', { change: 'cancelled', call: abandonCall }));
    expect(screen.queryByText("Enregistrer l'abandon")).toBeNull();
    raise({ ...abandonCall, id: 'dt-3-3' });
    act(() =>
      emit('onDtCalls', { change: 'acknowledged', call: { ...abandonCall, id: 'dt-3-3' } })
    );
    expect(screen.queryByText("Enregistrer l'abandon")).toBeNull();
  });

  it('épreuve hors de la portée du compte : refus ignoré, les autres épreuves restent suivies', async () => {
    listDtCalls.mockImplementation(async ({ competitionId }) => {
      if (competitionId === 'c2') throw new ApiError('scope_denied', 'refusé');
      return [abandonCall];
    });
    await show(['c1', 'c2']);
    expect(screen.getByText(ABANDON_TEXT)).toBeInTheDocument();
  });

  it('acquitter : acknowledgeDtCall, appel retiré ; refus : l’appel reste affiché', async () => {
    await show();
    raise({ ...abandonCall, reason: null, fencerId: null });
    await act(async () => {
      fireEvent.click(screen.getByText('DT en route — Résolu'));
    });
    expect(acknowledge).toHaveBeenCalledWith({ competitionId: 'c1', arenaId: 'arena1' });
    expect(screen.queryByText('DT en route — Résolu')).toBeNull();

    acknowledge.mockRejectedValueOnce(new ApiError('permission_denied', 'refusé'));
    raise({ ...abandonCall, id: 'dt-4-4', reason: null, fencerId: null });
    await act(async () => {
      fireEvent.click(screen.getByText('DT en route — Résolu'));
    });
    expect(screen.getByText('DT en route — Résolu')).toBeInTheDocument();
  });

  it("pas de bouton d'abandon pour un carton noir", async () => {
    await show();
    raise({ ...abandonCall, reason: 'black_card' });
    expect(screen.queryByText("Enregistrer l'abandon")).toBeNull();
  });

  it("le bouton demande l'abandon du tireur à la compétition puis solde l'appel", async () => {
    const received: DtConfirmAbandonDetail[] = [];
    const onConfirm = (e: Event) => {
      const d = (e as CustomEvent<DtConfirmAbandonDetail>).detail;
      received.push({ ...d });
      d.handled = true;
    };
    window.addEventListener(DT_CONFIRM_ABANDON_EVENT, onConfirm);
    try {
      await show();
      raise(abandonCall);
      await act(async () => {
        fireEvent.click(screen.getByText("Enregistrer l'abandon"));
      });
      expect(received).toEqual([{ fencerId: 'f9', competitionId: 'c1', handled: false }]);
      expect(acknowledge).toHaveBeenCalledWith({ competitionId: 'c1', arenaId: 'arena1' });
      expect(screen.queryByText("Enregistrer l'abandon")).toBeNull();
    } finally {
      window.removeEventListener(DT_CONFIRM_ABANDON_EVENT, onConfirm);
    }
  });

  it("sans compétition ouverte pour traiter l'abandon, l'appel reste affiché", async () => {
    await show();
    raise(abandonCall);
    await act(async () => {
      fireEvent.click(screen.getByText("Enregistrer l'abandon"));
    });
    expect(acknowledge).not.toHaveBeenCalled();
    expect(screen.getByText("Enregistrer l'abandon")).toBeInTheDocument();
  });

  it('carton noir : le bouton demande le rapport fédéral du tireur (#2190)', async () => {
    const received: DtBlackCardReportDetail[] = [];
    const onReport = (e: Event) => received.push({ ...(e as CustomEvent).detail });
    window.addEventListener(DT_BLACK_CARD_REPORT_EVENT, onReport);
    try {
      await show();
      raise({ ...abandonCall, reason: 'black_card' });
      fireEvent.click(screen.getByText('Rapport carton noir (PDF)'));
      expect(received).toEqual([{ fencerId: 'f9', competitionId: 'c1', handled: false }]);
      // L'appel reste affiché : le DT le solde lui-même
      expect(acknowledge).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(DT_BLACK_CARD_REPORT_EVENT, onReport);
    }
  });
});
