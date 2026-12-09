/**
 * Tests unitaires - performanceService
 * BPM - Escrime
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { calculateVirtualListState, debounce } from './performanceService';

describe('calculateVirtualListState', () => {
  const config = { itemHeight: 50, overscan: 2, containerHeight: 500 };

  it('démarre à 0 en haut de liste', () => {
    const s = calculateVirtualListState(0, 100, config);
    expect(s.startIndex).toBe(0);
    expect(s.totalHeight).toBe(5000);
    expect(s.offsetY).toBe(0);
  });

  it('décale start/offset selon le scroll et l’overscan', () => {
    const s = calculateVirtualListState(500, 100, config);
    // floor(500/50) - 2 = 8
    expect(s.startIndex).toBe(8);
    expect(s.offsetY).toBe(400);
  });

  it('borne endIndex au dernier élément', () => {
    const s = calculateVirtualListState(100000, 20, config);
    expect(s.endIndex).toBe(19);
  });
});

describe('debounce', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('ne déclenche qu’après le délai et une seule fois', () => {
    const fn = vi.fn();
    const d = debounce(fn, 200);
    d();
    d();
    d();
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('transmet les arguments du dernier appel', () => {
    const fn = vi.fn();
    const d = debounce((a: number, b: string) => fn(a, b), 100);
    d(1, 'a');
    d(2, 'b');
    vi.advanceTimersByTime(100);
    expect(fn).toHaveBeenCalledExactlyOnceWith(2, 'b');
  });

  it('cancel() abandonne l’appel en attente', () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d();
    d.cancel();
    vi.advanceTimersByTime(500);
    expect(fn).not.toHaveBeenCalled();
  });

  it('flush() exécute immédiatement, une seule fois', () => {
    const fn = vi.fn();
    const d = debounce(fn, 100);
    d();
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(500);
    expect(fn).toHaveBeenCalledTimes(1);
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
