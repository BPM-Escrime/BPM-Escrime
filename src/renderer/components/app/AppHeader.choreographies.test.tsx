// @vitest-environment jsdom
/** Entrée « Chorégraphies » : sans compétition ni club (#3033, docs/adr/0123) */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppHeader } from './AppHeader';

vi.mock('../../contexts/TranslationContext', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'fr', changeLanguage: vi.fn() }),
}));
vi.mock('../Tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('../common/BrandLogo', () => ({ BrandLogo: () => null }));
vi.mock('./ClientConnectionControl', () => ({
  ClientConnectionControl: () => null,
  useClientConnection: () => ({ status: 'local' }),
}));
vi.mock('../UpdateMenuButton', () => ({ default: () => null }));
vi.mock('./ToolsMenu', () => ({ ToolsMenu: () => null }));

afterEach(cleanup);

describe('barre du haut', () => {
  it('ouvre les chorégraphies depuis un accueil vide, sans épreuve ni club', () => {
    const open = vi.fn();
    const props = {
      isEmptyHome: true,
      showHomeButton: false,
      clubActive: false,
      choreographiesActive: false,
      showTools: false,
      clubIcon: () => null,
      trainingActive: false,
      showTrainingPanel: false,
      onOpenChoreographies: open,
    } as unknown as React.ComponentProps<typeof AppHeader>;
    render(<AppHeader {...props} />);
    fireEvent.click(screen.getByText('app.choreographies'));
    expect(open).toHaveBeenCalledOnce();
  });
});
