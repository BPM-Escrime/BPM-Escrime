import { describe, it, expect } from 'vitest';
import { publicDisplayOrigin } from './publicDisplayOrigin';

describe('publicDisplayOrigin (#2847)', () => {
  it('HTTPS + port d’affichage actif : origine HTTP du même hôte', () => {
    expect(
      publicDisplayOrigin({
        url: 'https://192.168.1.10:8066',
        publicDisplay: { enabled: true, port: 9066 },
      })
    ).toBe('http://192.168.1.10:9066');
  });

  it('suit le port réel (repli)', () => {
    expect(
      publicDisplayOrigin({
        url: 'https://10.0.0.2:8067',
        publicDisplay: { enabled: true, port: 9100 },
      })
    ).toBe('http://10.0.0.2:9100');
  });

  it('désactivé, sans port ou sans état : null', () => {
    expect(
      publicDisplayOrigin({ url: 'https://h:8066', publicDisplay: { enabled: false } })
    ).toBeNull();
    expect(
      publicDisplayOrigin({ url: 'https://h:8066', publicDisplay: { enabled: true } })
    ).toBeNull();
    expect(publicDisplayOrigin({ url: 'https://h:8066' })).toBeNull();
  });

  it('adresse invalide : null', () => {
    expect(
      publicDisplayOrigin({ url: '', publicDisplay: { enabled: true, port: 9066 } })
    ).toBeNull();
  });
});
