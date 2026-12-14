// @vitest-environment jsdom
/**
 * État d'interface du poste (docs/adr/0017) : stockage tolérant, onglet borné par la phase.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  readPoolDraft,
  readPosteUiState,
  tabToRestore,
  writePoolDraft,
  writePosteUiState,
} from './posteUiState';
import type { Phase } from './useCompetitionSession';

const ORDER: Record<string, number> = {
  checkin: 0,
  poolprep: 1,
  pools: 2,
  ranking: 3,
  tableau: 5,
  results: 6,
  remote: 7,
};
const order = (p: Phase) => ORDER[p];

beforeEach(() => localStorage.clear());

describe('posteUiState', () => {
  it('écrit et relit par épreuve, fusionne les champs', () => {
    writePosteUiState('c1', { tab: 'pools' });
    writePosteUiState('c1', { remoteArenaCount: 3 });
    expect(readPosteUiState('c1')).toEqual({ tab: 'pools', remoteArenaCount: 3 });
    expect(readPosteUiState('c2')).toEqual({});
  });

  it('stockage illisible : rien', () => {
    localStorage.setItem('bellepoule-ui-c1', '{oops');
    expect(readPosteUiState('c1')).toEqual({});
  });

  it('onglet du poste borné par la phase de l’épreuve ; onglets latéraux libres', () => {
    expect(tabToRestore('pools', 'tableau', order)).toBe('pools');
    expect(tabToRestore('tableau', 'pools', order)).toBe('pools');
    expect(tabToRestore('remote', 'checkin', order)).toBe('remote');
    expect(tabToRestore(undefined, 'ranking', order)).toBe('ranking');
  });

  it('épreuve terminée : un onglet antérieur au classement cède la place au classement (ADR-0073)', () => {
    expect(tabToRestore('pools', 'results', order)).toBe('ranking');
    expect(tabToRestore('checkin', 'results', order)).toBe('ranking');
    expect(tabToRestore('poolprep', 'results', order)).toBe('ranking');
    // Classement ou onglet postérieur, onglet annexe : gardés
    expect(tabToRestore('ranking', 'results', order)).toBe('ranking');
    expect(tabToRestore('tableau', 'results', order)).toBe('tableau');
    expect(tabToRestore('results', 'results', order)).toBe('results');
    expect(tabToRestore('referees', 'results', order)).toBe('referees');
    // Épreuve en poules : onglet des poules gardé
    expect(tabToRestore('pools', 'pools', order)).toBe('pools');
  });

  it('épreuve par équipes : onglets jamais verrouillés, rouverts tels quels (lot N)', () => {
    expect(tabToRestore('teams', 'checkin', order)).toBe('teams');
    expect(tabToRestore('teamranking', 'checkin', order)).toBe('teamranking');
  });

  it('tirage non lancé gardé par le poste, effacé au lancement ; stockage illisible : rien', () => {
    expect(readPoolDraft('c1')).toBeNull();
    writePoolDraft('c1', 1, { pools: [{ id: 'p1' }] });
    expect(readPoolDraft('c1')).toEqual({ pools: [{ id: 'p1' }] });
    expect(readPoolDraft('c2')).toBeNull();
    writePoolDraft('c1', 1, null);
    expect(readPoolDraft('c1')).toBeNull();
    localStorage.setItem('bellepoule-pooldraft-c1-r1', '{oops');
    expect(readPoolDraft('c1')).toBeNull();
  });

  it('préparation complète par tour : nombre et critères restaurés (docs/adr/0066)', () => {
    const criteria = [
      { key: 'byRanking' as const, enabled: true },
      { key: 'byNation' as const, enabled: true },
      { key: 'byClub' as const, enabled: false },
    ];
    writePoolDraft('c3', 2, { pools: [{ id: 'p1' }], poolCount: 3, criteria });
    expect(readPoolDraft('c3', 2)).toEqual({ pools: [{ id: 'p1' }], poolCount: 3, criteria });
    expect(readPoolDraft('c3', 1)).toBeNull();
    // Critère inconnu : critères ignorés, poules gardées
    localStorage.setItem(
      'bellepoule-pooldraft-c3-r1',
      JSON.stringify({ pools: [{ id: 'p2' }], criteria: [{ key: 'byAge', enabled: true }] })
    );
    expect(readPoolDraft('c3', 1)).toEqual({ pools: [{ id: 'p2' }] });
  });

  it('arbitres prévus gardés avec les poules du brouillon (ADR-0053 amendée, ADR-0066)', () => {
    const pools = [{ id: 'p1', referees: [{ id: 'r1' }, { id: 'r2' }] }];
    writePoolDraft('c5', 1, { pools, poolCount: 1, criteria: [] });
    expect(readPoolDraft<(typeof pools)[number]>('c5', 1)?.pools[0].referees).toEqual([
      { id: 'r1' },
      { id: 'r2' },
    ]);
  });

  it('ancien brouillon (poules seules, clé de l’épreuve) relu, puis remplacé', () => {
    localStorage.setItem('bellepoule-pooldraft-c4', JSON.stringify([{ id: 'old' }]));
    expect(readPoolDraft('c4', 1)).toEqual({ pools: [{ id: 'old' }] });
    writePoolDraft('c4', 1, null);
    expect(readPoolDraft('c4', 1)).toBeNull();
  });
});
