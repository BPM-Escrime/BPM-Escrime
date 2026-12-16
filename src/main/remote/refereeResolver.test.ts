import { describe, it, expect } from 'vitest';
import {
  resolveReferee,
  resolvePoolReferee,
  resolveTableauMatchReferees,
  resolveDeMatchReferee,
  resolvePoolMatchReferees,
  type RefereeResolverContext,
  type StoredRoleLike,
} from './refereeResolver';

const referees = [
  { id: 'r1', name: 'Anne Durand', code: '1', isActive: true, lastActivity: '' },
  { id: 'r2', name: 'Paul Martin', code: '2', isActive: true, lastActivity: '' },
  { id: 'r3', name: 'Lea Roux', code: '3', isActive: true, lastActivity: '' },
  { id: 'r4', name: 'Hugo Blanc', code: '4', isActive: true, lastActivity: '' },
];

/** Ligne de la table referee_assignments (docs/adr/0084 §2) */
const row = (
  targetKind: 'pool' | 'match',
  targetId: string,
  refereeId: string,
  role: 'P' | 'A' | 'V',
  strip = 0,
  position = 0
): StoredRoleLike => ({ targetKind, targetId, refereeId, role, strip, position });

function makeCtx(
  state: any = {},
  withSession = true,
  assignments: StoredRoleLike[] = []
): RefereeResolverContext {
  const session = { competitionId: 'c1', referees } as any;
  return {
    getSession: () => (withSession ? session : null),
    getSessionReferees: () => referees as any,
    getSessionState: () => state,
    getRefereeAssignments: () => assignments,
  };
}

describe('refereeResolver (#1240)', () => {
  it('resolveReferee : trouve par id, null sinon ou sans session', () => {
    expect(resolveReferee(makeCtx(), 'r1')).toEqual({ id: 'r1', name: 'Anne Durand' });
    expect(resolveReferee(makeCtx(), 'zz')).toBeNull();
    expect(resolveReferee(makeCtx(), null)).toBeNull();
    expect(resolveReferee(makeCtx({}, false), 'r1')).toBeNull();
  });

  it('resolvePoolReferee : joint les arbitres de la poule, repli sur les champs du payload', () => {
    const state = {
      pools: [
        { id: 'p1', referees: [{ id: 'r1' }, { id: 'x', lastName: 'Zed', firstName: 'Al' }] },
      ],
    };
    expect(resolvePoolReferee(makeCtx(state), 'p1')).toEqual({
      id: 'r1',
      name: 'Anne Durand / Zed Al',
    });
    expect(resolvePoolReferee(makeCtx(state), 'p2')).toBeNull();
    expect(resolvePoolReferee(makeCtx({ pools: [{ id: 'p1', referees: [] }] }), 'p1')).toBeNull();
  });

  it('resolveTableauMatchReferees : seulement à partir de 2 arbitres, consolantes incluses', () => {
    const state = {
      tableauMatches: [{ id: 'm1', referees: [{ id: 'r1' }] }],
      consolationBrackets: [{ matches: [{ id: 'm2', referees: [{ id: 'r1' }, { id: 'r2' }] }] }],
    };
    expect(resolveTableauMatchReferees(makeCtx(state), 'm1')).toBeNull();
    expect(resolveTableauMatchReferees(makeCtx(state), 'm2')).toEqual({
      id: 'r1',
      name: 'Anne Durand / Paul Martin',
    });
  });

  it('resolveTableauMatchReferees : consolante (ADR-0078), racine et groupe', () => {
    const two = [{ id: 'r1' }, { id: 'r2' }];
    const state = {
      plate: {
        id: 'plate',
        size: 2,
        isComplete: false,
        entrants: [],
        matches: [{ id: 'plate-2-0', referees: two }],
      },
      groupTableaux: {
        F: {
          tableauMatches: [],
          consolationBrackets: [],
          plate: {
            id: 'F:plate',
            size: 2,
            isComplete: false,
            entrants: [],
            matches: [{ id: 'F:plate-2-0', referees: two }],
          },
        },
      },
    };
    const both = { id: 'r1', name: 'Anne Durand / Paul Martin' };
    expect(resolveTableauMatchReferees(makeCtx(state), 'plate-2-0')).toEqual(both);
    expect(resolveTableauMatchReferees(makeCtx(state), 'F:plate-2-0')).toEqual(both);
  });

  it('resolveDeMatchReferee : referees, puis referee, puis refereeId', () => {
    const ctx = makeCtx();
    expect(resolveDeMatchReferee(ctx, { referees: [{ id: 'r2' }] })?.name).toBe('Paul Martin');
    expect(resolveDeMatchReferee(ctx, { referee: { id: 'r1' } })?.id).toBe('r1');
    expect(resolveDeMatchReferee(ctx, { refereeId: 'r2' })?.id).toBe('r2');
    expect(resolveDeMatchReferee(ctx, {})).toBeNull();
  });

  describe('arbitres de la table, avec leurs rôles (docs/adr/0084 §9)', () => {
    it('match de tableau : principal, assistants dans l’ordre, puis vidéo, joints par « / »', () => {
      // Lignes données dans le désordre : l'ordre d'affichage est P, A…, V
      const table = [
        row('match', 'c1-m1', 'r4', 'V'),
        row('match', 'c1-m1', 'r3', 'A', 0, 1),
        row('match', 'c1-m1', 'r2', 'A', 0, 0),
        row('match', 'c1-m1', 'r1', 'P'),
      ];
      const state = { tableauMatches: [{ id: 'm1', referees: [{ id: 'r1' }] }] };
      expect(resolveTableauMatchReferees(makeCtx(state, true, table), 'm1')).toEqual({
        id: 'r1',
        name: 'Anne Durand / Paul Martin / Lea Roux / Hugo Blanc',
      });
      // La tablette d'un match de tableau reçoit les mêmes arbitres
      expect(resolveDeMatchReferee(makeCtx({}, true, table), { id: 'm1' })).toEqual({
        id: 'r1',
        name: 'Anne Durand / Paul Martin / Lea Roux / Hugo Blanc',
      });
    });

    it('match de tableau : un seul arbitre en table → le refereeId du match suffit', () => {
      const table = [row('match', 'c1-m1', 'r1', 'P')];
      expect(resolveTableauMatchReferees(makeCtx({}, true, table), 'm1')).toBeNull();
    });

    it('poule : principal puis assistants de la table (l’état de session ne porte que le principal)', () => {
      const table = [row('pool', 'p1', 'r2', 'A'), row('pool', 'p1', 'r1', 'P')];
      const state = { pools: [{ id: 'p1', referees: [{ id: 'r1' }] }] };
      expect(resolvePoolReferee(makeCtx(state, true, table), 'p1')).toEqual({
        id: 'r1',
        name: 'Anne Durand / Paul Martin',
      });
    });

    it('poule dédoublée : le principal et les assistants de la piste demandée', () => {
      const table = [
        row('pool', 'p1', 'r1', 'P', 0),
        row('pool', 'p1', 'r2', 'A', 0),
        row('pool', 'p1', 'r3', 'P', 1),
        row('pool', 'p1', 'r4', 'A', 1),
      ];
      const state = {
        pools: [{ id: 'p1', strips: [3, 4], referees: [{ id: 'r1' }, { id: 'r3' }] }],
      };
      const ctx = makeCtx(state, true, table);
      expect(resolvePoolReferee(ctx, 'p1', 3)?.name).toBe('Anne Durand / Paul Martin');
      expect(resolvePoolReferee(ctx, 'p1', 4)).toEqual({ id: 'r3', name: 'Lea Roux / Hugo Blanc' });
    });

    it('match de poule : arbitres propres, sinon ceux de la poule ou de sa piste', () => {
      const table = [
        row('pool', 'p1', 'r1', 'P'),
        row('pool', 'p1', 'r2', 'A'),
        row('match', 'mp2', 'r3', 'P'),
      ];
      const state = { pools: [{ id: 'p1', referees: [{ id: 'r1' }] }] };
      const ctx = makeCtx(state, true, table);
      // Hérité : la poule entière, même quand le match porte son principal recopié
      expect(resolvePoolMatchReferees(ctx, { id: 'mp1', poolId: 'p1', refereeId: 'r1' })).toEqual({
        id: 'r1',
        name: 'Anne Durand / Paul Martin',
      });
      // Affectation propre : elle remplace celle de la poule
      expect(resolvePoolMatchReferees(ctx, { id: 'mp2', poolId: 'p1', refereeId: 'r3' })).toEqual({
        id: 'r3',
        name: 'Lea Roux',
      });
      // Arbitre posé en mémoire seulement : il l'emporte seul
      expect(resolvePoolMatchReferees(ctx, { id: 'mp1', poolId: 'p1', refereeId: 'r4' })?.id).toBe(
        'r4'
      );
    });
  });
});
