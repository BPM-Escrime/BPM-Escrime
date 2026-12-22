import { describe, it, expect } from 'vitest';
import { diplomaDataUrl, MAX_DIPLOMA_BYTES } from './clubDiploma';

describe('diplôme du maître d’armes (#2918)', () => {
  it('PDF, JPEG et PNG acceptés ; le reste refusé', () => {
    for (const type of ['application/pdf', 'image/jpeg', 'image/png']) {
      expect(diplomaDataUrl(`data:${type};base64,QUJD`)).toBeDefined();
    }
    expect(diplomaDataUrl('data:text/html;base64,QUJD')).toBeUndefined();
    expect(diplomaDataUrl('https://example.org/x.pdf')).toBeUndefined();
    expect(diplomaDataUrl(null)).toBeUndefined();
  });
});

describe('taille du diplôme (ADR-0103)', () => {
  it('5 Mo acceptés, au-delà refusé', () => {
    const url = (bytes: number) =>
      `data:application/pdf;base64,${'A'.repeat(Math.ceil((bytes * 4) / 3))}`;
    expect(MAX_DIPLOMA_BYTES).toBe(5 * 1024 * 1024);
    expect(diplomaDataUrl(url(MAX_DIPLOMA_BYTES))).toBeDefined();
    expect(diplomaDataUrl(url(MAX_DIPLOMA_BYTES + 200))).toBeUndefined();
  });
});
