/**
 * BPM - Escrime - Transition de l'ADR-0059 (§5) : jusqu'au lot de code de #2534, l'appel du DT
 * reste une fonction du poste (`acknowledgeDtCall` en `remote:admin`, avis par
 * `onRemoteActivity`), sans `listDtCalls` ni `onDtCalls`. Le lot de #2534 retire ce test.
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';

describe('appels du DT : transition avant le lot de #2534 (docs/adr/0059 §5)', () => {
  it('acquittement en fonction du poste, sans registre ni abonnement', () => {
    expect(contract.acknowledgeDtCall.permissions).toEqual(['remote:admin']);
    expect(contract).not.toHaveProperty('listDtCalls');
    expect(contract).not.toHaveProperty('onDtCalls');
  });
});
