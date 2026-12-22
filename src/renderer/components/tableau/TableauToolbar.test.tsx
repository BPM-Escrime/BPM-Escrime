// @vitest-environment jsdom
/**
 * Menu du tableau : « Remplir auto (test) » seulement en mode développeur (#2378), éteint par défaut.
 * Impression : deux boutons (feuilles de match, arbre entier) ; le PDF est dans la boîte
 * d'impression, plus d'entrée de menu séparée (docs/adr/0064, #2602).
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
      autoAssignInMenu={false}
      replaceReferees={false}
      onBulkDeassign={vi.fn()}
      onAutoFillScores={onAutoFillScores}
      viewMode="full"
      onViewModeToggle={vi.fn()}
      pyramidViewMode={false}
      onPyramidViewModeToggle={vi.fn()}
      printMenu={{ onPrintSheets: vi.fn(), onPrintTree: vi.fn() }}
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

const printProps = () => {
  const printMenu = { onPrintSheets: vi.fn(), onPrintTree: vi.fn() };
  render(
    <TableauToolbar
      tableauSize={16}
      rankingCount={12}
      arenaCount={2}
      autoAssignArenas={false}
      onAutoAssignToggle={vi.fn()}
      autoAssignInMenu={false}
      replaceReferees={false}
      onBulkDeassign={vi.fn()}
      onAutoFillScores={vi.fn()}
      viewMode="full"
      onViewModeToggle={vi.fn()}
      pyramidViewMode={false}
      onPyramidViewModeToggle={vi.fn()}
      printMenu={printMenu}
      champion={null}
    />
  );
  return printMenu;
};

describe('impression du tableau (docs/adr/0064)', () => {
  it('feuilles de match et arbre entier : un bouton chacun, chacun ouvre sa boîte', () => {
    const printMenu = printProps();
    fireEvent.click(screen.getByTestId('tableau-print-sheets'));
    expect(printMenu.onPrintSheets).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('tableau-print-tree'));
    expect(printMenu.onPrintTree).toHaveBeenCalledTimes(1);
  });

  it('menu des options : aucune entrée PDF ni impression séparée', () => {
    printProps();
    fireEvent.click(screen.getByTitle(fr.tableauToolbar.options_title));
    const items = Array.from(document.querySelectorAll('.tableau-fab-menu button'));
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(item.textContent).not.toMatch(/pdf|imprim/i);
    expect(screen.queryByRole('button', { name: /pdf/i })).toBeNull();
  });
});

describe('TableauToolbar : pistes et arbitres (#2928)', () => {
  const open = (autoAssignInMenu: boolean) => {
    const onReplace = vi.fn();
    render(
      <TableauToolbar
        tableauSize={8}
        rankingCount={8}
        arenaCount={2}
        autoAssignArenas={false}
        onAutoAssignToggle={vi.fn()}
        autoAssignInMenu={autoAssignInMenu}
        replaceReferees={false}
        onReplaceRefereesToggle={onReplace}
        onBulkDeassign={vi.fn()}
        onAutoFillScores={vi.fn()}
        viewMode="full"
        onViewModeToggle={vi.fn()}
        pyramidViewMode={false}
        onPyramidViewModeToggle={vi.fn()}
        printMenu={{ onPrintSheets: vi.fn(), onPrintTree: vi.fn() }}
        champion={null}
      />
    );
    fireEvent.click(screen.getByTitle(fr.tableauToolbar.options_title));
    return onReplace;
  };

  it('« Remplacer » est dans Options ; pas l’assignation des pistes dans l’arbre', () => {
    const onReplace = open(false);
    fireEvent.click(screen.getByRole('checkbox', { name: fr.tableauReferee.round_replace }));
    expect(onReplace).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('checkbox', { name: fr.tableauToolbar.auto_assign })).toBeNull();
  });

  it('vue sans en-tête de tour : assignation des pistes dans Options', () => {
    open(true);
    expect(
      screen.getByRole('checkbox', { name: fr.tableauToolbar.auto_assign })
    ).toBeInTheDocument();
  });
});
