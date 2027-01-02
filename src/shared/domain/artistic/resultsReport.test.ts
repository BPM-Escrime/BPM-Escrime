/**
 * BPM - Escrime - Rapport de résultats artistiques (docs/adr/0091) : portée, reclassement,
 * pénalités décidées, CSV sûr.
 */
import { describe, expect, it } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  csvCell,
  projectArtistic,
  csvOf,
  resultsRowsOf,
  resultsDetailRowsOf,
  resultsReportOf,
  type ArtisticReplayEvent,
} from './index';

const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const crit = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const ph = (mark: number) => [{ phraseId: 'p1', difficulty: 'simple', mark }];
const steps = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated', 'published'];

function perf(id: string, order: number, mark: number, upTo: string) {
  const out = [
    ev(E.performanceRegistered, { performanceId: id, title: `T-${id}`, order, fencerIds: ['f1'] }),
    ev(E.ballotSubmitted, {
      performanceId: id,
      program: 'single',
      judgeId: 'j1',
      phrases: ph(mark),
      criteria: crit,
    }),
  ];
  for (const s of steps.slice(0, steps.indexOf(upTo) + 1))
    out.push(ev(E.statusChanged, { performanceId: id, status: s }));
  return out;
}
const head = [
  ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
  ev(E.juryComposed, { judgeIds: ['j1'] }),
];

describe('portée du rapport', () => {
  const state = projectArtistic([
    ...head,
    ...perf('a', 1, 6, 'published'),
    ...perf('b', 2, 9, 'validated'),
    ...perf('c', 3, 10, 'running'),
  ]);

  it('publiée : seules les prestations publiées, reclassées entre elles', () => {
    const r = resultsReportOf(state, 'published');
    expect(r.rows.map(x => x.performanceId)).toEqual(['a']);
    expect(r.rows[0].rank).toBe(1);
  });

  it('validée : validées et publiées, jamais en cours ; rang selon la portée', () => {
    const r = resultsReportOf(state, 'validated');
    expect(r.rows.map(x => [x.performanceId, x.rank])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
  });

  it('ordre : toutes les prestations non sorties, dans l’ordre de passage (docs/adr/0092 § 1, 0128 § 6)', () => {
    const planned = ['planned', ...steps.slice(0, 5), 'interrupted', 'validated', 'published'];
    const ended = ['withdrawn', 'excluded', 'cancelled'];
    const ids = [...planned, ...ended];
    const r = resultsReportOf(
      projectArtistic([
        ...head,
        // Inscrites à l'envers : l'ordre rendu est celui des passages, pas de l'inscription
        ...ids
          .map((s, i) => perf(s, i + 1, 5, 'planned'))
          .reverse()
          .flat(),
        ...ids.flatMap(s => {
          const path = s === 'interrupted' ? ['called', 'ready', 'running', s] : [];
          const through = path.length ? path : steps.slice(0, steps.indexOf(s) + 1);
          return [...through, ...(ended.includes(s) ? [s] : [])].map(status =>
            ev(E.statusChanged, { performanceId: s, status })
          );
        }),
      ]),
      'order'
    );
    expect(r.scope).toBe('order');
    expect(r.rows.map(x => [x.order, x.performanceId, x.status])).toEqual(
      planned.map((s, i) => [i + 1, s, s])
    );
  });

  it('ordre à deux programmes : un passage par ligne, premier programme puis second, chacun dans son ordre', () => {
    for (const [profileId, one, two] of [
      ['classical-ffe-2024-v4.1', 'technique', 'free'],
      ['kata-laser-2026-2027-r2', 'run1', 'run2'],
    ]) {
      const registered = [
        ev(E.profileSet, { profileId }),
        ...['a', 'b', 'c'].map((id, i) => perf(id, i + 1, 5, 'planned')[0]),
      ];
      const lines = (...events: ArtisticReplayEvent[]) =>
        resultsReportOf(projectArtistic([...registered, ...events]), 'order').rows.map(
          r => `${r.program} ${r.order} ${r.performanceId} ${r.status}`
        );
      const passage = (performanceId: string, status: string) =>
        ev(E.passageStatusChanged, { performanceId, program: one, status });
      // Ordre propre au second programme ; « a » conduite par passage, « c » sortie
      expect(
        lines(
          ev(E.runningOrderSet, { performanceIds: ['c', 'b', 'a'], program: two }),
          passage('a', 'called'),
          passage('a', 'running'),
          ev(E.statusChanged, { performanceId: 'c', status: 'withdrawn' })
        )
      ).toEqual([
        `${one} 1 a running`,
        `${one} 2 b planned`,
        `${two} 2 b planned`,
        `${two} 3 a planned`,
      ]);
      // Sans passage conduit : l'état de la prestation vaut pour les deux
      expect(lines(ev(E.statusChanged, { performanceId: 'b', status: 'called' }))).toEqual([
        `${one} 1 a planned`,
        `${one} 2 b called`,
        `${one} 3 c planned`,
        `${two} 1 a planned`,
        `${two} 2 b called`,
        `${two} 3 c planned`,
      ]);
      // Les autres portées gardent une ligne par prestation, sans programme
      const validated = resultsReportOf(
        projectArtistic([
          ...registered,
          ...steps.slice(0, 6).map(status => ev(E.statusChanged, { performanceId: 'a', status })),
        ]),
        'validated'
      );
      expect(validated.rows).toHaveLength(1);
      expect(validated.rows[0]).not.toHaveProperty('program');
    }
  });

  it('ordre : numéro, titre, participants et état seuls, même publiée, pénalisée, à règle non confirmée', () => {
    for (const profileId of ['laser-asl-ffe-2026-2027', 'laser-art-proposal-2026']) {
      const scored = projectArtistic([
        ev(E.profileSet, { profileId }),
        head[1],
        ...perf('a', 1, 6, 'deliberating'),
        ev(E.penaltyDecided, { performanceId: 'a', decisionId: 'd1', points: 1, eliminated: true }),
        ...['validated', 'published'].map(status =>
          ev(E.statusChanged, { performanceId: 'a', status })
        ),
      ]);
      expect(resultsReportOf(scored, 'published').rows[0].scoreStatus).toBe('eliminated');
      const r = resultsReportOf(scored, 'order');
      expect(r.provisional).toBe(false);
      expect(r.rows).toEqual([
        {
          performanceId: 'a',
          order: 1,
          title: 'T-a',
          fencerIds: ['f1'],
          status: 'published',
          rank: null,
          scoreStatus: 'none',
          provisional: false,
          meanN1: null,
          meanN2: null,
          meanTotal: null,
          penalties: [],
          penaltyTotal: null,
          final: null,
          tieReason: null,
          juryRequired: false,
          programs: [],
          incidents: [],
        },
      ]);
    }
  });

  it('détail par juge présent pour reconstruire la note', () => {
    const row = resultsReportOf(state, 'validated').rows[0];
    expect(row.programs[0].program).toBe('single');
    expect(row.programs[0].judges[0].judgeId).toBe('j1');
    expect(row.final).not.toBeNull();
  });

  it('bulletin de chaque juge, version courante ; aucun pour un programme sans envoi (docs/adr/0092 § 1)', () => {
    const validated = steps
      .slice(0, 6)
      .map(status => ev(E.statusChanged, { performanceId: 'a', status }));
    const sent = (program: string, mark: number) =>
      ev(E.ballotSubmitted, {
        performanceId: 'a',
        program,
        judgeId: 'j1',
        phrases: ph(mark),
        criteria: crit,
      });
    const ballots = (profileId: string, events: ArtisticReplayEvent[]) =>
      resultsReportOf(
        projectArtistic([
          ev(E.profileSet, { profileId }),
          head[1],
          ev(E.performanceRegistered, { performanceId: 'a', title: 'A', order: 1, fencerIds: [] }),
          ...events,
          ...validated,
        ]),
        'validated'
      ).rows[0].programs.map(p => [p.program, p.judges.map(j => j.ballot)]);
    expect(ballots('laser-asl-ffe-2026-2027', [sent('single', 6), sent('single', 7)])).toEqual([
      ['single', [{ phrases: ph(7), criteria: crit }]],
    ]);
    expect(ballots('classical-ffe-2024-v4.1', [sent('technique', 6)])).toEqual([
      ['technique', [{ phrases: ph(6), criteria: crit }]],
      ['free', []],
    ]);
  });

  it('pénalité : seulement une décision appliquée figure et se soustrait', () => {
    const s = projectArtistic([
      ...head,
      ...perf('a', 1, 8, 'published'),
      ev(E.penaltyDecided, { performanceId: 'a', decisionId: 'd1', points: 1 }),
    ]);
    const row = resultsReportOf(s, 'published').rows[0];
    expect(row.penalties).toEqual([{ id: 'd1', points: 1, eliminated: false }]);
    expect(row.penaltyTotal).toBe(1);
  });

  it('retirée, exclue, annulée : jamais dans un fichier, même validée avant', () => {
    for (const out of ['withdrawn', 'excluded', 'cancelled']) {
      const s2 = projectArtistic([
        ...head,
        ...perf('a', 1, 8, 'validated'),
        ev(E.statusChanged, { performanceId: 'a', status: out }),
      ]);
      expect(resultsReportOf(s2, 'validated').rows).toEqual([]);
    }
  });

  it('sans profil : rapport vide', () => {
    expect(resultsReportOf(projectArtistic([]), 'validated').rows).toEqual([]);
  });
});

describe('CSV', () => {
  it('cellule : guillemets doublés ("di""t"), séparateur protégé, formule neutralisée', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('di"t')).toBe('"di""t"');
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell(3)).toBe('3');
    expect(csvCell(null)).toBe('');
  });

  it('classement et détail : en-têtes et lignes', () => {
    const s = projectArtistic([...head, ...perf('a', 1, 8, 'published')]);
    const report = resultsReportOf(s, 'published');
    const csv = csvOf(resultsRowsOf(report, ids => ids.join('+'))).split('\r\n');
    expect(csv[0]).toContain('note_finale');
    expect(csv[1].startsWith('1;1;T-a;f1;published;')).toBe(true);
    expect(csvOf(resultsDetailRowsOf(report)).split('\r\n')[1]).toContain(';single;j1;complete;');
  });

  it('valeurs exactes sans arrondi ; note absente : cellule vide, jamais zéro', () => {
    const complete = projectArtistic([...head, ...perf('a', 1, 7, 'published')]);
    const row = resultsReportOf(complete, 'published').rows[0];
    const csv = csvOf(resultsRowsOf(resultsReportOf(complete, 'published'), () => '')).split(
      '\r\n'
    )[1];
    expect(csv.split(';')[8]).toBe(String(row.final));
    const incomplete = projectArtistic([
      ...head,
      ev(E.performanceRegistered, { performanceId: 'z', title: 'Z', order: 1, fencerIds: [] }),
      ev(E.ballotSubmitted, {
        performanceId: 'z',
        program: 'single',
        judgeId: 'j1',
        phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: null }],
        criteria: crit,
      }),
      ...steps.map(s => ev(E.statusChanged, { performanceId: 'z', status: s })),
    ]);
    const cells = csvOf(resultsRowsOf(resultsReportOf(incomplete, 'published'), () => ''))
      .split('\r\n')[1]
      .split(';');
    expect(cells[0]).toBe('');
    expect(cells[8]).toBe('');
  });

  it('signalements de carton : absents du fichier tant qu’aucune décision n’est appliquée', () => {
    const s = projectArtistic([
      ...head,
      ...perf('a', 1, 8, 'published'),
      ev(E.penaltyReported, {
        performanceId: 'a',
        reportId: 'r1',
        program: 'single',
        phraseId: 'p1',
        elapsedMs: null,
        color: 'red',
        reason: 'dangerous_execution',
        authorId: 'j1',
      }),
    ]);
    const row = resultsReportOf(s, 'published').rows[0];
    expect(row.penalties).toEqual([]);
    expect(row.penaltyTotal).toBe(0);
  });

  it('note négative : valeur numérique intacte, jamais préfixée d’une apostrophe', () => {
    const s = projectArtistic([
      ...head,
      ...perf('a', 1, 0, 'published'),
      ev(E.penaltyDecided, { performanceId: 'a', decisionId: 'd1', points: 50 }),
    ]);
    const report = resultsReportOf(s, 'published');
    expect(report.rows[0].final).toBeLessThan(0);
    const cells = csvOf(resultsRowsOf(report, () => ''))
      .split('\r\n')[1]
      .split(';');
    expect(cells[8]).toBe(String(report.rows[0].final));
    expect(cells[8].startsWith('-')).toBe(true);
  });
});

describe('incidents du rapport', () => {
  const rep = (reportId: string, authorId: string, reason: string) =>
    ev(E.penaltyReported, {
      performanceId: 'a',
      reportId,
      program: 'single',
      phraseId: 'p1',
      elapsedMs: 5000,
      color: 'yellow',
      reason,
      authorId,
    });
  it('seuls les incidents tranchés sortent, avec le nombre de juges distincts', () => {
    const events = [
      ...head,
      ...perf('a', 1, 6, 'published'),
      rep('r1', 'j1', 'out_of_bounds'),
      rep('r2', 'j1', 'out_of_bounds'),
      rep('r3', 'j1', 'other_reason'),
      ev(E.incidentDecided, {
        performanceId: 'a',
        incidentId: 'inc:single:p1:out_of_bounds',
        outcome: 'accepted',
        points: 2,
        eliminated: false,
        authorityId: 'j1',
      }),
    ];
    const row = resultsReportOf(projectArtistic(events), 'published').rows[0];
    expect(row.incidents).toHaveLength(1);
    expect(row.incidents[0]).toMatchObject({
      incidentId: 'inc:single:p1:out_of_bounds',
      reporters: 1,
      outcome: 'accepted',
      points: 2,
    });
  });
  it('aucun incident : liste vide', () => {
    const state = projectArtistic([...head, ...perf('a', 1, 6, 'published')]);
    expect(resultsReportOf(state, 'published').rows[0].incidents).toEqual([]);
  });
});
