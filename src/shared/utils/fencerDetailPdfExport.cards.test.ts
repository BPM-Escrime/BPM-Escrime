// @vitest-environment jsdom
/** PDF de la fiche d'un tireur : carton sans motif « groupe à compléter » (ADR-0104 § 6) */
import { describe, it, expect, vi } from 'vitest';
import { exportFencerDetailPDF } from './fencerDetailPdfExport';

const exportPdf = vi.fn(async (_html: string) => {});
vi.mock('../platform/platforms', async original => ({
  ...(await original<object>()),
  defaultPlatform: { exportPdf: (html: string) => exportPdf(html) },
}));

describe('exportFencerDetailPDF : cartons', () => {
  it('motif nul : « groupe à compléter »', async () => {
    await exportFencerDetailPDF(
      { fencerId: 'f', fencerLastName: 'Dupont', fencerFirstName: 'A' } as never,
      [
        {
          matchId: 'm',
          number: 1,
          opponentId: 'o',
          side: 'A',
          scoreA: null,
          scoreB: null,
          status: 'finished',
          startTime: null,
          endTime: null,
          duration: null,
          touches: [],
          cards: [
            {
              id: 'c',
              cardType: 'yellow',
              reason: null,
              cardGroup: null,
              timestamp: '2026-12-23T10:00:00.000Z',
              pointsAwarded: 0,
              resultingExclusion: false,
            },
          ],
        } as never,
      ],
      { title: 'T', weapon: 'E', date: new Date('2026-12-23') } as never,
      {}
    );
    expect(exportPdf.mock.calls[0][0]).toContain('groupe à compléter');
  });
});
