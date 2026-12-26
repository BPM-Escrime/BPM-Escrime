import { describe, it, expect } from 'vitest';
import { ApiError } from '../../../shared/api/client';
import { clubErrorText } from './clubErrorText';

const t = (k: string) => k;

describe('clubErrorText', () => {
  it('licence en double : clé traduite ; autres erreurs : message du moteur', () => {
    expect(clubErrorText(new ApiError('license_duplicate', 'x'), t)).toBe(
      'apiError.license_duplicate'
    );
    expect(clubErrorText(new ApiError('club_refused', 'Séance fermée'), t)).toBe('Séance fermée');
  });
});
