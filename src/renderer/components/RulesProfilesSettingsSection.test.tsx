// @vitest-environment jsdom
/**
 * Paramètres → Règlements artistiques (docs/adr/0125 § 6, § 7) : opérations du contrat, fichiers
 * par la plateforme, officiel en lecture seule.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
const showToast = vi.fn();
vi.mock('./Toast', () => ({ useToast: () => ({ showToast }) }));
import { ApiError } from '../../shared/api/client';
import type { RulesProfile } from '../../shared/domain/artistic/rules';
import { CHOREO, CLASSICAL } from '../../shared/domain/artistic/rules/rules.fixtures';
import type { RulesProfileRecord } from '../../shared/types/rulesProfile';
import { fakePlatform } from '../../shared/platform/testing';
import { PlatformProvider } from '../platform/PlatformContext';
import { fakeApiBridge } from '../testUtils/apiBridge';
import { ConfirmProvider } from './ConfirmDialog';
import { RulesProfilesSettingsSection } from './RulesProfilesSettingsSection';

const record = (over: Partial<RulesProfileRecord> = {}): RulesProfileRecord => ({
  id: 'r1',
  name: 'Open local',
  season: '2026-2027',
  mode: 'choreo',
  builtin: false,
  revision: 2,
  createdAt: null,
  updatedAt: null,
  document: { ...CHOREO, id: 'r1', name: 'Open local' },
  ...over,
});

let current: RulesProfileRecord[];
let calls: Record<string, ReturnType<typeof vi.fn<(input: Record<string, unknown>) => unknown>>>;
const platform = fakePlatform({
  over: {
    openBinaryFile: vi.fn(async () => ({ name: 'a.choreg', bytes: new Uint8Array([1]) })),
    saveFile: vi.fn(async () => true),
  },
});

beforeEach(() => {
  current = [record()];
  calls = {
    listRulesProfiles: vi.fn(() =>
      current.map(({ document, ...summary }) => ({
        ...summary,
        scorable: document.mode === 'classical',
      }))
    ),
    getRulesProfile: vi.fn(() => current[0]),
    duplicateRulesProfile: vi.fn(() => record({ id: 'r2' })),
    updateRulesProfile: vi.fn(() => record({ revision: 3 })),
    deleteRulesProfile: vi.fn(() => ({ deleted: true })),
    importRulesProfile: vi.fn(() => record()),
    exportRulesProfile: vi.fn(() => ({ fileName: 'Open local.choreg', content: 'AQ==' })),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = { api: fakeApiBridge(calls) };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  delete (window as { electronAPI?: unknown }).electronAPI;
});

const renderSection = () =>
  render(
    <PlatformProvider platform={platform}>
      <ConfirmProvider>
        <RulesProfilesSettingsSection />
      </ConfirmProvider>
    </PlatformProvider>
  );
const open = async () => fireEvent.click(await screen.findByRole('button', { name: /Open local/ }));
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const input = (name: RegExp) => screen.getByRole('textbox', { name, hidden: true });

describe('RulesProfilesSettingsSection', () => {
  it('liste vide : le dit, et l’import .choreg reste possible', async () => {
    current = [];
    renderSection();
    expect(await screen.findByText(/Aucun règlement : importez/)).toBeVisible();
    click('Importer un règlement (.choreg)');
    await waitFor(() => expect(calls.importRulesProfile).toHaveBeenCalled());
    expect(calls.importRulesProfile.mock.calls[0][0]).toEqual({ content: 'AQ==' });
  });

  it('modification : document entier et révision attendue, durées saisies en secondes', async () => {
    renderSection();
    await open();
    await screen.findByTestId('rules-profile-form');
    fireEvent.change(input(/^Nom$/), { target: { value: 'Open 2027' } });
    fireEvent.change(input(/Duel — Durée maximale/), { target: { value: '300' } });
    click('Enregistrer le règlement');
    await waitFor(() => expect(calls.updateRulesProfile).toHaveBeenCalled());
    const sent = calls.updateRulesProfile.mock.calls[0][0] as unknown as {
      expectedRevision: number;
      document: RulesProfile;
    };
    expect(sent.expectedRevision).toBe(2);
    expect(sent.document.name).toBe('Open 2027');
    expect(sent.document.categories[0].timings[0].maxMs).toBe(300_000);
  });

  it('saisie illisible : rien n’est envoyé', async () => {
    renderSection();
    await open();
    await screen.findByTestId('rules-profile-form');
    fireEvent.change(input(/Duel — Durée maximale/), { target: { value: 'abc' } });
    click('Enregistrer le règlement');
    expect(showToast).toHaveBeenCalledWith('Saisie illisible : un nombre est attendu.', 'error');
    expect(calls.updateRulesProfile).not.toHaveBeenCalled();
  });

  it('dupliquer et exporter', async () => {
    renderSection();
    await open();
    await screen.findByTestId('rules-profile-form');
    click('Exporter en .choreg');
    await waitFor(() => expect(platform.saveFile).toHaveBeenCalled());
    click('Dupliquer');
    await waitFor(() => expect(calls.duplicateRulesProfile).toHaveBeenCalled());
    expect(calls.duplicateRulesProfile.mock.calls[0][0]).toEqual({
      profileId: 'r1',
      name: 'Open local (copie)',
    });
  });

  it('suppression seulement après confirmation', async () => {
    renderSection();
    await open();
    await screen.findByTestId('rules-profile-form');
    click('Supprimer');
    click('Annuler');
    expect(calls.deleteRulesProfile).not.toHaveBeenCalled();
    click('Supprimer');
    click('OK');
    await waitFor(() => expect(calls.deleteRulesProfile).toHaveBeenCalled());
  });

  it('officiel : lecture seule, ni enregistrement ni suppression', async () => {
    current = [record({ builtin: true, revision: null })];
    renderSection();
    await open();
    await screen.findByTestId('rules-profile-form');
    expect(input(/^Nom$/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Enregistrer le règlement' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Dupliquer' })).toBeInTheDocument();
  });

  it('import refusé : message traduit avec le détail du moteur', async () => {
    calls.importRulesProfile.mockImplementation(() => {
      throw new ApiError('invalid_file', 'Fichier .choreg trop gros : 256 Ko au plus');
    });
    renderSection();
    await screen.findByRole('button', { name: /Open local/ });
    click('Importer un règlement (.choreg)');
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        'Fichier refusé. — Fichier .choreg trop gros : 256 Ko au plus',
        'error'
      )
    );
  });

  it('personnalisé : nom et révision affichés, jamais « Officiel »', async () => {
    renderSection();
    const item = await screen.findByRole('button', { name: /Open local/ });
    expect(item).toHaveTextContent(/Révision 2/);
    expect(item).not.toHaveTextContent(/Officiel/);
  });

  it('règlement non notable : dit qu’il n’est pas proposé à la création ; pas de nom de personne', async () => {
    renderSection();
    await open();
    expect(await screen.findByText(/Pas encore proposé à la création/)).toBeVisible();
    expect(screen.getByText(/N’écrivez aucun nom de personne/)).toBeVisible();
    cleanup();
    current = [record({ mode: 'classical', document: { ...CLASSICAL, id: 'r1' } })];
    renderSection();
    await open();
    await screen.findByText(/N’écrivez aucun nom de personne/);
    expect(screen.queryByText(/Pas encore proposé à la création/)).toBeNull();
  });
});
