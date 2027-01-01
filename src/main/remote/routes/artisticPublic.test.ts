/**
 * Affichage public artistique (docs/adr/0093) : aucune donnée confidentielle, noms limités.
 */
import { describe, it, expect } from 'vitest';
import { ARTISTIC_EVENT as E } from '../../../shared/domain/artistic';
import { artisticPublicPayload, registerArtisticPublicRoute } from './artisticPublic';

const crit = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const mk = (
  events: Array<{ type: string; payload: Record<string, unknown> }>,
  withProfile = true
) =>
  ({
    getCompetition: (id: string) => (id === 'c1' ? { id, title: 'Chorégraphies' } : null),
    getFencersByCompetition: () => [
      {
        id: 'f1',
        lastName: 'DUPONT',
        firstName: 'Jean',
        club: 'ASL',
        birthDate: '2001-01-01',
        license: '123456',
      },
    ],
    eventLog: {
      getSince: (_c: string, after: number) =>
        withProfile
          ? events.map((e, i) => ({ ...e, revision: i + 1 })).filter(e => e.revision > after)
          : [],
    },
  }) as never;
const steps = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated', 'published'];
const events = [
  { type: E.profileSet, payload: { profileId: 'laser-asl-ffe-2026-2027' } },
  { type: E.juryComposed, payload: { judgeIds: ['secret-judge'] } },
  {
    type: E.performanceRegistered,
    payload: { performanceId: 'a', title: 'Duel', order: 1, fencerIds: ['f1'] },
  },
  {
    type: E.ballotSubmitted,
    payload: {
      performanceId: 'a',
      program: 'single',
      judgeId: 'secret-judge',
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 6 }],
      criteria: crit,
    },
  },
  ...steps.map(status => ({ type: E.statusChanged, payload: { performanceId: 'a', status } })),
  {
    type: E.performanceRegistered,
    payload: { performanceId: 'b', title: 'Suite', order: 2, fencerIds: [] },
  },
];

describe('artisticPublicPayload', () => {
  it('résultat publié et prochaine prestation, participants limités à nom, prénom, club', () => {
    const p = artisticPublicPayload(mk(events), 'c1') as any;
    expect(p.artistic).toBe(true);
    expect(p.results).toHaveLength(1);
    expect(p.results[0].participants).toEqual([
      { lastName: 'DUPONT', firstName: 'Jean', club: 'ASL' },
    ]);
    expect(p.next.title).toBe('Suite');
    expect(p.current).toBeNull();
  });
  it('jamais de juge, de bulletin, de naissance ni de licence', () => {
    const text = JSON.stringify(artisticPublicPayload(mk(events), 'c1'));
    for (const secret of ['secret-judge', '2001', '123456', 'ballot', 'phrases', 'performanceId'])
      expect(text).not.toContain(secret);
  });
  it('jury lié à des comptes : ni identifiant de compte ni nom de connexion (ADR-0097 § 5)', () => {
    const linked = events.map(e =>
      e.type === E.juryComposed
        ? {
            ...e,
            payload: {
              judgeIds: ['secret-judge'],
              accountIds: { 'secret-judge': 'compte-secret' },
            },
          }
        : e
    );
    const text = JSON.stringify(artisticPublicPayload(mk(linked), 'c1'));
    for (const secret of ['compte-secret', 'accountId', 'accountIds', 'login'])
      expect(text).not.toContain(secret);
  });
  it('jury nommé : ni identifiant ni nom d’arbitre (ADR-0127 § 8)', () => {
    const named = events.map(e =>
      e.type === E.juryComposed
        ? { ...e, payload: { judgeIds: ['secret-judge'], refereeIds: { 'secret-judge': 'ref-9' } } }
        : e
    );
    expect(artisticPublicPayload(mk(named), 'c1')).toEqual(artisticPublicPayload(mk(events), 'c1'));
    expect(JSON.stringify(artisticPublicPayload(mk(named), 'c1'))).not.toMatch(/ref-9|referee/i);
  });
  it('épreuve sans profil artistique : artistic false ; inconnue : null', () => {
    expect(artisticPublicPayload(mk([], false), 'c1')).toEqual({ artistic: false });
    expect(artisticPublicPayload(mk(events), 'zz')).toBeNull();
  });
});

describe('route artistic-public', () => {
  const call = (id: string, db: never) => {
    let handler: (req: unknown, res: unknown) => unknown = () => undefined;
    registerArtisticPublicRoute({
      app: { get: (_p: string, h: typeof handler) => (handler = h) },
      db,
    } as never);
    const res: any = {
      status: (c: number) => ((res.code = c), res),
      json: (b: unknown) => ((res.body = b), res),
    };
    handler({ params: { competitionId: id } }, res);
    return res;
  };
  it('identifiant invalide : 400 ; inconnu : 404 ; connu : charge utile', () => {
    expect(call('../etc', mk(events)).code).toBe(400);
    expect(call('zz', mk(events)).code).toBe(404);
    expect(call('c1', mk(events)).body.artistic).toBe(true);
  });
  it('erreur interne : 500 sans détail', () => {
    const db = {
      getCompetition: () => {
        throw new Error('secret');
      },
    } as never;
    const r = call('c1', db);
    expect(r.code).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain('secret');
  });
});
