/**
 * PisteHub (#1720) — intégration appareil Cyrano ↔ RemoteScoreServer réel, mode appareil maître.
 * Identifiants de tireurs au format UUID (36 caractères) : l'appareil n'en reçoit que 8.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

import { giveArenaCard, recordDeviceMatchCards } from '../remote/arenaCards';
vi.mock('../remote/arenaCards', () => ({
  matchFaultHistory: vi.fn(() => ({ A: {}, B: {} })),
  giveArenaCard: vi.fn(),
  recordDeviceMatchCards: vi.fn(),
}));
vi.mock('electron', () => ({
  app: { getAppPath: () => '/opt/app', getPath: () => '/tmp', isPackaged: false },
  BrowserWindow: class {},
  dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn(), showMessageBox: vi.fn() },
  ipcMain: { handle: vi.fn(), on: vi.fn(), removeHandler: vi.fn() },
  net: { request: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => false },
  screen: { getAllDisplays: () => [], getPrimaryDisplay: () => ({}) },
  session: { defaultSession: {} },
  shell: { openExternal: vi.fn() },
}));
vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(false),
  mkdirSync: vi.fn(),
  readFileSync: vi.fn().mockReturnValue(''),
  readdirSync: vi.fn().mockReturnValue([]),
}));
vi.mock('socket.io', () => ({
  Server: vi.fn().mockImplementation(function () {
    return {
      on: vi.fn(),
      of: vi.fn(() => ({ use: vi.fn(), on: vi.fn(), disconnectSockets: vi.fn() })),
      emit: vi.fn(),
      to: vi.fn().mockReturnThis(),
    };
  }),
}));
// Notification du renderer (BrowserWindow absent en test)
vi.mock('../ipc/dbHandlers', async importOriginal => ({
  ...(await importOriginal<typeof import('../ipc/dbHandlers')>()),
  emitCompetitionEvent: vi.fn(),
}));
// Score par le moteur (recordScore, #2151) : simulé ici (base factice sans session ni
// journal), couvert sur base réelle par remote/finishByEngine.test.ts
const engine = vi.hoisted(() => ({
  record: vi.fn((_score: Record<string, unknown>) => ({ kind: 'accepted' as const })),
}));
vi.mock('../remote/scoreCommand', async orig => ({
  ...(await orig<typeof import('../remote/scoreCommand')>()),
  checkFinishedScore: () => ({ kind: 'accepted' }),
  recordFinishedScore: (_db: unknown, score: Record<string, unknown>) => engine.record(score),
}));
vi.mock('http', () => ({
  createServer: vi
    .fn()
    .mockReturnValue({ listen: vi.fn(), close: vi.fn(), on: vi.fn(), once: vi.fn() }),
}));

import { RemoteScoreServer } from '../remoteScoreServer';
import { CyranoServer } from './server';
import { PisteHub } from '../piste/pisteHub';
import { CyranoPisteDriver } from './driver';
import { buildCyrano, parseCyrano, type CyranoFencer, type CyranoMessage } from './codec';
import type { ArenaUpdate } from '../../shared/types/remote';
import { logger } from '../../shared/services/logger';

// UUID réels (format BPM - Escrime) ; les 8 premiers caractères suffisent à l'appareil
const ID = {
  ef: '7ca21969-e092-4bdc-a987-eac9844968b7',
  ab: '08f01fd6-ae32-4aac-930b-f23c2dc97543',
  de: 'f2fde892-1b0c-4e7a-9d55-3c1f0a6b2e11',
  bc: '7b156a61-5d2e-4c3b-8f1a-0e9d7c6b5a42',
};
const short = (id: string) => id.slice(0, 8);
const fencer = (id: string, last: string) => ({
  id,
  firstName: last,
  lastName: last,
  nationality: 'FRA',
});
const POOL = 'ecc0b9cc-2e60-4105-8582-4ec65a409902';
const pm = (n: number, a: string, b: string) => ({
  id: `m${n}-0000-4000-8000-000000000000`,
  poolId: POOL,
  number: n,
  fencerA: fencer(a, a.slice(0, 2)),
  fencerB: fencer(b, b.slice(0, 2)),
  status: 'not_started',
});

const mockDb = {
  getCompetition: vi.fn().mockReturnValue({ id: 'comp-1', weapon: 'E', settings: {} }),
  getPendingMatches: vi.fn().mockReturnValue([]),
  getCompetitionPools: vi.fn().mockReturnValue([]),
  getMatchesByPool: vi.fn().mockReturnValue([]),
  getPoolFencers: vi.fn().mockReturnValue([]),
  getPoolCount: vi.fn().mockReturnValue(1),
  getMatch: vi.fn((id: string) => ({ id, scoreA: { value: 0 }, scoreB: { value: 0 } })),
  updateMatch: vi.fn(),
  // Commandes du contrat (recordMatchEvents, #2175)
  transaction: vi.fn((fn: () => unknown) => fn()),
  updateMatchTiming: vi.fn(),
  saveCard: vi.fn(),
  clearArenaEvents: vi.fn(),
  saveTouch: vi.fn(),
  saveArenaExit: vi.fn(),
  logScoreChange: vi.fn(),
  saveArenaState: vi.fn(),
  getArenaState: vi.fn().mockReturnValue(null),
  getFencersByCompetition: vi.fn().mockReturnValue([]),
  getRefereesByCompetition: vi.fn().mockReturnValue([]),
  updateFencer: vi.fn(),
  logRemoteEvent: vi.fn(),
  getFencer: vi.fn().mockReturnValue(null),
  updateReferee: vi.fn(),
  getSessionState: vi.fn().mockReturnValue(null),
};

const DEVICE_IP = '10.0.0.1';
const lastCall = (fn: { mock: { calls: any[][] } }) => fn.mock.calls[fn.mock.calls.length - 1];

interface Side {
  id: string;
  score?: number;
  y?: number;
  r?: number;
  /** Champ P-card (EFP1.1) : 2 rouge P, 4 noir P */
  p?: number;
  status?: CyranoFencer['status'];
}

function info(
  state: CyranoMessage['state'],
  right: Side | null,
  left: Side | null,
  extra: Partial<CyranoMessage> = {}
): string {
  const zone = (f: Side | null): CyranoFencer | undefined =>
    f
      ? {
          id: f.id,
          name: 'X',
          nat: 'FRA',
          score: f.score ?? 0,
          status: f.status ?? 'U',
          yellowCards: f.y ?? 0,
          redCards: f.r ?? 0,
          ...(f.p ? { pCard: f.p } : {}),
        }
      : { score: 0, status: 'U' };
  return buildCyrano({
    protocol: 'EFP1.1',
    command: 'INFO',
    piste: '1',
    compe: '',
    stopwatch: '3:00',
    priority: 'N',
    state,
    right: zone(right),
    left: zone(left),
    ...extra,
  });
}

describe('PisteHub — mode appareil maître (#1720)', () => {
  let remote: RemoteScoreServer;
  let cyrano: CyranoServer;
  let hub: PisteHub;
  let disps: CyranoMessage[];
  let acks: number;
  let naks: number;
  let updates: ArenaUpdate[];
  // Horloge de la supervision (#1829) : contrôlée par les tests de bascule hors ligne
  let clock = 1_000_000;

  const arena = () => remote.getArena('arena1')!;
  const setMode = (mode: 'master' | 'display' | 'manual') => {
    cyrano.setPistes([{ piste: '1', ip: DEVICE_IP, port: 50101, arena: 1, mode }]);
    hub.syncPisteModes();
  };
  const updateScore = (scoreA: number, scoreB: number) =>
    remote.handleArenaControl(
      { id: 'tablet', emit: () => true } as any,
      {
        arenaId: 'arena1',
        action: 'update_score',
        scoreA,
        scoreB,
      } as any
    );
  const device = (frame: string) => cyrano.handle(frame, DEVICE_IP, 50101);
  const lastDisp = () => disps[disps.length - 1];

  beforeEach(async () => {
    vi.clearAllMocks();
    clock = 1_000_000;
    remote = new RemoteScoreServer(mockDb as any, 8066);
    vi.spyOn(remote as any, 'loadSessionReferees').mockReturnValue([]);
    cyrano = new CyranoServer({ now: () => clock });
    cyrano.setPistes([{ piste: '1', ip: DEVICE_IP, port: 50101, arena: 1 }]);
    // Base : poule n°2, numéro de match lu par id
    hub = new PisteHub(new CyranoPisteDriver(cyrano), () => remote, {
      coordsSource: {
        getMatch: id => ({ number: Number(id.slice(1, 2)) || undefined }),
        getCompetitionPools: () => [{ id: POOL, name: 'Poule 2' }],
      },
    });
    hub.attach();
    disps = [];
    acks = 0;
    naks = 0;
    updates = [];
    vi.spyOn(cyrano, 'sendDisp').mockImplementation((_p, d) => {
      // Trame réellement émise (troncature des Id comprise), relue
      disps.push(
        parseCyrano(
          buildCyrano({ ...d, protocol: 'EFP1.1', command: 'DISP', piste: '1', compe: '' })
        )!
      );
      return true;
    });
    vi.spyOn(cyrano, 'sendAck').mockImplementation(() => (++acks, true));
    vi.spyOn(cyrano, 'sendNak').mockImplementation(() => (++naks, true));
    remote.cyranoHook = (arenaId, u) => {
      updates.push(u);
      hub.onArenaUpdate(arenaId, u);
    };
    await remote.startSession('comp-1', 1, [
      { __poolFencers: true, poolId: POOL, poolNumber: 1, strip: 1, fencers: [] },
      pm(1, ID.ef, ID.ab),
      pm(2, ID.de, ID.bc),
      pm(3, ID.ef, ID.de),
    ] as any);
  });

  it('DISP du match chargé : Id tronqués à 8 caractères, arme, n° de poule et de match', () => {
    expect(arena().currentMatch?.fencerA.id).toBe(ID.ef);
    expect(lastDisp()).toMatchObject({
      command: 'DISP',
      weapon: 'E',
      phase: '1',
      poulTab: '2',
      match: '1',
      right: { id: short(ID.ef), score: 0 },
      left: { id: short(ID.ab), score: 0 },
    });
  });

  it('sous-piste (#2300) : son match ni son effacement ne passent sur l’appareil de la piste', () => {
    const before = disps.length;
    hub.onArenaUpdate('arena1s2', { arenaId: 'arena1s2', match: null, status: 'idle' } as any);
    hub.onArenaUpdate('arena1s2', {
      arenaId: 'arena1s2',
      match: { ...arena().currentMatch!, id: 'autre' },
      status: 'ready',
    } as any);
    expect(disps.length).toBe(before);
    expect(cyrano.sendDisp).toHaveBeenCalledTimes(before);
  });

  it('INFO actif : score et cartons de l’appareil appliqués à l’arène malgré la troncature des Id', () => {
    const n = disps.length;
    device(info('H', { id: short(ID.ef), score: 2, y: 1 }, { id: short(ID.ab), score: 1, r: 2 }));
    expect(arena().status).toBe('in_progress');
    expect(arena().currentMatch).toMatchObject({ scoreA: 2, scoreB: 1 });
    expect(updates.filter(u => u.cardsA).pop()).toMatchObject({
      source: 'device',
      cardsA: ['yellow'],
      cardsB: ['red', 'red'],
    });
    // L'appareil connaît déjà ce score : pas de DISP en écho
    expect(disps).toHaveLength(n);
  });

  it('carton P montré en poule individuelle : non enregistré, tracé une fois ; au tableau : enregistré (t.124.1, ADR-0028 § 5 bis)', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const traces = () => warn.mock.calls.filter(([, m]) => String(m).includes('carton P ignoré'));
    const p = (score: number) =>
      device(info('H', { id: short(ID.ef), score, p: 2 }, { id: short(ID.ab), score: 1, p: 2 }));
    p(2);
    p(3);
    expect(updates.filter(u => u.cardsA).pop()).toMatchObject({ cardsA: [], cardsB: [] });
    expect(traces()).toHaveLength(1);
    // Match de tableau : le rouge P de l'appareil est repris
    arena().currentMatch!.isTableau = true;
    p(4);
    expect(updates.filter(u => u.cardsA).pop()).toMatchObject({
      cardsA: ['p-red'],
      cardsB: ['p-red'],
    });
    expect(traces()).toHaveLength(1);
    warn.mockRestore();
  });

  it('inversion droite/gauche : A à gauche de l’appareil, résultats non intervertis', () => {
    device(info('H', { id: short(ID.ab), score: 4 }, { id: short(ID.ef), score: 1 }));
    expect(arena().currentMatch).toMatchObject({ scoreA: 1, scoreB: 4 });
  });

  it('chrono : F → update_timer (en marche), H → pause_timer, diffusés avec source device', () => {
    device(info('F', { id: short(ID.ef) }, { id: short(ID.ab) }, { stopwatch: '2:57' }));
    expect(updates[updates.length - 1]).toMatchObject({
      time: 177,
      timerStatus: 'running',
      source: 'device',
    });
    device(info('H', { id: short(ID.ef) }, { id: short(ID.ab) }, { stopwatch: '0:09.53' }));
    expect(updates[updates.length - 1]).toMatchObject({
      time: 9.53,
      timerStatus: 'paused',
      source: 'device',
    });
  });

  it('appareil au repos sans le match (redémarrage, reconnexion) → DISP renvoyé', () => {
    disps = [];
    device(info('W', null, null));
    expect(lastDisp()).toMatchObject({ right: { id: short(ID.ef) }, left: { id: short(ID.ab) } });
    // Match déjà affiché : rien
    disps = [];
    device(info('W', { id: short(ID.ef) }, { id: short(ID.ab) }));
    expect(disps).toHaveLength(0);
  });

  it('INFO au repos (W) : scores ignorés', () => {
    device(info('W', { id: short(ID.ef), score: 0 }, { id: short(ID.ab), score: 0 }));
    remote.updateArenaScore('arena1', 3, 0);
    device(info('W', { id: short(ID.ef), score: 0 }, { id: short(ID.ab), score: 0 }));
    expect(arena().currentMatch).toMatchObject({ scoreA: 3, scoreB: 0 });
  });

  it('END valide : ACK, résultat de l’appareil enregistré, pas de DISP du match terminé', () => {
    device(info('H', { id: short(ID.ef), score: 2, y: 1 }, { id: short(ID.ab), score: 1 }));
    disps = [];
    device(info('E', { id: short(ID.ef), score: 2, y: 1 }, { id: short(ID.ab), score: 1 }));
    expect(acks).toBe(1);
    expect(arena().status).toBe('finished');
    expect(engine.record).toHaveBeenCalledWith(
      expect.objectContaining({
        matchId: pm(1, ID.ef, ID.ab).id,
        scoreA: 2,
        scoreB: 1,
        winner: 'A',
        source: 'cyrano',
      })
    );
    // Carton enregistré au moment du carton (ADR-0104), pas à la fin du match
    expect(recordDeviceMatchCards).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ matchId: pm(1, ID.ef, ID.ab).id }),
      { A: ['yellow'], B: [] },
      undefined
    );
    expect(mockDb.saveCard).not.toHaveBeenCalled();
    expect(disps).toHaveLength(0);
    // END répété (ACK perdu) : nouvel ACK, rien de réenregistré
    engine.record.mockClear();
    device(info('E', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 1 }));
    expect(acks).toBe(2);
    expect(engine.record).not.toHaveBeenCalled();
  });

  it('END envoyé directement (score dans la même trame, sans INFO préalable) : score final retenu', () => {
    device(info('E', { id: short(ID.ab), score: 5 }, { id: short(ID.ef), score: 3 }));
    expect(acks).toBe(1);
    expect(engine.record).toHaveBeenCalledWith(
      expect.objectContaining({
        matchId: pm(1, ID.ef, ID.ab).id,
        scoreA: 3,
        scoreB: 5,
        winner: 'B',
      })
    );
  });

  it('END invalide (égalité sans priorité) → NAK, match non clos', () => {
    device(info('E', { id: short(ID.ef), score: 1 }, { id: short(ID.ab), score: 1 }));
    expect(naks).toBe(1);
    expect(acks).toBe(0);
    expect(arena().status).not.toBe('finished');
  });

  it('END dont le score est refusé par recordScore → NAK, match non clos (ADR-0005)', () => {
    const check = vi.spyOn(remote, 'checkArenaFinish').mockReturnValue('score_above_max');
    device(info('E', { id: short(ID.ef), score: 9 }, { id: short(ID.ab), score: 1 }));
    expect(check).toHaveBeenCalledWith('arena1');
    expect(naks).toBe(1);
    expect(acks).toBe(0);
    expect(arena().status).not.toBe('finished');
    expect(arena().currentMatch?.deviceEnd).toBeUndefined();
    check.mockRestore();
  });

  it('END ou INFO d’un autre match (BAD MATCH) → NAK, arène inchangée', () => {
    device(info('H', { id: short(ID.de), score: 4 }, { id: short(ID.bc), score: 0 }));
    expect(arena().currentMatch).toMatchObject({ scoreA: 0, scoreB: 0 });
    device(info('E', { id: short(ID.de), score: 5 }, { id: short(ID.bc), score: 0 }));
    expect(naks).toBe(1);
    expect(arena().status).not.toBe('finished');
  });

  it('NEXT pendant un match non terminé : refusé, DISP du match courant renvoyé', () => {
    device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 0 }));
    disps = [];
    device('|EFP1.1|NEXT|1||%|');
    expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
    expect(arena().currentMatch).toMatchObject({ scoreA: 3, scoreB: 0 });
    expect(lastDisp()).toMatchObject({ right: { id: short(ID.ef), score: 3 } });
  });

  it('NEXT après ACK : match suivant chargé et envoyé', () => {
    device(info('E', { id: short(ID.ef), score: 5 }, { id: short(ID.ab), score: 2 }));
    disps = [];
    device('|EFP1.1|NEXT|1||%|');
    expect(arena().currentMatch?.id).toBe(pm(2, ID.de, ID.bc).id);
    expect(lastDisp()).toMatchObject({
      right: { id: short(ID.de), score: 0 },
      left: { id: short(ID.bc) },
    });
  });

  describe('PREV — touche PREVIOUS de l’appareil (#1829)', () => {
    const finishFirst = () => {
      device(info('H', { id: short(ID.ef), score: 4, y: 1 }, { id: short(ID.ab), score: 2, r: 2 }));
      device(
        info(
          'E',
          { id: short(ID.ef), score: 5, y: 1 },
          { id: short(ID.ab), score: 2, r: 2 },
          {
            stopwatch: '1:20',
          }
        )
      );
      expect(arena().status).toBe('finished');
    };

    it('match terminé sur abandon ou exclusion : le DISP du match rappelé porte le statut (R5 / L5)', () => {
      device(
        info('E', { id: short(ID.ef), score: 3, status: 'A' }, { id: short(ID.ab), score: 1 })
      );
      expect(arena().status).toBe('finished');
      disps = [];
      device('|EFP1.1|PREV|1||%|');
      expect(lastDisp()).toMatchObject({
        right: { id: short(ID.ef), score: 3, status: 'A' },
        left: { id: short(ID.ab), score: 1, status: 'U' },
      });
      // Match relancé : le statut n'est plus imposé (l'arbitre a pu le lever sur l'appareil)
      device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 1 }));
      updateScore(2, 1);
      expect(lastDisp().right?.status).toBe('U');
    });

    it('après ACK : match rappelé, DISP avec scores et cartons, correction réenregistrée', () => {
      finishFirst();
      disps = [];
      device('|EFP1.1|PREV|1||%|');
      expect(arena().currentMatch).toMatchObject({
        id: pm(1, ID.ef, ID.ab).id,
        scoreA: 5,
        scoreB: 2,
      });
      expect(arena().currentMatch?.status).not.toBe('finished');
      expect(lastDisp()).toMatchObject({
        right: { id: short(ID.ef), score: 5, yellowCards: 1 },
        left: { id: short(ID.ab), score: 2, redCards: 2 },
      });
      // Chrono de fin repris : dans le DISP et sur la tablette / l'écran d'arène
      expect(lastDisp()?.stopwatch).toBe('1:20');
      expect(updates[updates.length - 1]).toMatchObject({ time: 80, timerStatus: 'paused' });
      // Correction sur l'appareil puis nouvelle validation
      engine.record.mockClear();
      device(info('H', { id: short(ID.ef), score: 5, y: 1 }, { id: short(ID.ab), score: 3, r: 2 }));
      device(info('E', { id: short(ID.ef), score: 5, y: 1 }, { id: short(ID.ab), score: 3, r: 2 }));
      expect(acks).toBe(2);
      expect(engine.record).toHaveBeenCalledWith(
        expect.objectContaining({ matchId: pm(1, ID.ef, ID.ab).id, scoreB: 3 })
      );
    });

    it('après NEXT : le match suivant non commencé cède la place au match rappelé', () => {
      finishFirst();
      device('|EFP1.1|NEXT|1||%|');
      expect(arena().currentMatch?.id).toBe(pm(2, ID.de, ID.bc).id);
      device('|EFP1.1|PREV|1||%|');
      expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
      expect(lastDisp()).toMatchObject({ right: { id: short(ID.ef), score: 5 } });
    });

    it('combat en cours : refusé, DISP du match courant renvoyé', () => {
      finishFirst();
      device('|EFP1.1|NEXT|1||%|');
      device(info('F', { id: short(ID.de), score: 1 }, { id: short(ID.bc), score: 0 }));
      disps = [];
      device('|EFP1.1|PREV|1||%|');
      expect(arena().currentMatch?.id).toBe(pm(2, ID.de, ID.bc).id);
      expect(lastDisp()).toMatchObject({ right: { id: short(ID.de), score: 1 } });
    });

    it('rien à rappeler : refusé sans changer l’arène', () => {
      disps = [];
      device('|EFP1.1|PREV|1||%|');
      expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
      expect(lastDisp()).toMatchObject({ right: { id: short(ID.ef) } });
    });

    it('afficheur : PREV sans effet', () => {
      finishFirst();
      setMode('display');
      device('|EFP1.1|PREV|1||%|');
      expect(arena().status).toBe('finished');
    });
  });

  it('correction de score depuis la tablette → DISP avec les scores corrigés', () => {
    device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 1 }));
    disps = [];
    (remote as any).handleArenaControl(
      { id: 'tablet-socket', emit: vi.fn() },
      { arenaId: 'arena1', action: 'update_score', scoreA: 2, scoreB: 1, cardsA: [], cardsB: [] }
    );
    expect(lastDisp()).toMatchObject({ right: { id: short(ID.ef), score: 2 }, left: { score: 1 } });
    // L'appareil renvoie le score corrigé : pas de boucle
    disps = [];
    device(info('H', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 1 }));
    expect(disps).toHaveLength(0);
  });

  it('mises à jour de la tablette : jamais marquées source device', () => {
    (remote as any).handleArenaControl(
      { id: 'tablet-socket', emit: vi.fn() },
      { arenaId: 'arena1', action: 'update_timer', time: 100, timerStatus: 'running' }
    );
    expect(updates[updates.length - 1]?.source).toBeUndefined();
  });

  it('sabre laser : champ arme vide dans le DISP', () => {
    vi.spyOn(remote, 'getSessionWeapon').mockReturnValue('L');
    hub.clearDispCache('1');
    device(info('W', null, null));
    expect(lastDisp().weapon).toBeUndefined();
  });
  const finishedWith = () => lastCall(engine.record)?.[0];

  it('END à égalité avec priorité : vainqueur = tireur prioritaire, inversion comprise', () => {
    // A (EF) à droite, priorité à droite → A
    device(
      info('E', { id: short(ID.ef), score: 4 }, { id: short(ID.ab), score: 4 }, { priority: 'R' })
    );
    expect(acks).toBe(1);
    expect(finishedWith()).toMatchObject({ scoreA: 4, scoreB: 4, winner: 'A' });
  });

  it('END à égalité, A à gauche après inversion, priorité à droite → B', () => {
    device(
      info('E', { id: short(ID.ab), score: 2 }, { id: short(ID.ef), score: 2 }, { priority: 'R' })
    );
    expect(finishedWith()).toMatchObject({ scoreA: 2, scoreB: 2, winner: 'B' });
  });

  it('END sur abandon : l’adversaire gagne même mené au score, le DT décide du retrait', () => {
    device(info('E', { id: short(ID.ef), score: 3, status: 'A' }, { id: short(ID.ab), score: 1 }));
    expect(acks).toBe(1);
    expect(finishedWith()).toMatchObject({ scoreA: 3, scoreB: 1, winner: 'B' });
    // Abandon : score seul, jamais de retrait automatique (t.45.1)
    expect(finishedWith()?.specialStatus).toBeUndefined();
  });

  it('END sur exclusion (statut E) : exclusion par le moteur avec le score, rien d’écrit en direct (#2151)', () => {
    device(info('E', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 4, status: 'E' }));
    expect(finishedWith()).toMatchObject({ specialStatus: 'exclusion', blackCard: true });
    expect(mockDb.updateFencer).not.toHaveBeenCalled();
    expect(mockDb.updateMatch).not.toHaveBeenCalled();
  });

  it('END sur abandon : aucune exclusion automatique, le DT est sollicité', () => {
    device(info('E', { id: short(ID.ef), score: 3, status: 'A' }, { id: short(ID.ab), score: 1 }));
    expect(mockDb.updateFencer).not.toHaveBeenCalled();
  });

  it('END sur exclusion : exclusion marquée sur le tireur exclu', () => {
    device(info('E', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 4, status: 'E' }));
    expect(finishedWith()).toMatchObject({ scoreA: 2, scoreB: 4, winner: 'A' });
  });

  it('journal des scores : auteur « device » pour l’appareil, « referee » pour la tablette', () => {
    device(info('H', { id: short(ID.ef), score: 1 }, { id: short(ID.ab), score: 0 }));
    expect(lastCall(mockDb.logScoreChange)?.[0]).toMatchObject({ changedBy: 'device' });
    (remote as any).handleArenaControl(
      { id: 'tablet-socket', emit: vi.fn() },
      { arenaId: 'arena1', action: 'update_score', scoreA: 2, scoreB: 0, cardsA: [], cardsB: [] }
    );
    expect(lastCall(mockDb.logScoreChange)?.[0]).toMatchObject({ changedBy: 'referee' });
    // Fin : journal des scores tenu par le moteur (recordScore, audit « device »)
    device(info('E', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 0 }));
    expect(finishedWith()).toMatchObject({ source: 'cyrano', scoreA: 2, scoreB: 0 });
  });

  it('BAD MATCH : alerte exposée pour le panneau, levée quand l’appareil affiche le bon match', () => {
    device(info('H', { id: short(ID.de), score: 1 }, { id: short(ID.bc), score: 0 }));
    expect(hub.getAlerts()['1']).toMatchObject({ kind: 'bad_match', device: 'X – X' });
    device(info('H', { id: short(ID.ef) }, { id: short(ID.ab) }));
    expect(hub.getAlerts()['1']).toBeUndefined();
  });

  it('sabre laser : affichage seul — INFO ignorés, END refusé, NEXT sans effet', () => {
    vi.spyOn(remote, 'getSessionWeapon').mockReturnValue('L');
    device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 0 }));
    expect(arena().currentMatch).toMatchObject({ scoreA: 0, scoreB: 0 });
    device(info('E', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 0 }));
    expect(naks).toBe(1);
    expect(arena().status).not.toBe('finished');
    disps = [];
    device('|EFP1.1|NEXT|1||%|');
    expect(disps).toHaveLength(0);
    expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
  });

  describe('actions de secours depuis le poste (#1829)', () => {
    it('ACK forcé envoyé à la piste', () => {
      expect(hub.pisteAction('1', 'ack')).toBe(true);
      expect(acks).toBe(1);
    });

    it('NEXT du poste : mêmes garde-fous que la touche de l’appareil', () => {
      device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 0 }));
      hub.pisteAction('1', 'next');
      expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
      device(info('E', { id: short(ID.ef), score: 5 }, { id: short(ID.ab), score: 2 }));
      hub.pisteAction('1', 'next');
      expect(arena().currentMatch?.id).toBe(pm(2, ID.de, ID.bc).id);
    });

    it('PREV du poste : rappel du match terminé pour correction (maître seulement)', () => {
      device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 0 }));
      device(info('E', { id: short(ID.ef), score: 5 }, { id: short(ID.ab), score: 2 }));
      hub.pisteAction('1', 'next');
      expect(arena().currentMatch?.id).toBe(pm(2, ID.de, ID.bc).id);
      expect(hub.pisteAction('1', 'prev')).toBe(true);
      expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
      expect(arena().currentMatch).toMatchObject({ scoreA: 5, scoreB: 2 });
    });

    it('état P de l’appareil (minute de repos) : repos publié sur l’arène, levé à la reprise (#1829)', () => {
      device(info('H', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 1 }));
      expect(arena().resting).toBe(false);
      device(info('P', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 1 }));
      expect(arena().resting).toBe(true);
      device(info('H', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 1 }));
      expect(arena().resting).toBe(false);
    });

    it('bandeau appareil : mode et liaison publiés sur l’arène', () => {
      device(info('H', { id: short(ID.ef), score: 0 }, { id: short(ID.ab), score: 0 }));
      expect(arena().cyrano).toEqual({ piste: '1', mode: 'master', online: true });
    });

    it('PREV émis par l’appareil : rappel du match terminé, comme le bouton du poste', () => {
      device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 0 }));
      device(info('E', { id: short(ID.ef), score: 5 }, { id: short(ID.ab), score: 2 }));
      hub.pisteAction('1', 'next');
      device('|EFP1.1|PREV|1||%|');
      expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
    });

    it('resynchronisation : match de l’arène renvoyé, alerte levée', () => {
      device(info('H', { id: short(ID.de), score: 1 }, { id: short(ID.bc), score: 0 }));
      expect(hub.getAlerts()['1']).toBeDefined();
      disps = [];
      expect(hub.pisteAction('1', 'resync')).toBe(true);
      expect(hub.getAlerts()['1']).toBeUndefined();
      expect(lastDisp()).toMatchObject({ right: { id: short(ID.ef) }, left: { id: short(ID.ab) } });
    });

    it('piste inconnue : refus', () => {
      expect(hub.pisteAction('9', 'ack')).toBe(false);
      expect(acks).toBe(0);
    });
  });

  describe('modes par piste (#1829)', () => {
    it('afficheur : DISP reçu, INFO ignorés, END refusé (NAK), NEXT sans effet', () => {
      setMode('display');
      disps = [];
      device(info('F', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 1 }));
      expect(arena().currentMatch?.scoreA).toBe(0);
      device(info('E', { id: short(ID.ef), score: 5 }, { id: short(ID.ab), score: 2 }));
      expect(naks).toBe(1);
      expect(acks).toBe(0);
      expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
      device(buildCyrano({ protocol: 'EFP1.1', command: 'NEXT', piste: '1', compe: '' } as any));
      expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
      // Les mises à jour de la tablette sont encore affichées sur l'appareil
      updateScore(4, 0);
      expect(lastDisp()).toMatchObject({ right: { score: 4 }, left: { score: 0 } });
    });

    it('afficheur partageant l’arène du maître : reçoit aussi les scores de la tablette', () => {
      cyrano.setPistes([
        { piste: '1', ip: DEVICE_IP, port: 50101, arena: 1, mode: 'master' },
        { piste: '2', ip: '10.0.0.9', port: 50101, arena: 1, mode: 'display' },
      ]);
      hub.syncPisteModes();
      disps = [];
      updateScore(4, 0);
      // Un DISP par piste liée à l'arène : le maître et l'afficheur
      expect(disps).toHaveLength(2);
      expect(disps.every(d => d.right?.score === 4 && d.left?.score === 0)).toBe(true);
    });

    it('manuel : aucun DISP envoyé, INFO ignorés, END refusé, resynchronisation refusée', () => {
      setMode('manual');
      disps = [];
      updateScore(2, 1);
      expect(disps).toHaveLength(0);
      device(info('F', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 1 }));
      expect(arena().currentMatch?.scoreA).toBe(2);
      device(info('E', { id: short(ID.ef), score: 5 }, { id: short(ID.ab), score: 2 }));
      expect(naks).toBe(1);
      expect(acks).toBe(0);
      expect(hub.pisteAction('1', 'resync')).toBe(false);
      expect(hub.pisteAction('1', 'next')).toBe(false);
      // L'ACK forcé reste disponible depuis le poste
      expect(hub.pisteAction('1', 'ack')).toBe(true);
      expect(acks).toBe(1);
    });

    it('retour de manuel vers maître : DISP du match courant renvoyé', () => {
      setMode('manual');
      disps = [];
      setMode('master');
      expect(lastDisp()).toMatchObject({
        right: { id: short(ID.ef) },
        left: { id: short(ID.ab) },
      });
    });

    it('appareil hors ligne : bascule en manuel (plus de DISP), retour en ligne : DISP renvoyé', () => {
      device(info('W', null, null)); // appareil connu et en ligne
      clock += 60_000;
      cyrano.getStatuses(); // supervision : hors ligne
      disps = [];
      updateScore(3, 0);
      expect(disps).toHaveLength(0);
      device(info('W', null, null)); // reconnexion
      expect(lastDisp()).toMatchObject({
        right: { id: short(ID.ef), score: 3 },
        left: { id: short(ID.ab), score: 0 },
      });
    });

    it('BAD MATCH : notification au DT à la première alerte seulement', () => {
      const onAlert = vi.fn();
      hub.detach();
      hub = new PisteHub(new CyranoPisteDriver(cyrano), () => remote, { onAlert });
      hub.attach();
      device(info('H', { id: short(ID.de), score: 1 }, { id: short(ID.bc), score: 0 }));
      device(info('H', { id: short(ID.de), score: 2 }, { id: short(ID.bc), score: 0 }));
      expect(onAlert).toHaveBeenCalledTimes(1);
      expect(onAlert).toHaveBeenCalledWith('1', expect.objectContaining({ arena: 'arena1' }));
    });

    it('reprise : match en cours sauvegardé repris avec son score au redémarrage de la séance', async () => {
      const saved = { ...pm(2, ID.de, ID.bc), scoreA: 3, scoreB: 1, status: 'in_progress' };
      mockDb.getArenaState.mockReturnValue({
        arenaId: 'arena1',
        competitionId: 'comp-1',
        currentMatch: saved,
        matchQueue: [],
        settings: null,
        status: 'in_progress',
        updatedAt: '',
      });
      try {
        remote.stopSession();
        await remote.startSession('comp-1', 1, [
          { __poolFencers: true, poolId: POOL, poolNumber: 1, strip: 1, fencers: [] },
          pm(1, ID.ef, ID.ab),
          pm(2, ID.de, ID.bc),
          pm(3, ID.ef, ID.de),
        ] as any);
        expect(arena().currentMatch?.id).toBe(saved.id);
        expect(arena().currentMatch?.scoreA).toBe(3);
        expect(arena().status).toBe('in_progress');
      } finally {
        mockDb.getArenaState.mockReturnValue(null);
      }
    });

    it('reprise : match déjà terminé en base non repris', async () => {
      const saved = { ...pm(2, ID.de, ID.bc), scoreA: 3, scoreB: 1, status: 'in_progress' };
      mockDb.getArenaState.mockReturnValue({
        arenaId: 'arena1',
        competitionId: 'comp-1',
        currentMatch: saved,
        matchQueue: [],
        settings: null,
        status: 'in_progress',
        updatedAt: '',
      });
      mockDb.getMatch.mockReturnValueOnce({ id: saved.id, status: 'finished' } as any);
      try {
        remote.stopSession();
        await remote.startSession('comp-1', 1, [
          { __poolFencers: true, poolId: POOL, poolNumber: 1, strip: 1, fencers: [] },
          pm(1, ID.ef, ID.ab),
          pm(2, ID.de, ID.bc),
          pm(3, ID.ef, ID.de),
        ] as any);
        // Match écarté : affectation par défaut (premier match à jouer)
        expect(arena().currentMatch?.id).toBe(pm(1, ID.ef, ID.ab).id);
      } finally {
        mockDb.getArenaState.mockReturnValue(null);
      }
    });

    it('mode hors liste : repli sur maître', () => {
      cyrano.setPistes([
        { piste: '1', ip: DEVICE_IP, port: 50101, arena: 1, mode: 'bogus' as any },
      ]);
      expect(cyrano.findPiste('1')?.mode).toBe('master');
    });
  });

  describe('verrou des cartons et chrono sauvegardé (#1829)', () => {
    // Un id de socket par appel : l'anti-rebond d'update_score est par socket
    let n = 0;
    const tablet = (data: Record<string, unknown>) => {
      const emit = vi.fn();
      type Ctl = Parameters<RemoteScoreServer['handleArenaControl']>;
      remote.handleArenaControl(
        { id: `tablet-${++n}`, emit } as unknown as Ctl[0],
        {
          arenaId: 'arena1',
          ...data,
        } as Ctl[1]
      );
      return emit;
    };
    const tabletCards = (cardsA: string[], cardsB: string[] = []) =>
      tablet({
        action: 'update_score',
        scoreA: arena().currentMatch!.scoreA,
        scoreB: arena().currentMatch!.scoreB,
        cardsA,
        cardsB,
      });
    const heldCards = () => remote.arenaCards.get('arena1');

    it('maître en ligne : carton ajouté par la tablette refusé et tablette resynchronisée', () => {
      device(info('H', { id: short(ID.ef), score: 1, y: 1 }, { id: short(ID.ab), score: 0 }));
      expect(arena().cyrano).toEqual({ piste: '1', mode: 'master', online: true });
      expect(heldCards()).toEqual({ cardsA: ['yellow'], cardsB: [] });

      const emit = tabletCards(['yellow', 'red'], ['p-red']);
      expect(heldCards()).toEqual({ cardsA: ['yellow'], cardsB: [] });
      // La tablette reçoit les cartons de l'arène, comme une mise à jour de l'appareil
      expect(emit).toHaveBeenCalledWith(
        'arena:arena1:update',
        expect.objectContaining({ source: 'device', cardsA: ['yellow'], cardsB: [] })
      );
      // Ancienne action add_card : refusée aussi
      tablet({ action: 'add_card', fencer: 'B', cardType: 'red' });
      expect(heldCards()).toEqual({ cardsA: ['yellow'], cardsB: [] });
    });

    it('maître en ligne : retrait et remplacement d’un carton refusés, tablette resynchronisée', () => {
      device(info('H', { id: short(ID.ef), score: 1, y: 1 }, { id: short(ID.ab), score: 0 }));
      for (const sent of [[], ['red']]) {
        const emit = tabletCards(sent);
        expect(heldCards()).toEqual({ cardsA: ['yellow'], cardsB: [] });
        expect(emit).toHaveBeenCalledWith(
          'arena:arena1:update',
          expect.objectContaining({ source: 'device', cardsA: ['yellow'] })
        );
      }
    });

    it('maître en ligne : la tablette ne peut que retirer des points', () => {
      device(info('H', { id: short(ID.ef), score: 3 }, { id: short(ID.ab), score: 1 }));
      tablet({ action: 'update_score', scoreA: 4, scoreB: 1 });
      expect(arena().currentMatch).toMatchObject({ scoreA: 3, scoreB: 1 });
      tablet({ action: 'update_score', scoreA: 2, scoreB: 2 });
      expect(arena().currentMatch).toMatchObject({ scoreA: 2, scoreB: 1 });
    });

    it('piste OPP2 : liaison d’arène marquée « opp2 », source des cartons (ADR-0104)', () => {
      const hubs = hub as unknown as { driver: { id: string } };
      const id = hubs.driver.id;
      Object.defineProperty(hubs.driver, 'id', { value: 'opp2', configurable: true });
      setMode('manual');
      expect(arena().cyrano?.protocol).toBe('opp2');
      Object.defineProperty(hubs.driver, 'id', { value: id, configurable: true });
    });

    it('card_history : les fautes du match sont rendues à la tablette (ADR-0104)', () => {
      const matchId = pm(1, ID.ef, ID.ab).id;
      const emit = tablet({ action: 'card_history', matchId });
      expect(emit).toHaveBeenCalledWith(
        'arena:arena1:card_history',
        expect.objectContaining({ matchId })
      );
    });

    it('card_given de la tablette : un carton par message ; rien à l’entraînement (ADR-0104)', () => {
      device(info('H', { id: short(ID.ef), score: 1 }, { id: short(ID.ab), score: 0 }));
      setMode('manual');
      vi.mocked(giveArenaCard).mockClear();
      tablet({ action: 'card_given', side: 'A', type: 'yellow', commandId: 'k1' });
      expect(giveArenaCard).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ matchId: pm(1, ID.ef, ID.ab).id }),
        'A',
        { type: 'yellow' },
        { commandId: 'k1' }
      );
      vi.mocked(giveArenaCard).mockClear();
      (remote as unknown as { isTrainingMode: boolean }).isTrainingMode = true;
      tablet({ action: 'card_given', side: 'A', type: 'yellow' });
      expect(giveArenaCard).not.toHaveBeenCalled();
    });

    it('piste en manuel (ou appareil hors ligne) : la tablette ajoute librement', () => {
      device(info('H', { id: short(ID.ef), score: 1 }, { id: short(ID.ab), score: 0 }));
      setMode('manual');
      expect(arena().cyrano?.mode).toBe('manual');
      tabletCards(['yellow'], ['red']);
      expect(heldCards()).toEqual({ cardsA: ['yellow'], cardsB: ['red'] });
    });

    it('minute de repos de l’appareil (état P) : le décompte du repos n’écrase pas le chrono du combat', () => {
      const clock = () => arena().currentMatch?.clockSeconds;
      device(info('H', { id: short(ID.ef), score: 2 }, { id: short(ID.ab), score: 1 }));
      expect(clock()).toBe(180);
      mockDb.saveArenaState.mockClear();
      device(
        info(
          'P',
          { id: short(ID.ef), score: 2 },
          { id: short(ID.ab), score: 1 },
          { stopwatch: '0:42' }
        )
      );
      expect(arena().resting).toBe(true);
      expect(clock()).toBe(180);
      // Rien de neuf à sauvegarder pendant le repos
      expect(mockDb.saveArenaState).not.toHaveBeenCalled();
      // Fin du repos : le chrono du combat est de nouveau suivi
      device(
        info(
          'H',
          { id: short(ID.ef), score: 2 },
          { id: short(ID.ab), score: 1 },
          { stopwatch: '2:30' }
        )
      );
      expect(arena().resting).toBe(false);
      expect(clock()).toBe(150);
    });

    it('reset_scores : chrono mémorisé du match effacé, en mémoire et en base', () => {
      tablet({ action: 'start' });
      tablet({ action: 'pause_timer', time: 125.5, timerStatus: 'paused' });
      expect(arena().currentMatch?.clockSeconds).toBe(125.5);
      expect(lastCall(mockDb.saveArenaState)[1].currentMatch).toMatchObject({
        clockSeconds: 125.5,
      });

      tablet({ action: 'reset_scores' });
      expect(arena().currentMatch).not.toHaveProperty('clockSeconds');
      expect(lastCall(mockDb.saveArenaState)[1].currentMatch).not.toHaveProperty('clockSeconds');
    });
  });
});
