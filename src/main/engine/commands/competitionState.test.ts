/**
 * Phase relue d'une formule qui s'arrête aux poules (docs/adr/0073) : déduite par
 * competitionState, épreuves individuelles seulement, jamais sans les réglages de l'épreuve.
 */
import { describe, expect, it } from 'vitest';
import type { Competition } from '../../../shared/types';
import type { TeamsStateDTO } from '../../../shared/api/contractTeams';
import { competitionState } from './competitionState';

const settled = { status: 'finished', fencerA: { status: null }, fencerB: { status: null } };
const open = { status: 'not_started', fencerA: { status: null }, fencerB: { status: null } };
const session = (...matches: object[]) => ({
  currentPhase: 2,
  currentPoolRound: 1,
  pools: [{ id: 'p1', matches }],
});
const poolsOnly = {
  weapon: 'E',
  settings: { poolRounds: 1, hasDirectElimination: false },
} as unknown as Competition;
const withTableau = {
  weapon: 'E',
  settings: { poolRounds: 1, hasDirectElimination: true },
} as unknown as Competition;
// Aucune équipe inscrite : teamPhase vaut 0, sous la phase « résultats » (6)
const teams = {
  teams: [],
  poolMatches: [],
  tableauMatches: [],
} as unknown as TeamsStateDTO;

describe('competitionState : phase relue (docs/adr/0073)', () => {
  it('formule sans suite, dernier tour réglé : résultats ; un match ouvert : poules', () => {
    expect(competitionState(session(settled, settled), poolsOnly)!.currentPhase).toBe(6);
    expect(competitionState(session(settled, open), poolsOnly)!.currentPhase).toBe(2);
  });

  it('poules retirées : plus de déduction', () => {
    expect(competitionState({ currentPhase: 2, pools: [] }, poolsOnly)!.currentPhase).toBe(2);
  });

  it('formule avec tableau : jamais déduite', () => {
    expect(competitionState(session(settled, settled), withTableau)!.currentPhase).toBe(2);
  });

  it('sans les réglages de l’épreuve : pas de déduction', () => {
    expect(competitionState(session(settled, settled))!.currentPhase).toBe(2);
  });

  it('épreuve par équipes : teamPhase seule', () => {
    expect(competitionState(session(settled, settled), poolsOnly, teams)!.currentPhase).toBe(2);
  });
});
