/**
 * Passages d'un règlement à deux programmes (docs/adr/0127 § 6, 0088, 0093 § 1, 0097 § 7) : automate,
 * état déduit de la prestation, ordre par programme, passage public et passage à noter, rejeu.
 */
import { describe, expect, it } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  PASSAGE_STATUSES,
  PERFORMANCE_STATUSES,
  canChangePassage,
  canChangePerformance,
  canDeclareElements,
  currentPerformanceOf,
  inPassageOrder,
  nextPassageStatusOf,
  nextPerformanceStatusOf,
  performanceToJudge,
  projectArtistic,
  publicViewOf,
  type ArtisticProgram,
  type ArtisticReplayEvent,
} from './index';

const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const CLASSICAL = 'classical-ffe-2024-v4.1';
const add = (performanceId: string, order: number) =>
  ev(E.performanceRegistered, { performanceId, title: performanceId, order, fencerIds: [] });
const go = (performanceId: string, program: string, ...statuses: string[]) =>
  statuses.map(status => ev(E.passageStatusChanged, { performanceId, program, status }));
const all = (performanceId: string, ...statuses: string[]) =>
  statuses.map(status => ev(E.statusChanged, { performanceId, status }));
const sort = (performanceIds: string[], program?: string) =>
  ev(E.runningOrderSet, { performanceIds, ...(program ? { program } : {}) });
const done = ['called', 'running', 'finished'];
const replay = (events: ArtisticReplayEvent[], profileId = CLASSICAL) =>
  projectArtistic([
    ev(E.profileSet, { profileId }),
    add('a', 1),
    add('b', 2),
    add('c', 3),
    ...events,
  ]);
const first = (events: ArtisticReplayEvent[]) => replay(events).performances[0];
const seats = (events: ArtisticReplayEvent[], program: ArtisticProgram) =>
  inPassageOrder(replay(events).performances)
    .filter(p => p.program === program)
    .map(p => `${p.order}${p.performanceId}`);

describe('passages', () => {
  it('un par programme à deux programmes, aucun à un seul', () => {
    const programs = (profileId: string) =>
      replay([], profileId).performances[0].passages.map(x => x.program);
    expect(programs(CLASSICAL)).toEqual(['technique', 'free']);
    expect(programs('classical-ffe-v4.1-r2')).toEqual(['technique', 'free']);
    expect(programs('kata-laser-2026-2027-r2')).toEqual(['run1', 'run2']);
    expect(programs('laser-asl-ffe-2026-2027')).toEqual([]);
    expect(programs('choreo-laser-2026-2027-r2')).toEqual([]);
  });

  it('sans passage conduit, l’état de la prestation vaut pour ses deux programmes', () => {
    for (const status of PERFORMANCE_STATUSES.filter(s => s !== 'planned')) {
      const p = first(all('a', status));
      expect([p.status, p.byPassage]).toEqual([status, false]);
      expect(p.passages.map(x => x.status)).toEqual([status, status]);
    }
  });

  it('automate : appelé, en cours, interrompu puis repris, fini', () => {
    const allowed = (events: ArtisticReplayEvent[]) =>
      PASSAGE_STATUSES.filter(to => canChangePassage(first(events), 'technique', to));
    expect(allowed([])).toEqual(['called']);
    expect(allowed(go('a', 'technique', 'called'))).toEqual(['running']);
    expect(allowed(go('a', 'technique', 'called', 'running'))).toEqual(['interrupted', 'finished']);
    expect(allowed(go('a', 'technique', 'called', 'running', 'interrupted'))).toEqual(['running']);
    expect(allowed(go('a', 'technique', ...done))).toEqual([]);
  });

  it('étape suivante : jamais l’interruption', () => {
    const next = (...s: string[]) => nextPassageStatusOf(first(go('a', 'free', ...s)), 'free');
    expect(next()).toBe('called');
    expect(next('called')).toBe('running');
    expect(next('called', 'running')).toBe('finished');
    expect(next('called', 'running', 'interrupted')).toBe('running');
    expect(next(...done)).toBeNull();
  });

  it('un seul passage à la fois par prestation', () => {
    const free = (...s: string[]) =>
      canChangePassage(first(go('a', 'technique', ...s)), 'free', 'called');
    expect(free('called')).toBe(false);
    expect(free('called', 'running')).toBe(false);
    expect(free('called', 'running', 'interrupted')).toBe(false);
    expect(free(...done)).toBe(true);
  });

  it('prestation déjà menée en entier, ou sortie : plus de passage', () => {
    for (const status of PERFORMANCE_STATUSES.filter(s => s !== 'planned'))
      for (const to of PASSAGE_STATUSES)
        expect(canChangePassage(first(all('a', status)), 'free', to)).toBe(false);
    const left = first([...go('a', 'technique', ...done), ...all('a', 'withdrawn')]);
    expect(canChangePassage(left, 'free', 'called')).toBe(false);
  });
});

describe('état de la prestation', () => {
  it('déduit : appelée au premier appel, en cours ensuite, finie quand les deux le sont', () => {
    const status = (...events: ArtisticReplayEvent[][]) => first(events.flat()).status;
    const technique = go('a', 'technique', ...done);
    expect(status(go('a', 'technique', 'called'))).toBe('called');
    expect(status(go('a', 'free', 'called'))).toBe('called');
    expect(status(go('a', 'technique', 'called', 'running'))).toBe('running');
    expect(status(go('a', 'technique', 'called', 'running', 'interrupted'))).toBe('running');
    expect(status(technique)).toBe('running');
    expect(status(technique, go('a', 'free', 'called'))).toBe('running');
    expect(status(technique, go('a', 'free', ...done))).toBe('finished');
  });

  it('la commande de prestation ne garde que la suite et les sorties', () => {
    const allowed = (...events: ArtisticReplayEvent[][]) =>
      PERFORMANCE_STATUSES.filter(to => canChangePerformance(first(events.flat()), to));
    const exits = ['withdrawn', 'excluded', 'cancelled'];
    const called = go('a', 'technique', 'called');
    const technique = go('a', 'technique', ...done);
    const both = [...technique, ...go('a', 'free', ...done)];
    expect(allowed(called)).toEqual(exits);
    expect(allowed(technique)).toEqual(exits);
    expect(allowed(both)).toEqual(['deliberating', ...exits]);
    expect(allowed(both, all('a', 'deliberating', 'validated'))).toEqual(['published', ...exits]);
    // Sans passage : inchangé
    expect(allowed(all('a', 'running'))).toEqual(['interrupted', 'finished', ...exits]);
    expect(nextPerformanceStatusOf(first(called))).toBeNull();
    expect(nextPerformanceStatusOf(first(both))).toBe('deliberating');
    expect(nextPerformanceStatusOf(first(all('a', 'called')))).toBe('ready');
  });

  it('déclaration figée dès le premier passage en cours', () => {
    expect(canDeclareElements(first(go('a', 'technique', 'called')))).toBe(true);
    expect(canDeclareElements(first(go('a', 'technique', 'called', 'running')))).toBe(false);
    expect(canDeclareElements(first(go('a', 'technique', ...done)))).toBe(false);
  });

  it('réouverture : les passages suivent, et restent finis pour la prestation', () => {
    const p = first([
      ...go('a', 'technique', ...done),
      ...go('a', 'free', ...done),
      ...all('a', 'deliberating', 'validated'),
      ev(E.performanceReopened, { performanceId: 'a', reasonCode: 'other', authorityId: 'dt' }),
    ]);
    expect(p.status).toBe('deliberating');
    expect(p.passages.map(x => nextPassageStatusOf(p, x.program))).toEqual([null, null]);
  });

  it('rejeu : un passage inconnu du règlement ne change rien', () => {
    expect(replay(go('a', 'run1', 'called'))).toEqual(replay([]));
    const laser = 'laser-asl-ffe-2026-2027';
    expect(replay(go('a', 'technique', 'called'), laser)).toEqual(replay([], laser));
  });
});

describe('ordre par programme', () => {
  it('un programme seul change ; l’ordre des prestations et l’autre programme non', () => {
    const events = [sort(['c', 'b', 'a'], 'free')];
    expect(seats(events, 'free')).toEqual(['1c', '2b', '3a']);
    expect(seats(events, 'technique')).toEqual(['1a', '2b', '3c']);
    expect(replay(events).performances.map(p => `${p.order}${p.performanceId}`)).toEqual([
      '1a',
      '2b',
      '3c',
    ]);
  });

  it('sans `program`, l’ordre vaut pour les deux, même après un ordre propre', () => {
    const events = [sort(['c', 'b', 'a'], 'free'), sort(['b', 'a', 'c'])];
    for (const program of ['technique', 'free'] as const)
      expect(seats(events, program)).toEqual(['1b', '2a', '3c']);
  });

  it('un passage appelé garde son numéro dans son programme', () => {
    const events = [...go('b', 'free', 'called'), sort(['c', 'a'], 'free')];
    expect(seats(events, 'free')).toEqual(['1c', '2b', '3a']);
  });

  it('numéros égaux : l’ordre de la liste départage, par programme', () => {
    const same = (...events: ArtisticReplayEvent[]) =>
      inPassageOrder(
        projectArtistic([
          ev(E.profileSet, { profileId: CLASSICAL }),
          ...['a', 'b', 'c'].map(id => add(id, 1)),
          ...events,
        ]).performances
      ).map(p => p.performanceId + p.order);
    expect(same()).toEqual(['a1', 'b1', 'c1', 'a1', 'b1', 'c1']);
    expect(same(sort(['c', 'a', 'b'], 'free'))).toEqual(['a1', 'b1', 'c1', 'c1', 'a1', 'b1']);
  });

  it('prestation inscrite après un ordre : à la suite dans les deux programmes', () => {
    const events = [sort(['c', 'b', 'a'], 'free'), add('d', 4)];
    expect(seats(events, 'free')).toEqual(['1c', '2b', '3a', '4d']);
    expect(seats(events, 'technique')).toEqual(['1a', '2b', '3c', '4d']);
  });
});

describe('écran public (ADR-0093 § 1)', () => {
  const shown = (events: ArtisticReplayEvent[]) => {
    const view = publicViewOf(replay(events));
    return [view.current, view.next].map(p => p && `${p.order}${p.performanceId}`);
  };
  it('en cours : la prestation dont un passage est appelé, en cours ou interrompu', () => {
    for (const s of [['called'], ['called', 'running'], ['called', 'running', 'interrupted']])
      expect(shown(go('a', 'technique', ...s))).toEqual(['1a', '2b']);
    // Entre ses deux passages, elle n'est plus en cours
    expect(shown(go('a', 'technique', ...done))).toEqual([null, '2b']);
  });

  it('suivante : premier passage non appelé, second programme après le premier, dans son ordre', () => {
    const technique = ['a', 'b', 'c'].flatMap(id => go(id, 'technique', ...done));
    const order = sort(['c', 'a', 'b'], 'free');
    expect(shown([...technique, order])).toEqual([null, '1c']);
    expect(shown([...technique, order, ...go('c', 'free', 'called')])).toEqual(['1c', '2a']);
    expect(shown([...technique, order, ...all('c', 'withdrawn')])).toEqual([null, '2a']);
  });

  it('champs inchangés : ni programme, ni état du passage', () => {
    const view = publicViewOf(replay(go('a', 'technique', 'called')));
    for (const p of [view.current, view.next])
      expect(Object.keys(p!).sort()).toEqual([
        'category',
        'fencerIds',
        'order',
        'performanceId',
        'title',
      ]);
  });

  it('journal sans passage : même affichage à deux programmes qu’à un seul', () => {
    for (const events of [
      [],
      all('a', 'called', 'ready'),
      [...all('a', 'called', 'ready', 'running', 'finished'), ...all('b', 'called')],
      [sort(['c', 'b', 'a']), ...all('b', 'called')],
    ]) {
      // La note maximale est celle du règlement (docs/adr/0128 § 11)
      const one = publicViewOf(replay(events, 'laser-asl-ffe-2026-2027'));
      expect(publicViewOf(replay(events))).toEqual({ ...one, max: 10 });
    }
  });
});

describe('passage à noter (ADR-0097 § 7)', () => {
  const close = (performanceId: string, program: string, judgeId: string) => [
    ev(E.ballotSubmitted, {
      performanceId,
      program,
      judgeId,
      phrases: [],
      criteria: {},
      ballotVersion: 1,
    }),
    ev(E.ballotClosed, { performanceId, program, judgeId, ballotVersion: 1 }),
  ];
  const toJudge = (events: ArtisticReplayEvent[], judgeId = 'j1') => {
    const p = performanceToJudge(replay(events).performances, judgeId);
    return p && `${p.performanceId}:${p.program}`;
  };
  const technique = go('a', 'technique', ...done);

  it('celui en cours et son programme, même devant un passage fini', () => {
    expect(toJudge(go('b', 'free', 'called', 'running'))).toBe('b:free');
    expect(toJudge([...technique, ...go('b', 'technique', 'called', 'running')])).toBe(
      'b:technique'
    );
  });

  it('sinon le premier fini, puis l’appelé ; rien avant le premier appel', () => {
    expect(toJudge([])).toBeNull();
    expect(toJudge(go('b', 'technique', 'called'))).toBe('b:technique');
    expect(toJudge([...technique, ...go('b', 'technique', 'called')])).toBe('a:technique');
  });

  it('un passage fini dont ce juge a clos le bulletin passe après ceux qu’il doit noter', () => {
    const both = [...technique, ...go('b', 'technique', ...done)];
    expect(toJudge(both)).toBe('a:technique');
    expect(toJudge([...both, ...close('a', 'technique', 'j1')])).toBe('b:technique');
    expect(toJudge([...both, ...close('a', 'technique', 'j2')])).toBe('a:technique');
    const closed = [...close('a', 'technique', 'j1'), ...close('b', 'technique', 'j1')];
    expect(toJudge([...both, ...closed])).toBe('a:technique');
  });

  it('journal sans passage : le bulletin clos passe aussi après', () => {
    const finished = ['called', 'ready', 'running', 'finished'];
    const events = [
      ...all('a', ...finished),
      ...all('b', ...finished),
      ...close('a', 'technique', 'j1'),
    ];
    expect(toJudge(events)).toBe('b:technique');
  });

  it('interrompu : gardé devant le fini ; prestation entière interrompue aussi', () => {
    const cut = [...technique, ...go('b', 'technique', 'called', 'running', 'interrupted')];
    expect(toJudge(cut)).toBe('b:technique');
    expect(
      performanceToJudge(
        [
          { performanceId: 'a', order: 1, status: 'finished' },
          { performanceId: 'b', order: 2, status: 'interrupted' },
        ],
        'j1'
      )?.performanceId
    ).toBe('b');
  });

  it('délibération : président, ou juge attendu à un vote, dans le programme du vote', () => {
    const p = (performanceId: string, order: number, status: string) => ({
      performanceId,
      order,
      status,
    });
    const list = [p('a', 1, 'deliberating'), p('b', 2, 'finished')];
    const id = (rows: typeof list, president = false) =>
      performanceToJudge(rows, 'j1', president)?.performanceId;
    expect(id(list)).toBe('b');
    expect(id(list, true)).toBe('a');
    expect(id([{ ...list[0], awaitedProgram: 'single' } as never, list[1]])).toBe('a');
    const two = {
      ...p('a', 1, 'deliberating'),
      awaitedProgram: 'free' as const,
      passages: (['technique', 'free'] as const).map(program => ({
        program,
        order: 1,
        rank: 1,
        status: 'finished' as const,
      })),
    };
    expect(performanceToJudge([two], 'j1')?.program).toBe('free');
  });

  it('ordre complet des états (ADR-0097 § 7), quel que soit l’ordre de passage', () => {
    const order = ['running', 'interrupted', 'deliberating', 'finished', 'ready', 'called'];
    for (let i = 0; i + 1 < order.length; i++) {
      // La moins prioritaire passe la première : seul l'état décide
      const rows = [
        { performanceId: 'après', order: 1, status: order[i + 1] },
        { performanceId: 'avant', order: 2, status: order[i] },
      ];
      expect(performanceToJudge(rows, 'j1', true)?.performanceId).toBe('avant');
    }
  });

  it('à deux programmes : en cours devant interrompu, même ordre pour les passages', () => {
    const cut = go('a', 'technique', 'called', 'running', 'interrupted');
    expect(toJudge([...cut, ...go('b', 'technique', 'called', 'running')])).toBe('b:technique');
  });

  it('à égalité d’état, l’ordre de passage : en délibération aussi ; bulletin clos : finis seuls', () => {
    const row = (performanceId: string, order: number, status: string) => ({
      performanceId,
      order,
      status,
    });
    const two = [row('b', 2, 'deliberating'), row('a', 1, 'deliberating')];
    expect(performanceToJudge(two, 'j1', true)?.performanceId).toBe('a');
    const cut = [
      ...go('a', 'technique', 'called', 'running', 'interrupted'),
      ...go('b', 'technique', 'called', 'running', 'interrupted'),
    ];
    expect(toJudge([...cut, ...close('a', 'technique', 'j1')])).toBe('a:technique');
  });

  it('conduite : même passage en cours que l’écran public', () => {
    const { performances } = replay([...technique, ...go('a', 'free', 'called')]);
    expect(currentPerformanceOf(performances)).toMatchObject({
      performanceId: 'a',
      program: 'free',
      status: 'called',
    });
  });
});
