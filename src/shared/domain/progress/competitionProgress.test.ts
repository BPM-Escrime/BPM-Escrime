import { describe, expect, it } from 'vitest';
import { FencerStatus } from '../../types';
import { competitionProgressOf, type ProgressInput } from './competitionProgress';

const settled = { status: 'finished', fencerA: { status: null }, fencerB: { status: null } };
const open = { status: 'not_started', fencerA: { status: null }, fencerB: { status: null } };
const pool = (...matches: object[]) => ({ matches }) as ProgressInput['pools'][number];

const base = (over: Partial<ProgressInput> = {}): ProgressInput => ({
  currentPhase: 2,
  currentPoolRound: 1,
  pools: [],
  barrages: [],
  tableaux: [],
  consolations: [],
  ...over,
});

// Tableau de 8 : premier tour 8, un match par tour gagné pour `done`
const bout = (round: number, winner: unknown, extra: object = {}) => ({
  round,
  fencerA: { id: 'a' },
  fencerB: { id: 'b' },
  winner,
  ...extra,
});

describe('competitionProgressOf — épreuve jamais ouverte', () => {
  it('sans état : non commencée, pas de compte', () => {
    expect(competitionProgressOf(null)).toEqual({
      phase: { kind: 'not_started' },
      matchesEntered: null,
      matchesTotal: null,
    });
  });
});

describe('competitionProgressOf — poules', () => {
  it('compte les matchs réglés sur le tour courant', () => {
    const r = competitionProgressOf(
      base({ pools: [pool(settled, open), pool(settled, settled)], currentPoolRound: 2 })
    );
    expect(r.phase).toEqual({ kind: 'pools', round: 2 });
    expect(r.matchesEntered).toBe(3);
    expect(r.matchesTotal).toBe(4);
  });

  it('poule sans matchs (état incomplet) : rien à décompter, pas d’erreur', () => {
    const r = competitionProgressOf(base({ pools: [{} as ProgressInput['pools'][number]] }));
    expect(r.phase).toEqual({ kind: 'pools', round: 1 });
    expect(r.matchesTotal).toBeNull();
  });

  it('un match avec un tireur retiré est réglé (poule terminée, ADR poolCompletion)', () => {
    const withdrawn = {
      status: 'not_started',
      fencerA: { status: FencerStatus.ABANDONED },
      fencerB: {},
    };
    const r = competitionProgressOf(base({ pools: [pool(withdrawn)] }));
    expect(r.matchesEntered).toBe(1);
  });

  it('tableau préparé mais poules non closes : la phase reste les poules (question 1)', () => {
    const r = competitionProgressOf(
      base({
        currentPhase: 5,
        pools: [pool(settled, open)],
        tableaux: [[bout(8, null), bout(4, null)]],
      })
    );
    expect(r.phase.kind).toBe('pools');
  });
});

describe('competitionProgressOf — barrages et placement', () => {
  it('barrages ouverts : phase placement, compte des matchs de barrage (question 2)', () => {
    const r = competitionProgressOf(
      base({
        currentPhase: 3,
        pools: [pool(settled)],
        barrages: [{ pool: pool(settled, open) }],
      })
    );
    expect(r.phase.kind).toBe('placement');
    expect(r.matchesEntered).toBe(1);
    expect(r.matchesTotal).toBe(2);
  });

  it('classement sans barrage : pas de compte', () => {
    const r = competitionProgressOf(base({ currentPhase: 3, pools: [pool(settled)] }));
    expect(r).toEqual({ phase: { kind: 'placement' }, matchesEntered: null, matchesTotal: null });
  });
});

describe('competitionProgressOf — tableau', () => {
  it('taille du tableau (T8) et compte des matchs à disputer, exempts exclus', () => {
    const r = competitionProgressOf(
      base({
        currentPhase: 5,
        tableaux: [[bout(8, 'w'), bout(8, null), bout(4, null), bout(2, null)]],
      })
    );
    expect(r.phase).toEqual({ kind: 'tableau', tableauSize: 8 });
    expect(r.matchesEntered).toBe(1);
    expect(r.matchesTotal).toBe(4);
  });

  it('consolante décomptée avec la phase tableau', () => {
    const r = competitionProgressOf(
      base({
        currentPhase: 5,
        tableaux: [[bout(4, 'w')]],
        consolations: [[bout(2, null)]],
      })
    );
    expect(r.matchesEntered).toBe(1);
    expect(r.matchesTotal).toBe(2);
  });

  it('tableau par groupes : tous les tableaux comptés', () => {
    const r = competitionProgressOf(
      base({
        currentPhase: 5,
        tableaux: [[bout(4, 'w'), bout(2, null)], [bout(4, null)]],
      })
    );
    expect(r.matchesEntered).toBe(1);
    expect(r.matchesTotal).toBe(3);
  });

  it('exempt du premier tour exclu du décompte', () => {
    const r = competitionProgressOf(
      base({
        currentPhase: 5,
        tableaux: [
          [bout(4, null), { round: 4, fencerA: { id: 'x' }, fencerB: null, winner: null }],
        ],
      })
    );
    expect(r.matchesTotal).toBe(1);
  });
});

describe('competitionProgressOf — phases fixes', () => {
  it('pointage et préparation des poules : check_in, sans compte', () => {
    expect(competitionProgressOf(base({ currentPhase: 0 })).phase).toEqual({ kind: 'check_in' });
    expect(competitionProgressOf(base({ currentPhase: 1 })).phase).toEqual({ kind: 'check_in' });
  });

  it('appel d’un tour suivant : numéro du tour (amendement du 2026-12-13)', () => {
    const round2 = { currentPoolRound: 2 };
    expect(competitionProgressOf(base({ currentPhase: 0, ...round2 })).phase).toEqual({
      kind: 'check_in',
      round: 2,
    });
    expect(competitionProgressOf(base({ currentPhase: 1, ...round2 })).phase).toEqual({
      kind: 'check_in',
      round: 2,
    });
    // Équipes : pas de tours de poules individuels
    expect(competitionProgressOf(base({ currentPhase: 10, ...round2 })).phase).toEqual({
      kind: 'check_in',
    });
  });

  it('terminée une fois le classement final édité (phase 6)', () => {
    expect(competitionProgressOf(base({ currentPhase: 6 }))).toEqual({
      phase: { kind: 'finished' },
      matchesEntered: null,
      matchesTotal: null,
    });
  });
});

describe('competitionProgressOf — cas complémentaires (ADR-0062)', () => {
  it('phase tableau sans tableau tiré : pas de taille, pas de compte', () => {
    const r = competitionProgressOf(base({ currentPhase: 5 }));
    expect(r).toEqual({ phase: { kind: 'tableau' }, matchesEntered: null, matchesTotal: null });
  });

  it('épreuve par équipes : phase déduite de currentPhase (comptes : voir plus bas)', () => {
    expect(competitionProgressOf(base({ currentPhase: 10 })).phase).toEqual({ kind: 'check_in' });
    expect(competitionProgressOf(base({ currentPhase: 11 })).phase.kind).toBe('pools');
    expect(competitionProgressOf(base({ currentPhase: 12 })).phase.kind).toBe('tableau');
  });

  it('écran annexe (phase 7) : phase déduite des tables', () => {
    expect(competitionProgressOf(base({ currentPhase: 7, pools: [pool(open)] })).phase).toEqual({
      kind: 'pools',
      round: 1,
    });
  });
});

describe('competitionProgressOf — épreuve par équipes (compte des rencontres)', () => {
  const team = (status: string) => ({ status });

  it('poule d’équipes : rencontres réglées (finished) sur le total', () => {
    const r = competitionProgressOf({
      ...base({ currentPhase: 11 }),
      teams: { pool: [team('finished'), team('in_progress'), team('not_started')], tableau: [] },
    });
    expect(r.phase.kind).toBe('pools');
    expect(r.matchesEntered).toBe(1);
    expect(r.matchesTotal).toBe(3);
  });

  it('tableau d’équipes : rencontres comptées avec la phase tableau', () => {
    const r = competitionProgressOf({
      ...base({ currentPhase: 12 }),
      teams: { pool: [team('finished')], tableau: [team('finished'), team('not_started')] },
    });
    expect(r.phase.kind).toBe('tableau');
    expect(r.matchesEntered).toBe(1);
    expect(r.matchesTotal).toBe(2);
  });
});

describe('competitionProgressOf — ordre poules, barrages, tableau (réponse 1)', () => {
  it('barrages ouverts avec un tableau non terminé : la phase reste le classement', () => {
    const r = competitionProgressOf(
      base({
        currentPhase: 5,
        pools: [pool(settled)],
        barrages: [{ pool: pool(open) }],
        tableaux: [[bout(4, null), bout(2, null)]],
      })
    );
    expect(r.phase.kind).toBe('placement');
  });
});
