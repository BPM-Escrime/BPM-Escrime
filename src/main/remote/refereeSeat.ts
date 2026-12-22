/**
 * BPM - Escrime - Un seul appareil d'arbitrage par piste, sauf « accès multi-points » (#2921, ADR-0101)
 * Licensed under GPL-3.0
 */

/** Ce que le verrou lit d'un socket Socket.IO */
export interface SeatSocket {
  id: string;
  connected: boolean;
  data?: { refereeSeat?: string; refereeDeviceId?: string };
  emit(event: string, payload?: unknown): unknown;
  disconnect(close?: boolean): unknown;
}

export const ARENA_BUSY_EVENT = 'arena_busy';

/** Identifiant d'appareil annoncé par la tablette ; absent ou invalide : celui du socket */
export function deviceIdOf(raw: unknown, socketId: string): string {
  return typeof raw === 'string' && /^[\w.:-]{1,100}$/.test(raw) ? raw : socketId;
}

/** Un autre appareil connecté tient-il déjà la place ? (rechargement : même appareil, admis) */
export function seatTaken(
  sockets: Iterable<SeatSocket>,
  seat: string,
  deviceId: string,
  selfId: string
): boolean {
  for (const s of sockets) {
    if (s.id === selfId || !s.connected || s.data?.refereeSeat !== seat) continue;
    if (s.data.refereeDeviceId !== deviceId) return true;
  }
  return false;
}

export function refuseSeat(socket: SeatSocket): void {
  socket.emit(ARENA_BUSY_EVENT);
  socket.disconnect(true);
}

/** Accès multi-points coupé : sur chaque place, le premier appareil connecté reste */
export function releaseExtraDevices(sockets: Iterable<SeatSocket>): void {
  const holders = new Map<string, string>();
  for (const s of [...sockets]) {
    const seat = s.data?.refereeSeat;
    if (!seat || !s.connected) continue;
    const deviceId = s.data?.refereeDeviceId ?? s.id;
    const holder = holders.get(seat);
    if (holder === undefined) holders.set(seat, deviceId);
    else if (holder !== deviceId) refuseSeat(s);
  }
}
