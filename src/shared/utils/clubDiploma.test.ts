import { describe, it, expect } from 'vitest';
import { diplomaDataUrl } from './clubDiploma';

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
