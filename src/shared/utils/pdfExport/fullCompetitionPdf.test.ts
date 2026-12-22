import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const savePDF = vi.hoisted(() => vi.fn(async (_html: string, _name: string) => {}));
vi.mock('./output', async orig => ({ ...(await orig<typeof import('./output')>()), savePDF }));

import {
  exportPoolsAndTableauxNoSignaturePDF,
  exportFullCompetitionPDF,
} from './fullCompetitionPdf';
import { generatePoolHTML } from './poolPdf';
import { generateTableauHTML, type TableauMatchForPDF } from './tableauPdf';
import { buildDefaultTemplate } from '../../types/pdfTemplate.types';
import { MatchStatus, type Pool, type Fencer, type Match, type PoolRanking } from '../../types';

const fencer = (id: string, lastName: string) =>
  ({ id, lastName, firstName: 'X' }) as unknown as Fencer;

function makePool(): Pool {
  const a = fencer('a', 'Alpha');
  const b = fencer('b', 'Bravo');
  const match = {
    id: 'm1',
    fencerA: a,
    fencerB: b,
    status: MatchStatus.NOT_STARTED,
  } as unknown as Match;
  return { id: 'p1', number: 1, fencers: [a, b], matches: [match] } as unknown as Pool;
}

describe('exportPoolsAndTableauxNoSignaturePDF – modèles (#1712)', () => {
  beforeEach(() => {
    savePDF.mockClear();
    vi.stubGlobal('localStorage', { getItem: () => null });
  });

  it('les feuilles de poule gardent leur contenu avec le modèle poule', async () => {
    await exportPoolsAndTableauxNoSignaturePDF({
      pools: [makePool()],
      tableauMatches: [],
      consolationBrackets: [],
      competitionTitle: 'Test',
      poolTemplate: buildDefaultTemplate('pool'),
    });
    expect(savePDF).toHaveBeenCalledTimes(1);
    const html = savePDF.mock.calls[0][0];
    expect(html).toContain('score-grid');
    expect(html).toContain('class="pool-info"');
    expect(html).toContain('class="bout-grid');
    expect(html).not.toContain('ranking-table');
  });

  it('heure annoncée : poule du tour courant et tableau principal, consolante en blanc (ADR-0079 §9, #2813)', async () => {
    const poolStart = new Date(2026, 11, 15, 10, 30).toISOString();
    const finalStart = new Date(2026, 11, 15, 16, 45).toISOString();
    const block = (id: string, kind: 'pool' | 'tableau', index: number, start: string) => ({
      id,
      kind,
      index,
      strips: [1],
      start,
      end: start,
    });
    await exportPoolsAndTableauxNoSignaturePDF({
      pools: [makePool()],
      tableauMatches: [deMatch],
      consolationBrackets: [{ id: 'b', name: 'Places 3-4', matches: [{ ...deMatch, id: 'c1' }] }],
      competitionTitle: 'Test',
      announcedSchedule: {
        competitionId: 'c',
        version: 1,
        publishedAt: poolStart,
        blocks: [block('c:pool:1', 'pool', 1, poolStart), block('c:T2', 'tableau', 2, finalStart)],
        event: null,
      },
      announcedPools: [{ id: 'p1', number: 1 }],
    });
    const html = savePDF.mock.calls[0][0];
    expect(html).toContain('15/12/2026 10:30');
    // Feuille du tableau principal à 16:45, feuille de la consolante en blanc
    expect(html.match(/16:45/g)).toHaveLength(1);
    expect(html).toContain('___:___');
  });

  it('aucun repère OCR dans l’export sans signature', async () => {
    await exportPoolsAndTableauxNoSignaturePDF({
      pools: [makePool()],
      tableauMatches: [],
      consolationBrackets: [],
      competitionTitle: 'Test',
    });
    expect(savePDF.mock.calls[0][0]).not.toContain('class="ocr-corner');
  });
});

const deMatch: TableauMatchForPDF = {
  id: 'd1',
  round: 2,
  position: 1,
  fencerA: { id: 'a', lastName: 'Alpha', firstName: 'A' },
  fencerB: { id: 'b', lastName: 'Bravo', firstName: 'B' },
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
};

describe('modèle PDF d’un autre type ignoré (#1712)', () => {
  it('poule : un modèle « classement » ne vide pas la grille', () => {
    const html = generatePoolHTML(makePool(), {}, buildDefaultTemplate('ranking'));
    expect(html).toContain('class="score-grid"');
  });

  it('tableau : un modèle « classement » ne vide pas les feuilles de match', () => {
    const html = generateTableauHTML([deMatch], 4, 'T', undefined, buildDefaultTemplate('ranking'));
    expect(html).toContain('ALPHA');
  });

  it('poule : titre personnalisé d’un modèle « classement » ignoré', () => {
    const tpl = { ...buildDefaultTemplate('ranking'), customTitle: 'Classement X' };
    expect(generatePoolHTML(makePool(), { title: 'Poule 1' }, tpl)).not.toContain('Classement X');
  });
});

describe('exportFullCompetitionPDF – coins OCR (#1712)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('pas de cadre OCR fixe répété sur toutes les pages du dossier', async () => {
    savePDF.mockClear();
    vi.stubGlobal('localStorage', { getItem: () => null });
    vi.stubGlobal('window', {});
    await exportFullCompetitionPDF({
      fencers: [],
      pools: [makePool()],
      overallRanking: [],
      tableauMatches: [deMatch],
      consolationBrackets: [],
      finalResults: [],
      competitionTitle: 'Open',
    });
    const html = savePDF.mock.calls[0][0];
    expect(html).toContain('<table class="score-grid" style="--mx:');
    expect(html).not.toContain('class="ocr-corner');
  });

  it('classement provisoire : origine du classement général imprimée (#2746)', async () => {
    savePDF.mockClear();
    vi.stubGlobal('localStorage', { getItem: () => null });
    vi.stubGlobal('window', {});
    const ranking = [
      { rank: 1, fencer: fencer('a', 'Alpha'), victories: 1, defeats: 0, index: 5 },
    ] as unknown as PoolRanking[];
    await exportFullCompetitionPDF({
      fencers: [],
      pools: [],
      overallRanking: ranking,
      overallRankingOrigin: [
        {
          kind: 'pools',
          round: 2,
          rounds: 2,
          cumulative: false,
          places: true,
          criteria: 'standard',
        },
      ],
      tableauMatches: [],
      consolationBrackets: [],
      finalResults: [],
      competitionTitle: 'Open',
    });
    expect(savePDF.mock.calls[0][0]).toContain('Classement du tour 2 de poules seul');
  });
});
