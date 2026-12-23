/**
 * Plafonds du bundle de l'application web (#2578, ADR-0060 lot 5) : mesure et dépassements
 * (scripts/lib/bundleWeb.js, utilisé par scripts/check-bundle-size.js).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { measureWeb, overBudget, WEB_BUDGETS } from '../../../scripts/lib/bundleWeb.js';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-web-budget-'));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('plafonds du bundle web (ADR-0060 lot 5)', () => {
  it('dossier sans web.js : absence signalée (échec du contrôle)', () => {
    const m = measureWeb(dir);
    expect(m.missing).toBe(path.join(dir, 'web.js'));
    expect(overBudget(m)).toEqual([]);
  });

  it('mesure : entrée et total JS (cartes .map exclues)', () => {
    fs.writeFileSync(path.join(dir, 'web.js'), 'x'.repeat(100));
    fs.writeFileSync(path.join(dir, 'login.js'), 'y'.repeat(50));
    fs.writeFileSync(path.join(dir, 'web.js.map'), 'z'.repeat(1000));
    const m = measureWeb(dir);
    expect(m).toEqual({ missing: null, entry: 100, total: 150 });
    expect(overBudget(m)).toEqual([]);
  });

  it('entrée ou total au-dessus du plafond : dépassement nommé', () => {
    fs.writeFileSync(path.join(dir, 'web.js'), 'x'.repeat(100));
    fs.writeFileSync(path.join(dir, 'chunk.js'), 'y'.repeat(100));
    const m = measureWeb(dir);
    expect(overBudget(m, { webEntry: 50, webTotal: 150 })).toEqual(['webEntry', 'webTotal']);
    expect(overBudget(m, { webEntry: 100, webTotal: 200 })).toEqual([]);
  });

  it('plafonds connus : entrée 2.6 MiB, total 12.7 MiB', () => {
    expect(WEB_BUDGETS.webEntry).toBe(2.6 * 1024 * 1024);
    expect(WEB_BUDGETS.webTotal).toBe(12.7 * 1024 * 1024);
  });
});
