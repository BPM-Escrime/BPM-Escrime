/**
 * Contrat listCompetitionProgress (docs/adr/0062, #2533) : lecture avec la permission
 * competition:read, exposée en outil MCP en lecture.
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';

describe('listCompetitionProgress', () => {
  it('requête avec la permission competition:read et un outil MCP', () => {
    const op = contract.listCompetitionProgress;
    expect(op.kind).toBe('query');
    expect(op.permission).toBe('competition:read');
    expect(op.mcp).toEqual({ name: 'list_competition_progress', title: 'Avancement des épreuves' });
  });
});
