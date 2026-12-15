// @vitest-environment jsdom
/**
 * Tests unitaires - useExport (exportFencersList)
 * BPM - Escrime
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook } from '@testing-library/react';
import { PlatformProvider } from '../platform/PlatformContext';
import { fakePlatform } from '../../shared/platform/testing';
import { useExport } from './useExport';
import { Fencer, Gender, FencerStatus, Competition } from '../../shared/types';
import { ApiError, type BpmClient } from '../../shared/api/client';
import { BpmClientProvider } from '../api/BpmClientContext';

const fencer = (id: string): Fencer => ({
  id,
  ref: Number(id),
  lastName: 'Nom' + id,
  firstName: 'P',
  gender: Gender.MALE,
  nationality: 'FRA',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const competition = { id: 'c1', title: 'Open Test' } as unknown as Competition;

let saveFile: ReturnType<typeof vi.fn>;
let writeContent: ReturnType<typeof vi.fn>;
let showToast: ReturnType<typeof vi.fn>;

beforeEach(() => {
  saveFile = vi.fn(async () => ({ canceled: false, filePath: '/tmp/out.fff' }));
  writeContent = vi.fn(async () => {});
  showToast = vi.fn();
  (window as any).electronAPI = { dialog: { saveFile }, file: { writeContent } };
});

afterEach(() => {
  delete (window as any).electronAPI;
});

const setup = () =>
  renderHook(() =>
    useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void })
  ).result.current;

describe('exportFencersList', () => {
  it('écrit un contenu FFF et notifie le succès', async () => {
    await setup().exportFencersList([fencer('1')], 'fff');
    expect(writeContent).toHaveBeenCalledTimes(1);
    const [, content] = writeContent.mock.calls[0];
    expect(content).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder('iso-8859-1').decode(content).split('\r\n')[0]).toBe(
      'FFF;WIN;COMPETITION;Open Test'
    );
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('FFF'), 'success');
  });

  it('FFF : octets Windows-1252 transmis à l’écriture, accents compris (en-tête WIN)', async () => {
    await setup().exportFencersList([{ ...fencer('1'), firstName: 'Zoé' }], 'fff');
    const [, content] = writeContent.mock.calls[0];
    expect(Array.from(content as Uint8Array)).toContain(0xe9);
    expect(Array.from(content as Uint8Array)).not.toContain(0xc3);
  });

  it('écrit un contenu TXT incluant le titre de la compétition', async () => {
    saveFile.mockResolvedValue({ canceled: false, filePath: '/tmp/out.txt' });
    await setup().exportFencersList([fencer('1')], 'txt');
    const [, content] = writeContent.mock.calls[0];
    expect(content).toContain('Open Test');
    expect(content).toContain('Nombre de tireurs : 1');
  });

  it('n’écrit rien si la boîte de dialogue est annulée', async () => {
    saveFile.mockResolvedValue({ canceled: true, filePath: undefined });
    await setup().exportFencersList([fencer('1')], 'fff');
    expect(writeContent).not.toHaveBeenCalled();
  });

  it('notifie une erreur si l’écriture échoue', async () => {
    writeContent.mockRejectedValue(new Error('disk full'));
    await setup().exportFencersList([fencer('1')], 'fff');
    expect(showToast).toHaveBeenCalledWith('Export des tireurs échoué', 'error');
  });
});

describe('exportResultsXML : publication par le contrat (#1981 lot 4)', () => {
  let call: ReturnType<typeof vi.fn>;
  const client = () =>
    ({ call, query: vi.fn(), subscribe: vi.fn(() => () => {}) }) as unknown as BpmClient;
  const setupWithClient = () =>
    renderHook(
      () =>
        useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <BpmClientProvider client={client()}>{children}</BpmClientProvider>
        ),
      }
    ).result.current;

  beforeEach(() => {
    call = vi.fn(async (_name: string, input: { target: unknown }) => ({
      target: typeof input.target === 'object' ? 'ftp' : 'greg',
      fileName: 'resultats_Open_Test.xml',
    }));
  });

  it('GREG : commande publishResults, sans XML ni window.electronAPI', async () => {
    await setupWithClient().exportResultsXML('greg');
    expect(call).toHaveBeenCalledWith('publishResults', { competitionId: 'c1', target: 'greg' });
    expect((window as any).electronAPI.greg).toBeUndefined();
    expect(showToast).toHaveBeenCalledWith('Résultats envoyés à GREG', 'success');
  });

  it('GREG périodique : aucun toast de succès', async () => {
    await setupWithClient().exportResultsXML('greg-auto');
    expect(call).toHaveBeenCalledWith('publishResults', { competitionId: 'c1', target: 'greg' });
    expect(showToast).not.toHaveBeenCalled();
  });

  it('FTP : coordonnées du dépôt transmises au moteur', async () => {
    const ftp = { url: 'ftp://ftp.club.fr/res', user: 'club', password: 'secret' };
    await setupWithClient().exportResultsXML({ ftp });
    expect(call).toHaveBeenCalledWith('publishResults', {
      competitionId: 'c1',
      target: { ftp },
    });
    expect(showToast).toHaveBeenCalledWith('Résultats envoyés sur le serveur FTP', 'success');
  });

  it('refus du moteur : message pour l’opérateur', async () => {
    call.mockRejectedValue(new ApiError('publication_failed', 'Échec de l’envoi FTP : HTTP 503'));
    const ftp = { url: 'https://depot.club.fr/res', user: '', password: '' };
    await setupWithClient().exportResultsXML({ ftp });
    expect(showToast).toHaveBeenCalledWith('Échec de l’envoi FTP : HTTP 503', 'error');
  });
});

describe('exportResultsXML (#2394, ADR-0021) : XML du moteur (getResultsXml, ADR-0076 décision 5)', () => {
  const XML = '<?xml version="1.0" encoding="UTF-8"?><CompetitionIndividuelle/>';
  const setup = (over: Parameters<typeof fakePlatform>[0] = {}) => {
    const platform = fakePlatform(over);
    const query = vi.fn(async () => ({ content: XML }));
    const client = {
      call: vi.fn(),
      query,
      subscribe: vi.fn(() => () => {}),
    } as unknown as BpmClient;
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <BpmClientProvider client={client}>
        <PlatformProvider platform={platform}>{children}</PlatformProvider>
      </BpmClientProvider>
    );
    const { result } = renderHook(
      () =>
        useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void }),
      { wrapper }
    );
    return { platform, query, exports: result.current };
  };

  it('enregistre le XML du moteur par la plateforme (contenu, nom suggéré) et notifie le succès', async () => {
    const { platform, query, exports } = setup();
    await exports.exportResultsXML('file');
    expect(query).toHaveBeenCalledWith('getResultsXml', { competitionId: 'c1', profile: 'ffe' });
    expect(platform.saveFile).toHaveBeenCalledTimes(1);
    const request = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(request.suggestedName).toBe('Résultats_Open-Test.xml');
    expect(request.content).toBe(XML);
    expect(showToast).toHaveBeenCalledWith('Export XML FFE réussi', 'success');
  });

  it('profil fie (docs/adr/0076) : demandé au moteur, nom suffixé FIE', async () => {
    const { platform, query, exports } = setup();
    await exports.exportResultsXML('file', 'fie');
    expect(query).toHaveBeenCalledWith('getResultsXml', { competitionId: 'c1', profile: 'fie' });
    const request = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(request.suggestedName).toBe('Résultats_Open-Test_FIE.xml');
    expect(showToast).toHaveBeenCalledWith('Export XML FIE réussi', 'success');
  });

  it('refus du moteur : rien n’est enregistré, échec signalé', async () => {
    const { platform, query, exports } = setup();
    query.mockRejectedValue(new ApiError('competition_not_found', 'Épreuve introuvable'));
    await exports.exportResultsXML('file');
    expect(platform.saveFile).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith('Export XML échoué', 'error');
  });

  it('annulation du dialogue (saveFile rend false) : pas de message de succès', async () => {
    const { platform, exports } = setup({ over: { saveFile: vi.fn(async () => false) } });
    await exports.exportResultsXML('file');
    expect(platform.saveFile).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalledWith(expect.anything(), 'success');
  });
});

describe('feuilles de poule : piste calculée sur tout le tour (docs/adr/0064)', () => {
  it('une poule imprimée seule garde la piste qu’elle a parmi les autres', async () => {
    const built = vi.fn(async () => '<html></html>');
    vi.doMock('../../shared/utils/pdfExport/poolPdf', () => ({ buildCombinedPoolsHTML: built }));
    const { buildPoolsPrintHTML } = renderHook(() =>
      useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void })
    ).result.current;
    const pools = [1, 2, 3].map(n => ({ id: `p${n}`, number: n, matches: [] }) as any);
    const remote = { serverUrl: 'https://h', arenaCount: 8, stripStart: 1 };
    await buildPoolsPrintHTML([pools[2]], 1, remote, pools);
    const qrs = (built.mock.calls[0] as unknown[])[5] as Record<string, { strip: number }>;
    expect(qrs.p3.strip).toBe(3);
    vi.doUnmock('../../shared/utils/pdfExport/poolPdf');
  });

  // Heure annoncée par le plan publié (docs/adr/0079 §9) : date et heure imprimées sur la feuille
  it('début annoncé de chaque poule transmis aux feuilles imprimées', async () => {
    const built = vi.fn(async () => '<html></html>');
    vi.doMock('../../shared/utils/pdfExport/poolPdf', () => ({ buildCombinedPoolsHTML: built }));
    const { buildPoolsPrintHTML } = renderHook(() =>
      useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void })
    ).result.current;
    const pools = [1, 2].map(n => ({ id: `p${n}`, number: n, matches: [] }) as any);
    await buildPoolsPrintHTML(pools, 1, undefined, pools, { p1: '2026-12-15T09:00:00.000Z' });
    expect((built.mock.calls[0] as unknown[])[7]).toEqual({ p1: '2026-12-15T09:00:00.000Z' });
    vi.doUnmock('../../shared/utils/pdfExport/poolPdf');
  });
});

describe('exportResults : classement final complet du Centre d’export (docs/adr/0043 F4d, #2823)', () => {
  const read = async () => {
    const blobs: Blob[] = [];
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation(b => {
      blobs.push(b as Blob);
      return 'blob:x';
    });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    return {
      text: async () => {
        create.mockRestore();
        revoke.mockRestore();
        return blobs[0].text();
      },
    };
  };
  const rows = [
    { rank: 1, fencer: fencer('1'), eliminatedAt: 'Finale' },
    { rank: 2, fencer: { ...fencer('2'), status: FencerStatus.ABANDONED }, eliminatedAt: 'Poules' },
    {
      rank: null as unknown as number,
      fencer: { ...fencer('3'), status: FencerStatus.EXCLUDED },
      eliminatedAt: 'Poules',
    },
  ];

  it('CSV : non-qualifiés listés, exclu au bas avec « - »', async () => {
    const out = await read();
    setup().exportResults(rows, 'csv');
    const lines = (await out.text()).split('\n');
    expect(lines.slice(1).map(l => l.split(';').slice(0, 2))).toEqual([
      ['1', 'Nom1'],
      ['2', 'Nom2'],
      ['-', 'Nom3'],
    ]);
  });

  it('JSON : mêmes lignes, statut du tireur inchangé, exclu sans rang (null)', async () => {
    const out = await read();
    setup().exportResults(rows, 'json');
    const { results } = JSON.parse(await out.text());
    expect(results.map((r: { rank: number | null }) => r.rank)).toEqual([1, 2, null]);
    expect(results.map((r: { fencer: Fencer }) => r.fencer.status)).toEqual([
      FencerStatus.CHECKED_IN,
      FencerStatus.ABANDONED,
      FencerStatus.EXCLUDED,
    ]);
  });
});
