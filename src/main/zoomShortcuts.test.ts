import { describe, it, expect, vi } from 'vitest';
import { attachZoomShortcuts, nextZoomLevel, zoomShortcut } from './zoomShortcuts';

const key = (k: string, code: string, extra: Partial<Electron.Input> = {}) => ({
  type: 'keyDown' as const,
  key: k,
  code,
  control: true,
  meta: false,
  alt: false,
  ...extra,
});

describe('zoomShortcut', () => {
  it.each([
    ['Ctrl + (Maj+=)', key('+', 'Equal'), 'in'],
    ['Ctrl = (QWERTY sans Maj)', key('=', 'Equal'), 'in'],
    ['Ctrl + pavé numérique', key('+', 'NumpadAdd'), 'in'],
    ['Ctrl - AZERTY (touche 6)', key('-', 'Digit6'), 'out'],
    ['Ctrl - QWERTY', key('-', 'Minus'), 'out'],
    ['Ctrl - pavé numérique', key('-', 'NumpadSubtract'), 'out'],
    ['Ctrl 0 QWERTY', key('0', 'Digit0'), 'reset'],
    ['Ctrl à AZERTY (touche 0)', key('à', 'Digit0'), 'reset'],
    ['Ctrl 0 pavé numérique', key('0', 'Numpad0'), 'reset'],
  ])('%s', (_label, input, action) => {
    expect(zoomShortcut(input, false)).toBe(action);
  });

  it.each([
    ['sans Ctrl', key('+', 'Equal', { control: false })],
    ['AltGr (Ctrl+Alt)', key('=', 'Equal', { alt: true })],
    ['relâchement', key('+', 'Equal', { type: 'keyUp' })],
    ['Ctrl 6 QWERTY (phase 6)', key('6', 'Digit6')],
    ['Ctrl T', key('t', 'KeyT')],
  ])('ignore : %s', (_label, input) => {
    expect(zoomShortcut(input, false)).toBeNull();
  });

  it('macOS : Cmd, pas Ctrl', () => {
    expect(zoomShortcut(key('+', 'Equal', { control: false, meta: true }), true)).toBe('in');
    expect(zoomShortcut(key('+', 'Equal'), true)).toBeNull();
  });
});

describe('nextZoomLevel', () => {
  it('cran de 0,5 ; remise à zéro', () => {
    expect(nextZoomLevel(0, 'in')).toBe(0.5);
    expect(nextZoomLevel(0.5, 'out')).toBe(0);
    expect(nextZoomLevel(2, 'reset')).toBe(0);
  });
});

describe('attachZoomShortcuts', () => {
  it('zoome et retient la touche (ni page ni menu)', () => {
    let handler: (e: { preventDefault: () => void }, i: Electron.Input) => void = () => {};
    let level = 0;
    const contents = {
      on: vi.fn((_: string, h: typeof handler) => (handler = h)),
      getZoomLevel: () => level,
      setZoomLevel: vi.fn((l: number) => (level = l)),
    };
    attachZoomShortcuts(contents as never, false);
    const event = { preventDefault: vi.fn() };
    handler(event, key('-', 'Digit6') as Electron.Input);
    expect(level).toBe(-0.5);
    expect(event.preventDefault).toHaveBeenCalled();

    const other = { preventDefault: vi.fn() };
    handler(other, key('t', 'KeyT') as Electron.Input);
    expect(other.preventDefault).not.toHaveBeenCalled();
    expect(level).toBe(-0.5);
  });
});
