/**
 * @vitest-environment jsdom
 * Refus `license_duplicate` affiché traduit (#2383, docs/adr/0051, 0009).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ApiError } from '../../../shared/api/client';
import { ClubMemberEditModal } from './ClubMemberEditModal';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en' }),
}));
afterEach(cleanup);

describe('ClubMemberEditModal', () => {
  it('licence en double : message traduit, pas celui du moteur', async () => {
    render(
      <ClubMemberEditModal
        member={{ id: 'm', firstName: 'Ada', lastName: 'L', weapons: [], license: '1' } as never}
        onClose={vi.fn()}
        onSave={async () => {
          throw new ApiError('license_duplicate', 'Licence déjà portée');
        }}
      />
    );
    fireEvent.click(screen.getByText('actions.save'));
    expect(await screen.findByText('apiError.license_duplicate')).toBeTruthy();
  });
});
