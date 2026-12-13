/**
 * Poules en base d'une version précédente : tour 1 seulement (SM11 de la journée CD44 n°2 : tour 2
 * non tiré après la clôture du tour 1, les poules en base sont celles du tour 1).
 */
import { describe, expect, it } from 'vitest';
import { preparedPoolsApply } from './preparedPools';

describe('preparedPoolsApply', () => {
  it('sans état, ou tour 1 sans historique : oui', () => {
    expect(preparedPoolsApply(null)).toBe(true);
    expect(preparedPoolsApply(undefined)).toBe(true);
    expect(preparedPoolsApply({ currentPoolRound: 1, poolHistory: [] })).toBe(true);
  });

  it('SM11 : tour 2 non tiré, tour 1 clos → non', () => {
    expect(preparedPoolsApply({ currentPoolRound: 2, poolHistory: [[{ id: 'p1' }]] })).toBe(false);
  });

  it('historique sans tour suivant (état incohérent) : non', () => {
    expect(preparedPoolsApply({ currentPoolRound: 1, poolHistory: [[]] })).toBe(false);
  });
});
