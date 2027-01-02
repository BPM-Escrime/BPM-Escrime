/**
 * Feuilles artistiques (docs/adr/0092) : contenu, échappement, portée, incidents tranchés.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  generateArtisticHTML,
  artisticFileName,
  type ArtisticBallotLabels,
  type ArtisticReportData,
  exportArtisticToPDF,
  outputArtisticBook,
  saveArtisticHTML,
} from './artisticPdf';
import { setPdfTranslator } from './core';
import { escapeHtml } from '../escapeHtml';
import { printHTML, savePDF } from './output';

vi.mock('./output', () => ({ savePDF: vi.fn(), printHTML: vi.fn() }));
const saveFile = vi.hoisted(() => vi.fn(async (_request: unknown) => true));
const desktop = vi.hoisted(() => ({
  countHtmlPages: undefined as undefined | (() => Promise<number>),
}));
vi.mock('../../platform/platforms', () => ({ defaultPlatform: { saveFile, desktop } }));

const NO_MARKS = { phrases: [], criteria: {} };
const row = (over: Partial<ArtisticReportData['rows'][number]> = {}) => ({
  rank: 1,
  performanceId: 'a',
  order: 2,
  title: '<script>alert(1)</script>',
  fencerIds: ['f1'],
  participants: ['Léa Dupont'],
  status: 'published',
  scoreStatus: 'complete' as const,
  provisional: false,
  meanN1: 7.5,
  meanN2: 8,
  meanTotal: 15.5,
  penalties: [],
  penaltyTotal: 1,
  final: 14.5,
  tieReason: null,
  juryRequired: false,
  programs: [
    {
      program: 'single' as const,
      score: 15.5,
      dropped: ['j3'],
      judges: [
        { judgeId: 'j1', status: 'complete' as const, n1: 7, n2: 8, total: 15, ballot: NO_MARKS },
        {
          judgeId: 'j3',
          status: 'incomplete' as const,
          n1: null,
          n2: null,
          total: null,
          ballot: NO_MARKS,
        },
      ],
    },
  ],
  incidents: [
    {
      incidentId: 'inc:single:p1:out_of_bounds',
      program: 'single' as const,
      phraseId: 'p1',
      reason: 'out_of_bounds',
      color: 'yellow',
      elapsedMs: 65000,
      reporters: 2,
      outcome: 'accepted' as const,
      points: 1,
      eliminated: false,
    },
  ],
  ...over,
});
const report = (over: Partial<ArtisticReportData> = {}): ArtisticReportData => ({
  competitionTitle: 'Épreuve & co',
  scope: 'published',
  provisional: false,
  rows: [row()],
  ...over,
});
const now = new Date('2026-01-02T10:00:00Z');

describe('feuilles artistiques', () => {
  it('échappe titres et épreuve, jamais de balise injectée', () => {
    for (const k of ['order', 'ranking', 'detail', 'deliberation'] as const) {
      const html = generateArtisticHTML(k, report(), { now });
      expect(html).not.toContain('<script>alert');
      expect(html).toContain('Épreuve &amp; co');
    }
  });
  it('classement : rang, note finale, mention provisoire', () => {
    const html = generateArtisticHTML('ranking', report({ provisional: true }), { now });
    expect(html).toContain('<b>14.5</b>');
    expect(html).toContain('Résultat provisoire');
    expect(html).toContain('<td>7.5</td><td>8</td><td>15.5</td><td>1</td>');
    const tie = generateArtisticHTML(
      'ranking',
      report({ rows: [row({ tieReason: 'n1', juryRequired: true, scoreStatus: 'incomplete' })] }),
      { now }
    );
    expect(tie).toContain('Départage : n1');
    expect(tie).toContain('Décision du jury requise');
    expect(tie).toContain('Incomplète');
  });
  it('mention provisoire sur toutes les feuilles de notes, jamais sur l’ordre', () => {
    const r = report({ provisional: true });
    for (const k of ['ranking', 'detail', 'deliberation'] as const)
      expect(generateArtisticHTML(k, r, { now })).toContain('Résultat provisoire');
    expect(generateArtisticHTML('order', r, { now })).not.toContain('Résultat provisoire');
  });
  it('Kata : un tableau par passage, nom traduit, note de l’autre passage en tiret', () => {
    const judge = { judgeId: 'j1', status: 'complete' as const, ballot: NO_MARKS };
    const kata = row({
      programs: [
        {
          program: 'run1' as const,
          score: 72.5,
          dropped: [],
          judges: [{ ...judge, n1: 72.5, n2: null, total: 72.5 }],
        },
        {
          program: 'run2' as const,
          score: 20,
          dropped: [],
          judges: [{ ...judge, n1: null, n2: 20, total: 20 }],
        },
      ],
      incidents: [{ ...row().incidents[0], program: 'run1' as const, phraseId: 'c2' }],
    });
    const rules = {
      name: 'Kata',
      revision: null,
      reasonLabels: {},
      componentMax: { n1: 75, n2: 25 },
    };
    const data = report({ rows: [kata], rules } as never);
    const programLabel = (p: string) => (p === 'run1' ? 'Technique <1>' : 'Engagement');
    const detail = generateArtisticHTML('detail', data, { now, programLabel });
    expect(detail).toContain('Technique &lt;1&gt; ·');
    expect(detail).toContain('Engagement ·');
    expect(detail).toContain('N1 /75');
    expect(detail).toContain('N2 /25');
    expect(detail).toMatch(/<td>72\.5<\/td><td>(—|–|-)<\/td>/);
    expect(generateArtisticHTML('deliberation', data, { now, programLabel })).toContain(
      '<td>Technique &lt;1&gt;</td>'
    );
    expect(generateArtisticHTML('detail', data, { now })).toContain('run1 ·');
  });
  it('aucun arrondi caché : deux décimales à l’affichage, valeur du calcul intacte', () => {
    const html = generateArtisticHTML('ranking', report({ rows: [row({ final: 14.4567 })] }), {
      now,
    });
    expect(html).toContain('<b>14.46</b>');
    expect(html).not.toContain('14.4567');
  });
  it('ordre de passage : trié par passage, sans note', () => {
    const html = generateArtisticHTML(
      'order',
      report({ rows: [row({ order: 3, title: 'C' }), row({ order: 1, title: 'A' })] }),
      { now }
    );
    expect(html.indexOf('>A<')).toBeLessThan(html.indexOf('>C<'));
    expect(html).not.toContain('14.5');
  });
  it('ordre de passage : état traduit par l’écran, échappé, jamais le code ; aucune portée annoncée (docs/adr/0092 § 5)', () => {
    const r = report({
      scope: 'order',
      rows: [row({ order: 1, status: 'planned' }), row({ order: 2, status: 'running' })],
    });
    const labels: Record<string, string> = { planned: 'Prévue', running: '<b>En cours' };
    const html = generateArtisticHTML('order', r, { now, statusLabel: s => labels[s] });
    expect(html).toContain('<td>Prévue</td>');
    expect(html).toContain('<td>&lt;b&gt;En cours</td>');
    expect(html).not.toMatch(/planned|running|Résultats validés|Résultats publiés/);
  });
  it('ordre de passage à deux programmes : une liste par programme, nommée, dans l’ordre du rapport (docs/adr/0128 § 6)', () => {
    const at = (program: 'run1' | 'run2', order: number, title: string, status: string) =>
      row({ program, order, title, status });
    const r = report({
      scope: 'order',
      rows: [
        at('run1', 1, 'A', 'finished'),
        // Numéros égaux : le départage est celui du domaine
        at('run1', 2, 'C', 'finished'),
        at('run1', 2, 'B', 'finished'),
        at('run2', 1, 'B', 'running'),
        at('run2', 2, 'A', 'planned'),
      ],
    });
    const html = generateArtisticHTML('order', r, { now, programLabel: p => `<i>${p}` });
    const lists = html.split('<h2>').slice(1);
    expect(lists.map(l => l.slice(0, l.indexOf('</h2>')))).toEqual([
      '&lt;i&gt;run1',
      '&lt;i&gt;run2',
    ]);
    const cells = lists.map(l =>
      [...l.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><td>.*?<\/td><td>(.*?)<\/td><\/tr>/g)].map(
        m => m.slice(1).join(' ')
      )
    );
    expect(cells).toEqual([
      ['1 A finished', '2 C finished', '2 B finished'],
      ['1 B running', '2 A planned'],
    ]);
    expect(html).not.toContain('14.5');
  });
  it('ordre de passage : une seule liste sans titre à un programme, ses en-têtes même vide', () => {
    for (const rows of [[row()], []]) {
      const html = generateArtisticHTML('order', report({ scope: 'order', rows }), { now });
      expect(html.match(/<table/g)).toHaveLength(1);
      expect(html).not.toContain('<h2>');
    }
  });
  it('détail : note écartée et incomplète signalées, absent = tiret', () => {
    const html = generateArtisticHTML('detail', report(), { now });
    expect(html).toContain('Note écartée');
    expect(html).toContain('Incomplète');
    expect(html).toContain('<td>—</td>');
  });
  it('PV : incident tranché avec libellé du motif, temps m:ss', () => {
    const html = generateArtisticHTML('deliberation', report(), {
      now,
      reasonLabel: c => `Motif ${c}`,
    });
    expect(html).toContain('Motif out_of_bounds');
    expect(html).toContain('1:05');
    expect(html).toContain('Retenu');
  });
  it('PV vide : message', () => {
    expect(
      generateArtisticHTML('deliberation', report({ rows: [row({ incidents: [] })] }), { now })
    ).toContain('Aucun incident tranché');
  });
  it('profil /20 (ADR-0124) : feuille classement réutilisée, technique et artistique', () => {
    const html = generateArtisticHTML(
      'ranking',
      report({ provisional: true, rows: [row({ meanN1: 4.25, meanN2: 13.5, final: 17.75 })] }),
      { now }
    );
    expect(html).toContain('4.25');
    expect(html).toContain('13.5');
    expect(html).toContain('17.75');
  });

  it('nom de fichier assaini', () => {
    expect(artisticFileName('ranking', report())).toMatch(/^Classement-artistique_.*\.pdf$/);
  });

  it('A12 : règlement personnalisé, nom, révision et libellés sur ses feuilles, échappés', () => {
    const rules = {
      name: 'Open <b>club</b>',
      revision: 3,
      reasonLabels: { out_of_bounds: 'Sortie & retour' },
    };
    const reasonLabel = () => 'libellé traduit';
    for (const k of ['order', 'ranking', 'detail', 'deliberation'] as const) {
      const html = generateArtisticHTML(k, report({ rules }), { now, reasonLabel });
      expect(html).toContain('Règlement : Open &lt;b&gt;club&lt;/b&gt; — révision 3');
      expect(html).not.toContain('Officiel');
    }
    const minutes = generateArtisticHTML('deliberation', report({ rules }), { now, reasonLabel });
    expect(minutes).toContain('<td>Sortie &amp; retour</td>');
    expect(minutes).not.toContain('libellé traduit');
  });

  it('Chorégraphie r2 : N1 /20, N2 /10, pénalité de durée décidée au procès-verbal', () => {
    const rules = {
      name: 'Chorégraphie',
      revision: null,
      reasonLabels: {},
      componentMax: { n1: 20, n2: 10 },
    };
    const penalties = [
      {
        id: 'time:over_duration',
        points: 2,
        eliminated: false,
        reason: 'over_duration',
        color: 'red' as const,
      },
      { id: 'pen_1', points: 4, eliminated: false },
    ];
    const data = report({ rules, rows: [row({ incidents: [], penalties })] });
    const opts = { now, reasonLabel: (c: string) => `Motif ${c}` };
    for (const k of ['ranking', 'detail'] as const) {
      const html = generateArtisticHTML(k, data, opts);
      expect(html).toContain('<th>N1 /20</th><th>N2 /10</th>');
    }
    const minutes = generateArtisticHTML('deliberation', data, opts);
    expect(minutes).toMatch(/Motif over_duration<\/td><td>red<\/td>.*Retenu<\/td><td>2<\/td>/s);
    expect(minutes.match(/Retenu/g)).toHaveLength(1);
    expect(generateArtisticHTML('ranking', report(), { now })).toContain('<th>N1</th><th>N2</th>');
  });

  it('PV : les pénalités de durée décidées viennent après les incidents', () => {
    const penalties = [
      {
        id: 'time:over_duration',
        points: 2,
        eliminated: false,
        reason: 'over_duration',
        color: 'red' as const,
      },
    ];
    const html = generateArtisticHTML('deliberation', report({ rows: [row({ penalties })] }), {
      now,
      reasonLabel: c => `Motif ${c}`,
    });
    const incident = html.indexOf('Motif out_of_bounds');
    expect(incident).toBeGreaterThan(-1);
    expect(html.indexOf('Motif over_duration')).toBeGreaterThan(incident);
  });

  it('officiel générique : nom sans révision ; profil publié : aucune ligne ajoutée', () => {
    const rules = { name: 'FFE v4.1', revision: null, reasonLabels: {} };
    const html = generateArtisticHTML('ranking', report({ rules }), { now });
    expect(html).toContain('Règlement : FFE v4.1</div>');
    expect(generateArtisticHTML('ranking', report({ rules: null }), { now })).not.toContain(
      'Règlement :'
    );
  });
});

describe('feuille « bulletin » (docs/adr/0092 § 3, 0127 § 14)', () => {
  type Judge = ArtisticReportData['rows'][number]['programs'][number]['judges'][number];
  const labels: ArtisticBallotLabels = {
    criterion: id => `C:${id}`,
    difficulty: id => `D:${id}`,
    element: () => undefined,
    cell: id => `Cellule ${id}`,
    nextCell: (_p, id) => (id === 'c2' ? 'Cellule c1' : undefined),
    fault: id => `F:${id}`,
  };
  const judge = (over: Partial<Judge> = {}): Judge => ({
    judgeId: 'j1',
    status: 'complete',
    n1: 7,
    n2: 8,
    total: 22,
    ballot: {
      phrases: [
        { phraseId: 'p1', difficulty: 'advanced', mark: 8.5 },
        { phraseId: 'p2', difficulty: 'simple', mark: 0, missing: true },
        { phraseId: 'p3', difficulty: 'simple', mark: null },
      ],
      criteria: { story: 6, space: null },
    },
    ...over,
  });
  const withJudges = (judges: readonly Judge[], program = 'single', dropped: string[] = []) =>
    report({
      rows: [row({ programs: [{ program: program as 'single', score: 1, dropped, judges }] })],
    });
  const html = (data: ArtisticReportData, opts: object = {}) =>
    generateArtisticHTML('ballot', data, { now, judgeId: 'j1', ballotLabels: labels, ...opts });
  const cells = (text: string) =>
    // Sans quantificateur imbriqué : pas de retour arrière exponentiel (CodeQL)
    text
      .split('<tr>')
      .slice(1)
      .map(row => row.split('</tr>')[0])
      .filter(row => row.startsWith('<td>'))
      .map(row => [...row.matchAll(/<td>(.*?)<\/td>/g)].map(c => c[1]));

  it('une ligne par phrase, puis les critères et le total ; absent = tiret, manquante signalée', () => {
    const out = html(withJudges([judge()]));
    expect(cells(out)).toEqual([
      ['1', 'D:advanced', '8.5'],
      ['2', 'D:simple', '0 (manquante)'],
      ['3', 'D:simple', '—'],
      ['C:story', '6'],
      ['C:space', '—'],
      ['7', '8', '22', ''],
    ]);
    expect(out).toContain('Juge : <b>j1</b>');
    expect(out).toMatch(/Bulletin d.{1,6}un juge<\/h1>/);
  });

  it('un seul juge : rien de ses pairs, ni carton, ni note finale de la prestation', () => {
    const peer = judge({ judgeId: 'j2', total: 99.25 });
    const out = html(withJudges([judge(), peer]), { reasonLabel: () => 'MOTIF' });
    expect(out).not.toMatch(/j2|99\.25|MOTIF|out_of_bounds|14\.5/);
  });

  it('note écartée et bulletin incomplet signalés', () => {
    const none = judge({ status: 'incomplete', n1: null, n2: null, total: null, ballot: NO_MARKS });
    expect(cells(html(withJudges([none], 'single', ['j1'])))).toEqual([
      ['—', '—', '—', 'Incomplète · Note écartée'],
    ]);
  });

  it('règlement à grille de phrase : une colonne par critère, la note en est la somme rendue', () => {
    const phrases = [
      { phraseId: 'p1', difficulty: 'simple' as const, mark: 5, marks: { a: 2, b: 3 } },
      { phraseId: 'p2', difficulty: 'simple' as const, mark: 0, missing: true },
    ];
    const out = html(withJudges([judge({ ballot: { phrases, criteria: {} } })]));
    expect(out).toContain('<th>C:a</th><th>C:b</th><th>Note</th>');
    expect(cells(out).slice(0, 2)).toEqual([
      ['1', 'D:simple', '2', '3', '5'],
      ['2', 'D:simple', '—', '—', '0 (manquante)'],
    ]);
  });

  it('éléments annoncés : nom de l’élément et niveau en %, sans difficulté', () => {
    const phrases = [
      { phraseId: 'e1', difficulty: 'simple' as const, mark: 70 },
      { phraseId: 'e2', difficulty: 'simple' as const, mark: null },
    ];
    const out = html(withJudges([judge({ ballot: { phrases, criteria: {} } })]), {
      ballotLabels: { ...labels, element: (p: string, id: string) => `${p}/${id}` },
    });
    expect(out).not.toContain('Difficulté');
    expect(cells(out).slice(0, 2)).toEqual([
      ['a/e1', '70 %'],
      ['a/e2', '—'],
    ]);
  });

  it('Kata, passage 1 : une ligne par cellule, une colonne par passe', () => {
    const ballot = {
      phrases: [],
      criteria: {},
      cells: [
        { cellId: 'c1', passes: [{ faults: { form: 2, posture: 1 } }, { missed: true }] },
        { cellId: 'c2', passes: [{}, null] },
        { cellId: 'c3', passes: [{}] },
      ],
    };
    const out = html(withJudges([judge({ ballot })], 'run1'), {
      programLabel: () => 'Passage <1>',
    });
    expect(out).toContain('<h3>Passage &lt;1&gt;</h3>');
    expect(out).toContain('<th>Cellule</th><th>Passe 1</th><th>Passe 2</th>');
    expect(cells(out).slice(0, 3)).toEqual([
      ['Cellule c1', 'F:form ×2, F:posture ×1', 'Passe manquée'],
      ['Cellule c2', 'Sans faute', '—'],
      ['Cellule c3', 'Sans faute', ''],
    ]);
  });

  it('Kata, passage 2 : critères et connexion ; non évalué, pas encore notée, rien à noter', () => {
    const cell = (cellId: string, connection?: number | 'not_assessed' | null) => ({
      cellId,
      marks: { flow: 3 },
      ...(connection === undefined ? {} : { connection }),
    });
    const ballot = {
      phrases: [],
      criteria: {},
      cells: [cell('c1', null), cell('c2', -1), cell('c3', 'not_assessed'), cell('c4')],
    };
    const out = html(withJudges([judge({ ballot })], 'run2'));
    expect(cells(out).slice(0, 4)).toEqual([
      ['Cellule c1', '3', '—'],
      ['Cellule c2', '3', '-1 → Cellule c1'],
      ['Cellule c3', '3', 'Non évalué'],
      ['Cellule c4', '3', ''],
    ]);
  });

  it('juge non choisi ou absent du rapport : aucun bulletin', () => {
    for (const judgeId of [undefined, 'j9']) {
      const out = html(withJudges([judge()]), { judgeId });
      expect(out).toContain('Aucun bulletin de ce juge.');
      expect(cells(out)).toEqual([]);
    }
  });

  it('mention provisoire, règlement, portée ; toute donnée échappée, sans libellés aussi', () => {
    const rules = {
      name: 'Club',
      revision: 2,
      reasonLabels: {},
      componentMax: { n1: 20, n2: 10 },
    };
    const evil = judge({
      judgeId: '<i>',
      ballot: {
        phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 1, marks: { '<b>': 1 } }],
        criteria: { '<u>': 1 },
        cells: [{ cellId: '<s>', passes: [{ faults: { '<q>': 1 } }] }],
      },
    });
    const out = html(
      { ...withJudges([evil]), rules, provisional: true },
      { judgeId: '<i>', ballotLabels: undefined }
    );
    expect(out).toContain('Résultat provisoire');
    expect(out).toContain('Règlement : Club — révision 2');
    expect(out).toContain('Résultats publiés');
    expect(out).toContain('<th>N1 /20</th><th>N2 /10</th>');
    expect(out).not.toMatch(/<(i|b|u|s|q|script)>(?!&lt;)/);
    expect(out).toContain('&lt;b&gt;');
  });

  it('export : le nom proposé porte le numéro du juge', async () => {
    await exportArtisticToPDF('ballot', report(), { judgeId: 'J1' });
    expect(savePDF).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringMatching(/^Bulletin_J1_.*\.pdf$/)
    );
  });

  it('nom de fichier : porte le juge', () => {
    expect(artisticFileName('ballot', report(), 'J1')).toMatch(/^Bulletin_J1_.*\.pdf$/);
    expect(artisticFileName('detail', report(), 'J1')).not.toContain('J1');
  });
});

describe('HTML et logo (docs/adr/0128 § 5)', () => {
  const KINDS = ['order', 'ranking', 'detail', 'deliberation', 'ballot'] as const;
  const logo = 'data:image/png;base64,AA';
  const now = new Date('2027-01-02T12:00:00Z');

  it.each(KINDS)('%s : logo du poste, s’il existe', kind => {
    const withLogo = generateArtisticHTML(kind, report(), { logo, now });
    expect(withLogo).toContain(`<img class="doc-header-logo" src="${logo}"`);
    for (const none of [
      undefined,
      null,
      '',
      'https://exemple.org/suivi.png',
      'javascript:alert(1)',
    ])
      expect(generateArtisticHTML(kind, report(), { logo: none, now })).not.toContain('<img');
    expect(generateArtisticHTML(kind, report(), { logo: 'data:image/png,"><b>' })).not.toContain(
      '"><b>'
    );
  });

  it.each(KINDS)(
    '%s : même générateur, page autonome, rien à charger ni à exécuter',
    async kind => {
      saveFile.mockClear();
      const opts = { logo, now, judgeId: 'j1' };
      await saveArtisticHTML(kind, report(), opts);
      const html = generateArtisticHTML(kind, report(), opts);
      expect(saveFile).toHaveBeenCalledWith({
        suggestedName: artisticFileName(kind, report(), 'j1').replace(/\.pdf$/, '.html'),
        filters: [{ name: 'HTML', extensions: ['html'] }],
        content: html,
        mimeType: 'text/html;charset=utf-8',
      });
      expect(html).toContain('<meta charset="UTF-8">');
      expect(html).not.toMatch(/https?:|<link|<script|@import|url\(/i);
    }
  );

  it('noms complets compris : document du DT', () => {
    for (const kind of ['order', 'ranking'] as const)
      expect(generateArtisticHTML(kind, report())).toContain('Léa Dupont');
  });
});

describe('fiche d’une prestation (docs/adr/0092 § 3, 0128 § 7)', () => {
  const data = report({
    provisional: true,
    rows: [
      row({ title: 'Duel', rank: 3 }),
      row({ performanceId: 'b', order: 5, title: 'Trio', rank: null }),
    ],
  });
  const section = (html: string, title: string) =>
    html.split('<section').find(s => s.includes(`. ${title}</h2>`))!;

  it('une prestation seule, avec son rang dans la portée ; sans rang : un tiret', () => {
    const html = generateArtisticHTML('detail', data, { now, performanceId: 'a' });
    expect(html).toContain('2. Duel');
    expect(html).not.toContain('Trio');
    expect(html).toContain('Rang : <b>3</b>');
    expect(html).toContain('Résultats publiés');
    expect(html).toContain('Résultat provisoire');
    expect(generateArtisticHTML('detail', data, { now, performanceId: 'b' })).toContain(
      'Rang : <b>—</b>'
    );
  });

  it('option : sans choix, toutes les prestations, feuille inchangée, sans rang', () => {
    const all = generateArtisticHTML('detail', data, { now });
    expect(all).toContain('2. Duel');
    expect(all).toContain('5. Trio');
    expect(all).not.toContain('Rang');
    expect(generateArtisticHTML('detail', data, { now, performanceId: '' })).toBe(all);
  });

  it('secret des notes : rien de plus que la feuille `detail`, le rang excepté', () => {
    const all = section(generateArtisticHTML('detail', data, { now }), 'Duel');
    const one = section(generateArtisticHTML('detail', data, { now, performanceId: 'a' }), 'Duel');
    const inner = (s: string) => s.split('</section>')[0];
    expect(inner(one).replace('Rang : <b>3</b> — ', '')).toBe(inner(all));
    expect(one).not.toContain('out_of_bounds');
    expect(one).not.toContain('Léa Dupont');
  });

  it('prestation absente du rapport : aucune note d’une autre', () => {
    const html = generateArtisticHTML('detail', data, { now, performanceId: 'x' });
    expect(html).toContain('Aucune donnée à exporter');
    expect(html).not.toContain('<section');
  });

  it('la fiche garde le titre et le nom de fichier de `detail`', async () => {
    const title = (html: string) => html.match(/<title>(.*?)<\/title>/)![1];
    await exportArtisticToPDF('detail', data, { now, performanceId: 'a' });
    const [html, name] = vi.mocked(savePDF).mock.lastCall!;
    expect(name).toBe(artisticFileName('detail', data));
    expect(title(html)).toBe(title(generateArtisticHTML('detail', data, { now })));
  });

  it('les autres feuilles ignorent le choix', () => {
    for (const kind of ['order', 'ranking', 'deliberation'] as const)
      expect(generateArtisticHTML(kind, data, { now, performanceId: 'a' })).toBe(
        generateArtisticHTML(kind, data, { now })
      );
  });
});

describe('dossier complet (docs/adr/0092 § 3, 0128 § 7)', () => {
  const logo = 'data:image/png;base64,AA';
  const order = report({
    scope: 'order',
    rows: [row({ title: 'À venir', order: 9, status: 'planned' })],
  });
  const results = report({ provisional: true, rows: [row({ title: 'Duel' })] });
  const optsOf = (kind: string) => ({
    now,
    logo,
    programLabel: (p: string) => `${kind}:${p}`,
  });
  const bodyOf = (html: string) => html.split('<body>')[1].split('</body>')[0].trim();
  const outputs = async (): Promise<string[]> => {
    for (const fn of [savePDF, printHTML, saveFile]) vi.mocked(fn).mockClear();
    for (const action of ['pdf', 'print', 'html'] as const)
      await outputArtisticBook(action, order, results, optsOf);
    return [
      vi.mocked(savePDF).mock.calls[0][0],
      vi.mocked(printHTML).mock.calls[0][0],
      (saveFile.mock.calls[0][0] as { content: string }).content,
    ];
  };

  it('réunit ordre, classement, notes détaillées et procès-verbal, dans cet ordre, tels quels', async () => {
    for (const html of await outputs()) {
      const positions = (['order', 'ranking', 'detail', 'deliberation'] as const).map(kind =>
        html.indexOf(
          bodyOf(generateArtisticHTML(kind, kind === 'order' ? order : results, optsOf(kind)))
        )
      );
      expect(positions.every(p => p > 0)).toBe(true);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
      expect(html.split('class="doc-header"')).toHaveLength(5);
    }
  });

  it('assembleur commun : page de garde, sommaire des quatre feuilles, une page chacune ; jamais un bulletin', async () => {
    for (const html of await outputs()) {
      expect(html).toContain('class="book-cover"');
      expect(html).toContain(`<img class="book-logo" src="${logo}"`);
      const toc = [...html.matchAll(/book-toc-title">([^<]*)</g)].map(m => m[1]);
      expect(toc).toEqual([
        'Ordre de passage',
        'Classement artistique',
        'Notes détaillées par juge',
        'Procès-verbal des cartons',
      ]);
      expect(html.split('<div class="full-export-break">')).toHaveLength(5);
      expect(html).not.toMatch(/https?:|<link|<script|@import|url\(/i);
    }
  });

  it('PDF : le sommaire porte les numéros de page comptés par le bureau', async () => {
    desktop.countHtmlPages = async () => 1;
    vi.mocked(savePDF).mockClear();
    await outputArtisticBook('pdf', order, results, optsOf);
    desktop.countHtmlPages = undefined;
    const html = vi.mocked(savePDF).mock.calls[0][0];
    expect([...html.matchAll(/class="book-toc-page">Page (\d+)</g)].map(m => m[1])).toEqual([
      '2',
      '3',
      '4',
      '5',
    ]);
  });

  it('page de garde : le titre de l’épreuve', async () => {
    const [html] = await outputs();
    const cover = html.split('class="book-cover">')[1].split('</div>')[0];
    expect(cover).toContain(`<h1>${escapeHtml(results.competitionTitle)}</h1>`);
  });

  it('impression et HTML : sommaire sans numéros de page, même avec le compteur actif', async () => {
    const count = vi.fn(async () => 1);
    desktop.countHtmlPages = count;
    const [, printed, saved] = await outputs();
    desktop.countHtmlPages = undefined;
    for (const html of [printed, saved]) expect(html).not.toContain('class="book-toc-page"');
    // seul le PDF (première des trois sorties) fait compter les pages
    expect(count.mock.calls).toHaveLength(5);
  });

  it('l’ordre de passage vient de son rapport, les notes de la portée choisie', async () => {
    const [, sheetOrder, ...notes] = (await outputs())[0].split('<div class="full-export-break">');
    expect(sheetOrder).toContain('À venir');
    expect(sheetOrder).not.toContain('Duel');
    for (const sheet of notes) {
      expect(sheet).toContain('Résultats publiés');
      expect(sheet).toContain('Résultat provisoire');
      expect(sheet).not.toContain('À venir');
    }
  });

  it('page de garde : un logo qui n’est pas une image intégrée est ignoré, rien du réseau', async () => {
    vi.mocked(printHTML).mockClear();
    await outputArtisticBook('print', order, results, () => ({
      now,
      logo: 'https://example.org/logo.png',
    }));
    const html = vi.mocked(printHTML).mock.calls[0][0];
    expect(html).toContain('class="book-cover"');
    expect(html).not.toContain('example.org');
    expect(html).not.toContain('class="book-logo"');
  });

  it('libellé du dossier : clé `pdf.*` (docs/adr/0092 § 5)', async () => {
    setPdfTranslator(k => (k === 'pdf.artistic_book' ? 'Complete file' : k));
    await outputArtisticBook('html', order, results, optsOf);
    setPdfTranslator(null);
    const { suggestedName, content } = saveFile.mock.lastCall![0] as {
      suggestedName: string;
      content: string;
    };
    expect(suggestedName).toMatch(/^Complete.file/);
    expect(content).toContain('Complete file — ');
  });

  it('nom proposé : dossier et épreuve, selon la sortie', async () => {
    await outputs();
    const name = vi.mocked(savePDF).mock.calls[0][1];
    expect(name).toMatch(/^Dossier.complet.*preuve.*\.pdf$/);
    expect(saveFile).toHaveBeenCalledWith(
      expect.objectContaining({
        suggestedName: name.replace(/\.pdf$/, '.html'),
        mimeType: 'text/html;charset=utf-8',
      })
    );
  });
});
