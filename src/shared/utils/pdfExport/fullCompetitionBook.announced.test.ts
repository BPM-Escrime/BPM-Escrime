/**
 * Heure annoncée dans le dossier complet de l'épreuve (docs/adr/0079 §9, amendé pour #2813) :
 * feuilles de poule du tour courant et feuilles de match du tableau principal ; tableaux de
 * classement et consolante sans bloc propre, case blanche ; sans version, rien.
 */
import { describe, it, expect } from 'vitest';
import { fullCompetitionBookItems, type FullCompetitionExportData } from './fullCompetitionBook';
import type { TableauMatchForPDF } from './tableauPdf';
import type { AnnouncedSchedule } from '../../types/eventDay';
import { MatchStatus, type Fencer, type Match, type Pool } from '../../types';

const fencer = (id: string, lastName: string) =>
  ({ id, lastName, firstName: 'X' }) as unknown as Fencer;

function pool(id: string, number: number): Pool {
  const a = fencer(`${id}-a`, 'Alpha');
  const b = fencer(`${id}-b`, 'Bravo');
  const match = {
    id: `${id}-m1`,
    number: 1,
    fencerA: a,
    fencerB: b,
    status: MatchStatus.NOT_STARTED,
  } as unknown as Match;
  return { id, number, fencers: [a, b], matches: [match] } as unknown as Pool;
}

const deMatch = (id: string, round: number): TableauMatchForPDF => ({
  id,
  round,
  position: 1,
  fencerA: { id: `${id}-a`, lastName: 'Alpha', firstName: 'A' },
  fencerB: { id: `${id}-b`, lastName: 'Bravo', firstName: 'B' },
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
});

// Heures locales : les libellés imprimés sont en heure locale
const POOL_START = new Date(2026, 11, 15, 10, 30).toISOString();
const FINAL_START = new Date(2026, 11, 15, 16, 45).toISOString();

const schedule: AnnouncedSchedule = {
  competitionId: 'c',
  version: 2,
  publishedAt: new Date(2026, 11, 15, 8, 0).toISOString(),
  blocks: [
    { id: 'c:pool:1', kind: 'pool', index: 1, strips: [1], start: POOL_START, end: POOL_START },
    { id: 'c:T2', kind: 'tableau', index: 2, strips: [1], start: FINAL_START, end: FINAL_START },
  ],
  event: null,
};

const previous = pool('p-prev', 1);
const current = pool('p-cur', 1);

const data = (extra: Partial<FullCompetitionExportData>): FullCompetitionExportData => ({
  fencers: [],
  pools: [],
  poolRounds: [[previous], [current]],
  overallRanking: [],
  tableauMatches: [deMatch('final', 2)],
  consolationBrackets: [{ id: 'b', name: 'Places 3-4', matches: [deMatch('cons', 2)] }],
  finalResults: [],
  competitionTitle: 'Épreuve',
  ...extra,
});

const htmlOf = (items: ReturnType<typeof fullCompetitionBookItems>, kind: string) =>
  items.filter(i => i.kind === kind).map(i => i.html);

describe('dossier complet : heure annoncée (ADR-0079 §9, #2813)', () => {
  it('feuille de poule du tour courant : date et heure du bloc de sa poule', () => {
    const items = fullCompetitionBookItems(
      data({ announcedSchedule: schedule, announcedPools: [current] })
    );
    const [round1, round2] = htmlOf(items, 'pools');
    expect(round2).toContain('15/12/2026 10:30');
    // Tour clos : les blocs de poule du plan sont ceux du tour courant
    expect(round1).not.toContain('10:30');
  });

  it('feuille de match du tableau principal : heure du tour ; consolante : case blanche', () => {
    const items = fullCompetitionBookItems(
      data({ announcedSchedule: schedule, announcedPools: [current] })
    );
    const [main] = htmlOf(items, 'tableau');
    const [consolation] = htmlOf(items, 'consolation');
    expect(main).toContain('16:45');
    expect(consolation).not.toContain('16:45');
    expect(consolation).toContain('___:___');
  });

  it('sans version publiée : aucune heure', () => {
    const items = fullCompetitionBookItems(data({ announcedSchedule: null }));
    const all = items.map(i => i.html).join('\n');
    expect(all).not.toContain('10:30');
    expect(all).not.toContain('16:45');
    expect(htmlOf(items, 'tableau')[0]).toContain('___:___');
  });
});
