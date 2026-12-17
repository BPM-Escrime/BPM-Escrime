// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { OBSOverlayConfig } from './OBSOverlayConfig';

vi.mock('../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const urls = (): string[] =>
  Array.from(document.querySelectorAll('code')).map(c => c.textContent ?? '');

describe('OBSOverlayConfig (#2847)', () => {
  it('l’endpoint JSON utilise l’identifiant d’arène arena{N}', () => {
    render(<OBSOverlayConfig serverUrl="http://10.0.0.1:8066" arenaCount={2} />);
    expect(urls()[1]).toBe('http://10.0.0.1:8066/api/arenas/arena1/obs-json');
  });

  it('options par défaut : aucun paramètre superflu', () => {
    render(<OBSOverlayConfig serverUrl="http://10.0.0.1:8066" arenaCount={1} />);
    expect(urls()[0]).toBe('http://10.0.0.1:8066/arene1/overlay?w=1280&h=160');
  });

  it('scores, inversion, logo et délai du résultat entrent dans l’URL', () => {
    render(<OBSOverlayConfig serverUrl="http://10.0.0.1:8066" arenaCount={1} />);
    fireEvent.change(screen.getByLabelText('obsOverlay.scores'), { target: { value: 'inner' } });
    fireEvent.click(screen.getByLabelText('obsOverlay.swap'));
    fireEvent.change(screen.getByLabelText('obsOverlay.logo'), {
      target: { value: 'http://10.0.0.9/logo.png' },
    });
    fireEvent.change(screen.getByLabelText('obsOverlay.holdresult'), { target: { value: '10' } });
    const url = new URL(urls()[0]);
    expect(url.searchParams.get('scores')).toBe('inner');
    expect(url.searchParams.get('swap')).toBe('1');
    expect(url.searchParams.get('logo')).toBe('http://10.0.0.9/logo.png');
    expect(url.searchParams.get('holdresult')).toBe('10');
  });

  it('en HTTPS avec affichage public : URL HTTP ; sans lui : rappel', () => {
    const { unmount } = render(
      <OBSOverlayConfig
        serverUrl="https://10.0.0.1:8066"
        arenaCount={1}
        publicDisplayUrl="http://10.0.0.1:9066"
      />
    );
    expect(urls()[0]).toMatch(/^http:\/\/10\.0\.0\.1:9066\/arene1\/overlay/);
    // L'endpoint JSON n'est pas servi sur le port d'affichage : il reste sur la saisie distante
    expect(urls()[1]).toBe('https://10.0.0.1:8066/api/arenas/arena1/obs-json');
    expect(screen.getByText('obsOverlay.http_note')).toBeTruthy();
    expect(screen.queryByText('obsOverlay.https_hint')).toBeNull();
    unmount();
    render(<OBSOverlayConfig serverUrl="https://10.0.0.1:8066" arenaCount={1} />);
    expect(screen.getByText('obsOverlay.https_hint')).toBeTruthy();
  });
});
