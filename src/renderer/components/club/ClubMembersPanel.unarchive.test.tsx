/**
 * @vitest-environment jsdom
 * Désarchivage refusé pour licence en double : message traduit (#2383, docs/adr/0051, 0009).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ApiError } from '../../../shared/api/client';
import { ClubMembersPanel } from './ClubMembersPanel';

const showToast = vi.fn();
const member = {
  id: 'm',
  clubId: 'c',
  firstName: 'Ada',
  lastName: 'LOVELACE',
  license: '1',
  weapons: [],
  active: false,
  cardCode: '0123456789',
};
const api = {
  listMembers: async () => [member],
  updateMember: async () => {
    throw new ApiError('license_duplicate', 'Licence déjà portée');
  },
};

vi.mock('../../hooks/useTranslation', () => {
  const t = (k: string) => k;
  return { useTranslation: () => ({ t, language: 'en' }) };
});
vi.mock('../../api/clubApi', () => ({ useClubApi: () => api }));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../ConfirmDialog', () => ({ useConfirm: () => ({ confirm: async () => true }) }));
afterEach(cleanup);

describe('ClubMembersPanel', () => {
  it('désarchivage refusé : clé traduite en notification', async () => {
    render(<ClubMembersPanel clubId="c" settings={{} as never} />);
    fireEvent.click(await screen.findByLabelText('club.unarchive'));
    await vi.waitFor(() =>
      expect(showToast).toHaveBeenCalledWith('apiError.license_duplicate', 'error')
    );
  });
});
