/**
 * Feuilles artistiques (docs/adr/0092) : contenu, échappement, portée, incidents tranchés.
 */
import { describe, expect, it } from 'vitest';
import { generateArtisticHTML, artisticFileName, type ArtisticReportData } from './artisticPdf';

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
        { judgeId: 'j1', status: 'complete' as const, n1: 7, n2: 8, total: 15 },
        { judgeId: 'j3', status: 'incomplete' as const, n1: null, n2: null, total: null },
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
    const judge = { judgeId: 'j1', status: 'complete' as const };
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
