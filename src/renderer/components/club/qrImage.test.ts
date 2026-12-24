// @vitest-environment jsdom
/** Lecture d'un QR dans une image (#2460) : vrai jsQR, image simulée sur le canevas */
import { describe, it, expect, vi, afterEach } from 'vitest';
import QRCode from 'qrcode';
import { decodeQrImage } from './qrImage';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('decodeQrImage', () => {
  it('texte du QR lu dans les pixels de l’image', async () => {
    const text = `https://192.168.1.10:8066/#bpm-join=${'AB'.repeat(32)}`;
    const { modules } = QRCode.create(text);
    const scale = 6;
    const side = (modules.size + 8) * scale;
    const data = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const col = Math.floor(x / scale) - 4;
        const row = Math.floor(y / scale) - 4;
        const inside = col >= 0 && row >= 0 && col < modules.size && row < modules.size;
        if (inside && modules.get(row, col)) data.set([0, 0, 0], (y * side + x) * 4);
      }
    }
    vi.stubGlobal('createImageBitmap', async () => ({ width: side, height: side, close: vi.fn() }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => ({ data, width: side, height: side }),
    } as never);
    expect(await decodeQrImage(new Blob())).toBe(text);
  });
});
