/**
 * Liste autorisée des canaux IPC du poste (#2432, docs/adr/0030 « Aucun nouveau canal ipcMain
 * hors dialog:pickDirectory »). Le cliquet scripts/check-quality-ratchet.js refuse tout canal
 * absent de `ipcChannelAllowlist`, même quand le nombre de canaux ne monte pas.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';

interface Registration {
  name: string;
  file: string;
  line: number;
}
/* eslint-disable @typescript-eslint/no-require-imports */
const { ipcAllowlistFindings, collect, BASELINE } =
  require('../../../scripts/check-quality-ratchet.js') as {
    ipcAllowlistFindings: (
      registrations: Registration[],
      allowed: string[]
    ) => { unknown: Registration[]; removed: string[] };
    collect: () => { ipcRegistrations: Registration[] };
    BASELINE: string;
  };
/* eslint-enable @typescript-eslint/no-require-imports */

const reg = (name: string): Registration => ({ name, file: 'src/main/x.ts', line: 1 });

describe('liste autorisée des canaux IPC (#2432, ADR-0030)', () => {
  it('refuse un canal inconnu même si un autre disparaît (nombre inchangé)', () => {
    const r = ipcAllowlistFindings(
      [reg('dialog:saveFile'), reg('db:saveFencer')],
      ['dialog:saveFile', 'file:export']
    );
    expect(r.unknown.map(u => u.name)).toEqual(['db:saveFencer']);
    expect(r.removed).toEqual(['file:export']);
  });

  it('accepte les canaux de la liste, enregistrés plusieurs fois ou non', () => {
    const r = ipcAllowlistFindings([reg('a:b'), reg('a:b')], ['a:b']);
    expect(r).toEqual({ unknown: [], removed: [] });
  });

  it('src/main : chaque canal est dans la liste, et la liste ne garde aucun canal retiré', () => {
    const allowed = (JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as Record<string, unknown>)
      .ipcChannelAllowlist as string[];
    const r = ipcAllowlistFindings(collect().ipcRegistrations, allowed);
    expect(r.unknown).toEqual([]);
    expect(r.removed).toEqual([]);
    // Fonctions du poste seulement : plus d'export ni de remplacement de la base par chemin
    expect(allowed).not.toContain('file:export');
    expect(allowed).not.toContain('file:import');
    expect(allowed.some(n => n.startsWith('db:'))).toBe(false);
    // Analyse TypeScript de tout src/ : lente à froid
  }, 60_000);
});
