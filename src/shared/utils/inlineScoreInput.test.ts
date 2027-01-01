import { describe, it, expect } from 'vitest';
import {
  inlineCellText,
  isInlineScoreComplete,
  parseInlineScoreInput,
  winMarkError,
  resolveInlineSubmit,
  victoryLabel,
} from './inlineScoreInput';

describe('parseInlineScoreInput', () => {
  it('vide', () => {
    expect(parseInlineScoreInput('  ', 5)).toEqual({ kind: 'empty' });
  });
  it('score numérique', () => {
    expect(parseInlineScoreInput('3', 5)).toEqual({ kind: 'score', value: 3 });
  });
  it('V = score max (insensible à la casse)', () => {
    expect(parseInlineScoreInput('v', 5)).toEqual({ kind: 'victory', value: 5 });
    expect(parseInlineScoreInput('V', 15)).toEqual({ kind: 'victory', value: 15 });
  });
  it('V sans score max = invalide', () => {
    expect(parseInlineScoreInput('V', 0)).toEqual({ kind: 'invalid' });
  });
  it('W+chiffre = victoire au score indiqué (#2484)', () => {
    expect(parseInlineScoreInput('w4', 5)).toEqual({ kind: 'win', value: 4 });
    expect(parseInlineScoreInput('W10', 15)).toEqual({ kind: 'win', value: 10 });
  });
  it('formats invalides', () => {
    expect(parseInlineScoreInput('W', 5)).toEqual({ kind: 'invalid' });
    expect(parseInlineScoreInput('-1', 5)).toEqual({ kind: 'invalid' });
    expect(parseInlineScoreInput('abc', 5)).toEqual({ kind: 'invalid' });
  });
});

describe('resolveInlineSubmit : règlement t.38.1', () => {
  const base = (over: Partial<Parameters<typeof resolveInlineSubmit>[0]>) => ({
    raw: '5',
    maxScore: 5,
    tieByVictory: true,
    isLaserSabre: false,
    key: 'a-b',
    rowId: 'a',
    colId: 'b',
    inverted: false,
    buffer: {},
    recordedMirror: undefined,
    winnerCells: new Set<string>(),
    ...over,
  });
  it('W5 contre 5 : égalité au score max refusée', () => {
    const winnerCells = new Set<string>();
    resolveInlineSubmit(base({ raw: 'W5', key: 'a-b', winnerCells }));
    const r = resolveInlineSubmit(
      base({ raw: '5', key: 'b-a', rowId: 'b', colId: 'a', buffer: { 'a-b': 5 }, winnerCells })
    );
    expect(r).toEqual({ action: 'error', msgKey: 'poolView.tie_at_max', max: 5 });
  });
  it('V contre 5 : refusé, sans fenêtre de départage', () => {
    const r = resolveInlineSubmit(base({ raw: 'V', recordedMirror: 5 }));
    expect(r).toMatchObject({ action: 'error', msgKey: 'poolView.tie_at_max' });
  });
  it('W4 contre 4 : victoire à égalité sous le max acceptée', () => {
    const winnerCells = new Set<string>();
    resolveInlineSubmit(base({ raw: 'W4', winnerCells }));
    const r = resolveInlineSubmit(
      base({ raw: '4', key: 'b-a', rowId: 'b', colId: 'a', buffer: { 'a-b': 4 }, winnerCells })
    );
    expect(r).toMatchObject({ action: 'commit', scoreA: 4, scoreB: 4, winner: 'B' });
  });
  it('W4 contre 2 : victoire 4-2 enregistrée, sans vainqueur imposé (#2484)', () => {
    const winnerCells = new Set<string>();
    resolveInlineSubmit(base({ raw: 'W4', winnerCells }));
    const r = resolveInlineSubmit(
      base({
        raw: '2',
        key: 'b-a',
        rowId: 'b',
        colId: 'a',
        inverted: true,
        buffer: { 'a-b': 4 },
        winnerCells,
      })
    );
    expect(r).toMatchObject({ action: 'commit', scoreA: 4, scoreB: 2, winner: undefined });
  });
  it('W4 dans la case miroir (inversée), contre 2 déjà saisi : victoire 2-4', () => {
    const r = resolveInlineSubmit(
      base({ raw: 'W4', key: 'b-a', rowId: 'b', colId: 'a', inverted: true, recordedMirror: 2 })
    );
    expect(r).toMatchObject({ action: 'commit', scoreA: 2, scoreB: 4 });
  });
  it('W3 contre 4 : refusé, le vainqueur doit avoir le score le plus haut', () => {
    const r = resolveInlineSubmit(base({ raw: 'W3', recordedMirror: 4 }));
    expect(r).toEqual({ action: 'error', msgKey: 'poolView.inline_win_lower' });
  });
  it('W saisi en premier puis adversaire plus haut : refusé', () => {
    const winnerCells = new Set<string>();
    resolveInlineSubmit(base({ raw: 'W3', winnerCells }));
    const r = resolveInlineSubmit(
      base({ raw: '4', key: 'b-a', rowId: 'b', colId: 'a', buffer: { 'a-b': 3 }, winnerCells })
    );
    expect(r).toEqual({ action: 'error', msgKey: 'poolView.inline_win_lower' });
  });
  it('W5 (score max) contre 2 : équivaut à V', () => {
    const w = resolveInlineSubmit(base({ raw: 'W5', recordedMirror: 2 }));
    const v = resolveInlineSubmit(base({ raw: 'V', recordedMirror: 2 }));
    expect(w).toMatchObject({ action: 'commit', scoreA: 5, scoreB: 2 });
    expect(w).toEqual(v);
  });
  it('W4 contre 4 sans départage par victoire : égalité refusée', () => {
    const r = resolveInlineSubmit(base({ raw: 'W4', tieByVictory: false, recordedMirror: 4 }));
    expect(r).toEqual({ action: 'error', msgKey: 'poolView.draw_impossible' });
  });
  it('W4 contre 2 sans départage par victoire : victoire au score acceptée', () => {
    const r = resolveInlineSubmit(base({ raw: 'W4', tieByVictory: false, recordedMirror: 2 }));
    expect(r).toMatchObject({ action: 'commit', scoreA: 4, scoreB: 2 });
  });
  it('Sabre Laser : W contre un score différent refusé (W réservé à l’égalité)', () => {
    const r = resolveInlineSubmit(
      base({ raw: 'W15', maxScore: 21, isLaserSabre: true, recordedMirror: 10 })
    );
    expect(r).toEqual({ action: 'error', msgKey: 'poolView.inline_win_tie_only' });
  });
  it('Sabre Laser : W15 contre 15 désigne le vainqueur', () => {
    const r = resolveInlineSubmit(
      base({ raw: 'W15', maxScore: 21, isLaserSabre: true, recordedMirror: 15 })
    );
    expect(r).toMatchObject({ action: 'commit', scoreA: 15, scoreB: 15, winner: 'A' });
  });
  it('Sabre Laser : égalité au max acceptée avec vainqueur', () => {
    const winnerCells = new Set<string>(['b-a']);
    const r = resolveInlineSubmit(
      base({ raw: '21', maxScore: 21, isLaserSabre: true, recordedMirror: 21, winnerCells })
    );
    expect(r).toMatchObject({ action: 'commit', winner: 'B' });
  });
  it('Sabre Laser : égalité sans vainqueur → départage, jamais de match nul', () => {
    expect(
      resolveInlineSubmit(base({ raw: '7', maxScore: 21, isLaserSabre: true, recordedMirror: 7 }))
    ).toEqual({ action: 'modal' });
    expect(
      resolveInlineSubmit(
        base({ raw: '7', maxScore: 21, isLaserSabre: true, tieByVictory: false, recordedMirror: 7 })
      )
    ).toEqual({ action: 'error', msgKey: 'poolView.draw_laser' });
  });
  it('Sabre Laser : V refusé', () => {
    expect(resolveInlineSubmit(base({ raw: 'V', maxScore: 21, isLaserSabre: true }))).toEqual({
      action: 'error',
      msgKey: 'poolView.inline_v_laser',
    });
  });
});

describe('isInlineScoreComplete', () => {
  it('max 5 : tout chiffre et V sont complets', () => {
    for (const v of ['0', '3', '5', 'v', 'W4'])
      expect(isInlineScoreComplete(v, 5, false)).toBe(true);
  });
  it('max 15 : « 1 » attend un second chiffre', () => {
    expect(isInlineScoreComplete('1', 15, false)).toBe(false);
    expect(isInlineScoreComplete('12', 15, false)).toBe(true);
    expect(isInlineScoreComplete('2', 15, false)).toBe(true);
    expect(isInlineScoreComplete('W1', 15, false)).toBe(false);
  });
  it('incomplet : W seul, vide, sans max, V au laser', () => {
    expect(isInlineScoreComplete('W', 5, false)).toBe(false);
    expect(isInlineScoreComplete('', 5, false)).toBe(false);
    expect(isInlineScoreComplete('3', 0, false)).toBe(false);
    expect(isInlineScoreComplete('V', 21, true)).toBe(false);
  });
});

describe('inlineCellText / victoryLabel', () => {
  const opts = { maxScore: 5, isLaserSabre: false };
  it('victoire au max = V, sous le max ou à égalité = W, sinon le score', () => {
    expect(inlineCellText({ value: 5, isVictory: true, opponent: 2, ...opts })).toBe('V');
    expect(inlineCellText({ value: 3, isVictory: true, opponent: 3, ...opts })).toBe('W3');
    expect(inlineCellText({ value: 4, isVictory: true, opponent: 2, ...opts })).toBe('W4');
    expect(inlineCellText({ value: 2, isVictory: false, opponent: 5, ...opts })).toBe('2');
  });
  it('Sabre Laser : victoire au score, W seulement à égalité', () => {
    const laser = { maxScore: 21, isLaserSabre: true };
    expect(inlineCellText({ value: 15, isVictory: true, opponent: 10, ...laser })).toBe('15');
    expect(inlineCellText({ value: 21, isVictory: true, opponent: 10, ...laser })).toBe('21');
    expect(inlineCellText({ value: 15, isVictory: true, opponent: 15, ...laser })).toBe('W15');
  });
  it('affichage : V seul au max, V+score sinon, toujours V+score au laser', () => {
    expect(victoryLabel(5, 5, false)).toBe('V');
    expect(victoryLabel(4, 5, false)).toBe('V4');
    expect(victoryLabel(21, 21, true)).toBe('V21');
  });
});

describe('winMarkError (fenêtres de score, #3098)', () => {
  const w4 = { side: 'A' as const, value: 4 };

  it('accepte W4 contre 2 et contre 4', () => {
    expect(winMarkError(4, 2, w4, false)).toBeNull();
    expect(winMarkError(4, 4, w4, false)).toBeNull();
  });

  it('refuse W4 contre 5', () => {
    expect(winMarkError(4, 5, w4, false)).toBe('poolView.inline_win_lower');
  });

  it('Sabre Laser : W réservé à l’égalité', () => {
    expect(winMarkError(4, 2, w4, true)).toBe('poolView.inline_win_tie_only');
  });

  it('score modifié depuis le W : marque ignorée', () => {
    expect(winMarkError(3, 5, w4, false)).toBeNull();
  });
});
