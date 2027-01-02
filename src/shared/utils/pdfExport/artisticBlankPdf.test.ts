// @vitest-environment jsdom
/**
 * Feuille `blank`, papier du juge (docs/adr/0092 § 3, 0128 § 8) : règlement et cases vides seulement.
 */
import { describe, expect, it, vi } from 'vitest';
import type { BlankProgram } from '../../domain/artistic/blankSheet';
import {
  artisticFileName,
  exportArtisticToPDF,
  generateArtisticHTML,
  outputArtisticBook,
  printArtisticHTML,
  type ArtisticBallotLabels,
  type ArtisticReportData,
  type ArtisticSheetOptions,
} from './artisticPdf';
import { printHTML, savePDF } from './output';

vi.mock('./output', () => ({ savePDF: vi.fn(), printHTML: vi.fn() }));
vi.mock('../../platform/platforms', () => ({ defaultPlatform: { saveFile: vi.fn() } }));

type Row = ArtisticReportData['rows'][number];
/** Ligne volontairement pleine de notes : aucune ne doit paraître */
const row = (over: Partial<Row> = {}): Row => ({
  rank: 77,
  performanceId: 'a',
  order: 1,
  title: 'Duel',
  fencerIds: ['f1'],
  participants: ['Léa Dupont'],
  status: 'published',
  scoreStatus: 'complete',
  provisional: true,
  meanN1: 71.11,
  meanN2: 72.22,
  meanTotal: 73.33,
  penalties: [],
  penaltyTotal: 74.44,
  final: 75.55,
  tieReason: 'n1',
  juryRequired: true,
  programs: [
    {
      program: 'single',
      score: 76.66,
      dropped: [],
      judges: [
        {
          judgeId: 'J9',
          status: 'complete',
          n1: 77.77,
          n2: 78.88,
          total: 79.99,
          ballot: {
            phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark: 66.66 }],
            criteria: { story: 67.77 },
          },
        },
      ],
    },
  ],
  incidents: [],
  ...over,
});
const report = (over: Partial<ArtisticReportData> = {}): ArtisticReportData => ({
  competitionTitle: 'Coupe',
  scope: 'order',
  provisional: true,
  rows: [row(), row({ performanceId: 'b', order: 2, title: 'Nuit' })],
  ...over,
});
const labels: ArtisticBallotLabels = {
  criterion: id => `Critère ${id}`,
  difficulty: id => `niveau ${id}`,
  element: () => 'élément déclaré',
  cell: id => `Cellule ${id}`,
  nextCell: () => 'suivante',
  fault: id => `Faute ${id}`,
};
const PHRASES: BlankProgram[] = [
  {
    program: 'single',
    phrases: { kind: 'phrase', criteria: [], max: 42 },
    criteria: [{ id: 'story', max: 17 }],
  },
];
const KATA: BlankProgram[] = [
  {
    program: 'run1',
    criteria: [],
    passes: {
      cells: [
        { id: 'c1', max: 12.5, passCount: 2 },
        { id: 'c2', max: 8, passCount: 3 },
      ],
      faults: [{ id: 'form', points: 1.5 }],
    },
  },
  {
    program: 'run2',
    criteria: [],
    cells: { ids: ['c1', 'c2'], criteria: [{ id: 'flow', max: 9 }], connectionMax: 2 },
  },
];
const html = (
  programs = PHRASES,
  over: ArtisticSheetOptions & { none?: boolean } = {},
  data = report()
) =>
  generateArtisticHTML('blank', data, {
    now: new Date('2026-01-02T10:00:00Z'),
    ballotLabels: labels,
    programLabel: p => `Nom ${p}`,
    blank: { programs, withoutPerformance: over.none },
    ...over,
  });
const sheetsOf = (content: string) =>
  [
    ...new DOMParser().parseFromString(content, 'text/html').querySelectorAll('section.blank'),
  ] as HTMLElement[];
const textOf = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const headsOf = (table: Element) => [...table.querySelectorAll('thead th')].map(textOf);
const rowsOf = (table: Element) =>
  [...table.querySelectorAll('tbody tr')].map(r => [...r.children].map(textOf));

describe('feuille papier du juge', () => {
  it('une par prestation, chacune avec son en-tête, son juge et sa signature', () => {
    const sheets = sheetsOf(html());
    expect(sheets.map(s => textOf(s.querySelector('h2')))).toEqual(['1. Duel', '2. Nuit']);
    for (const s of sheets) {
      expect(textOf(s.querySelector('.doc-header'))).toBe('Feuille papier du juge Coupe');
      expect([...s.querySelectorAll('.sign .line')].map(textOf)).toEqual(['Juge :', 'Signature :']);
    }
    expect(html()).toContain('.blank + .blank { page-break-before: always; }');
  });

  it('une prestation choisie : elle seule ; sortie depuis : aucune feuille', () => {
    const [only, ...others] = sheetsOf(html(PHRASES, { performanceId: 'b' }));
    expect(textOf(only.querySelector('h2'))).toBe('2. Nuit');
    expect(others).toEqual([]);
    const gone = html(PHRASES, { performanceId: 'zz' });
    expect(sheetsOf(gone)).toEqual([]);
    expect(gone).toContain('Aucune donnée à exporter');
  });

  it('sans prestation : une seule feuille, prestation à écrire, même sans aucune inscrite', () => {
    for (const data of [report(), report({ rows: [] })]) {
      const sheets = sheetsOf(html(PHRASES, { none: true }, data));
      expect(sheets).toHaveLength(1);
      expect(textOf(sheets[0].querySelector('h2'))).toBe('Prestation :');
      expect(textOf(sheets[0])).not.toMatch(/Duel|Nuit/);
    }
  });

  it('phrases puis critères, maximum de chaque note, cases vides', () => {
    const [phrases, criteria] = sheetsOf(html())[0].querySelectorAll('table');
    expect(headsOf(phrases)).toEqual(['Phrase', 'Difficulté', 'Note /42']);
    expect(rowsOf(phrases)).toEqual(Array.from({ length: 10 }, (_, i) => [String(i + 1), '', '']));
    expect(headsOf(criteria)).toEqual(['Critère', 'Note']);
    expect(rowsOf(criteria)).toEqual([['Critère story /17', '']]);
  });

  it('grille de phrase : une colonne par critère ; élément : niveau en %, sans difficulté', () => {
    const headsFor = (phrases: BlankProgram['phrases']) =>
      headsOf(
        sheetsOf(html([{ program: 'single', criteria: [], phrases }]))[0].querySelector('table')!
      );
    expect(
      headsFor({
        kind: 'phrase',
        max: 10,
        criteria: [
          { id: 'x', max: 3 },
          { id: 'y', max: 4 },
        ],
      })
    ).toEqual(['Phrase', 'Difficulté', 'Critère x /3', 'Critère y /4']);
    expect(headsFor({ kind: 'element', max: 100, criteria: [] })).toEqual([
      'Phrase',
      'Note /100 %',
    ]);
    const elements = sheetsOf(
      html([
        { program: 'single', criteria: [], phrases: { kind: 'element', max: 100, criteria: [] } },
      ])
    )[0].querySelector('table')!;
    expect(rowsOf(elements)).toEqual(Array.from({ length: 10 }, (_, i) => [String(i + 1), '']));
  });

  it('Kata : cellules et passes, puis critères et connexion par cellule', () => {
    const [passes, cells] = sheetsOf(html(KATA))[0].querySelectorAll('table');
    expect(headsOf(passes)).toEqual([
      'Cellule',
      '',
      'Sans faute',
      'Faute form −1.5',
      'Passe manquée',
    ]);
    expect(rowsOf(passes)).toEqual([
      ['Cellule c1 /12.5', 'Passe 1', '', '', ''],
      ['Passe 2', '', '', ''],
      ['Cellule c2 /8', 'Passe 1', '', '', ''],
      ['Passe 2', '', '', ''],
      ['Passe 3', '', '', ''],
    ]);
    expect(headsOf(cells)).toEqual(['Cellule', 'Critère flow /9', 'Connexion /2']);
    expect(rowsOf(cells)).toEqual([
      ['Cellule c1', '', ''],
      ['Cellule c2', '', ''],
    ]);
  });

  it('Kata sans connexion notée : pas de colonne', () => {
    const run2 = { ...KATA[1], cells: { ...KATA[1].cells!, connectionMax: null } };
    expect(html([run2])).not.toContain('Connexion');
  });

  it('deux programmes : même feuille, chaque programme avec son numéro, son juge et sa signature', () => {
    // Portée « order » : une ligne par passage
    const rows = [
      row({ program: 'run1', order: 1 }),
      row({ program: 'run1', order: 2, performanceId: 'b', title: 'Nuit' }),
      row({ program: 'run2', order: 1, performanceId: 'b', title: 'Nuit' }),
      row({ program: 'run2', order: 2 }),
    ];
    const sheets = sheetsOf(html(KATA, {}, report({ rows })));
    expect(sheets.map(s => [...s.querySelectorAll('h2')].map(textOf))).toEqual([
      ['1. Duel — Nom run1', '2. Duel — Nom run2'],
      ['2. Nuit — Nom run1', '1. Nuit — Nom run2'],
    ]);
    expect(sheets[0].querySelectorAll('.sign')).toHaveLength(2);
  });

  it('ni total, ni N1, ni N2 à remplir : les seuls tableaux et lignes sont ceux du juge', () => {
    for (const [programs, tables] of [
      [PHRASES, 2],
      [KATA, 2],
    ] as const) {
      for (const sheet of sheetsOf(html(programs))) {
        expect(textOf(sheet)).not.toMatch(/\btotal\b|\bN[12]\b|somme/i);
        expect(sheet.querySelectorAll('table')).toHaveLength(tables);
        expect([...sheet.querySelectorAll('.line')].map(textOf)).toEqual(
          Array.from({ length: sheet.querySelectorAll('.sign').length }, () => [
            'Juge :',
            'Signature :',
          ]).flat()
        );
      }
    }
  });

  it('aucune note ni donnée saisie, même si le rapport en porte ; ni mention, ni portée', () => {
    for (const none of [false, true]) {
      const text = sheetsOf(html(PHRASES, { none })).map(textOf).join(' ');
      expect(text).not.toMatch(/\d\d\.\d\d|77|J9|Léa|niveau|élément déclaré|suivante/);
      expect(text).not.toMatch(/provisoire|Résultats|Départage|Décision/);
    }
  });

  it('aucune règle dans le générateur : sans règlement fourni, rien à noter', () => {
    const [sheet] = sheetsOf(generateArtisticHTML('blank', report(), {}));
    expect(sheet.querySelectorAll('table')).toHaveLength(0);
  });

  it('règlement : nom et révision sur chaque feuille ; logo du poste ; tout texte échappé', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const content = html(
      [...PHRASES, ...KATA],
      {
        logo: 'data:image/png;base64,AAAA',
        programLabel: () => evil,
        ballotLabels: { ...labels, criterion: () => evil, cell: () => evil, fault: () => evil },
      },
      report({
        competitionTitle: evil,
        rules: { name: evil, revision: 3, reasonLabels: {} },
        rows: [row({ title: evil }), row({ performanceId: 'b', title: evil })],
      })
    );
    const sheets = sheetsOf(content);
    expect(sheets).toHaveLength(2);
    for (const s of sheets) {
      expect(s.querySelectorAll('img')).toHaveLength(1);
      expect(s.querySelector('img')!.className).toBe('doc-header-logo');
      expect(textOf(s.querySelector('.doc-header'))).toContain(`Règlement : ${evil} — révision 3`);
    }
  });

  it('impression et PDF : même feuille, nom proposé', async () => {
    const opts = { blank: { programs: PHRASES }, ballotLabels: labels, now: new Date(0) };
    await printArtisticHTML('blank', report(), opts);
    await exportArtisticToPDF('blank', report(), opts);
    const sheet = generateArtisticHTML('blank', report(), opts);
    expect(printHTML).toHaveBeenCalledWith(sheet);
    expect(savePDF).toHaveBeenCalledWith(sheet, artisticFileName('blank', report()));
    expect(artisticFileName('blank', report())).toMatch(/Feuille.papier.du.juge.*Coupe\.pdf$/);
  });

  it('jamais dans le dossier complet, qui garde ses quatre feuilles', async () => {
    vi.mocked(printHTML).mockClear();
    await outputArtisticBook('print', report(), report());
    expect(vi.mocked(printHTML).mock.calls[0][0]).not.toContain('Feuille papier du juge');
  });
});
