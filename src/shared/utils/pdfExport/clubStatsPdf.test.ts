// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import type { ClubMemberReport, ClubMemberStats } from '../../types/club';
import { generateClubLeaderboardHTML, generateClubMemberSheetHTML } from './clubStatsPdf';

const stats = (extra: Partial<ClubMemberStats> = {}): ClubMemberStats =>
  ({
    memberId: 'm1',
    bouts: 10,
    victories: 6,
    defeats: 3,
    draws: 1,
    winRate: 0.6,
    touchesScored: 50,
    touchesReceived: 40,
    indice: 10,
    sessions: 4,
    ...extra,
  }) as ClubMemberStats;
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const opts = { clubName: 'Cercle', periodLabel: 'Saison 2026-2027' };

describe('stats du club en PDF (#1872)', () => {
  it('classement : rang, nom, indice signé, textes échappés', () => {
    const doc = parse(
      generateClubLeaderboardHTML([{ name: '<b>Dupont</b> Léa', stats: stats() }], opts)
    );
    expect(doc.querySelector('.st-club')!.textContent).toBe('Cercle');
    expect(doc.querySelector('.st-meta')!.textContent).toContain('Saison 2026-2027');
    const cells = [...doc.querySelectorAll('tbody td')].map(c => c.textContent);
    expect(cells[0]).toBe('1');
    expect(cells[1]).toBe('<b>Dupont</b> Léa');
    expect(cells).toContain('60 %');
    expect(cells).toContain('+10');
    expect(doc.querySelector('b')).toBeNull();
  });

  it('classement vide : message, pas de tableau', () => {
    const doc = parse(generateClubLeaderboardHTML([], opts));
    expect(doc.querySelector('.st-empty')).not.toBeNull();
    expect(doc.querySelector('table')).toBeNull();
  });

  it('fiche membre : bilan, progression, face-à-face, remarques', () => {
    const report: ClubMemberReport = {
      stats: stats(),
      progression: [{ period: { key: '2026-11' }, stats: stats() }],
      headToHead: [
        {
          opponentId: 'o1',
          bouts: 3,
          victories: 2,
          defeats: 1,
          draws: 0,
          touchesScored: 12,
          touchesReceived: 9,
        },
      ],
    } as unknown as ClubMemberReport;
    const doc = parse(
      generateClubMemberSheetHTML(
        {
          name: 'Léa Dupont',
          report,
          opponentName: id => (id === 'o1' ? 'Paul' : '?'),
          remarks: [{ date: '2026-11-20', text: 'Bien\nContinue' }],
        },
        opts
      )
    );
    expect(doc.querySelector('.st-title')!.textContent).toBe('Léa Dupont');
    expect(doc.querySelectorAll('.st-kpis div')).toHaveLength(4);
    expect(doc.querySelectorAll('.st-table')).toHaveLength(2);
    expect(doc.body.textContent).toContain('Paul');
    expect(doc.querySelectorAll('.st-remark br')).toHaveLength(1);
  });
});
