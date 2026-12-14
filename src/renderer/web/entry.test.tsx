// @vitest-environment jsdom
/**
 * Entrée Webpack `web` (#2578, ADR-0060 lot 5) : le client créé par createWsClient() est celui
 * que reçoit WebApp (pas de jeton, pas de client fabriqué ailleurs).
 */
import { describe, it, expect, vi } from 'vitest';
import type React from 'react';

const marker = { marker: 'ws-client-from-factory' };
const createWsClient = vi.fn(() => marker);
vi.mock('../api/WsClient', () => ({ createWsClient: () => createWsClient() }));
const render = vi.fn();
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render }) }));
vi.mock('./WebApp', () => ({ WebApp: () => null }));

describe('entrée web (ADR-0060 lot 5)', () => {
  it('WebApp reçoit le client de createWsClient()', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    await import('./index');
    expect(createWsClient).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
    // StrictMode > ErrorBoundary > WebApp
    const tree = render.mock.calls[0][0] as React.ReactElement<{ children: React.ReactElement }>;
    const boundary = tree.props.children as React.ReactElement<{ children: React.ReactElement }>;
    const app = boundary.props.children as React.ReactElement<{ client: unknown }>;
    expect(app.props.client).toBe(marker);
  });
});
