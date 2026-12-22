import { describe, it, expect, vi } from 'vitest';
import { deviceIdOf, releaseExtraDevices, seatTaken, type SeatSocket } from './refereeSeat';

const socket = (id: string, seat?: string, device?: string, connected = true): SeatSocket => ({
  id,
  connected,
  data: { refereeSeat: seat, refereeDeviceId: device },
  emit: vi.fn(),
  disconnect: vi.fn(),
});

describe('un appareil par piste (#2921, ADR-0101)', () => {
  it('second appareil refusé ; même appareil ou autre piste admis', () => {
    const held = [socket('s1', 'arena:arena1', 'd1')];
    expect(seatTaken(held, 'arena:arena1', 'd2', 's2')).toBe(true);
    expect(seatTaken(held, 'arena:arena1', 'd1', 's2')).toBe(false);
    expect(seatTaken(held, 'arena:arena2', 'd2', 's2')).toBe(false);
  });

  it('socket déconnecté : place libre', () => {
    const gone = [socket('s1', 'arena:arena1', 'd1', false)];
    expect(seatTaken(gone, 'arena:arena1', 'd2', 's2')).toBe(false);
  });

  it('accès coupé : le premier appareil reste, les autres sortent', () => {
    const [a, b, c] = [
      socket('s1', 'arena:arena1', 'd1'),
      socket('s2', 'arena:arena1', 'd2'),
      socket('s3', 'arena:arena1', 'd1'),
    ];
    releaseExtraDevices([a, b, c]);
    expect(b.emit).toHaveBeenCalledWith('arena_busy');
    expect(b.disconnect).toHaveBeenCalledWith(true);
    expect(a.disconnect).not.toHaveBeenCalled();
    expect(c.disconnect).not.toHaveBeenCalled();
  });

  it('identifiant d’appareil absent ou invalide : celui du socket', () => {
    expect(deviceIdOf(undefined, 's1')).toBe('s1');
    expect(deviceIdOf('a b', 's1')).toBe('s1');
    expect(deviceIdOf('scr_12', 's1')).toBe('scr_12');
  });
});
