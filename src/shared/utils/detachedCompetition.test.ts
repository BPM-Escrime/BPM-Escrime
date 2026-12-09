/**
 * Fenêtre de compétition détachée : adresse et messages (prototype multi-écrans).
 */
import { describe, it, expect } from 'vitest';
import {
  detachedCompetitionDirty,
  detachedCompetitionId,
  detachedCompetitionUrl,
  detachedWindowFeatures,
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

  it('options de window.open : fenêtre (popup), taille bornée à l’écran', () => {
    expect(detachedWindowFeatures(1920, 1080)).toBe('popup,width=1400,height=900');
    expect(detachedWindowFeatures(1280, 720)).toBe('popup,width=1280,height=720');
    // Écran inconnu (0, NaN) : taille par défaut
    expect(detachedWindowFeatures(0, Number.NaN)).toBe('popup,width=1400,height=900');
  });

  it('origine file:// opaque : cible « * »', () => {
    expect(postMessageTarget('null')).toBe('*');
    expect(postMessageTarget('file://')).toBe('*');
    expect(postMessageTarget('http://localhost:8066')).toBe('http://localhost:8066');
  });
});
