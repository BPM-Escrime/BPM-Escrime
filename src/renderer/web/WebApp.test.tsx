// @vitest-environment jsdom
/**
 * Composition de l'application web (#2578, ADR-0060 lot 5, ADR-0030) : le client fourni est celui
 * de l'App, la plateforme est BrowserPlatform (pas de fonctions de bureau).
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { BpmClient } from '../../shared/api/client';
import { WebApp } from './WebApp';
import { BrowserPlatform } from '../../shared/platform/platforms';

vi.mock('../App', async () => {
  const React = await import('react');
  const { useBpmClient } = await import('../api/BpmClientContext');
  const { usePlatform } = await import('../platform/PlatformContext');
  const { BrowserPlatform: Browser } = await import('../../shared/platform/platforms');
  return {
    default: function Probe() {
      const client = useBpmClient() as unknown as { marker?: string };
      const platform = usePlatform();
      return React.createElement('div', {
        'data-testid': 'probe',
        'data-client': client.marker ?? 'none',
        'data-browser': String(platform instanceof Browser),
        'data-desktop': String(platform.desktop === undefined),
      });
    },
  };
});

describe('WebApp (entrée web, ADR-0060 lot 5)', () => {
  it('transmet le client d’API fourni et une plateforme navigateur sans fonctions de bureau', () => {
    // Requêtes refusées (compte non admin) : l'assistant de premier démarrage ne s'affiche pas
    const fake = {
      marker: 'ws-client',
      call: async () => {
        throw new Error('refusé');
      },
      subscribe: () => () => undefined,
      query: async () => {
        throw new Error('refusé');
      },
    } as unknown as BpmClient;
    render(<WebApp client={fake} />);
    const probe = screen.getByTestId('probe');
    expect(probe.getAttribute('data-client')).toBe('ws-client');
    expect(probe.getAttribute('data-browser')).toBe('true');
    expect(probe.getAttribute('data-desktop')).toBe('true');
    expect(new BrowserPlatform().desktop).toBeUndefined();
  });

  it("monte l'assistant de premier démarrage pour l'admin (docs/adr/0099 § 1)", async () => {
    const admin = {
      call: async () => ({}),
      subscribe: () => () => undefined,
      query: async (name: string) => {
        if (name === 'getFirstSetup') return { done: false, allowedSubnet: null, proposed: [] };
        if (name === 'getDefaultAccountRole') return { roleId: 'assistant' };
        if (name === 'listRoles') return { roles: [], systemRoles: [] };
        throw new Error('non simulé');
      },
    } as unknown as BpmClient;
    render(<WebApp client={admin} />);
    expect(await screen.findByText('Premier démarrage du serveur')).toBeInTheDocument();
  });
});
