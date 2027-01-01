/**
 * Correspondance avec les anciens droits (docs/adr/0054 § 1) : chaque opération du contrat a
 * son ancien droit, et aucune entrée ne reste orpheline.
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';
import { artisticOperations } from './contractArtistic';
import { LEGACY_RIGHTS } from './contractLegacy';

describe('correspondance des anciens droits (ADR-0054 § 1)', () => {
  it('chaque opération du contrat a son ancien droit, et seulement celles-là', () => {
    expect(Object.keys(LEGACY_RIGHTS).sort()).toEqual(Object.keys(contract).sort());
  });

  it('escrime artistique (ADR-0088) : bulletin relu en lecture, saisie et clôture en saisie', () => {
    expect(LEGACY_RIGHTS.getArtisticBallot).toBe('competition:read');
    expect(LEGACY_RIGHTS.submitArtisticBallot).toBe('score:write');
    expect(LEGACY_RIGHTS.closeArtisticBallot).toBe('score:write');
    expect(LEGACY_RIGHTS.importArtisticChoreography).toBe('competition:write');
    expect(LEGACY_RIGHTS.markArtisticTime).toBe('score:write');
    expect(LEGACY_RIGHTS.getArtisticTiming).toBe('competition:read');
    expect(LEGACY_RIGHTS.getArtisticDeliberation).toBe('competition:read');
    expect(LEGACY_RIGHTS.getArtisticResultsFile).toBe('competition:read');
    expect(LEGACY_RIGHTS.getArtisticReport).toBe('competition:read');
    expect(LEGACY_RIGHTS.reportArtisticPenalty).toBe('score:write');
    expect(LEGACY_RIGHTS.correctArtisticPenaltyReport).toBe('score:write');
    expect(LEGACY_RIGHTS.decideArtisticIncident).toBe('competition:write');
    expect(LEGACY_RIGHTS.reopenArtisticPerformance).toBe('competition:write');
    expect(LEGACY_RIGHTS.listArtisticJudgeAccounts).toBe('competition:write');
    expect(LEGACY_RIGHTS.getArtisticSeat).toBe('competition:read');
    // ADR-0088 : 20 opérations (9 commandes de base + clôture + chronométrage + 2 signalements + 5 requêtes)
    // + ADR-0097 § 5 : liste des comptes à lier aux juges ; § 7 : place dans le jury
    // + ADR-0098 : accès des juges par code (commande et requête de statut)
    // + ADR-0124 : déclaration des éléments annoncés
    // + correction des temps (ADR-0088, amendée le 2026-12-30) : annulation et saisie à la main
    expect(LEGACY_RIGHTS.voidArtisticTimeMarks).toBe('score:write');
    expect(LEGACY_RIGHTS.setArtisticTime).toBe('score:write');
    expect(Object.keys(artisticOperations)).toHaveLength(34);
    expect(LEGACY_RIGHTS.changeArtisticPassageStatus).toBe('competition:write');
    expect(LEGACY_RIGHTS.openArtisticVote).toBe('competition:write');
    expect(LEGACY_RIGHTS.castArtisticVote).toBe('score:write');
    expect(LEGACY_RIGHTS.decideArtisticTie).toBe('competition:write');
    expect(LEGACY_RIGHTS.setArtisticRunningOrder).toBe('competition:write');
    expect(LEGACY_RIGHTS.drawArtisticRunningOrder).toBe('competition:write');
    expect(LEGACY_RIGHTS.declareArtisticChoreography).toBe('competition:write');
    expect(LEGACY_RIGHTS.configureArtisticJuryAccess).toBe('competition:write');
    expect(LEGACY_RIGHTS.getArtisticJuryAccessStatus).toBe('competition:read');
  });
});
