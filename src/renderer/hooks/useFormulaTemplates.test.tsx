// @vitest-environment jsdom
/**
 * BPM - Escrime - Reprise des modèles locaux vers le poste (docs/adr/0033, « Reprise des
 * modèles locaux ») : l'écran lit l'ancienne clé locale, enregistre chaque modèle par
 * saveFormulaTemplate, puis efface la clé ; en cas d'échec, la clé locale reste.
 * Licensed under GPL-3.0
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { Category, Weapon } from '../../shared/types';
import type { KeyValueStore } from '../../shared/services/keyValueStore';

const KEY = 'bellepoule-formula-templates';
const save = vi.fn();
const list = vi.fn(async () => ({ templates: [] }));

vi.mock('../api/stationApi', () => {
  const api = { formulaTemplates: { save: (i: unknown) => save(i), list: () => list() } };
  return { stationAvailable: () => true, useStationApi: () => api };
});

function memoryStore(
  initial: Record<string, string>
): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: k => void data.delete(k),
  };
}

const entry = (name: string) => ({
  name,
  formula: { name, phases: [] },
  savedAt: '2026-01-01T00:00:00.000Z',
});

async function runHook(store: KeyValueStore) {
  // localImportDone est un drapeau de module : modules neufs par test, stockage posé sur le
  // module neuf (celui que lira le hook)
  vi.resetModules();
  const { setKeyValueStore } = await import('../../shared/services/keyValueStore');
  setKeyValueStore(store);
  const { useFormulaTemplates } = await import('./useFormulaTemplates');
  renderHook(() =>
    useFormulaTemplates({ weapon: Weapon.EPEE, category: Category.SENIOR, isTeamEvent: false })
  );
}

describe('useFormulaTemplates : reprise des modèles locaux (ADR-0033)', () => {
  beforeEach(() => {
    save.mockReset();
    list.mockClear();
  });

  it('enregistre chaque modèle local sur le poste, puis efface la clé locale', async () => {
    const store = memoryStore({ [KEY]: JSON.stringify([entry('Club A'), entry('Club B')]) });
    save.mockResolvedValue({});
    await runHook(store);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[0][0]).toMatchObject({ name: 'Club A', body: { kind: 'custom' } });
    expect(JSON.parse(store.data.get(KEY) ?? '[]')).toEqual([]);
  });

  it('modèle refusé par le poste : il reste dans la clé locale', async () => {
    const store = memoryStore({ [KEY]: JSON.stringify([entry('Refusé'), entry('Accepté')]) });
    save.mockImplementation(async (i: { name: string }) => {
      if (i.name === 'Refusé') throw new Error('invalid_formula');
      return {};
    });
    await runHook(store);
    await waitFor(() => expect(list).toHaveBeenCalled());
    const left = JSON.parse(store.data.get(KEY) ?? '[]') as { name: string }[];
    expect(left.map(t => t.name)).toEqual(['Refusé']);
  });
});
