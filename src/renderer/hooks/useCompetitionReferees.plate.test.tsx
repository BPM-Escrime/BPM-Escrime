// @vitest-environment jsdom
/**
 * Arbitres : les matchs de la consolante sont proposés à l'assignation, comme ceux du tableau
 * (docs/adr/0078, « Arbitres, pistes, tablettes … comptent les matchs de la consolante comme
 * ceux du tableau »).
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Fencer, Referee } from '../../shared/types';
import type { TableauMatch } from '../../shared/domain/tableau/tableauTypes';
import type { PlateTableau } from '../../shared/domain/tableau/plate';
import { useCompetitionReferees } from './useCompetitionReferees';

const f = (id: string) => ({ id, lastName: id, firstName: '' }) as unknown as Fencer;
const match = (id: string, round: number, position: number, over: Partial<TableauMatch> = {}) =>
  ({
    id,
    round,
    position,
    fencerA: f(`${id}a`),
    fencerB: f(`${id}b`),
    scoreA: null,
    scoreB: null,
    winner: null,
    isBye: false,
    ...over,
  }) as TableauMatch;

const plate: PlateTableau = {
  id: 'plate',
  size: 4,
  isComplete: false,
  entrants: [],
  matches: [
    match('plate-2-0', 2, 0, { referee: { id: 'r1' } as Referee }),
    match('plate-2-1', 2, 1, { winner: f('plate-2-1a') }),
  ],
};

const setup = (withPlate: boolean) =>
  renderHook(() =>
    useCompetitionReferees({
      competitionId: 'c1',
      pools: [],
      setPools: vi.fn(),
      referees: [{ id: 'r1', lastName: 'Arbitre' } as Referee],
      setReferees: vi.fn(),
      tableauMatches: [match('t-4-0', 4, 0)],
      setTableauMatches: vi.fn(),
      consolationBrackets: [],
      setConsolationBrackets: vi.fn(),
      tableMaxScore: 15,
      plate: withPlate ? plate : null,
    })
  );

describe('useCompetitionReferees : consolante (ADR-0078)', () => {
  it('propose les matchs de la consolante, tableId = identifiant de la consolante', () => {
    const { result } = setup(true);
    const ids = result.current.refereeAssignableMatches.map(m => m.id);
    expect(ids).toEqual(['t-4-0', 'plate-2-0', 'plate-2-1']);
    const plateMatches = result.current.refereeAssignableMatches.filter(m => m.tableId === 'plate');
    expect(plateMatches).toHaveLength(2);
    expect(plateMatches[0].referee?.id).toBe('r1');
    expect(plateMatches[0].maxScore).toBe(15);
  });

  it('sans consolante : seulement le tableau', () => {
    const { result } = setup(false);
    expect(result.current.refereeAssignableMatches.map(m => m.id)).toEqual(['t-4-0']);
  });
});
