import { describe, it, expect } from 'vitest';
import type { ClubMemberReport, ClubMemberStats } from '../types/club';
import { memberStatsToRows } from './clubMemberStatsRows';
import { emptyBodyZoneCounts } from '../domain/club/bodyZones';

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}${JSON.stringify(params)}` : key;
const NO_ZONES = { A: 0, B: 0, C: 0 };
const NO_CARDS = { B: 0, J: 0, R: 0, N: 0, P: 0 };

const stats = (extra: Partial<ClubMemberStats> = {}): ClubMemberStats => ({
  memberId: 'm1',
  bouts: 2,
  victories: 1,
  defeats: 1,
  draws: 0,
  winRate: 0.5,
  touchesScored: 10,
  touchesReceived: 8,
  indice: 2,
  sessions: 1,
  zonesScored: NO_ZONES,
  zonesReceived: NO_ZONES,
  corpsScored: emptyBodyZoneCounts(),
  corpsReceived: emptyBodyZoneCounts(),
  salves: 0,
  salveBouts: 0,
  cards: NO_CARDS,
  cardBouts: 0,
  ...extra,
});

const base = (report: Partial<ClubMemberReport> = {}): ClubMemberReport => ({
  stats: stats(),
  headToHead: [],
  progression: [],
  ...report,
});

const run = (report: ClubMemberReport, remarks?: { date: string; text: string }[]) =>
  memberStatsToRows(
    {
      name: 'DUPONT Léa',
      periodLabel: 'Saison 2026-2027',
      report,
      opponentName: id => `Adv ${id}`,
      remarks,
    },
    t
  );

const titles = (rows: (string | number)[][]) =>
  rows.filter((r, i) => r.length === 1 && (i === 0 || rows[i - 1].length === 0)).map(r => r[0]);

describe('statistiques détaillées d’un membre en lignes (#1872)', () => {
  it('identité, période et bilan', () => {
    const rows = run(base());
    expect(rows[0]).toEqual(['DUPONT Léa']);
    expect(rows[1]).toEqual(['clubStats.period', 'Saison 2026-2027']);
    const i = rows.findIndex(r => r[0] === 'clubStats.section_summary');
    expect(rows[i + 2]).toEqual([2, 1, 1, 0, '50 %', 10, 8, '+2', '', 1]);
  });

  it('sans zone, carton ni combat détaillé : seules les sections renseignées apparaissent', () => {
    const out = titles(run(base()));
    expect(out).toContain('clubStats.section_summary');
    expect(out).not.toContain('clubStats.col_bouts');
    expect(out).not.toContain('clubStats.section_attendance');
    expect(out).not.toContain('clubStats.col_salves');
    expect(out).not.toContain('clubStats.col_cards');
    expect(out).not.toContain('clubStats.head_to_head');
  });

  it('zones du corps : déduction des zones A/B/C et lignes non nulles seulement', () => {
    const rows = run(
      base({
        stats: stats({
          corpsScored: { ...emptyBodyZoneCounts(), M: 2, T: 1 },
          corpsReceived: { ...emptyBodyZoneCounts(), J: 3 },
        }),
      })
    );
    const split = rows.findIndex(r => r[0] === 'fencerDetail.touch_split');
    expect(rows.slice(split + 2, split + 5)).toEqual([
      ['A', 2, 0],
      ['B', 0, 3],
      ['C', 1, 0],
    ]);
    const body = rows.findIndex(r => r[0] === 'clubStats.body_zones_title');
    expect(rows.slice(body + 2, body + 5)).toEqual([
      ['bodyZone.M', 2, 0],
      ['bodyZone.J', 0, 3],
      ['bodyZone.T', 1, 0],
    ]);
    expect(rows.some(r => r[0] === 'bodyZone.B')).toBe(false);
  });

  it('codes retirés (avant-bras, cuisse, pied) : gardés dans l’historique (ADR-0058)', () => {
    const rows = run(
      base({
        stats: stats({
          corpsScored: { ...emptyBodyZoneCounts(), A: 1, C: 2 },
          corpsReceived: { ...emptyBodyZoneCounts(), P: 4 },
        }),
      })
    );
    // Avant-bras, cuisse et pied comptent dans la zone de touche B
    const split = rows.findIndex(r => r[0] === 'fencerDetail.touch_split');
    expect(rows.slice(split + 2, split + 5)).toEqual([
      ['A', 0, 0],
      ['B', 3, 4],
      ['C', 0, 0],
    ]);
    expect(rows).toContainEqual(['bodyZone.A', 1, 0]);
    expect(rows).toContainEqual(['bodyZone.C', 2, 0]);
    expect(rows).toContainEqual(['bodyZone.P', 0, 4]);
  });

  it('salves et cartons : seulement si des combats les ont relevés', () => {
    const rows = run(
      base({
        stats: stats({
          salves: 7,
          salveBouts: 2,
          cards: { ...NO_CARDS, J: 2, P: 1 },
          cardBouts: 2,
        }),
      })
    );
    expect(rows).toContainEqual([2, 7]);
    expect(rows).toContainEqual([
      2,
      'clubStats.cards_detail{"white":0,"yellow":2,"red":0,"black":0,"p":1}',
    ]);
  });

  it('combats, assiduité, face-à-face, progression et remarques', () => {
    const report = base({
      progression: [
        { period: { key: '2026-11' }, stats: stats() },
      ] as ClubMemberReport['progression'],
      headToHead: [
        {
          opponentId: 'o1',
          bouts: 2,
          victories: 1,
          defeats: 1,
          draws: 0,
          touchesScored: 10,
          touchesReceived: 8,
        },
      ],
      timeline: {
        window: 5,
        sessions: [
          {
            sessionId: 's1',
            date: '2026-11-03',
            label: 'Mardi',
            present: true,
            bouts: 2,
            victories: 1,
            defeats: 1,
            draws: 0,
            indice: 2,
            remark: 'Bien',
          },
        ],
        form: [
          {
            boutId: 'b1',
            sessionId: 's1',
            date: '2026-11-03',
            opponentId: 'o1',
            result: 'V',
            touchesScored: 5,
            touchesReceived: 3,
            rollingWinRate: 1,
            rollingIndice: 2,
          },
        ],
      },
    });
    const rows = run(report, [{ date: '2026-11-03', text: 'Solide' }]);
    expect(titles(rows)).toEqual([
      'DUPONT Léa',
      'clubStats.section_summary',
      'fencerDetail.touch_split',
      'clubStats.progression',
      'clubStats.head_to_head',
      'clubStats.col_bouts',
      'clubStats.section_attendance',
      'clubFeedback.remarks',
    ]);
    expect(rows).toContainEqual(['2026-11', 2, 1, 1, 0, '50 %', 10, 8, '+2', '', 1]);
    expect(rows).toContainEqual(['Adv o1', 2, 1, 1, 0, 10, 8]);
    expect(rows).toContainEqual([
      '2026-11-03',
      'Adv o1',
      'clubStats.timeline_win',
      5,
      3,
      '+2',
      '100 %',
      2,
    ]);
    expect(rows).toContainEqual(['2026-11-03', 'Mardi', 'actions.yes', 2, 1, 1, 0, '+2', 'Bien']);
    expect(rows[rows.length - 1]).toEqual(['2026-11-03', '', 'Solide']);
  });
});
