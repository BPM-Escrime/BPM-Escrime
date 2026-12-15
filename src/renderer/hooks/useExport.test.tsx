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
import type { TableauStageRecord } from '../../shared/domain/tableau/tableauStage';
import { Fencer, Gender, FencerStatus, Competition, type Pool } from '../../shared/types';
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
    await setupWithClient().exportResultsXML([], [], [], 'greg');
    expect(call).toHaveBeenCalledWith('publishResults', { competitionId: 'c1', target: 'greg' });
    expect((window as any).electronAPI.greg).toBeUndefined();
    expect(showToast).toHaveBeenCalledWith('Résultats envoyés à GREG', 'success');
  });

  it('GREG périodique : aucun toast de succès', async () => {
    await setupWithClient().exportResultsXML([], [], [], 'greg-auto');
    expect(call).toHaveBeenCalledWith('publishResults', { competitionId: 'c1', target: 'greg' });
    expect(showToast).not.toHaveBeenCalled();
  });

  it('FTP : coordonnées du dépôt transmises au moteur', async () => {
    const ftp = { url: 'ftp://ftp.club.fr/res', user: 'club', password: 'secret' };
    await setupWithClient().exportResultsXML([], [], [], { ftp });
    expect(call).toHaveBeenCalledWith('publishResults', {
      competitionId: 'c1',
      target: { ftp },
    });
    expect(showToast).toHaveBeenCalledWith('Résultats envoyés sur le serveur FTP', 'success');
  });

  it('refus du moteur : message pour l’opérateur', async () => {
    call.mockRejectedValue(new ApiError('publication_failed', 'Échec de l’envoi FTP : HTTP 503'));
    const ftp = { url: 'https://depot.club.fr/res', user: '', password: '' };
    await setupWithClient().exportResultsXML([], [], [], { ftp });
    expect(showToast).toHaveBeenCalledWith('Échec de l’envoi FTP : HTTP 503', 'error');
  });
});

describe('exportResultsXML (#2394, ADR-0021)', () => {
  it('enregistre le XML par la plateforme (contenu, nom suggéré) et notifie le succès', async () => {
    const platform = fakePlatform();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <PlatformProvider platform={platform}>{children}</PlatformProvider>
    );
    const { result } = renderHook(
      () =>
        useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void }),
      { wrapper }
    );
    await result.current.exportResultsXML([], [], undefined, 'file');
    expect(platform.saveFile).toHaveBeenCalledTimes(1);
    const request = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(request.suggestedName).toBe('Résultats_Open-Test.xml');
    expect(request.content).toContain('<?xml');
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('XML'), 'success');
  });

  it('profil fie (docs/adr/0076) : XML FIE 3.3, nom suffixé FIE', async () => {
    const platform = fakePlatform();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <PlatformProvider platform={platform}>{children}</PlatformProvider>
    );
    const { result } = renderHook(
      () =>
        useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void }),
      { wrapper }
    );
    await result.current.exportResultsXML([], [], undefined, 'file', 'fie');
    const request = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(request.suggestedName).toBe('Résultats_Open-Test_FIE.xml');
    expect(request.content).toContain('<CompetitionIndividuelle Version="3.3"');
    expect(showToast).toHaveBeenCalledWith('Export XML FIE réussi', 'success');
  });

  it('score cible du tableau (ScoreMax) et statut de forfait ; tableaux de classement conservés (#1957)', async () => {
    const platform = fakePlatform();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <PlatformProvider platform={platform}>{children}</PlatformProvider>
    );
    const a = fencer('1');
    const b = fencer('2');
    const match = (
      id: string,
      round: number,
      position: number,
      extra: Record<string, unknown> = {}
    ) => ({
      id,
      round,
      position,
      fencerA: a,
      fencerB: b,
      scoreA: 3,
      scoreB: 5,
      winner: b,
      isBye: false,
      ...extra,
    });
    const tableauMatches = [0, 1, 2, 3].map(i =>
      match(`m${i}`, 8, i, i === 0 ? { specialStatus: { fencerId: a.id, status: 'forfait' } } : {})
    );
    const consolationBrackets = [
      {
        id: 'c5',
        name: 'Tableau 5-8',
        firstPlace: 5,
        matches: [match('c1', 4, 0), match('c2', 4, 1)],
        size: 4,
        isComplete: true,
        sourceRound: 8,
        parentBracketId: 'main',
      },
    ];
    const { result } = renderHook(
      () =>
        useExport({
          competition,
          showToast: showToast as unknown as (m: string, t?: any) => void,
          tableauMatches: tableauMatches as never,
          consolationBrackets: consolationBrackets as never,
          tableMaxScore: 10,
        }),
      { wrapper }
    );
    await result.current.exportResultsXML([], [], undefined, 'file');
    const { content } = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(content).toContain('<PhaseDeTableaux PhaseID="3" ScoreMax="10">');
    expect(content).toContain('<Tireur REF="1" Score="3" Statut="F"/>');
    expect(content).toContain('Tableau pour la 5e place');
  });

  it('avant tout classement : inscrits sans les tireurs passés dans une branche (ADR-0039, #2719)', async () => {
    const platform = fakePlatform();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <PlatformProvider platform={platform}>{children}</PlatformProvider>
    );
    const { result } = renderHook(
      () =>
        useExport({
          competition,
          showToast: showToast as unknown as (m: string, t?: any) => void,
          fencers: [fencer('1'), fencer('2')],
          splitHistory: [{ label: 'A', competitionId: 'c-a', fencerIds: ['2'] }],
        }),
      { wrapper }
    );
    await result.current.exportResultsXML([], [], undefined, 'file');
    const { content } = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const tireurs = content.slice(content.indexOf('<Tireurs>'), content.indexOf('</Tireurs>'));
    expect(tireurs).toContain('Nom="Nom1"');
    expect(tireurs).not.toContain('Nom="Nom2"');
  });

  it('tous les tours de poules (#1957) : export du menu sans poules données, tours clos compris', async () => {
    const platform = fakePlatform();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <PlatformProvider platform={platform}>{children}</PlatformProvider>
    );
    const pool = (id: string, fencers: Fencer[]) =>
      ({ id, number: 1, fencers, matches: [], ranking: [] }) as unknown as Pool;
    const [a, b, c] = [fencer('1'), fencer('2'), fencer('3')];
    const { result } = renderHook(
      () =>
        useExport({
          competition,
          showToast: showToast as unknown as (m: string, t?: any) => void,
          currentPools: [pool('p2', [a, b])],
          poolHistory: [[pool('p1', [a, b, c])]],
        }),
      { wrapper }
    );
    // Menu « Exporter » : sans poules en argument (useCompetitionMenu)
    await result.current.exportResultsXML([], [], undefined, 'file');
    const { content } = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(content).toContain('<TourDePoules PhaseID="2" ID="Tour n° 1"');
    expect(content).toContain('<TourDePoules PhaseID="3" ID="Tour n° 2"');
    // Tour 1 : le 3e tireur n'est pas au tour 2
    expect(content).toMatch(
      /<Tireur REF="3" RangInitial="3" RangFinal="[^"]*" Presence="1" Statut="N"\/>/
    );
  });

  it('tableau arrêté entre deux tours (#1957) : ses entrants sont qualifiés du tour 1', async () => {
    const platform = fakePlatform();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <PlatformProvider platform={platform}>{children}</PlatformProvider>
    );
    const pool = (id: string, fencers: Fencer[]) =>
      ({ id, number: 1, fencers, matches: [], ranking: [] }) as unknown as Pool;
    const [a, b, c] = [fencer('1'), fencer('2'), fencer('3')];
    const stage = {
      kind: 'tableau' as const,
      stopAt: 1,
      matches: [{ id: 's1', round: 2, position: 1, fencerA: a, fencerB: b }],
      eliminated: [{ fencerId: b.id, round: 2, seed: 2 }],
    } as unknown as TableauStageRecord;
    const { result } = renderHook(
      () =>
        useExport({
          competition,
          showToast: showToast as unknown as (m: string, t?: any) => void,
          currentPools: [pool('p2', [a])],
          poolHistory: [[pool('p1', [a, b, c])]],
          stageHistory: [stage],
        }),
      { wrapper }
    );
    await result.current.exportResultsXML([], [], undefined, 'file');
    const { content } = (platform.saveFile as ReturnType<typeof vi.fn>).mock.calls[0][0];
    const tour1 = content.split('<TourDePoules')[1].split('<Poule ')[0];
    // b : éliminé par le tableau arrêté, mais qualifié du tour 1 ; c : éliminé au tour 1
    expect(tour1).toMatch(/<Tireur REF="2"[^>]*Statut="Q"/);
    expect(tour1).toMatch(/<Tireur REF="3"[^>]*Statut="N"/);
  });

  it('annulation du dialogue (saveFile rend false) : pas de message de succès', async () => {
    const platform = fakePlatform({ over: { saveFile: vi.fn(async () => false) } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <PlatformProvider platform={platform}>{children}</PlatformProvider>
    );
    const { result } = renderHook(
      () =>
        useExport({ competition, showToast: showToast as unknown as (m: string, t?: any) => void }),
      { wrapper }
    );
    await result.current.exportResultsXML([], [], undefined, 'file');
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
