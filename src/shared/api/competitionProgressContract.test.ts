import { operationPermissions } from './contractDef';
/**
 * Contrat listCompetitionProgress (docs/adr/0062, #2533) : lecture avec la permission
 * competition:read, exposée en outil MCP en lecture.
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';
import { CompetitionSchema } from './competitionSchema';

describe('listCompetitionProgress', () => {
  it('requête avec la permission competition:read et un outil MCP', () => {
    const op = contract.listCompetitionProgress;
    expect(op.kind).toBe('query');
    expect(operationPermissions(op)).toEqual(['competition:read']);
    expect(op.mcp).toEqual({ name: 'list_competition_progress', title: 'Avancement des épreuves' });
  });

  it('listCompetitions et CompetitionSchema ne changent pas : aucun champ d’avancement (ADR-0062 §1)', () => {
    expect(contract.listCompetitions.output.element).toBe(CompetitionSchema);
    expect(Object.keys(CompetitionSchema.shape).sort()).toEqual(
      [
        'id',
        'title',
        'shortTitle',
        'date',
        'location',
        'organizer',
        'weapon',
        'gender',
        'category',
        'championship',
        'color',
        'isTeamEvent',
        'status',
        'fencerCount',
        'settings',
        'createdAt',
        'updatedAt',
      ].sort()
    );
  });
});
