/**
 * Historique d'entraînement (docs/adr/0055, 0031) : zones de la tablette rangées sous `touches`,
 * filtrées et plafonnées, puis lues par onClubRemoteFinish jusqu'au combat du club.
 */
import { describe, it, expect, vi } from 'vitest';
import type { DatabaseManager } from '../../database';

vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] },
  dialog: { showOpenDialog: vi.fn() },
  ipcMain: { handle: vi.fn() },
  app: { getPath: () => '' },
}));

import { trainingZones } from './matchFinish';
import { onClubRemoteFinish } from '../clubPort';

describe('trainingZones (historique d’entraînement)', () => {
  it('zones du corps : une lettre par touche, alphabet fermé, ≤ 200 par côté', () => {
    const out = trainingZones({
      touchesA: [],
      touchesB: [],
      corpsA: ['B', 'x', 'J', ...Array(250).fill('T')],
      corpsB: ['R', 'Z'],
    });
    expect(out.touches?.corpsA?.slice(0, 3)).toEqual(['B', 'J', 'T']);
    expect(out.touches?.corpsA).toHaveLength(200);
    expect(out.touches?.corpsB).toEqual(['R']);
    expect(out.touches).not.toHaveProperty('touchesA');
  });

  it('sans zone saisie : pas de champ touches', () => {
    expect(trainingZones(undefined)).toEqual({});
    expect(trainingZones({ touchesA: [], touchesB: [], corpsA: ['x'] })).toEqual({});
  });

  it('enregistrement réel → combat du club : zones du corps et zones Sabre Laser transmises', () => {
    const bouts: Record<string, { id: string; status: string; weapon: string }> = {
      laser: { id: 'laser', status: 'in_progress', weapon: 'L' },
      epee: { id: 'epee', status: 'in_progress', weapon: 'E' },
    };
    const club = { getBout: vi.fn((id: string) => bouts[id] ?? null), finishBout: vi.fn() };
    const db = { club } as unknown as DatabaseManager;
    const base = { arenaId: 'a1', arenaNumber: 1, weapon: '', finishedAt: '', durationSec: 10 };
    onClubRemoteFinish(db, {
      ...base,
      id: 'club:laser',
      scoreA: 6,
      scoreB: 1,
      ...trainingZones({ touchesA: ['A', 'C'], touchesB: ['B'], corpsA: ['M'], corpsB: [] }),
    });
    onClubRemoteFinish(db, {
      ...base,
      id: 'club:epee',
      scoreA: 2,
      scoreB: 1,
      ...trainingZones({ touchesA: [], touchesB: [], corpsA: ['B', 'J'], corpsB: ['T'] }),
    });
    expect(club.finishBout.mock.calls[0][1]).toMatchObject({
      zonesA: ['A', 'C'],
      zonesB: ['B'],
      corpsA: ['M'],
      corpsB: [],
    });
    expect(club.finishBout.mock.calls[1][1]).toMatchObject({ corpsA: ['B', 'J'], corpsB: ['T'] });
    expect(club.finishBout.mock.calls[1][1]).not.toHaveProperty('zonesA');
  });
});
