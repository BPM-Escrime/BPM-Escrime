/**
 * BPM - Escrime - Performance Service
 * Liste virtuelle et anti-rebond
 * Licensed under GPL-3.0
 */

// ============================================================================
// Lazy Loading for Large Lists
// ============================================================================

export interface VirtualListConfig {
  itemHeight: number;
  overscan: number;
  containerHeight: number;
}

export interface VirtualListState {
  startIndex: number;
  endIndex: number;
  visibleItems: number;
  totalHeight: number;
  offsetY: number;
}

export function calculateVirtualListState(
  scrollTop: number,
  totalItems: number,
  config: VirtualListConfig
): VirtualListState {
  const { itemHeight, overscan, containerHeight } = config;

  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const visibleItems = Math.ceil(containerHeight / itemHeight) + overscan * 2;
  const endIndex = Math.min(totalItems - 1, startIndex + visibleItems);

  const totalHeight = totalItems * itemHeight;
  const offsetY = startIndex * itemHeight;

  return {
    startIndex,
    endIndex,
    visibleItems: endIndex - startIndex + 1,
    totalHeight,
    offsetY,
  };
}

// ============================================================================
// Debounce
// ============================================================================

/** Fonction différée : `cancel()` abandonne l'appel en attente, `flush()` l'exécute tout de suite. */
export interface DebouncedFunction<A extends unknown[]> {
  (...args: A): void;
  cancel: () => void;
  flush: () => void;
}

/**
 * Anti-rebond générique (utilitaire unique du projet, #1898).
 * Côté React, préférer le hook `useDebounce` (valeur différée, annulée au démontage).
 * L'anti-rebond par clé `socket.id:arenaId` de `main/remote/arenaControl.ts` est un
 * filtre temporel côté serveur (ignore les mises à jour trop rapprochées) : il ne relève pas de cet utilitaire.
 */
export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  delay: number
): DebouncedFunction<A> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let pendingArgs: A | undefined;

  const run = (): void => {
    const args = pendingArgs;
    timeoutId = undefined;
    pendingArgs = undefined;
    if (args) fn(...args);
  };

  const debounced = ((...args: A) => {
    pendingArgs = args;
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    timeoutId = setTimeout(run, delay);
  }) as DebouncedFunction<A>;

  debounced.cancel = () => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    timeoutId = undefined;
    pendingArgs = undefined;
  };

  debounced.flush = () => {
    if (timeoutId === undefined) return;
    clearTimeout(timeoutId);
    run();
  };

  return debounced;
}

// ============================================================================
// React Hook for Virtual List
// ============================================================================

import { useState, useCallback, useRef, useEffect } from 'react';

export function useVirtualList<T>(items: T[], config: VirtualListConfig) {
  const [scrollTop, setScrollTop] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const state = calculateVirtualListState(scrollTop, items.length, config);
  const visibleItems = items.slice(state.startIndex, state.endIndex + 1);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      if (containerRef.current) {
        setScrollTop(containerRef.current.scrollTop);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return {
    containerRef,
    visibleItems,
    state,
    onScroll,
    startIndex: state.startIndex,
  };
}
