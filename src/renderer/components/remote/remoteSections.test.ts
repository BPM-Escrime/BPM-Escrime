// @vitest-environment jsdom
/**
 * Volets de la saisie distante : les comptes des postes clients sont dans Paramètres → Mode
 * Client-Serveur (docs/adr/0029), plus dans la saisie distante, même en mode expert.
 */
import { describe, it, expect } from 'vitest';
import { visibleSections } from '../RemoteScoreManager';

describe('volets de la saisie distante (docs/adr/0029)', () => {
  it('pas de volet « Postes clients », en mode simple comme en expert', () => {
    for (const expert of [false, true]) {
      const ids: string[] = visibleSections(expert, true);
      expect(ids).not.toContain('stationAccounts');
    }
    expect(visibleSections(true, false)).toContain('dtView');
  });
});
