/**
 * Branchement de la remise à zéro (ADR-0072) : registerPoolRoutes abonne le cache des signatures
 * du serveur distant à l'avis pool:signatures_reset.
 */
import { describe, it, expect, vi } from 'vitest';

const subscribe = vi.hoisted(() => vi.fn(() => () => {}));
vi.mock('../signatureReset', () => ({ onPoolSignaturesReset: subscribe }));

import { registerPoolRoutes, type PoolRouteContext } from './poolRoutes';

describe('registerPoolRoutes : remise à zéro (ADR-0072)', () => {
  it('abonne le cache de signatures de la poule à l’avis de remise à zéro', () => {
    const poolSignaturesCache = new Map<string, Map<string, string>>();
    const app = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn(), use: vi.fn() };
    const ctx = { app, poolSignaturesCache } as unknown as PoolRouteContext;
    registerPoolRoutes(ctx);
    expect(subscribe).toHaveBeenCalledWith(poolSignaturesCache);
  });
});
