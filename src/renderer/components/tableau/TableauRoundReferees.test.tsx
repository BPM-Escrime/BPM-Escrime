// @vitest-environment jsdom
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
import TableauRoundReferees from './TableauRoundReferees';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';

describe('TableauRoundReferees', () => {
  it('tour entièrement joué : bouton inactif, aucune requête', () => {
    const call = vi.fn();
    render(
      <BpmClientProvider client={{ call, query: vi.fn() } as unknown as BpmClient}>
        <TableauRoundReferees competitionId="c1" round={8} played replace={false} />
      </BpmClientProvider>
    );
    const button = screen.getByRole('button', { name: 'Affecter les arbitres' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);
    expect(call).not.toHaveBeenCalled();
  });
});
