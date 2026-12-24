/** Arbitres de plusieurs épreuves en une résolution (#2427, docs/adr/0114), base SQLite réelle */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import type { EventDayRefereesResult } from '../../../shared/types/eventDay';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { generatePools } from './sport';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const DATE = '2026-12-12';

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = <T>(name: string, input: unknown) => invoke(ctx, name, input) as Promise<T>;

/** Deux épreuves d'une journée, deux poules chacune, tireurs des clubs donnés */
async function setup(clubs: [string, string][], referees: { name: string; club: string }[]) {
  const day = db.eventDays.createDay({ name: 'Samedi', date: DATE, stripCount: 4 });
  const comps = clubs.map((pair, i) => {
    const comp = db.createCompetition({
      title: `Épée ${i + 1}`,
      date: new Date(DATE),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
    });
    for (let n = 0; n < 8; n++)
      db.addFencer(comp.id, {
        lastName: `NOM${i}${n}`,
        firstName: 'P',
        club: pair[n % 2],
        nationality: 'FRA',
        ranking: n + 1,
        status: FencerStatus.CHECKED_IN,
      });
    generatePools(ctx, comp.id, { poolCount: 2 } as never);
    db.eventDays.setCompetitionDay(comp.id, day.id);
    return comp;
  });
  for (const r of referees)
    db.eventDays.createReferee(day.id, { firstName: r.name, lastName: 'X', club: r.club });
  await call('syncEventDayReferees', { dayId: day.id });
  for (const r of db.eventDays.listReferees(day.id))
    await call('setDayRefereeCheckIn', { dayRefereeId: r.id, present: true });
  return { day, comps };
}

const assign = (dayId: string, ids: string[], extra: object = {}) =>
  call<EventDayRefereesResult>('assignEventDayReferees', {
    dayId,
    competitionIds: ids,
    dryRun: false,
    ...extra,
  });

const names = (r: EventDayRefereesResult) =>
  r.competitions.map(c => [...new Set(c.assignments.map(a => a.referee.split(' ')[0]))].sort());

d('assignEventDayReferees (#2427)', () => {
  it('trouve la répartition complète que l’ordre des épreuves ferait manquer', async () => {
    // Ana est neutre partout ; Bob (club B) ne peut arbitrer que la première épreuve
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['B', 'D'],
      ],
      [
        { name: 'Ana', club: 'Z' },
        { name: 'Bob', club: 'B' },
      ]
    );
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    const of = (id: string) => names(r)[r.competitions.findIndex(c => c.competitionId === id)];
    expect([of(comps[0].id), of(comps[1].id)]).toEqual([['Bob'], ['Ana']]);
    expect(r.competitions.flatMap(c => c.unassigned)).toEqual([]);
  });

  it('jamais le même arbitre sur deux épreuves : manque expliqué', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [{ name: 'Ana', club: 'Z' }]
    );
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    const served = names(r).filter(n => n.length > 0);
    expect(served).toEqual([['Ana']]);
    expect(r.competitions.flatMap(c => c.unassigned).length).toBe(2);
  });

  it('aperçu : rien n’est écrit', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [
        { name: 'Ana', club: 'Z' },
        { name: 'Zoé', club: 'Y' },
      ]
    );
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { dryRun: true }
    );
    expect(names(r).flat().sort()).toEqual(['Ana', 'Zoé']);
    for (const c of comps)
      expect(db.getPoolsByPhase(db.getPhasesByCompetition(c.id)[0].id)[0].referees ?? []).toEqual(
        []
      );
  });

  it('une seule épreuve cochée : arbitre pris dans l’autre écarté', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [{ name: 'Ana', club: 'Z' }]
    );
    await assign(day.id, [comps[0].id]);
    const r = await assign(day.id, [comps[1].id]);
    expect(r.competitions[0].assignments).toEqual([]);
  });

  it('épreuve hors de la journée : refusée', async () => {
    const { day, comps } = await setup([['A', 'C']], [{ name: 'Ana', club: 'Z' }]);
    await expect(assign(day.id, [comps[0].id, 'inconnue'])).rejects.toMatchObject({
      code: 'invalid_input',
    });
  });

  it('même résultat quel que soit l’ordre des épreuves cochées', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['B', 'D'],
      ],
      [
        { name: 'Ana', club: 'Z' },
        { name: 'Bob', club: 'B' },
      ]
    );
    const r = await assign(day.id, [comps[1].id, comps[0].id]);
    expect(r.competitions.flatMap(c => c.unassigned)).toEqual([]);
  });

  it('manque : nomme l’arbitre possible retenu par l’autre épreuve', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [{ name: 'Ana', club: 'Z' }]
    );
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    expect(r.competitions.flatMap(c => c.warnings).join()).toContain(
      'arbitres possibles déjà pris : Ana X (Épée'
    );
  });

  it('remplacement : un arbitre gardé faute de remplaçant n’est pas posé ailleurs', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['B', 'D'],
      ],
      [{ name: 'Ana', club: 'Z' }]
    );
    await assign(day.id, [comps[0].id]);
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { replace: true }
    );
    const holders = comps.map(c =>
      db
        .getPoolsByPhase(db.getPhasesByCompetition(c.id)[0].id)
        .some(p => (p.referees?.length ?? 0) > 0)
    );
    expect(holders.filter(Boolean)).toHaveLength(1);
    expect(r.competitions).toHaveLength(2);
  });

  it('neutralité de chaque épreuve appliquée à ses poules', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [
        { name: 'Ana', club: 'A' },
        { name: 'Zoé', club: 'A' },
      ]
    );
    await call('setRefereeingSettings', {
      competitionId: comps[1].id,
      neutrality: { club: false, nationality: false, region: false },
    });
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    const served = new Map(r.competitions.map(c => [c.competitionId, c.assignments.length]));
    expect(served.get(comps[0].id)).toBe(0);
    expect(served.get(comps[1].id)).toBeGreaterThan(0);
  });

  it('assistants selon le réglage de chaque épreuve', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      ['Ana', 'Bob', 'Cid', 'Dan', 'Eve', 'Fay'].map(name => ({ name, club: 'Z' }))
    );
    await call('setRefereeingSettings', {
      competitionId: comps[0].id,
      roles: { assistant: { pools: true } },
    });
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    const roles = new Map(
      r.competitions.map(c => [c.competitionId, c.assignments.filter(a => a.role === 'A').length])
    );
    expect(roles.get(comps[0].id)).toBe(2);
    expect(roles.get(comps[1].id)).toBe(0);
    const all = r.competitions.flatMap(c => c.assignments.map(a => a.referee));
    expect(new Set(all).size).toBe(all.length);
  });

  it('arbitre absent ou non lié à l’épreuve : pas candidat', async () => {
    const { day, comps } = await setup(
      [
        ['A', 'C'],
        ['A', 'C'],
      ],
      [{ name: 'Ana', club: 'Z' }]
    );
    const [ref] = db.eventDays.listReferees(day.id);
    await call('setDayRefereeCompetitions', {
      dayRefereeId: ref.id,
      competitionIds: [comps[1].id],
    });
    const linked = await assign(
      day.id,
      comps.map(c => c.id),
      { dryRun: true }
    );
    expect(linked.competitions.flatMap(c => c.assignments).length).toBeGreaterThan(0);
    expect(
      linked.competitions.find(c => c.competitionId === comps[0].id)?.assignments ?? []
    ).toEqual([]);
    await call('setDayRefereeCheckIn', { dayRefereeId: ref.id, present: false });
    await expect(assign(day.id, [comps[1].id])).rejects.toMatchObject({ code: 'no_referees' });
  });

  const poolsOf = (competitionId: string) =>
    db.getPoolsByPhase(db.getPhasesByCompetition(competitionId)[0].id);
  const two: [string, string][] = [
    ['A', 'C'],
    ['A', 'C'],
  ];
  const refs = (...list: string[]) => list.map(name => ({ name, club: 'Z' }));

  it('remplacement : un assistant gardé avec sa poule n’est pas posé ailleurs', async () => {
    // Zed (club B) ne peut rien reprendre ; Ana (club A) n'est neutre que sur la 2e épreuve
    const { day, comps } = await setup(
      [
        ['A', 'B'],
        ['B', 'C'],
      ],
      [
        { name: 'Zed', club: 'B' },
        { name: 'Ana', club: 'A' },
      ]
    );
    // L'épreuve demande des assistants : ceux-là ne sont pas réservés d'office
    await call('setRefereeingSettings', {
      competitionId: comps[0].id,
      roles: { assistant: { pools: true } },
    });
    const local = db.getRefereesByCompetition(comps[0].id);
    for (const pool of poolsOf(comps[0].id))
      for (const [name, role] of [
        ['Zed', 'P'],
        ['Ana', 'A'],
      ])
        await call('assignReferee', {
          competitionId: comps[0].id,
          poolNumber: pool.number,
          refereeId: local.find(r => r.firstName === name)!.id,
          role,
        });
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { replace: true, dryRun: true }
    );
    expect(r.competitions.flatMap(c => c.assignments)).toEqual([]);
  });

  it('poule déjà pourvue gardée, son arbitre pas repris dans l’autre épreuve', async () => {
    const { day, comps } = await setup(two, refs('Ana'));
    await assign(day.id, [comps[0].id]);
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    expect(r.competitions.flatMap(c => c.assignments)).toEqual([]);
  });

  it('match verrouillé : son arbitre lui reste, et pas ailleurs', async () => {
    const { day, comps } = await setup(two, refs('Ana'));
    await assign(day.id, [comps[0].id]);
    const locked = poolsOf(comps[0].id).flatMap(p => p.matches.map(m => m.id));
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { replace: true, lockedMatchIds: locked }
    );
    expect(names(r).filter(n => n.length).length).toBe(1);
    expect(poolsOf(comps[1].id).flatMap(p => p.referees ?? [])).toEqual([]);
  });

  it('équilibrage demandé par une seule épreuve : appliqué à l’ensemble', async () => {
    const { day, comps } = await setup(two, refs('Ana', 'Bob', 'Cid', 'Dan'));
    const local = db.getRefereesByCompetition(comps[0].id);
    const [first] = poolsOf(comps[0].id);
    await call('assignReferee', {
      competitionId: comps[0].id,
      poolNumber: first.number,
      refereeId: local.find(r => r.firstName === 'Ana')!.id,
    });
    await call('setRefereeingSettings', { competitionId: comps[0].id, balance: false });
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { dryRun: true }
    );
    // Ana tient déjà une poule : les trois autres passent avant
    expect(names(r).flat().sort()).toEqual(['Bob', 'Cid', 'Dan']);
  });

  it('arbitre pas encore arrivé (RG-A04) : écarté de la résolution commune', async () => {
    const { day, comps } = await setup(two, refs('Ana', 'Bob'));
    const late = db.eventDays.listReferees(day.id).find(r => r.firstName === 'Ana')!;
    await call('setDayRefereePresence', {
      dayId: day.id,
      dayRefereeId: late.id,
      arrival: new Date(Date.now() + 3 * 3_600_000).toISOString(),
      departure: null,
    });
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { dryRun: true }
    );
    expect([...new Set(names(r).flat())]).toEqual(['Bob']);
  });

  it('poule dédoublée à moitié pourvue : ses arbitres restent réservés', async () => {
    const { day, comps } = await setup(two, refs('Ana', 'Bob'));
    const state = (await call('getCompetitionState', { competitionId: comps[0].id })) as {
      state: {
        pools: Array<{
          id: string;
          number: number;
          fencers: Array<{ id: string }>;
          matches: Array<{ id: string; fencerA: { id: string }; fencerB: { id: string } }>;
        }>;
      };
    };
    // Tous les tireurs en une poule dédoublée, pistes 1 et 2 (docs/adr/0074)
    await call('generatePools', { competitionId: comps[0].id, poolCount: 1, replace: true });
    const again = (await call('getCompetitionState', {
      competitionId: comps[0].id,
    })) as typeof state;
    const [p] = again.state.pools;
    await call('generatePools', {
      competitionId: comps[0].id,
      composition: [
        {
          poolId: p.id,
          number: p.number,
          fencerIds: p.fencers.map(f => f.id),
          matches: p.matches.map(m => ({
            matchId: m.id,
            fencerAId: m.fencerA.id,
            fencerBId: m.fencerB.id,
          })),
          strips: [1, 2],
        },
      ],
      replace: true,
    });
    const [pool] = poolsOf(comps[0].id);
    const local = db.getRefereesByCompetition(comps[0].id);
    for (const [strip, name] of [
      [1, 'Ana'],
      [2, 'Bob'],
    ] as const)
      await call('assignReferee', {
        competitionId: comps[0].id,
        poolNumber: pool.number,
        strip,
        refereeId: local.find(r => r.firstName === name)!.id,
      });
    const live = (await call('getCompetitionState', { competitionId: comps[0].id })) as {
      state: { pools: Array<{ matches: Array<{ id: string; strip?: number }> }> };
    };
    const second = live.state.pools[0].matches.filter(m => m.strip === 2);
    expect(second.length).toBeGreaterThan(0);
    const r = await assign(
      day.id,
      comps.map(c => c.id),
      { replace: true, lockedMatchIds: second.map(m => m.id) }
    );
    // Aucun arbitre sur les deux épreuves après écriture
    const links = db.eventDays.getLinks({ dayId: day.id });
    const people = await Promise.all(
      comps.map(async c => {
        const after = (await call('getCompetitionState', { competitionId: c.id })) as {
          state: { pools: Array<{ referees?: Array<{ id: string }> }> };
        };
        return new Set(after.state.pools.flatMap(x => (x.referees ?? []).map(y => links[y.id])));
      })
    );
    expect(people[0].size).toBeGreaterThan(0);
    expect([...people[0]].filter(id => people[1].has(id))).toEqual([]);
    expect(r.competitions).toHaveLength(2);
  });

  it('conflit de neutralité : nommé sur l’épreuve et la poule', async () => {
    const { day, comps } = await setup(two, [{ name: 'Ana', club: 'A' }]);
    const r = await assign(
      day.id,
      comps.map(c => c.id)
    );
    for (const c of r.competitions)
      expect(c.unassigned[0].conflicts[0]).toMatchObject({ referee: 'Ana X', reasons: ['club'] });
  });

  it('écriture en échec sur la seconde épreuve : rien n’est écrit sur la première', async () => {
    const { day, comps } = await setup(two, refs('Ana', 'Bob'));
    const second = [...comps.map(c => c.id)].sort()[1];
    const save = db.saveSessionState.bind(db);
    const spy = vi.spyOn(db, 'saveSessionState').mockImplementation((id, state) => {
      if (id === second) throw new Error('disque plein');
      save(id, state);
    });
    await expect(
      assign(
        day.id,
        comps.map(c => c.id)
      )
    ).rejects.toMatchObject({ code: 'internal' });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
    const after = await assign(
      day.id,
      comps.map(c => c.id),
      { dryRun: true }
    );
    // Aucun arbitre posé : toutes les poules sont encore à pourvoir
    expect(after.competitions.flatMap(c => c.assignments)).not.toHaveLength(0);
    for (const c of comps) expect(db.refereeAssignments.listByCompetition(c.id)).toEqual([]);
  });
});
