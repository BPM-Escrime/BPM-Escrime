import { describe, it, expect } from 'vitest';
import { dailyBackupName, planDailyBackups } from './dailyBackups';

const day = (d: string): Date => new Date(`${d}T12:00:00`);

describe('planDailyBackups', () => {
  it('crée la sauvegarde du jour si absente', () => {
    expect(planDailyBackups([], day('2026-12-18'), 7)).toEqual({
      create: 'BPM-Escrime-2026-12-18.bpm',
      remove: [],
    });
  });
  it('ne recrée pas celle du jour', () => {
    const p = planDailyBackups([dailyBackupName(day('2026-12-18'))], day('2026-12-18'), 7);
    expect(p.create).toBeNull();
  });
  it('garde les 7 plus récentes et supprime les plus anciennes', () => {
    const ex = Array.from({ length: 8 }, (_, i) => dailyBackupName(day(`2026-12-0${i + 1}`)));
    const p = planDailyBackups(ex, day('2026-12-09'), 7);
    expect(p.create).toBe('BPM-Escrime-2026-12-09.bpm');
    expect(p.remove).toEqual(['BPM-Escrime-2026-12-02.bpm', 'BPM-Escrime-2026-12-01.bpm']);
  });
  it('ne touche jamais un fichier étranger', () => {
    const p = planDailyBackups(['notes.txt', 'BPM-Escrime-autosave.bpm'], day('2026-12-18'), 1);
    expect(p.remove).toEqual([]);
  });
  it('garde toujours celle du jour même avec keep=0', () => {
    const p = planDailyBackups([], day('2026-12-18'), 0);
    expect(p.remove).toEqual([]);
  });
});
