import { describe, it, expect } from 'vitest';
import os from 'os';
import path from 'path';
import { measureDisk } from './diskMeasure';

describe('measureDisk (ADR-0095 § 10)', () => {
  it('dossier existant : volume mesuré, pourcentage cohérent', () => {
    const usage = measureDisk(os.tmpdir());
    expect(usage).not.toBeNull();
    expect(usage!.totalBytes).toBeGreaterThan(0);
    expect(usage!.usedBytes + usage!.freeBytes).toBe(usage!.totalBytes);
    expect(usage!.usedPercent).toBeGreaterThanOrEqual(0);
    expect(usage!.usedPercent).toBeLessThanOrEqual(100);
    expect(usage!.warning).toBe(usage!.usedBytes / usage!.totalBytes >= 0.8);
  });

  it('dossier introuvable : null, pas d’exception', () => {
    expect(measureDisk(path.join(os.tmpdir(), 'bpm-absent-xyz', 'nulle-part'))).toBeNull();
  });
});
