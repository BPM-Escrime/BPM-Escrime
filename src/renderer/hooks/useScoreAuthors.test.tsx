// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  ScoreAuthorsProvider,
  readShowScoreAuthor,
  useScoreAuthorLabel,
  writeShowScoreAuthor,
} from './useScoreAuthors';

const query = vi.fn(async () => ({
  s: { source: 'screen', name: null },
  c: { source: 'station', name: 'marie' },
  t: { source: 'tablet', name: null },
  d: { source: 'cyrano', name: null },
  o: { source: 'opp2', name: null },
  a: { source: 'mcp', name: null },
  e: { source: 'engine', name: null },
}));
const client = { query, subscribe: () => () => undefined };
vi.mock('../api/BpmClientContext', () => ({ useBpmClient: () => client }));
vi.mock('../contexts/TranslationContext', () => ({
  translateStatic: (key: string, p?: { name: string }) => (p ? `${key}:${p.name}` : key),
}));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ScoreAuthorsProvider competitionId="c1">{children}</ScoreAuthorsProvider>
);

describe('useScoreAuthors (#2477, docs/adr/0109)', () => {
  beforeEach(() => {
    localStorage.clear();
    query.mockClear();
  });

  it('décoché par défaut : aucune lecture, aucune mention', () => {
    expect(readShowScoreAuthor()).toBe(false);
    const { result } = renderHook(() => useScoreAuthorLabel(), { wrapper });
    expect(result.current('s')).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('coché (localStorage) : un libellé par origine, rien pour le moteur', async () => {
    writeShowScoreAuthor(true);
    const { result } = renderHook(() => useScoreAuthorLabel(), { wrapper });
    await waitFor(() => expect(result.current('s')).not.toBeNull());
    const by = (name: string) => `scoreAuthor.by:${name}`;
    expect(['s', 'c', 't', 'd', 'o', 'a', 'e'].map(id => result.current(id))).toEqual([
      by('scoreAuthor.server'),
      by('marie'),
      by('scoreAuthor.tablet'),
      by('scoreAuthor.device'),
      by('scoreAuthor.device'),
      by('scoreAuthor.agent'),
      null,
    ]);
  });
});
