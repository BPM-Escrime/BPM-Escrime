// @vitest-environment jsdom
/**
 * Panneau « Horaire annoncé » du kiosque (docs/adr/0079 §9) : rendu par textContent, masqué sans
 * version publiée, lecture de /api/public/announced-schedule seulement, plus de fin estimée.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const req = createRequire(import.meta.url);
const { createAnnouncedController } = req('./kioskAnnounced.js');
const { kioskRows } = req('./announced.js');

const T = (k: string, p?: Record<string, unknown>) =>
  p ? `${k}|${Object.values(p).join('|')}` : k;
const iso = (h: number, m: number) => new Date(2026, 11, 15, h, m).toISOString();
const SCHEDULE = {
  competitionId: 'c1',
  version: 2,
  publishedAt: iso(8, 0),
  blocks: [
    { id: 'a', kind: 'pool', index: 1, strips: [1], start: iso(9, 0), end: iso(10, 0) },
    { id: 'b', kind: 'tableau', index: 2, strips: [1], start: iso(14, 0), end: iso(14, 30) },
  ],
  event: {
    start: iso(9, 0),
    poolsEnd: iso(10, 0),
    tableauStart: iso(14, 0),
    finalAt: iso(14, 0),
    end: iso(14, 30),
  },
};

const okFetch = (schedule: unknown) =>
  vi.fn().mockResolvedValue({ json: async () => ({ schedule }) });
const make = (fetchFn: ReturnType<typeof vi.fn>) =>
  createAnnouncedController({
    doc: document,
    fetchFn,
    getT: () => T,
    rows: kioskRows,
  });

describe('kioskAnnounced.js', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="kiosk-announced" hidden></div>';
  });
  const box = () => document.getElementById('kiosk-announced')!;

  it('affiche poules, finale, fin et version de la dernière version publiée', async () => {
    const fetchFn = okFetch(SCHEDULE);
    await make(fetchFn).refresh();
    expect(fetchFn).toHaveBeenCalledWith('/api/public/announced-schedule', { cache: 'no-store' });
    expect(box().hidden).toBe(false);
    const text = box().textContent!;
    expect(text).toContain('announced.title');
    expect(text).toContain('announced.pool_one|1|1|09:00');
    expect(text).toContain('announced.final|14:00');
    expect(text).toContain('announced.end|14:30');
    expect(text).toContain('announced.version|2');
    expect(text).not.toContain('≈');
  });

  it('masqué sans version publiée, sur horaire vide ou sur erreur réseau', async () => {
    const c = make(okFetch(SCHEDULE));
    await c.refresh();
    expect(box().hidden).toBe(false);
    await make(okFetch(null)).refresh();
    expect(box().hidden).toBe(true);
    await c.refresh();
    await make(okFetch({ ...SCHEDULE, blocks: [], event: null })).refresh();
    expect(box().hidden).toBe(true);
    await c.refresh();
    await make(vi.fn().mockRejectedValue(new Error('réseau'))).refresh();
    expect(box().hidden).toBe(true);
  });

  it('les données du serveur ne passent jamais par innerHTML (textContent seulement)', async () => {
    const evil = { ...SCHEDULE, version: '<img src=x onerror=alert(1)>' };
    await make(okFetch(evil)).refresh();
    expect(box().querySelector('img')).toBeNull();
  });
});

describe('kiosque : plus de fin estimée (docs/adr/0079 §9)', () => {
  const root = path.join(__dirname, '..');
  const kiosk = fs.readFileSync(path.join(root, 'kiosk.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, 'kioskApp.js'), 'utf8');

  it('ni bandeau, ni option, ni script, ni route de fin estimée', () => {
    expect(kiosk).not.toMatch(/kiosk-eta|cb-eta|kioskEta|show_eta|dashboard\.eta|public\/eta/);
    expect(app).not.toMatch(/kioskShowEta|kioskRefreshEta|public\/eta/);
    expect(fs.existsSync(path.join(__dirname, 'kioskEta.js'))).toBe(false);
  });

  it('panneau « Horaire annoncé » chargé au démarrage, relu aux événements de données', () => {
    expect(kiosk).toContain('id="kiosk-announced"');
    expect(kiosk).toContain('<script src="/js/announced.js"></script>');
    expect(kiosk).toContain('<script src="/js/kioskAnnounced.js"></script>');
    expect(app).toContain('window.kioskRefreshAnnounced');
    // jamais de polling : le rafraîchissement passe par resyncAll (kiosk:data, reconnexion)
    expect(app).toMatch(/function resyncAll\(\) \{[\s\S]*kioskRefreshAnnounced\(\)/);
    const script = fs.readFileSync(path.join(__dirname, 'kioskAnnounced.js'), 'utf8');
    expect(script).not.toMatch(/setInterval/);
    expect(script).not.toMatch(/innerHTML/);
  });
});
