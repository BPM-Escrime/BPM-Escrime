/**
 * Tests : origine du classement final tirée de la formule (#2740)
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import type { FormulaPhaseV2, FormulaV2, PoolRoundPhase, TableauPhase } from '../formula/formulaV2';
import { poolRankingOrigin, rankingOrigin } from './rankingOrigin';

const pool = (over: Partial<PoolRoundPhase> = {}): PoolRoundPhase =>
  ({
    kind: 'pool',
    id: `pool-${Math.random()}`,
    sizeMin: 5,
    sizeMax: 7,
    maxScore: 5,
    timerSeconds: 180,
    qualification: { mode: 'percentage', percentage: 80 },
    seeding: 'previous_round',
    boutOrder: 'fie',
    ...over,
  }) as PoolRoundPhase;
const tableau = (over: Partial<TableauPhase> = {}): TableauPhase => ({
  kind: 'tableau',
  id: `tableau-${Math.random()}`,
  maxScore: 15,
  timerSeconds: 540,
  thirdPlace: false,
  allPlaces: false,
  ...over,
});
const formula = (...phases: FormulaPhaseV2[]): FormulaV2 => ({ version: 2, phases, general: {} });
const origin = (f: FormulaV2 | undefined, isLaserSabre = false, hasExcluded = false) =>
  rankingOrigin({ formula: f, isLaserSabre, hasExcluded });
const standard = { criteria: 'standard' } as const;

describe('rankingOrigin', () => {
  it('sans formule : aucune ligne', () => {
    expect(origin(undefined)).toEqual([]);
  });

  it('un tour puis un tableau sans match pour la 3e place : 3es ex aequo, éliminés en poules', () => {
    expect(origin(formula(pool(), tableau()))).toEqual([
      { kind: 'tableau', third: 'tied' },
      { kind: 'tableau_ties' },
      { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: false, ...standard },
    ]);
  });

  it('match pour la 3e place ; toutes les places, bornées ou non', () => {
    expect(origin(formula(pool(), tableau({ thirdPlace: true })))[0]).toEqual({
      kind: 'tableau',
      third: 'match',
    });
    expect(origin(formula(pool(), tableau({ allPlaces: true, placesUpTo: 16 })))[0]).toEqual({
      kind: 'tableau',
      third: 'all_places',
      placesUpTo: 16,
    });
    // Toutes les places l'emportent sur le match pour la 3e place
    expect(origin(formula(pool(), tableau({ allPlaces: true, thirdPlace: true })))[0]).toEqual({
      kind: 'tableau',
      third: 'all_places',
    });
  });

  it('deux tours, le second cumulé (#2735) : éliminés du tour 2 sur le cumul, puis du tour 1', () => {
    const lines = origin(formula(pool(), pool({ ranking: 'cumulative' }), tableau()));
    expect(lines.slice(2)).toEqual([
      { kind: 'pools', round: 2, rounds: 2, cumulative: true, places: false, ...standard },
      { kind: 'pools', round: 1, rounds: 2, cumulative: false, places: false, ...standard },
    ]);
  });

  it('deux tours, second tour seul (défaut) : pas de cumul', () => {
    const lines = origin(formula(pool(), pool(), tableau()));
    expect(lines[2]).toMatchObject({ round: 2, cumulative: false });
  });

  it('un tour qui qualifie tout le monde n’élimine personne : pas de ligne', () => {
    const lines = origin(formula(pool({ qualification: { mode: 'all' } }), pool(), tableau()));
    expect(lines.filter(l => l.kind === 'pools')).toEqual([
      { kind: 'pools', round: 2, rounds: 2, cumulative: false, places: false, ...standard },
    ]);
  });

  it('sans tableau : le dernier tour donne les places, même s’il qualifie tout le monde', () => {
    expect(
      origin(formula(pool(), pool({ ranking: 'cumulative', qualification: { mode: 'all' } })))
    ).toEqual([
      { kind: 'pools', round: 2, rounds: 2, cumulative: true, places: true, ...standard },
      { kind: 'pools', round: 1, rounds: 2, cumulative: false, places: false, ...standard },
    ]);
  });

  it('tableau arrêté suivi d’un tableau (ADR-0048) : tableau final, arrêté, départage une fois', () => {
    expect(origin(formula(pool(), tableau({ stopAt: 16 }), tableau({ thirdPlace: true })))).toEqual(
      [
        { kind: 'tableau', third: 'match' },
        { kind: 'tableau_ties' },
        { kind: 'tableau_stopped', remaining: 16 },
        { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: false, ...standard },
      ]
    );
  });

  it('tableau arrêté suivi d’un tour de poules (ADR-0037) : ordre des phases, du dernier au premier', () => {
    expect(origin(formula(pool(), tableau({ stopAt: 8 }), pool()))).toEqual([
      { kind: 'pools', round: 2, rounds: 2, cumulative: false, places: true, ...standard },
      { kind: 'tableau_stopped', remaining: 8 },
      { kind: 'tableau_ties' },
      { kind: 'pools', round: 1, rounds: 2, cumulative: false, places: false, ...standard },
    ]);
  });

  it('Sabre Laser : critères Quest ; Tour Quest seul : classement du Tour Quest', () => {
    expect(origin(formula(pool(), tableau()), true)[2]).toMatchObject({ criteria: 'quest' });
    const quest = { kind: 'quest', id: 'quest', config: {} } as unknown as FormulaPhaseV2;
    expect(origin(formula(quest, tableau()), true).slice(2)).toEqual([
      { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: false, criteria: 'quest' },
    ]);
  });

  it('scission et exclus : en fin de liste', () => {
    const split = {
      kind: 'split',
      id: 'split',
      criterion: 'manual',
      branches: [{ label: 'A', phases: [tableau()] }],
    } as unknown as FormulaPhaseV2;
    expect(origin(formula(pool(), split), false, true).slice(-2)).toEqual([
      { kind: 'split' },
      { kind: 'excluded' },
    ]);
  });

  it('cumul réglé au premier tour : sans effet (ADR-0036)', () => {
    const lines = origin(formula(pool({ ranking: 'cumulative' }), tableau()));
    expect(lines[2]).toMatchObject({ round: 1, cumulative: false });
  });

  it('scission en compétitions filles (ADR-0039) : l’épreuve d’origine ne décrit pas le tableau des branches', () => {
    const split = {
      kind: 'split',
      id: 'split',
      criterion: 'rank',
      branches: [
        { label: 'A', phases: [tableau({ thirdPlace: true })] },
        { label: 'B', phases: [tableau()] },
      ],
    } as unknown as FormulaPhaseV2;
    expect(origin(formula(pool(), split))).toEqual([
      { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: true, ...standard },
      { kind: 'split' },
    ]);
  });

  it('tableau arrêté puis scission (ADR-0037) : éliminés du tableau, puis des poules', () => {
    const split = {
      kind: 'split',
      id: 'split',
      criterion: 'rank',
      branches: [{ label: 'A', phases: [tableau()] }],
    } as unknown as FormulaPhaseV2;
    expect(origin(formula(pool(), tableau({ stopAt: 8 }), split))).toEqual([
      { kind: 'tableau_stopped', remaining: 8 },
      { kind: 'tableau_ties' },
      { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: false, ...standard },
      { kind: 'split' },
    ]);
  });

  it('compétition couplée (branches restées, ADR-0039) : tableau des branches, chacune classée à part', () => {
    const split = {
      kind: 'split',
      id: 'split',
      criterion: 'gender',
      branches: [
        {
          label: 'Hommes',
          gender: 0,
          stayInCompetition: true,
          phases: [tableau({ thirdPlace: true })],
        },
        {
          label: 'Dames',
          gender: 1,
          stayInCompetition: true,
          phases: [tableau({ thirdPlace: true })],
        },
      ],
    } as unknown as FormulaPhaseV2;
    expect(origin(formula(pool(), split))).toEqual([
      { kind: 'tableau', third: 'match' },
      { kind: 'tableau_ties' },
      { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: false, ...standard },
      { kind: 'split' },
    ]);
  });

  it('répartition du tour suivant par cumul (`seeding`) : classement de clôture du tour seul (ADR-0036)', () => {
    const lines = origin(formula(pool(), pool({ seeding: 'cumulative' }), tableau()));
    expect(lines.filter(l => l.kind === 'pools')).toEqual([
      { kind: 'pools', round: 2, rounds: 2, cumulative: false, places: false, ...standard },
      { kind: 'pools', round: 1, rounds: 2, cumulative: false, places: false, ...standard },
    ]);
  });

  it('cumul avec entrées directes (ADR-0048) : signalé ; sans cumul, rien', () => {
    const entries = [{ from: 'initial', ranks: { from: 1, to: 4 } }];
    const cumul = origin(formula(pool(), pool({ ranking: 'cumulative', entries }), tableau()));
    expect(cumul[2]).toMatchObject({ round: 2, cumulative: true, directEntries: true });
    expect(cumul[3]).not.toHaveProperty('directEntries');
    const seul = origin(formula(pool(), pool({ entries }), tableau()));
    expect(seul[2]).not.toHaveProperty('directEntries');
  });
});

describe('poolRankingOrigin : classement général des poules (#2746)', () => {
  const three = formula(
    pool(),
    pool({ qualification: { mode: 'all' } }),
    pool({ ranking: 'cumulative' }),
    tableau()
  );

  it('sans formule ou sans tour de poules : aucune ligne', () => {
    expect(poolRankingOrigin({ formula: undefined, isLaserSabre: false })).toEqual([]);
    expect(poolRankingOrigin({ formula: formula(tableau()), isLaserSabre: false })).toEqual([]);
  });

  it('un tour : classement des poules, sans tableau ni exclus', () => {
    expect(poolRankingOrigin({ formula: formula(pool(), tableau()), isLaserSabre: false })).toEqual(
      [{ kind: 'pools', round: 1, rounds: 1, cumulative: false, places: true, ...standard }]
    );
  });

  it('défaut : tous les tours ; clôture du dernier (cumul), puis éliminés des tours d’avant', () => {
    // Le tour 2 qualifie tout le monde : pas de ligne
    expect(poolRankingOrigin({ formula: three, isLaserSabre: false })).toEqual([
      { kind: 'pools', round: 3, rounds: 3, cumulative: true, places: true, ...standard },
      { kind: 'pools', round: 1, rounds: 3, cumulative: false, places: false, ...standard },
    ]);
  });

  it('tour courant : limité aux tours joués ; un tour qui qualifie tout le monde donne les places', () => {
    expect(poolRankingOrigin({ formula: three, isLaserSabre: false, round: 2 })).toEqual([
      { kind: 'pools', round: 2, rounds: 3, cumulative: false, places: true, ...standard },
      { kind: 'pools', round: 1, rounds: 3, cumulative: false, places: false, ...standard },
    ]);
    // Au-delà des tours de la formule : borné au dernier
    expect(poolRankingOrigin({ formula: three, isLaserSabre: false, round: 9 })[0]).toMatchObject({
      round: 3,
    });
  });

  it('tour terminé consulté : sa clôture seule ; Sabre Laser : critères Quest', () => {
    expect(
      poolRankingOrigin({ formula: three, isLaserSabre: true, round: 3, closingOnly: true })
    ).toEqual([
      { kind: 'pools', round: 3, rounds: 3, cumulative: true, places: true, criteria: 'quest' },
    ]);
  });

  it('cumul avec entrées directes (ADR-0048) : signalé comme au classement final', () => {
    const entries = [{ from: 'initial', ranks: { from: 1, to: 4 } }];
    const f = formula(pool(), pool({ ranking: 'cumulative', entries }));
    expect(poolRankingOrigin({ formula: f, isLaserSabre: false })[0]).toMatchObject({
      round: 2,
      cumulative: true,
      directEntries: true,
    });
  });

  it('effectif cible de la phase suivante (ADR-0048) : le tour « tous » élimine quand même', () => {
    const all = { qualification: { mode: 'all' } } as const;
    const versPoule = formula(pool(), pool(all), pool({ target: 12 }), tableau());
    expect(poolRankingOrigin({ formula: versPoule, isLaserSabre: false })).toEqual([
      { kind: 'pools', round: 3, rounds: 3, cumulative: false, places: true, ...standard },
      { kind: 'pools', round: 2, rounds: 3, cumulative: false, places: false, ...standard },
      { kind: 'pools', round: 1, rounds: 3, cumulative: false, places: false, ...standard },
    ]);
    // Classement final : tableau à effectif cible après un tour « tous »
    const versTableau = formula(pool(all), tableau({ target: 16 }));
    expect(origin(versTableau).filter(l => l.kind === 'pools')).toEqual([
      { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: false, ...standard },
    ]);
    // Sans effectif cible : le tour « tous » n'a pas de ligne
    expect(origin(formula(pool(all), tableau())).filter(l => l.kind === 'pools')).toEqual([]);
  });
});
