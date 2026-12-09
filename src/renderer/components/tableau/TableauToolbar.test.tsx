// @vitest-environment jsdom
/**
 * Menu du tableau : « Remplir auto (test) » seulement en mode développeur (#2378), éteint par défaut.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
import TableauToolbar from './TableauToolbar';
import { fakeApiBridge } from '../../testUtils/apiBridge';
import { APP_SETTINGS_DEFAULTS } from '../../../shared/types/appSettings';
import fr from '../../locales/fr.json';

const AUTOFILL = fr.tableauToolbar.autofill;

afterEach(() => {
  cleanup();
  delete (window as { electronAPI?: unknown }).electronAPI;
});

const renderToolbar = (onAutoFillScores = vi.fn()) => {
  render(
    <TableauToolbar
      tableauSize={8}
      rankingCount={8}
      arenaCount={0}
      autoAssignArenas={false}
      onAutoAssignToggle={vi.fn()}
      onBulkDeassign={vi.fn()}
      onAutoFillScores={onAutoFillScores}
      viewMode="full"
      onViewModeToggle={vi.fn()}
      pyramidViewMode={false}
      onPyramidViewModeToggle={vi.fn()}
      onPrintClick={vi.fn()}
      onExportPdfClick={vi.fn()}
      onExportTreeClick={vi.fn()}
      champion={null}
    />
  );
  fireEvent.click(screen.getByTitle(fr.tableauToolbar.options_title));
  return onAutoFillScores;
};

const withSettings = (settings: Record<string, unknown>) => {
  const getStationSettings = vi.fn(async () => ({ ...APP_SETTINGS_DEFAULTS, ...settings }));
  (window as unknown as { electronAPI: unknown }).electronAPI = {
    api: fakeApiBridge({ getStationSettings }),
  };
  return getStationSettings;
};

describe('TableauToolbar : remplissage automatique des scores (#2378)', () => {
  it('réglage éteint par défaut', () => {
    expect(APP_SETTINGS_DEFAULTS.developerMode).toBe(false);
  });

  it('masqué hors mode développeur (réglage éteint)', async () => {
    const get = withSettings({ developerMode: false });
    renderToolbar();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByText(AUTOFILL)).not.toBeInTheDocument();
  });

  it('masqué sans poste (navigateur, tests sans pont)', () => {
    renderToolbar();
    expect(screen.queryByText(AUTOFILL)).not.toBeInTheDocument();
  });

  it('visible en mode développeur, et lance le remplissage', async () => {
    withSettings({ developerMode: true });
    const onAutoFill = renderToolbar();
    const item = await screen.findByText(AUTOFILL);
    fireEvent.click(item);
    expect(onAutoFill).toHaveBeenCalledTimes(1);
  });
});
