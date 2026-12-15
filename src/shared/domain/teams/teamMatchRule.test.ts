/**
 * Règle de rencontre des équipes dans la formule v2 (ADR-0044, G0a) : lecture par phase avec
 * repli sur les réglages d'épreuve, réglages plats écrits depuis la règle générale, opérations
 * de la frise, contrôles (briques admises, bornes, S3 et S4 sur l'effectif d'équipes).
 */
import { describe, expect, it } from 'vitest';
import { Category, Weapon } from '../../types';
import {
  flatSettingsOf,
  withFlatSettings,
  type FormulaV2,
  type PoolRoundPhase,
  type TableauPhase,
} from '../formula/formulaV2';
import { applyOperationsV2, formulaV2Issues } from '../formula/formulaV2Operations';
import { FIE_RELAY_ORDER_3, generateRelayOrder } from './teamCalculations';
import {
  relayPairsOf,
  teamFormulaOf,
  teamFormulaIssues,
  teamMatchRuleOf,
  teamMatchTarget,
  generalRelayTargetRule,
  withoutTeamMatch,
  withTeamMatch,
} from './teamMatchRule';

const pool = (over: Partial<PoolRoundPhase> = {}): PoolRoundPhase => ({
  kind: 'pool',
  id: 'p1',
  sizeMin: 3,
  sizeMax: 6,
  maxScore: 45,
  timerSeconds: 180,
  qualification: { mode: 'all' },
  seeding: 'previous_round',
  boutOrder: 'fie',
  ...over,
});
const tableau = (over: Partial<TableauPhase> = {}): TableauPhase => ({
  kind: 'tableau',
  id: 't',
  maxScore: 45,
  timerSeconds: 180,
  thirdPlace: false,
  allPlaces: false,
  ...over,
});
const formula = (phases: FormulaV2['phases'], general: FormulaV2['general'] = {}): FormulaV2 => ({
  version: 2,
  phases,
  general,
});
const RULE = { starters: 3, reserves: 1, relayStep: 5, relayOrder: 'fie' as const };
/** Règle lue : nombre de relais résolu (ordre FIE : 9, ADR-0044 amendée le 2026-12-11) */
const READ = { ...RULE, relayCount: 9 };
const team = { weapon: Weapon.EPEE, isTeamEvent: true, teamFormat: 'fie-relay' as const };
const codes = (f: FormulaV2, scope: Parameters<typeof teamFormulaIssues>[1] = team) =>
  teamFormulaIssues(f, scope).map(r => `${r.code}@${r.phase}`);

describe('teamMatchRuleOf : règle générale, surcharge par phase, repli (ADR-0044)', () => {
  it('formule absente : réglages d’épreuve, défauts 1 remplaçant, palier 5, ordre de l’arme', () => {
    expect(teamMatchRuleOf(undefined, undefined, { minTeamSize: 3 }, Weapon.EPEE)).toEqual(READ);
    expect(
      teamMatchRuleOf(
        undefined,
        { kind: 'tableau' },
        { minTeamSize: 4, teamReserveCount: 2, teamRelayStepSize: 4 },
        Weapon.SABRE
      )
    ).toEqual({ starters: 4, reserves: 2, relayStep: 4, relayOrder: 'rotation', relayCount: 16 });
    // Sabre Laser à 3 : rotation (relayOrderFor)
    expect(teamMatchRuleOf(undefined, undefined, {}, Weapon.LASER).relayOrder).toBe('rotation');
  });

  it('règle générale, puis surcharge de la phase champ par champ', () => {
    const f = formula(
      [pool({ teamMatch: { relayStep: 4 } }), tableau({ teamMatch: { reserves: 0 } })],
      {
        teamMatch: { ...RULE, reserves: 2 },
      }
    );
    const settings = { minTeamSize: 2, teamRelayStepSize: 9 };
    expect(teamMatchRuleOf(f, undefined, settings, Weapon.FOIL)).toEqual({ ...READ, reserves: 2 });
    expect(teamMatchRuleOf(f, { kind: 'pool', round: 0 }, settings, Weapon.FOIL)).toEqual({
      ...READ,
      reserves: 2,
      relayStep: 4,
    });
    expect(teamMatchRuleOf(f, { kind: 'tableau' }, settings, Weapon.FOIL)).toEqual({
      ...READ,
      reserves: 0,
    });
  });

  it('ordre non réglé : celui des titulaires de la phase ; « fie » hors 3 titulaires : rotation', () => {
    const f = formula([tableau({ teamMatch: { starters: 4 } })], {
      teamMatch: { starters: 3, reserves: 1, relayStep: 5 } as never,
    });
    expect(teamMatchRuleOf(f, undefined, {}, Weapon.EPEE).relayOrder).toBe('fie');
    expect(teamMatchRuleOf(f, { kind: 'tableau' }, {}, Weapon.EPEE).relayOrder).toBe('rotation');
    const g = formula([tableau({ teamMatch: { starters: 2 } })], { teamMatch: RULE });
    expect(teamMatchRuleOf(g, { kind: 'tableau' }, {}, Weapon.EPEE).relayOrder).toBe('rotation');
  });

  it('paires des relais : ordre FIE o.99.3 ou rotation', () => {
    expect(relayPairsOf(RULE)).toEqual(FIE_RELAY_ORDER_3.map(([a, b]) => [a, b]));
    expect(relayPairsOf({ starters: 3, relayOrder: 'rotation' })).toEqual(generateRelayOrder(3));
    expect(relayPairsOf({ starters: 2, relayOrder: 'rotation' })).toHaveLength(4);
  });
});

describe('Formule d’équipe : marque `general.teamMatch` (ADR-0044)', () => {
  const settings = { minTeamSize: 3, formula: formula([pool(), tableau()]) };
  it('formule « individuelle » enregistrée ou arène : pas de formule d’équipe', () => {
    expect(teamFormulaOf({ isTeamEvent: true, settings })).toBeUndefined();
    expect(teamFormulaOf({ isTeamEvent: true, settings: undefined })).toBeUndefined();
    const stamped = { ...settings, formula: formula([tableau()], { teamMatch: RULE }) };
    expect(teamFormulaOf({ isTeamEvent: true, settings: stamped })).toBe(stamped.formula);
    expect(
      teamFormulaOf({ isTeamEvent: true, settings: { ...stamped, teamFormat: 'laser-arena' } })
    ).toBeUndefined();
    expect(teamFormulaOf({ isTeamEvent: false, settings: stamped })).toBeUndefined();
  });

  it('withTeamMatch pose la règle des réglages d’une épreuve par équipes en relais FIE', () => {
    const f = formula([tableau()]);
    const comp = { weapon: Weapon.EPEE, isTeamEvent: true, settings: { minTeamSize: 3 } };
    expect(withTeamMatch(f, comp).general.teamMatch).toEqual(RULE);
    expect(withTeamMatch(f, { ...comp, isTeamEvent: false })).toBe(f);
    expect(
      withTeamMatch(f, { ...comp, settings: { minTeamSize: 3, teamFormat: 'laser-arena' } })
    ).toBe(f);
    const own = formula([tableau()], { teamMatch: { ...RULE, reserves: 0 } });
    expect(withTeamMatch(own, comp)).toBe(own);
  });

  it('withTeamMatch retire teamMatch (général, de phase) hors épreuve par équipes en relais FIE', () => {
    const stamped = formula([pool({ teamMatch: { reserves: 0 } }), tableau({ teamMatch: {} })], {
      teamMatch: RULE,
    });
    const comp = { weapon: Weapon.EPEE, isTeamEvent: false, settings: { minTeamSize: 3 } };
    const solo = withTeamMatch(stamped, comp);
    expect(solo.general.teamMatch).toBeUndefined();
    expect(solo.phases.some(p => 'teamMatch' in p)).toBe(false);
    expect(flatSettingsOf(solo)).not.toHaveProperty('minTeamSize');
    const arena = withTeamMatch(stamped, {
      ...comp,
      isTeamEvent: true,
      settings: { teamFormat: 'laser-arena' as const },
    });
    expect(arena.general.teamMatch).toBeUndefined();
    expect(withoutTeamMatch(solo)).toBe(solo);
  });
});

describe('Réglages plats depuis la règle générale (flatSettingsOf, withFlatSettings)', () => {
  it('flatSettingsOf écrit minTeamSize, teamReserveCount, teamRelayStepSize', () => {
    const f = formula([pool(), tableau()], {
      teamMatch: { ...RULE, starters: 4, reserves: 2, relayStep: 4 },
    });
    expect(flatSettingsOf(f)).toMatchObject({
      minTeamSize: 4,
      teamReserveCount: 2,
      teamRelayStepSize: 4,
    });
    expect(flatSettingsOf(f)).toMatchObject({ minTeamSize: 4 });
    expect(flatSettingsOf(formula([tableau()]))).not.toHaveProperty('minTeamSize');
  });

  it('withFlatSettings reporte les réglages d’équipe dans la règle générale', () => {
    const f = formula([tableau()], { teamMatch: RULE });
    expect(
      withFlatSettings(f, { teamRelayStepSize: 3, minTeamSize: 4 })?.general.teamMatch
    ).toEqual({ ...RULE, relayStep: 3, starters: 4 });
    // Sans règle générale : formule gardée telle quelle (la règle se lit dans les réglages)
    const plain = formula([tableau()]);
    expect(withFlatSettings(plain, { minTeamSize: 4 })).toEqual(plain);
  });
});

describe('Opérations de la frise : teamMatch général et par phase', () => {
  const ctx = {
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
    settings: { formula: formula([pool(), tableau()]) },
  };
  it('setGeneral et setPhase posent puis retirent la règle (null)', () => {
    let n = 0;
    const id = () => `x${n++}`;
    const f = applyOperationsV2(
      ctx,
      [
        { op: 'setGeneral', settings: { teamMatch: RULE } },
        { op: 'setPhase', phase: 'pool-0', settings: { teamMatch: { relayStep: 4 } } },
        { op: 'setPhase', phase: 'tableau', settings: { teamMatch: { reserves: 0 } } },
      ] as never,
      id
    );
    expect(f.general.teamMatch).toEqual(RULE);
    expect((f.phases[0] as PoolRoundPhase).teamMatch).toEqual({ relayStep: 4 });
    expect((f.phases[1] as TableauPhase).teamMatch).toEqual({ reserves: 0 });
    const g = applyOperationsV2(
      { ...ctx, settings: { formula: f } },
      [
        { op: 'setGeneral', settings: { teamMatch: null } },
        { op: 'setPhase', phase: 'pool-0', settings: { teamMatch: null } },
      ] as never,
      id
    );
    expect(g.general).not.toHaveProperty('teamMatch');
    expect(g.phases[0]).not.toHaveProperty('teamMatch');
    expect(() =>
      applyOperationsV2(ctx, [{ op: 'setGeneral', settings: { teamMatch: 3 } }] as never, id)
    ).toThrow(/teamMatch/);
  });
});

describe('Contrôles d’une épreuve par équipes en relais FIE (ADR-0044)', () => {
  it('formule admise : un tour de poules puis un tableau, ou un tableau seul', () => {
    expect(codes(formula([pool(), tableau()], { teamMatch: RULE }))).toEqual([]);
    expect(codes(formula([tableau({ thirdPlace: true })], { teamMatch: RULE }))).toEqual([]);
  });

  it('team_brick_unsupported : Quest, scission, vagues, têtes de poule, binômes, 2 tours, tableau arrêté', () => {
    const quest = { kind: 'quest', id: 'q', config: { enabled: true } } as never;
    const split = { kind: 'split', id: 's', criterion: 'rank', branches: [] } as never;
    expect(codes(formula([pool(), quest, tableau()]))).toContain('team_brick_unsupported@quest');
    expect(codes(formula([pool(), split]))).toContain('team_brick_unsupported@split');
    expect(codes(formula([pool({ boutOrder: 'waves' }), tableau()]))).toEqual([
      'team_brick_unsupported@pool-0',
    ]);
    expect(
      codes(formula([pool({ qualification: { mode: 'pool_heads', count: 4 } }), tableau()]))
    ).toEqual(['team_brick_unsupported@pool-0']);
    expect(
      codes(formula([tableau()], { entry: { kind: 'team', size: 2, levels: ['A'] } }))
    ).toEqual(['team_brick_unsupported@null']);
    expect(codes(formula([pool(), pool(), tableau()]))).toEqual(['team_brick_unsupported@pool-1']);
    expect(codes(formula([pool(), tableau({ stopAt: 4 })]))).toContain(
      'team_brick_unsupported@tableau'
    );
    expect(codes(formula([pool()]))).toEqual(['team_brick_unsupported@null']);
    expect(codes(formula([pool({ qualification: { mode: 'pool_winner' } }), tableau()]))).toEqual([
      'team_brick_unsupported@pool-0',
    ]);
  });

  it('ADR-0044 amendée le 2026-11-28 (ADR-0046) : « toutes les places » admis, avec sa borne ; seul stopAt refusé', () => {
    expect(codes(formula([pool(), tableau({ allPlaces: true })], { teamMatch: RULE }))).toEqual([]);
    expect(
      codes(formula([tableau({ allPlaces: true, placesUpTo: 8 })], { teamMatch: RULE }))
    ).toEqual([]);
    expect(codes(formula([pool(), tableau({ allPlaces: true, stopAt: 4 })]))).toContain(
      'team_brick_unsupported@tableau'
    );
  });

  it('ADR-0078 : consolante refusée en équipes (ADR-0044 et ADR-0046 amendées)', () => {
    expect(
      codes(
        formula([pool(), tableau({ plate: { entrants: 'pool', thirdPlace: false } })], {
          teamMatch: RULE,
        })
      )
    ).toContain('team_brick_unsupported@tableau');
  });

  it('arène Sabre Laser et épreuve individuelle : aucune remarque d’équipe', () => {
    const f = formula([pool(), pool(), tableau({ allPlaces: true })]);
    expect(codes(f, { ...team, teamFormat: 'laser-arena' })).toEqual([]);
    expect(codes(f, { ...team, isTeamEvent: false })).toEqual([]);
  });

  it('bornes de la règle : titulaires 2-4, remplaçants 0-2, palier ≥ 1, ordre FIE à 3', () => {
    expect(
      codes(
        formula([tableau()], {
          teamMatch: { starters: 5, reserves: 3, relayStep: 0, relayOrder: 'x' } as never,
        })
      )
    ).toEqual([
      'invalid_team_match@null',
      'invalid_team_match@null',
      'invalid_team_match@null',
      'invalid_team_match@null',
    ]);
    expect(codes(formula([tableau()], { teamMatch: { ...RULE, starters: 4 } }))).toEqual([
      'invalid_team_match@null',
    ]);
    // Surcharge de phase : titulaires 2 avec l'ordre FIE hérité de la règle générale
    expect(
      codes(formula([pool({ teamMatch: { starters: 2 } }), tableau()], { teamMatch: RULE }))
    ).toEqual(['invalid_team_match@pool-0']);
    expect(
      codes(
        formula([pool(), tableau({ teamMatch: { reserves: 2, relayStep: 3 } })], {
          teamMatch: RULE,
        })
      )
    ).toEqual([]);
  });

  it('ordre FIE imposé à 3 titulaires en épée, fleuret, sabre : rotation refusée (o.99.3, ADR-0044 amendée)', () => {
    const rotation = { ...RULE, relayOrder: 'rotation' as const };
    // Règle générale : remarque sur la formule, dans les trois armes
    for (const weapon of [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE])
      expect(codes(formula([tableau()], { teamMatch: rotation }), { ...team, weapon })).toEqual([
        'invalid_team_match@null',
      ]);
    // Surcharge de phase : sur la phase concernée
    expect(
      codes(
        formula([pool({ teamMatch: { relayOrder: 'rotation' } }), tableau()], { teamMatch: RULE })
      )
    ).toEqual(['invalid_team_match@pool-0']);
    // Phase à 3 titulaires qui hérite de la rotation d'une règle générale à 4
    expect(
      codes(
        formula([pool(), tableau({ teamMatch: { starters: 3 } })], {
          teamMatch: { ...rotation, starters: 4 },
        })
      )
    ).toEqual(['invalid_team_match@tableau']);
    // Rotation admise : Sabre Laser, arme « Autre », équipes de 2 ou 4
    expect(
      codes(formula([tableau()], { teamMatch: rotation }), { ...team, weapon: Weapon.LASER })
    ).toEqual([]);
    expect(
      codes(formula([tableau()], { teamMatch: rotation }), { ...team, weapon: Weapon.CUSTOM })
    ).toEqual([]);
    for (const starters of [2, 4])
      expect(codes(formula([tableau()], { teamMatch: { ...rotation, starters } }))).toEqual([]);
    // Lecture : ordre FIE imposé, même si la formule enregistrée porte la rotation
    expect(
      teamMatchRuleOf(formula([tableau()], { teamMatch: rotation }), undefined, {}, Weapon.SABRE)
        .relayOrder
    ).toBe('fie');
    expect(
      teamMatchRuleOf(formula([tableau()], { teamMatch: rotation }), undefined, {}, Weapon.CUSTOM)
        .relayOrder
    ).toBe('rotation');
  });

  it('S3, S4 sur l’effectif d’équipes : poules réalisables, 2 équipes pour un tableau', () => {
    const f = formula([pool({ sizeMin: 4, sizeMax: 5 }), tableau()], { teamMatch: RULE });
    expect(codes(f, { ...team, teamCount: 3 })).toEqual(['teams_below_pool_min@pool-0']);
    expect(codes(f, { ...team, teamCount: 7 })).toEqual(['teams_not_poolable@pool-0']);
    expect(codes(f, { ...team, teamCount: 9 })).toEqual([]);
    expect(codes(formula([tableau()], { teamMatch: RULE }), { ...team, teamCount: 1 })).toEqual([
      'teams_below_tableau_min@tableau',
    ]);
  });

  it('formulaV2Issues applique les contrôles d’équipe (scope teamFormat, teamCount)', () => {
    const f = formula([pool(), pool(), tableau()], { teamMatch: RULE });
    const scope = { weapon: Weapon.EPEE, isTeamEvent: true, teamFormat: 'fie-relay' as const };
    expect(formulaV2Issues(f, scope).map(r => r.code)).toContain('team_brick_unsupported');
    expect(
      formulaV2Issues(f, { ...scope, teamFormat: 'laser-arena' }).map(r => r.code)
    ).not.toContain('team_brick_unsupported');
  });
});

describe('Nombre de relais réglable, « matchs à suivre » (ADR-0044 amendée le 2026-12-11, #2667)', () => {
  /** M9 : 2 titulaires, 2 relais à 2 touches en poule, à 3 touches au tableau */
  const M9 = {
    starters: 2,
    reserves: 1,
    relayStep: 2,
    relayOrder: 'rotation' as const,
    relayCount: 2,
  };
  const m9 = formula([pool(), tableau({ teamMatch: { relayStep: 3 } })], { teamMatch: M9 });
  const foil = { ...team, weapon: Weapon.FOIL };

  it('règle par défaut inchangée : titulaires² relais, cible palier × titulaires²', () => {
    for (const starters of [2, 3, 4]) {
      const rule = teamMatchRuleOf(undefined, undefined, { minTeamSize: starters }, Weapon.EPEE);
      expect(rule.relayCount).toBe(starters * starters);
      expect(relayPairsOf(rule)).toHaveLength(starters * starters);
      expect(teamMatchTarget(rule)).toBe(5 * starters * starters);
    }
    // Règle générale sans relayCount : titulaires² de la phase
    const f = formula([tableau({ teamMatch: { starters: 4 } })], {
      teamMatch: { ...RULE, starters: 2, relayOrder: 'rotation' },
    });
    expect(teamMatchRuleOf(f, undefined, {}, Weapon.FOIL).relayCount).toBe(4);
    expect(teamMatchRuleOf(f, { kind: 'tableau' }, {}, Weapon.FOIL).relayCount).toBe(16);
    expect(relayPairsOf(RULE)).toEqual(FIE_RELAY_ORDER_3.map(([a, b]) => [a, b]));
    // withTeamMatch n'écrit pas relayCount : absent, il vaut titulaires² de chaque phase
    const stamped = withTeamMatch(formula([tableau()]), {
      weapon: Weapon.FOIL,
      isTeamEvent: true,
      settings: { minTeamSize: 2 },
    });
    expect(stamped.general.teamMatch).not.toHaveProperty('relayCount');
  });

  it('2 titulaires et 2 relais : cible 4 en poule (palier 2), 6 au tableau (palier 3)', () => {
    const poolRule = teamMatchRuleOf(m9, { kind: 'pool', round: 0 }, {}, Weapon.FOIL);
    const tableauRule = teamMatchRuleOf(m9, { kind: 'tableau' }, {}, Weapon.FOIL);
    expect(poolRule).toEqual(M9);
    expect(tableauRule).toEqual({ ...M9, relayStep: 3 });
    expect(teamMatchTarget(poolRule)).toBe(4);
    expect(teamMatchTarget(tableauRule)).toBe(6);
    expect(codes(m9, foil)).toEqual([]);
  });

  it('ordre des relais : rotation A1–B1, A2–B2… prise depuis le début, recommencée au-delà', () => {
    expect(relayPairsOf(M9)).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(relayPairsOf({ starters: 3, relayOrder: 'rotation', relayCount: 4 })).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
      [0, 1],
    ]);
    // Plus de relais que titulaires² : l'ordre recommence
    expect(relayPairsOf({ ...M9, relayCount: 6 })).toEqual([
      ...generateRelayOrder(2),
      [0, 0],
      [1, 1],
    ]);
  });

  it('bornes : relayCount entier de 1 à 16', () => {
    for (const relayCount of [0, 17, 2.5])
      expect(
        teamFormulaIssues(formula([tableau()], { teamMatch: { ...M9, relayCount } }), foil).map(
          r => r.message
        )
      ).toEqual(['règle de rencontre : relayCount entre 1 et 16']);
    for (const relayCount of [1, 16])
      expect(codes(formula([tableau()], { teamMatch: { ...M9, relayCount } }), foil)).toEqual([]);
  });

  it('ordre FIE (o.99.3) : 9 relais exactement, autre nombre refusé à 3 titulaires en épée, fleuret, sabre et avec « fie »', () => {
    const three = { ...M9, starters: 3, relayOrder: 'fie' as const };
    for (const weapon of [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE])
      expect(
        codes(formula([tableau()], { teamMatch: three }), { ...team, weapon }),
        `${weapon}`
      ).toEqual(['invalid_team_match@null']);
    // 9 relais : admis
    expect(codes(formula([tableau()], { teamMatch: { ...three, relayCount: 9 } }), foil)).toEqual(
      []
    );
    // Sabre Laser, arme « Autre » à 3 titulaires : rotation, nombre libre ; « fie » : 9 seulement
    const rotation3 = { ...M9, starters: 3 };
    for (const weapon of [Weapon.LASER, Weapon.CUSTOM]) {
      expect(codes(formula([tableau()], { teamMatch: rotation3 }), { ...team, weapon })).toEqual(
        []
      );
      expect(codes(formula([tableau()], { teamMatch: three }), { ...team, weapon })).toEqual([
        'invalid_team_match@null',
      ]);
    }
    // Phase qui passe à 3 titulaires en fleuret : rotation et nombre de relais hérités (2)
    // refusés sur la phase
    const phase = teamFormulaIssues(
      formula([tableau({ teamMatch: { starters: 3 } })], { teamMatch: M9 }),
      foil
    );
    expect(phase.map(r => `${r.code}@${r.phase}`)).toEqual([
      'invalid_team_match@tableau',
      'invalid_team_match@tableau',
    ]);
    expect(phase[1].message).toMatch(/9 relais, relayCount 2 refusé/);
    // Lecture : ordre FIE, 9 relais
    expect(
      teamMatchRuleOf(formula([tableau()], { teamMatch: three }), undefined, {}, Weapon.FOIL)
        .relayCount
    ).toBe(9);
  });

  it('opérations de la frise : setGeneral et setPhase portent relayCount, surcharge par phase', () => {
    const f = applyOperationsV2(
      { weapon: Weapon.FOIL, category: Category.U9, settings: { formula: m9 } },
      [
        { op: 'setGeneral', settings: { teamMatch: M9 } },
        {
          op: 'setPhase',
          phase: 'tableau',
          settings: { teamMatch: { relayStep: 3, relayCount: 3 } },
        },
      ] as never,
      () => 'x'
    );
    expect(f.general.teamMatch).toEqual(M9);
    expect((f.phases[1] as TableauPhase).teamMatch).toEqual({ relayStep: 3, relayCount: 3 });
    // Surcharge de la phase, champ par champ : 3 relais à 3 touches au tableau, 2 en poule
    const t = teamMatchRuleOf(f, { kind: 'tableau' }, {}, Weapon.FOIL);
    expect(t).toMatchObject({ relayCount: 3, relayStep: 3 });
    expect(relayPairsOf(t)).toEqual([
      [0, 0],
      [1, 1],
      [0, 1],
    ]);
    expect(teamMatchTarget(t)).toBe(9);
    expect(teamMatchRuleOf(f, { kind: 'pool', round: 0 }, {}, Weapon.FOIL).relayCount).toBe(2);
    expect(codes(f, foil)).toEqual([]);
    // Surcharge de phase hors bornes : refusée sur la phase
    expect(
      codes(formula([tableau({ teamMatch: { relayCount: 0 } })], { teamMatch: M9 }), foil)
    ).toEqual(['invalid_team_match@tableau']);
  });

  it('règle générale des relais : palier × nombre de relais de la formule (écran, tablette, mode points)', () => {
    const settings = {
      minTeamSize: 3,
      teamRelayStepSize: 5,
      laserTeamMode: 'points' as const,
      formula: formula([tableau()], { teamMatch: { ...M9, starters: 3, relayStep: 5 } }),
    };
    expect(generalRelayTargetRule({ weapon: Weapon.LASER, isTeamEvent: true, settings })).toEqual({
      mode: 'points',
      stepSize: 5,
      target: 10,
    });
    // Sans relayCount ni formule d'équipe : palier × titulaires² (inchangé)
    const { formula: _f, ...flat } = settings;
    expect(
      generalRelayTargetRule({ weapon: Weapon.LASER, isTeamEvent: true, settings: flat })
    ).toMatchObject({ target: 45 });
  });
});
