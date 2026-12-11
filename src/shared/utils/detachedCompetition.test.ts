/**
 * Fenêtre de compétition détachée : adresse et messages (prototype multi-écrans).
 */
import { describe, it, expect } from 'vitest';
import {
  DETACHED_WINDOW_FEATURES,
  detachedCompetitionDirty,
  detachedCompetitionId,
  detachedCompetitionUrl,
  detachedDayId,
  detachedDayUrl,
  detachedWindowKey,
  isDayWindowMessage,
  isDetachedMessage,
  postMessageTarget,
} from './detachedCompetition';

describe('detachedCompetition', () => {
  it('construit puis relit l’adresse de la fenêtre détachée', () => {
    const url = detachedCompetitionUrl('file:///opt/bpm/dist/renderer/index.html', 'comp-1');
    expect(url).toBe('file:///opt/bpm/dist/renderer/index.html#detached=comp-1');
    expect(detachedCompetitionId(url)).toBe('comp-1');
  });

  it('remplace le fragment et la requête de la fenêtre principale', () => {
    expect(detachedCompetitionUrl('http://localhost:8066/?x=1#a', 'b2')).toBe(
      'http://localhost:8066/#detached=b2'
    );
  });

  it('fenêtre principale : aucune épreuve', () => {
    expect(detachedCompetitionId('http://localhost:8066/')).toBeNull();
    expect(detachedCompetitionId('pas une url')).toBeNull();
  });

  it('refuse un identifiant hors format', () => {
    expect(detachedCompetitionId('http://localhost:8066/#detached=..%2Fx')).toBeNull();
    expect(() => detachedCompetitionUrl('http://localhost:8066/', '../x')).toThrow();
  });

  it('reconnaît les messages de la fenêtre détachée', () => {
    expect(isDetachedMessage({ type: 'bpm:attach-competition', competitionId: 'a' })).toBe(true);
    expect(isDetachedMessage({ type: 'bpm:open-competition', competitionId: 'a' })).toBe(true);
    expect(isDetachedMessage({ type: 'autre', competitionId: 'a' })).toBe(false);
    expect(isDetachedMessage({ type: 'bpm:attach-competition', competitionId: 3 })).toBe(false);
    expect(isDetachedMessage(null)).toBe(false);
  });

  it('épreuve modifiée : portée par l’adresse de la fenêtre détachée', () => {
    const url = detachedCompetitionUrl('http://localhost:8066/', 'c1', true);
    expect(url).toBe('http://localhost:8066/#detached=c1&dirty=1');
    expect(detachedCompetitionId(url)).toBe('c1');
    expect(detachedCompetitionDirty(url)).toBe(true);
    expect(detachedCompetitionDirty(detachedCompetitionUrl('http://localhost:8066/', 'c1'))).toBe(
      false
    );
    expect(detachedCompetitionDirty('pas une url')).toBe(false);
  });

  it('messages : état « modifiée » au rattachement, fermeture demandée par la principale', () => {
    const attach = { type: 'bpm:attach-competition', competitionId: 'a', dirty: true };
    expect(isDetachedMessage(attach)).toBe(true);
    expect(isDetachedMessage({ ...attach, dirty: 'oui' })).toBe(false);
    expect(isDetachedMessage({ type: 'bpm:close-window', competitionId: 'a' })).toBe(true);
  });

  it('option de window.open : une fenêtre (popup), sans taille ni position imposées', () => {
    expect(DETACHED_WINDOW_FEATURES).toBe('popup');
  });

  it('origine file:// opaque : cible « * »', () => {
    expect(postMessageTarget('null')).toBe('*');
    expect(postMessageTarget('file://')).toBe('*');
    expect(postMessageTarget('http://localhost:8066')).toBe('http://localhost:8066');
  });

  it('onglet Salle d’une journée (ADR-0067) : adresse, clé de fenêtre, messages', () => {
    const url = detachedDayUrl('file:///opt/bpm/dist/renderer/index.html?x=1', 'day-1');
    expect(url).toBe('file:///opt/bpm/dist/renderer/index.html#detached-day=day-1');
    expect(detachedDayId(url)).toBe('day-1');
    expect(detachedCompetitionId(url)).toBeNull();
    expect(detachedWindowKey(url)).toBe('day:day-1');
    expect(detachedWindowKey(detachedCompetitionUrl('file:///a/index.html', 'c1'))).toBe('c1');
    expect(detachedWindowKey('file:///a/index.html')).toBeNull();
    expect(detachedDayId('file:///a/index.html#detached-day=..%2Fx')).toBeNull();
    expect(() => detachedDayUrl('file:///a/index.html', '../x')).toThrow();
    expect(isDayWindowMessage({ type: 'bpm:attach-day', dayId: 'd1' })).toBe(true);
    expect(isDayWindowMessage({ type: 'bpm:close-day-window', dayId: 'd1' })).toBe(true);
    expect(isDayWindowMessage({ type: 'bpm:attach-day', dayId: '../x' })).toBe(false);
    expect(isDayWindowMessage({ type: 'bpm:attach-competition', dayId: 'd1' })).toBe(false);
  });
});
