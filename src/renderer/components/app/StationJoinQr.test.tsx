// @vitest-environment jsdom
/** QR « Rejoindre la salle » du poste serveur (#2460, docs/adr/0029) */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StationJoinQr } from './StationJoinQr';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
const print = vi.fn(async (_html: string) => undefined);
vi.mock('../../platform/PlatformContext', () => ({ usePlatform: () => ({ print }) }));
const toDataURL = vi.fn(async (_text: string) => 'data:image/png;base64,AAAA');
vi.mock('qrcode', () => ({ default: { toDataURL: (t: string) => toDataURL(t) } }));

const HEX = 'AB'.repeat(32);
const FP = HEX.match(/../g)!.join(':');

beforeEach(() => vi.clearAllMocks());

describe('StationJoinQr', () => {
  it('contenu : adresse et empreinte ; impression avec les deux', async () => {
    render(<StationJoinQr url="https://192.168.1.10:8065" fingerprint={FP} />);
    fireEvent.click(screen.getByText('Rejoindre la salle (QR)'));
    await screen.findByAltText('Rejoindre la salle (QR)');
    expect(toDataURL).toHaveBeenCalledWith(`https://192.168.1.10:8065/#bpm-join=${HEX}`);
    fireEvent.click(screen.getByText('Imprimer le QR'));
    await waitFor(() => expect(print).toHaveBeenCalled());
    expect(print.mock.calls[0][0]).toContain(FP);
    expect(print.mock.calls[0][0]).toContain('https://192.168.1.10:8065');
  });

  it('HTTP : pas de QR', () => {
    const { container } = render(<StationJoinQr url="http://192.168.1.10:8065" fingerprint={FP} />);
    expect(container).toBeEmptyDOMElement();
  });
});
