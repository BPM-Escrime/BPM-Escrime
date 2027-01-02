/**
 * Port d'affichage public HTTP en lecture seule (ADR-0065, #2642) : routes servies, projection
 * des données, et serveur réel (HTTP + Socket.IO rôle overlay).
 */
import { describe, it, expect, afterEach } from 'vitest';
import * as http from 'http';
import type { AddressInfo } from 'net';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  displayArena,
  displayFencer,
  projectDisplayUpdate,
  publicDisplayPort,
  publicDisplayRoute,
} from './publicDisplay';
import * as fs from 'fs';
import * as path from 'path';
import { buildPage } from './pageStore';
import { buildObsJson, displayObsJson } from './obsJson';
import type { StoredBody } from './pageStore';
import { PublicDisplay, publicDisplayDeps, type PublicDisplayDeps } from './publicDisplayServer';
import { publicArena } from './arenaBroadcast';
import type { Arena, ArenaUpdate } from '../../shared/types/remote';

const fencer = {
  id: 'f1',
  lastName: 'DUPONT',
  firstName: 'Jean',
  club: 'Escrime Club',
  nationality: 'FRA',
  license: 'L-123',
  birthDate: '1990-01-01',
  photo: 'data:image/png;base64,AAAA',
};

const arenaFixture = {
  id: 'arena1',
  name: 'Piste 1',
  number: 1,
  status: 'in_progress',
  startTime: null,
  settings: { secret: true },
  password: 'mdp-arbitre',
  swapped: false,
  currentMatch: {
    id: 'm1',
    fencerA: fencer,
    fencerB: { id: 'f2', lastName: 'MARTIN', firstName: 'Paul', license: 'L-9' },
    scoreA: 3,
    scoreB: 2,
  },
} as unknown as Arena;

const arenaFixtureWithReferee = {
  ...arenaFixture,
  currentMatch: { ...arenaFixture.currentMatch!, referee: { id: 'r1', name: 'Arbitre Secret' } },
} as unknown as Arena;

describe('publicDisplayPort', () => {
  it('ajoute 1000 au port de saisie', () => {
    expect(publicDisplayPort(8066)).toBe(9066);
    expect(publicDisplayPort(8067)).toBe(9067);
  });
});

describe('page overlay réelle', () => {
  it('chaque <script src> local de la page construite est servi par le port d’affichage', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../remote/overlay.html'), 'utf-8');
    const assets = new Map<string, StoredBody>();
    const page = buildPage(html, assets);
    const built = page.body.toString('utf-8');
    const srcs = [...built.matchAll(/<script[^>]*\ssrc="(\/[^"]+)"/g)].map(m => m[1]);
    expect(assets.size).toBeGreaterThan(0);
    for (const url of [...srcs, ...assets.keys()]) {
      expect(publicDisplayRoute('GET', url), url).not.toBeNull();
    }
  });
});

describe('pages distantes : polices et mise en page (#2868, #2869)', () => {
  const remote = (name: string): string =>
    fs.readFileSync(path.join(__dirname, '../../remote', name), 'utf-8');

  it("chaque @font-face de l'overlay et de l'arène pointe un fichier servi (CSP font-src 'self')", () => {
    for (const page of ['overlay.html', 'arena.html']) {
      const html = remote(page);
      expect(html, page).not.toMatch(/url\(['"]?data:font/);
      for (const m of html.matchAll(/url\('(\/fonts\/DSEG7Classic-[^']+)'\)/g)) {
        expect(fs.existsSync(path.join(__dirname, '../../remote', m[1])), m[1]).toBe(true);
        expect(publicDisplayRoute('GET', m[1]), m[1]).not.toBeNull();
      }
    }
  });

  it(".fencer-row de l'overlay reste en flex (score à côté du nom)", () => {
    expect(remote('overlay.html')).toMatch(/\.fencer-row\s*\{[^}]*display:\s*flex/);
  });
});

describe('publicDisplayRoute', () => {
  it('sert la page overlay en GET et HEAD, avec ou sans alias', () => {
    expect(publicDisplayRoute('GET', '/arene1/overlay')).toEqual({ kind: 'overlay' });
    expect(publicDisplayRoute('HEAD', '/arena2/overlay')).toEqual({ kind: 'overlay' });
  });

  it('sert la police 7 segments des scores en fichier (#2869)', () => {
    expect(publicDisplayRoute('GET', '/fonts/DSEG7Classic-Bold.woff2')).toEqual({ kind: 'asset' });
    expect(publicDisplayRoute('GET', '/fonts/Inter-latin-Variable.woff2')).toBeNull();
  });

  it('sert les statiques de la page overlay seulement', () => {
    expect(publicDisplayRoute('GET', '/common.js')).toEqual({ kind: 'asset' });
    expect(publicDisplayRoute('GET', '/tokens.css')).toEqual({ kind: 'asset' });
    expect(publicDisplayRoute('GET', '/app.js')).toBeNull();
  });

  it("sert l'état d'une arène en lecture", () => {
    expect(publicDisplayRoute('GET', '/api/arenas/arena1')).toEqual({
      kind: 'arena',
      arenaId: 'arena1',
    });
  });

  it('sert les scripts externalisés des pages (/_a/<hash>.js) seulement', () => {
    expect(publicDisplayRoute('GET', '/_a/0a1b2c3d.js')).toEqual({ kind: 'asset' });
    expect(publicDisplayRoute('GET', '/_a/1deaNQOehgsyve9H.js')).toEqual({ kind: 'asset' });
    expect(publicDisplayRoute('GET', '/_a/../secret.js')).toBeNull();
    expect(publicDisplayRoute('GET', '/_a/0a1b2c3d.css')).toBeNull();
  });

  it('obs-json : GET seulement, sur une arène', () => {
    expect(publicDisplayRoute('GET', '/api/arenas/arena1/obs-json')).toEqual({
      kind: 'obsJson',
      arenaId: 'arena1',
    });
    expect(publicDisplayRoute('HEAD', '/api/arenas/arena1/obs-json')).toMatchObject({
      kind: 'obsJson',
    });
  });

  it('refuse toute autre route et toute écriture', () => {
    expect(publicDisplayRoute('GET', '/arene1/referee')).toBeNull();
    expect(publicDisplayRoute('GET', '/api/arenas/arena1/obs-json/x')).toBeNull();
    expect(publicDisplayRoute('POST', '/api/arenas/arena1/obs-json')).toBeNull();
    expect(publicDisplayRoute('GET', '/api/referees/rotation-report')).toBeNull();
    expect(publicDisplayRoute('GET', '/overlay-config')).toBeNull();
    // Écran de projecteur : serveur de saisie, en HTTPS, seulement (docs/adr/0128 § 9)
    expect(publicDisplayRoute('GET', '/competition/c1/ecran')).toBeNull();
    expect(publicDisplayRoute('POST', '/arene1/overlay')).toBeNull();
    expect(publicDisplayRoute('PUT', '/api/arenas/arena1')).toBeNull();
  });
});

describe('projection des données', () => {
  it('ne garde du tireur que le nom, le club et la nation', () => {
    expect(displayFencer(fencer)).toEqual({
      id: 'f1',
      lastName: 'DUPONT',
      firstName: 'Jean',
      club: 'Escrime Club',
      nationality: 'FRA',
    });
    expect(displayFencer(undefined)).toBeNull();
  });

  it('retire tablettes, prochain match et appareil de piste de la mise à jour', () => {
    const update = {
      arenaId: 'arena1',
      status: 'in_progress',
      match: { id: 'm1', scoreA: 1, fencerA: fencer, fencerB: fencer },
      fencerA: fencer,
      referees: [{ id: 'r1', name: 'Arbitre' }],
      nextMatch: { id: 'm2', fencerA: fencer },
      cyrano: { deviceId: 'x' },
    } as unknown as ArenaUpdate;
    const out = projectDisplayUpdate(update) as Record<string, unknown>;
    expect(out).not.toHaveProperty('referees');
    expect(out).not.toHaveProperty('nextMatch');
    expect(out).not.toHaveProperty('cyrano');
    expect(out.status).toBe('in_progress');
    expect(out.fencerA).toEqual(displayFencer(fencer));
    const match = out.match as { scoreA: number; fencerA: unknown };
    expect(match.scoreA).toBe(1);
    expect(match.fencerA).toEqual(displayFencer(fencer));
    expect(JSON.stringify(out)).not.toContain('L-123');
    expect(JSON.stringify(out)).not.toContain('photo');
  });

  it("ne sert de l'arène ni mot de passe ni réglages", () => {
    const out = displayArena(arenaFixture);
    expect(out).not.toHaveProperty('password');
    expect(out).not.toHaveProperty('settings');
    expect(out.id).toBe('arena1');
    const match = out.currentMatch as { fencerB: unknown; scoreA: number };
    expect(match.scoreA).toBe(3);
    expect(JSON.stringify(out)).not.toContain('L-9');
    expect(JSON.stringify(out)).not.toContain('mdp-arbitre');
  });

  it('combat interrompu : `interrupted` sans motif (ADR-0105)', () => {
    const out = displayArena({
      ...arenaFixture,
      status: 'in_progress',
      interruption: { motive: 'material' },
      interruptionMatchId: arenaFixture.currentMatch!.id,
    });
    expect(out.interrupted).toBe(true);
    expect(JSON.stringify(out)).not.toContain('material');
  });
});

describe('PublicDisplay (serveur réel)', () => {
  const cleanups: Array<() => Promise<void> | void> = [];
  afterEach(async () => {
    while (cleanups.length) await cleanups.pop()!();
  });

  function makeDisplay(overrides: Partial<PublicDisplayDeps> = {}) {
    const deps: PublicDisplayDeps = {
      getArena: id => (id === 'arena1' ? arenaFixture : null),
      getLastUpdate: () => ({ arenaId: 'arena1', status: 'in_progress' }) as ArenaUpdate,
      getObsJson: id =>
        id === 'arena1'
          ? displayObsJson(
              buildObsJson({
                arenaId: id,
                arena: arenaFixtureWithReferee,
                weapon: 'E',
                touches: { touchesA: ['A', 'B'], touchesB: ['C'] },
                cards: undefined,
                suddenDeath: undefined,
                waitingOvertime: undefined,
              })
            )
          : null,
      sendHtml: (_name, res) => {
        res.status(200).type('html').send('<!DOCTYPE html><p>overlay</p>');
      },
      getLang: () => 'en',
      sendAsset: (_req, res) => {
        res.status(200).type('js').send('// asset');
        return true;
      },
      ...overrides,
    };
    const display = new PublicDisplay(deps);
    cleanups.push(() => display.stop());
    return display;
  }

  function request(
    port: number,
    method: string,
    path: string
  ): Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }> {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path }, res => {
        let body = '';
        res.on('data', c => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
      });
      req.on('error', reject);
      req.end();
    });
  }

  const portOf = (display: PublicDisplay): number => {
    const server = (display as unknown as { server: http.Server }).server;
    return (server.address() as AddressInfo).port;
  };

  it('désactivé par défaut : aucune écoute', () => {
    const display = makeDisplay();
    expect(display.status()).toEqual({ enabled: false });
  });

  it("redirige l'overlay vers ?lang= du poste, sans le réécrire s'il est présent (#2870)", async () => {
    const display = makeDisplay();
    await display.start(0, '127.0.0.1');
    const port = portOf(display);
    const first = await request(port, 'GET', '/arene1/overlay?theme=dark');
    expect(first.status).toBe(302);
    expect(first.headers.location).toBe('/arene1/overlay?theme=dark&lang=en');
    expect((await request(port, 'GET', '/arene1/overlay?lang=de')).status).toBe(200);
  });

  it("sert l'overlay, son état d'arène et ses statiques, 404 pour le reste", async () => {
    const display = makeDisplay();
    await display.start(0, '127.0.0.1');
    const port = portOf(display);
    expect(display.status()).toMatchObject({ enabled: true, port: 0 });

    const page = await request(port, 'GET', '/arene1/overlay?theme=dark&lang=fr');
    expect(page.status).toBe(200);
    expect(page.body).toContain('overlay');

    const api = await request(port, 'GET', '/api/arenas/arena1');
    expect(api.status).toBe(200);
    expect(api.body).not.toContain('mdp-arbitre');
    expect(api.body).not.toContain('L-123');

    // Endpoint JSON de l'overlay (ADR-0065) : tireurs réduits, sans arbitre ni donnée de saisie
    const obs = await request(port, 'GET', '/api/arenas/arena1/obs-json');
    expect(obs.status).toBe(200);
    const view = JSON.parse(obs.body);
    expect(view).toMatchObject({ arenaId: 'arena1', weapon: 'E', match: { scoreA: 3 } });
    expect(view.touches.A.zones).toEqual({ A: 1, B: 1, C: 0 });
    expect(obs.body).not.toContain('Arbitre Secret');
    expect(obs.body).not.toContain('L-123');
    expect(obs.body).not.toContain('mdp-arbitre');
    expect((await request(port, 'GET', '/api/arenas/arena9/obs-json')).status).toBe(404);

    expect((await request(port, 'GET', '/api/arenas/arena9')).status).toBe(404);
    expect((await request(port, 'GET', '/api/referees/rotation-report')).status).toBe(404);
    expect((await request(port, 'GET', '/overlay-config')).status).toBe(404);
    expect((await request(port, 'POST', '/arene1/overlay')).status).toBe(404);
    // Pas de cookie posé sur ce port
    expect(page.headers['set-cookie']).toBeUndefined();
  });

  it('socket : seul le rôle overlay rejoint et reçoit les mises à jour projetées', async () => {
    const display = makeDisplay();
    await display.start(0, '127.0.0.1');
    const port = portOf(display);

    const overlay: Socket = ioClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      reconnection: false,
    });
    cleanups.push(() => {
      overlay.disconnect();
    });
    const first = new Promise<Record<string, unknown>>(resolve => {
      overlay.on('arena:arena1:update', (data: Record<string, unknown>) => resolve(data));
    });
    await new Promise<void>(resolve => overlay.on('connect', () => resolve()));
    overlay.emit('join_arena', { arenaId: 'arena1', role: 'overlay' });
    expect((await first).status).toBe('in_progress');

    const refused: Socket = ioClient(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      reconnection: false,
    });
    cleanups.push(() => {
      refused.disconnect();
    });
    const dropped = new Promise<string>(resolve => refused.on('disconnect', r => resolve(r)));
    await new Promise<void>(resolve => refused.on('connect', () => resolve()));
    refused.emit('join_arena', { arenaId: 'arena1', role: 'kiosk' });
    await dropped;

    const live = new Promise<Record<string, unknown>>(resolve => {
      overlay.on('arena:arena1:update', (data: Record<string, unknown>) => resolve(data));
    });
    display.broadcast('arena1', {
      arenaId: 'arena1',
      status: 'finished',
      referees: [{ id: 'r1' }],
    } as unknown as ArenaUpdate);
    const update = await live;
    expect(update.status).toBe('finished');
    expect(update).not.toHaveProperty('referees');
  });

  it('port pris : erreur gardée dans le statut, serveur de saisie non touché', async () => {
    const blocker = http.createServer();
    await new Promise<void>(resolve => blocker.listen(0, '127.0.0.1', () => resolve()));
    cleanups.push(() => new Promise<void>(resolve => blocker.close(() => resolve())));
    const busy = (blocker.address() as AddressInfo).port;

    const display = makeDisplay();
    await expect(display.start(busy, '127.0.0.1')).rejects.toThrow();
    expect(display.status().enabled).toBe(false);
    expect(display.status().error).toBeTruthy();
  });

  it('stop ferme le port', async () => {
    const display = makeDisplay();
    await display.start(0, '127.0.0.1');
    const port = portOf(display);
    await display.stop();
    expect(display.status()).toEqual({ enabled: false });
    await expect(request(port, 'GET', '/arene1/overlay')).rejects.toThrow();
  });
});

describe('phase du match sur le port d’affichage (#2846, ADR-0065)', () => {
  it('GET /api/arenas/:id et la mise à jour gardent le tour et le numéro de poule', () => {
    const arena = {
      ...arenaFixture,
      currentMatch: { ...arenaFixture.currentMatch!, round: 32, poolNumber: 3 },
    } as unknown as Arena;
    expect(displayArena(arena).currentMatch).toMatchObject({ round: 32, poolNumber: 3 });
    const update = projectDisplayUpdate({ match: arena.currentMatch, status: 'ready' });
    expect(update.match).toMatchObject({ round: 32, poolNumber: 3 });
  });
});

describe('port d’affichage : mêmes données que la saisie (#2846, ADR-0065)', () => {
  it('GET /api/arenas/:id du port d’affichage porte la phase, comme celui de la saisie', () => {
    const sessionMatches = [{ id: 'm1', poolNumber: 3 }];
    const arena = {
      ...arenaFixture,
      currentMatch: { ...arenaFixture.currentMatch!, poolId: 'uuid-pool' },
    } as unknown as Arena;
    const deps = publicDisplayDeps({
      arenaCards: new Map(),
      arenaSuddenDeath: new Map(),
      arenaTouches: new Map(),
      arenaWaitingOvertime: new Map(),
      currentLang: 'fr',
      sessionWeapon: 'E',
      arenaEventBuffer: new Map(),
      assets: new Map(),
      staticFiles: new Map(),
      sessionMatches,
      getArena: () => arena,
      sendHtmlFromMemory: () => undefined,
    });
    const shown = displayArena(deps.getArena('arena1')!);
    expect(shown.currentMatch).toMatchObject({ poolNumber: 3 });
    expect(shown.currentMatch).toEqual(
      expect.objectContaining({
        poolNumber: publicArena(arena, sessionMatches).currentMatch!.poolNumber,
      })
    );
    expect(shown).not.toHaveProperty('password');
  });

  it('dernière mise à jour du port d’affichage : cartons ajoutés (#2845)', () => {
    const deps = publicDisplayDeps({
      arenaCards: new Map([['arena1', { cardsA: ['white', 'yellow'], cardsB: ['p-red'] }]]),
      arenaSuddenDeath: new Map(),
      arenaTouches: new Map(),
      arenaWaitingOvertime: new Map(),
      currentLang: 'fr',
      sessionWeapon: 'E',
      arenaEventBuffer: new Map([
        [
          'arena1',
          [{ event: { arenaId: 'arena1', status: 'in_progress' } as ArenaUpdate, timestamp: 1 }],
        ],
      ]),
      assets: new Map(),
      staticFiles: new Map(),
      sessionMatches: [],
      getArena: () => arenaFixture,
      sendHtmlFromMemory: () => undefined,
    });
    expect(deps.getLastUpdate('arena1')).toMatchObject({
      cardsA: ['white', 'yellow'],
      cardsB: ['p-red'],
    });
    expect(deps.getLastUpdate('arena9')).toBeUndefined();
  });

  it('obs-json du port d’affichage : vue réduite, sans arbitre ; arène inconnue : null', () => {
    const arena = arenaFixtureWithReferee;
    const deps = publicDisplayDeps({
      arenaCards: new Map(),
      arenaSuddenDeath: new Map(),
      arenaTouches: new Map([['arena1', { touchesA: ['A'], touchesB: [] }]]),
      arenaWaitingOvertime: new Map(),
      currentLang: 'fr',
      sessionWeapon: 'E',
      arenaEventBuffer: new Map(),
      assets: new Map(),
      staticFiles: new Map(),
      sessionMatches: [],
      getArena: id => (id === 'arena1' ? arena : null),
      sendHtmlFromMemory: () => undefined,
    });
    const view = deps.getObsJson('arena1')!;
    expect(view).toMatchObject({ arenaId: 'arena1', weapon: 'E' });
    expect(JSON.stringify(view)).not.toMatch(/Arbitre Secret|L-123|mdp-arbitre/);
    expect(deps.getObsJson('arena9')).toBeNull();
  });
});
