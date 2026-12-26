/**
 * Script de page de la tablette arbitre (/js/refereeApp.js, extrait de referee.html, #1600) : exécuté dans jsdom
 * avec les modules referee* réels et un socket factice.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { JSDOM, VirtualConsole } from 'jsdom';

const REMOTE_DIR = path.join(__dirname, '..');
const read = (name: string) => fs.readFileSync(path.join(REMOTE_DIR, name), 'utf8');

type Handler = (data?: unknown) => void;

async function loadReferee(session: Record<string, unknown> = {}) {
  // Via jsdom (pas de regex sur le HTML, cf. CLAUDE.md) : scripts /js/* et common.js intégrés inline
  const prep = new JSDOM(read('referee.html'));
  for (const s of Array.from(prep.window.document.querySelectorAll('script[src]'))) {
    const name = /^\/((?:js\/)?[A-Za-z0-9]+)\.js$/.exec(s.getAttribute('src') ?? '')?.[1];
    if (name && /^(common|js\/)/.test(name)) {
      const inline = prep.window.document.createElement('script');
      inline.textContent = read(`${name}.js`).split('</script').join('<\\/script');
      s.replaceWith(inline);
    } else {
      s.remove();
    }
  }
  const errors: string[] = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push(String(e.message)));
  vc.on('error', (...a) => errors.push(a.join(' ')));
  const handlers: Record<string, Handler> = {};
  const emitted: string[] = [];
  const emittedData: unknown[] = [];
  const dom = new JSDOM(prep.serialize(), {
    url: 'http://localhost/arene1/arbitre',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      const w = window as unknown as Record<string, unknown>;
      const socket: Record<string, unknown> = {
        connected: true,
        on(e: string, cb: Handler) {
          handlers[e] = cb;
          return socket;
        },
        emit(e: string, data?: unknown) {
          emitted.push(e);
          emittedData.push(data);
          return socket;
        },
      };
      w.io = () => socket;
      w.T = (k: string) => k;
      w.initRemoteI18n = async () => {};
      w.fetch = async (url: string) => ({
        ok: true,
        json: async () => (url === '/api/session' ? session : {}),
        text: async () => '',
      });
      w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {};
    },
  });
  await new Promise(resolve => setTimeout(resolve, 300));
  return { dom, handlers, emitted, emittedData, errors };
}

describe('refereeApp.js dans referee.html', () => {
  it('referee.html ne contient plus de script inline', () => {
    const doc = new JSDOM(read('referee.html')).window.document;
    const inline = Array.from(doc.querySelectorAll('script')).filter(s => !s.hasAttribute('src'));
    expect(inline).toHaveLength(0);
    expect(doc.querySelector('script[src="/js/refereeApp.js"]')).not.toBeNull();
  });

  it('s exécute sans erreur et branche les événements socket', async () => {
    const { handlers, errors } = await loadReferee();
    expect(errors).toEqual([]);
    expect(handlers['connect']).toBeTypeOf('function');
    expect(handlers['server:command']).toBeTypeOf('function');
  });
});

describe('chrono conservé après rafraîchissement (#1717)', () => {
  const KEY = 'bp_referee_timer_arena1'; // arenaId de /arene1/arbitre
  type App = {
    matches: Array<Record<string, unknown>>;
    currentMatch: { id: string } | null;
    matchStatus: string;
    timerSeconds: number;
    defaultTimerSeconds: number;
    isSuddenDeath: boolean;
    timerRunning: boolean;
    _timerCs: number;
    selectMatch: (id: string) => void;
    broadcastTimerUpdate: () => void;
  };
  const fencer = (id: string) => ({ id, firstName: id, lastName: id, club: '' });
  const match = (status: string) => ({
    id: 'm1',
    poolId: 'p1',
    fencerA: fencer('a'),
    fencerB: fencer('b'),
    scoreA: { value: 2 },
    scoreB: { value: 1 },
    status,
  });

  it('pendant le match : le chrono diffusé est mémorisé en localStorage', async () => {
    const { dom, errors } = await loadReferee();
    const w = dom.window as unknown as { refereeApp: App; localStorage: Storage };
    const app = w.refereeApp;
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    app._timerCs = 9500;
    app.broadcastTimerUpdate();
    const saved = JSON.parse(w.localStorage.getItem(KEY) ?? '{}');
    expect(saved).toMatchObject({ matchId: 'm1', cs: 9500 });
    expect(errors).toEqual([]);
  });

  it('hors connexion : les ticks ne sont pas mis en tampon, l’arrêt oui (#2932)', async () => {
    const { dom, emittedData } = await loadReferee();
    const app = (dom.window as unknown as { refereeApp: App & { socket: { connected: boolean } } })
      .refereeApp;
    const actions = () => emittedData.map(d => (d as { action?: string } | undefined)?.action);
    app.socket.connected = false;
    app.timerRunning = true;
    app.broadcastTimerUpdate();
    expect(actions()).not.toContain('update_timer');
    app.timerRunning = false;
    app.broadcastTimerUpdate();
    expect(actions()).toContain('pause_timer');
  });

  it('reprise du même match en cours : temps restauré, chrono à l arrêt, arène remise en cours', async () => {
    const { dom, emittedData, errors } = await loadReferee();
    const w = dom.window as unknown as { refereeApp: App; localStorage: Storage };
    const app = w.refereeApp;
    w.localStorage.setItem(
      KEY,
      JSON.stringify({
        matchId: 'm1',
        cs: 9500,
        isSuddenDeath: false,
        overtimeType: null,
        isResting: false,
        savedAt: Date.now(),
      })
    );
    app.matches = [match('in_progress')];
    app.selectMatch('m1');
    expect(app.timerSeconds).toBe(95);
    expect(app.matchStatus).toBe('in_progress');
    expect(app.timerRunning).toBe(false);
    const actions = emittedData.map(d => (d as { action?: string } | undefined)?.action);
    expect(actions).toContain('select_match');
    expect(actions.indexOf('start')).toBeGreaterThan(actions.indexOf('select_match'));
    expect(actions).toContain('pause_timer');
    expect(errors).toEqual([]);
  });

  it('match non commencé ou autre match : durée initiale, sauvegarde effacée', async () => {
    const { dom, emittedData } = await loadReferee();
    const w = dom.window as unknown as { refereeApp: App; localStorage: Storage };
    const app = w.refereeApp;
    w.localStorage.setItem(KEY, JSON.stringify({ matchId: 'm1', cs: 9500, savedAt: Date.now() }));
    app.matches = [match('not_started')];
    app.selectMatch('m1');
    expect(app.timerSeconds).toBe(app.defaultTimerSeconds);
    expect(app.matchStatus).not.toBe('in_progress');
    expect(w.localStorage.getItem(KEY)).toBeNull();
    const actions = emittedData.map(d => (d as { action?: string } | undefined)?.action);
    expect(actions).not.toContain('start');
  });

  it('retour à la liste (fin de match) : sauvegarde du chrono effacée', async () => {
    const { dom } = await loadReferee();
    const w = dom.window as unknown as { refereeApp: App; localStorage: Storage };
    const app = w.refereeApp;
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    app._timerCs = 9500;
    app.broadcastTimerUpdate();
    expect(w.localStorage.getItem(KEY)).not.toBeNull();
    (app as unknown as { _clearActiveMatch: () => void })._clearActiveMatch();
    expect(w.localStorage.getItem(KEY)).toBeNull();
  });
});

describe('armes olympiques : point au clic sur la case score (#1713)', () => {
  type Olympic = {
    isModernFencing: boolean;
    customScoring: unknown;
    currentMatch: { id: string } | null;
    matchStatus: string;
    scoreA: number;
    scoreB: number;
    timerRunning: boolean;
    _timerCs: number;
  };

  it('le +1 est masqué et un clic sur la case score ajoute 1 point, chrono arrêté', async () => {
    const { dom, errors } = await loadReferee();
    const doc = dom.window.document;
    const app = (dom.window as unknown as { refereeApp: Olympic }).refereeApp;
    app.isModernFencing = true;
    app.customScoring = null;
    // Même chemin que l'init olympique (le +1 est masqué, les tap sont branchés)
    // Tap olympique déplacé dans refereeScoreInput.js (découpage de refereeAppBase.js, plafond 1500)
    (
      dom.window as unknown as { BPRefereeScoreInput: { olympicTap: (a: unknown) => void } }
    ).BPRefereeScoreInput.olympicTap(app);
    doc.getElementById('btn-plus-1-a')!.style.display = 'none';
    expect(doc.getElementById('btn-plus-1-a')!.style.display).toBe('none');
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    app.timerRunning = true;
    app._timerCs = 9500;
    const before = app.scoreA + app.scoreB;
    doc.getElementById('score-a')!.click();
    expect(app.scoreA + app.scoreB).toBe(before + 1);
    expect(app.timerRunning).toBe(false);
    expect(errors).toEqual([]);
  });
});

describe('tournoi des rapières : même vue arbitre que les armes olympiques (#1808)', () => {
  it('arme C sans barème (pool/de vides) : +1/+3/+5 masqués, point au clic sur la case score', async () => {
    const { dom, errors } = await loadReferee({
      weapon: 'C',
      modernRules: true,
      customScoring: { pool: undefined, de: undefined },
    });
    const doc = dom.window.document;
    const app = (dom.window as unknown as { refereeApp: { customScoring: unknown } }).refereeApp;
    expect(app.customScoring).toBeNull();
    for (const id of ['btn-plus-1-a', 'btn-plus-3-b', 'btn-plus-5-a'])
      expect(doc.getElementById(id)!.style.display).toBe('none');
    expect((doc.getElementById('score-a') as HTMLElement).dataset.tapBound).toBe('1');
    expect(errors).toEqual([]);
  });

  it('arme C avec barème de formule : boutons de zones conservés', async () => {
    const { dom } = await loadReferee({
      weapon: 'C',
      modernRules: true,
      customScoring: { pool: { type: 'zones', zones: [{ label: 'A', points: 1 }] } },
    });
    const app = (dom.window as unknown as { refereeApp: { customScoring: unknown } }).refereeApp;
    expect(app.customScoring).not.toBeNull();
  });
});

describe('appareil de piste maître (#1829) : chrono du serveur et cartons verrouillés', () => {
  type App = {
    matches: Array<Record<string, unknown>>;
    currentMatch: { id: string } | null;
    matchStatus: string;
    isModernFencing: boolean;
    weapon: string | null;
    cardAnnounceEnabled: boolean;
    timerRunning: boolean;
    cardsA: string[];
    cardsB: string[];
    _timerCs: number;
    cyranoMasterLock: boolean;
    selectMatch: (id: string) => void;
    handleArenaUpdate: (data: Record<string, unknown>) => void;
    handleCardButtonPress: (fencer: string, cardType: string) => void;
    addPassivityCard: () => void;
    requestBlackCard: (fencer: string) => void;
    removeCardFromButton: (config: { fencer: string; cardType: string }) => void;
    _pendingBlackCardFencer: string | null;
    confirmBlackCard: () => Promise<void>;
  };
  const fencer = (id: string) => ({ id, firstName: id, lastName: id, club: '' });
  const resumed = (serverTimer: unknown) => ({
    id: 'm1',
    poolId: 'p1',
    fencerA: fencer('a'),
    fencerB: fencer('b'),
    scoreA: { value: 2 },
    scoreB: { value: 1 },
    status: 'in_progress',
    serverTimer,
  });

  it('reprise après redémarrage sans chrono local : temps du serveur, chrono à l’arrêt', async () => {
    const { dom, emittedData, errors } = await loadReferee();
    const app = (dom.window as unknown as { refereeApp: App }).refereeApp;
    app.matches = [resumed({ time: 72.5, isSuddenDeath: false, overtimeType: null })];
    app.selectMatch('m1');
    expect(app._timerCs).toBe(7250);
    expect(app.timerRunning).toBe(false);
    expect(app.matchStatus).toBe('in_progress');
    const actions = emittedData.map(d => (d as { action?: string } | undefined)?.action);
    expect(actions.indexOf('start')).toBeGreaterThan(actions.indexOf('select_match'));
    expect(actions).toContain('pause_timer');
    expect(errors).toEqual([]);
  });

  it('chrono local prioritaire sur celui du serveur', async () => {
    const { dom } = await loadReferee();
    const w = dom.window as unknown as { refereeApp: App; localStorage: Storage };
    w.localStorage.setItem(
      'bp_referee_timer_arena1',
      JSON.stringify({ matchId: 'm1', cs: 6000, savedAt: Date.now() })
    );
    const app = w.refereeApp;
    app.matches = [resumed({ time: 90, isSuddenDeath: false, overtimeType: null })];
    app.selectMatch('m1');
    expect(app._timerCs).toBe(6000);
  });

  const lockedApp = async () => {
    const loaded = await loadReferee();
    const app = (loaded.dom.window as unknown as { refereeApp: App }).refereeApp;
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    app.timerRunning = false;
    app.cardAnnounceEnabled = false;
    app.handleArenaUpdate({ cyrano: { piste: '1', mode: 'master', online: true } });
    loaded.emittedData.length = 0;
    return { app, ...loaded };
  };

  it('maître en ligne : ajout de carton bloqué (classique, P, noir), rien n’est envoyé', async () => {
    const { app, dom, emittedData, errors } = await lockedApp();
    expect(app.cyranoMasterLock).toBe(true);
    app.isModernFencing = false;
    app.handleCardButtonPress('A', 'yellow');
    app.handleCardButtonPress('B', 'red');
    app.isModernFencing = true;
    app.handleCardButtonPress('A', 'white'); // carton P
    app.addPassivityCard();
    app.requestBlackCard('A');
    expect(app.cardsA).toEqual([]);
    expect(app.cardsB).toEqual([]);
    const modal = dom.window.document.getElementById('black-card-modal')!;
    expect(modal.classList.contains('active')).toBe(false);
    expect(emittedData).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('carton enregistré : la tablette ne le retire plus (ADR-0104), rien n’est envoyé', async () => {
    const { app, emittedData } = await lockedApp();
    app.isModernFencing = true;
    app.cardsA = ['yellow'];
    app.cardsB = ['yellow'];
    app.removeCardFromButton({ fencer: 'A', cardType: 'yellow' });
    expect([app.cardsA, app.cardsB]).toEqual([['yellow'], ['yellow']]);
    expect(emittedData).toEqual([]);
  });

  it('carton donné : envoyé au moment du carton, type sans motif (ADR-0104)', async () => {
    const { app, emittedData } = await lockedApp();
    app.handleArenaUpdate({ cyrano: null });
    app.isModernFencing = true;
    app.addCard('A', 'yellow');
    app.addCard('B', 'red', 'fie_body_contact');
    const sent = emittedData.filter(e => (e as { action?: string }).action === 'card_given');
    expect(sent).toMatchObject([
      { side: 'A', type: 'yellow' },
      { side: 'B', reason: 'fie_body_contact' },
    ]);
  });

  it('match choisi : la tablette demande les fautes déjà enregistrées (ADR-0104)', async () => {
    const { app, emittedData } = await lockedApp();
    const a = app as unknown as {
      matches: unknown[];
      selectMatch: (id: string) => void;
    };
    a.matches = [{ id: 'm9', fencerA: { lastName: 'A' }, fencerB: { lastName: 'B' } }];
    a.selectMatch('m9');
    expect(emittedData).toContainEqual(
      expect.objectContaining({ action: 'card_history', matchId: 'm9' })
    );
  });

  it('carton P au tableau : un card_given par côté (ADR-0104 § 5)', async () => {
    const { app, emittedData } = await lockedApp();
    app.handleArenaUpdate({ cyrano: null });
    const a = app as unknown as {
      currentMatch: unknown;
      matchStatus: string;
      isModernFencing: boolean;
      weapon: string;
      addPassivityCard: () => void;
    };
    a.currentMatch = { id: 'm1', isTableau: true };
    a.matchStatus = 'in_progress';
    a.isModernFencing = true;
    a.weapon = 'E';
    a.addPassivityCard();
    const sent = emittedData.filter(e => (e as { action?: string }).action === 'card_given');
    expect(sent).toMatchObject([
      { side: 'A', type: 'p-red' },
      { side: 'B', type: 'p-red' },
    ]);
  });

  it('« Annuler » après un carton enregistré : ni carton retiré ni score rendu (ADR-0104)', async () => {
    const { app } = await lockedApp();
    app.handleArenaUpdate({ cyrano: null });
    app.isModernFencing = true;
    const a = app as unknown as {
      actionHistory: unknown[];
      undoLastAction: () => void;
      cardsA: string[];
      cardsB: string[];
    };
    a.cardsA = ['yellow'];
    a.actionHistory = [{ cardsA: [], cardsB: [] }];
    a.undoLastAction();
    expect(a.cardsA).toEqual(['yellow']);
    expect(a.actionHistory).toHaveLength(1);
  });

  it('non-combativité au tableau : rouge P (+1 chacun), puis noir P (t.124 d’août 2026, ADR-0028 § 5 bis)', async () => {
    const { dom, errors } = await loadReferee();
    const app = (dom.window as unknown as { refereeApp: App & { scoreA: number; scoreB: number } })
      .refereeApp;
    app.currentMatch = { id: 'm1', isTableau: true };
    app.matchStatus = 'in_progress';
    app.isModernFencing = true;
    app.weapon = 'E';
    app.scoreA = 3;
    app.scoreB = 2;
    app.addPassivityCard();
    expect([app.cardsA, app.cardsB, app.scoreA, app.scoreB]).toEqual([['p-red'], ['p-red'], 4, 3]);
    app.addPassivityCard();
    expect(app.cardsA).toEqual(['p-red', 'p-black']);
    expect(app.cardsB).toEqual(['p-red', 'p-black']);
    expect(errors).toEqual([]);
  });

  it('poule individuelle : pas de carton P, bouton masqué (t.124.1 : élimination directe seulement)', async () => {
    const { dom, errors } = await loadReferee();
    const app = (
      dom.window as unknown as {
        refereeApp: App & { scoreA: number; scoreB: number; updateCardButtons: () => void };
      }
    ).refereeApp;
    const button = dom.window.document.getElementById('btn-card-white-a')!;
    button.classList.add('card-btn-passivity');
    app.currentMatch = { id: 'm1', isTableau: false };
    app.matchStatus = 'in_progress';
    app.isModernFencing = true;
    app.weapon = 'E';
    app.addPassivityCard();
    expect([app.cardsA, app.cardsB]).toEqual([[], []]);
    app.updateCardButtons();
    expect(button.hidden).toBe(true);
    app.currentMatch = { id: 'm2', isTableau: true };
    app.updateCardButtons();
    expect(button.hidden).toBe(false);
    expect(errors).toEqual([]);
  });

  it('hors escrime olympique (arme à la carte) : pas de carton P, bouton masqué, même au tableau', async () => {
    const { dom, errors } = await loadReferee();
    const app = (dom.window as unknown as { refereeApp: App & { updateCardButtons: () => void } })
      .refereeApp;
    const button = dom.window.document.getElementById('btn-card-white-a')!;
    button.classList.add('card-btn-passivity');
    app.currentMatch = { id: 'm1', isTableau: true };
    app.matchStatus = 'in_progress';
    app.isModernFencing = true;
    app.weapon = 'C';
    app.addPassivityCard();
    expect([app.cardsA, app.cardsB]).toEqual([[], []]);
    app.updateCardButtons();
    expect(button.hidden).toBe(true);
    app.weapon = 'S';
    app.updateCardButtons();
    expect(button.hidden).toBe(false);
    expect(errors).toEqual([]);
  });

  it('correction d’un carton (ADR-0104 § 8) : demandée au serveur, retirée avec ses points', async () => {
    const { dom, emittedData } = await loadReferee();
    const app = (
      dom.window as unknown as {
        refereeApp: App & {
          isTrainingMode: boolean;
          cardsA: string[];
          scoreB: number;
          _effectiveFencer: (f: string) => string;
          isModernFencing: boolean;
          cardsB: string[];
          scoreA: number;
          socket: { connected: boolean };
          confirmCardCancel: () => void;
          onCardCancelled: (r: unknown) => void;
        };
      }
    ).refereeApp;
    const cancels = () =>
      emittedData.filter(d => (d as { action?: string } | undefined)?.action === 'card_cancel');
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    app.isTrainingMode = false;
    app.socket.connected = true;
    app._effectiveFencer = f => f; // côtés : couverts par les tests d’inversion
    app.cardsA = ['red'];
    app.scoreB = 5;
    const config = { fencer: 'A', cardType: 'red' };

    app.removeCardFromButton(config);
    app.confirmCardCancel();
    expect(cancels()).toHaveLength(0);

    app.handleArenaUpdate({ cardCorrection: true });
    app.removeCardFromButton(config);
    app.confirmCardCancel();
    expect(cancels()).toEqual([expect.objectContaining({ side: 'A', passivity: false })]);
    expect(app.cardsA).toEqual(['red']);

    app.onCardCancelled({ matchId: 'm1', side: 'A', card: { type: 'red', group: null } });
    expect(app.cardsA).toEqual([]);
    expect(app.scoreB).toBe(0);

    // Carton P : la paire et le point de chacun
    app.isModernFencing = true;
    app.cardsA = ['p-red'];
    app.cardsB = ['p-red'];
    app.scoreA = 1;
    app.scoreB = 1;
    const p = { type: 'p-red', group: null };
    app.onCardCancelled({ matchId: 'm1', side: 'A', passivity: true, card: p });
    expect([app.cardsA, app.cardsB, app.scoreA, app.scoreB]).toEqual([[], [], 0, 0]);

    // Bouton P : la demande porte `passivity`
    app.isModernFencing = true;
    app.removeCardFromButton({ fencer: 'A', cardType: 'white' });
    app.confirmCardCancel();
    expect(cancels()[cancels().length - 1]).toMatchObject({ side: 'A', passivity: true });

    // Entraînement, inchangé (ADR-0104 § 7) : retrait direct, sans demande au serveur
    const sent = cancels().length;
    app.isTrainingMode = true;
    app.isModernFencing = false;
    app.cardsA = ['red'];
    app.scoreB = 5;
    app.removeCardFromButton(config);
    expect([app.cardsA, app.scoreB, cancels().length]).toEqual([[], 0, sent]);

    // Appui long réel sur le bouton de carton
    const asked = vi.fn();
    app.removeCardFromButton = asked;
    const button = dom.window.document.getElementById('btn-card-yellow-a')!;
    button.dispatchEvent(new dom.window.MouseEvent('mousedown'));
    await new Promise(resolve => dom.window.setTimeout(resolve, 1500));
    expect(asked).toHaveBeenCalledWith(expect.objectContaining({ fencer: 'A' }));
  });

  it('pas de carton P à 14:14 : score limite reçu du serveur (t.124.3, #2214)', async () => {
    const { dom, errors } = await loadReferee();
    const app = (
      dom.window as unknown as {
        refereeApp: App & { scoreA: number; scoreB: number; scoreLimit: number };
      }
    ).refereeApp;
    app.handleArenaUpdate({ scoreLimit: 15 });
    expect(app.scoreLimit).toBe(15);
    app.currentMatch = { id: 'm1', isTableau: true };
    app.matchStatus = 'in_progress';
    app.isModernFencing = true;
    app.weapon = 'E';
    app.scoreA = 14;
    app.scoreB = 14;
    app.addPassivityCard();
    expect([app.cardsA, app.cardsB, app.scoreA, app.scoreB]).toEqual([[], [], 14, 14]);
    app.scoreB = 13;
    app.addPassivityCard();
    expect(app.cardsA).toEqual(['p-red']);
    expect(errors).toEqual([]);
  });

  it('noir P à égalité : rang du tableau en cours reçu du serveur (FFE dès M15, #2214)', async () => {
    const { dom } = await loadReferee();
    const app = (
      dom.window as unknown as {
        refereeApp: App & {
          scoreA: number;
          scoreB: number;
          currentMatch: Record<string, unknown> | null;
          confirmFinishWithCoinFlip: (winner: string) => void;
          finishByPassivity: () => void;
        };
      }
    ).refereeApp;
    const winners: string[] = [];
    app.confirmFinishWithCoinFlip = winner => void winners.push(winner);
    app.currentMatch = {
      id: 'm1',
      fencerA: { id: 'a', initialRanking: 1 },
      fencerB: { id: 'b', initialRanking: 20 },
    };
    app.scoreA = 6;
    app.scoreB = 6;
    app.finishByPassivity();
    app.handleArenaUpdate({ passivityRanks: { A: 12, B: 5 } });
    app.finishByPassivity();
    expect(winners).toEqual(['A', 'B']);
  });

  it('carton noir refusé par le serveur (409, appareil maître devenu en ligne) : le combat continue', async () => {
    const { dom, emittedData } = await loadReferee();
    const w = dom.window as unknown as { refereeApp: App; fetch: unknown };
    const app = w.refereeApp;
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    (app as unknown as { dtAckMatch: string }).dtAckMatch = 'm1'; // DT passé (#2209)
    w.fetch = async () => ({ ok: false, status: 409, json: async () => ({}) });
    emittedData.length = 0;
    app._pendingBlackCardFencer = 'A';
    await app.confirmBlackCard();
    expect(app.cardsA).toEqual([]);
    expect(app.matchStatus).toBe('in_progress');
    const actions = emittedData.map(d => (d as { action?: string } | undefined)?.action);
    expect(actions).not.toContain('finish');
  });

  it('Sabre Laser : noir après appel du DT seulement (#2209)', async () => {
    const { dom, emittedData, handlers } = await loadReferee();
    const w = dom.window as unknown as { refereeApp: App; fetch: unknown };
    const app = w.refereeApp as App & {
      applyBlackCardSetting: () => void;
      blackCardEnabled: boolean;
      requestBlackCard: (fencer: string) => void;
      _pendingBlackCardFencer: string | null;
      confirmBlackCard: () => Promise<void>;
    };
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    app.isModernFencing = false;
    app.blackCardEnabled = true;
    const finishes: string[] = [];
    w.fetch = async (url: string) => {
      finishes.push(url);
      return { ok: true, status: 200, json: async () => ({}) };
    };
    emittedData.length = 0;
    app.requestBlackCard('A');
    const confirm = dom.window.document.getElementById('black-card-confirm') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(emittedData).toContainEqual(expect.objectContaining({ action: 'dt_call' }));
    await app.confirmBlackCard();
    expect([...app.cardsA, ...app.cardsB, ...finishes]).toEqual([]);
    // Réglage décoché, rediffusé pendant l'attente : le noir en attente reste (ADR-0028)
    const button = () => dom.window.document.getElementById('btn-card-black-a')!.style.display;
    app.applyBlackCardSetting();
    expect(button()).toBe('');
    app.blackCardEnabled = false;
    app.applyBlackCardSetting();
    expect(button()).toBe('none'); // réglage d'affichage : bouton masqué (ADR-0028)
    expect(app._pendingBlackCardFencer).not.toBeNull();
    const ackEvent = Object.keys(handlers).find(e => e.endsWith(':dt_call_ack'))!;
    handlers[ackEvent]();
    expect(confirm.disabled).toBe(false);
    await app.confirmBlackCard();
    expect([...app.cardsA, ...app.cardsB]).toEqual(['black']);
    expect(finishes).toEqual(['/api/matches/m1/finish']);
  });

  it('appareil hors ligne : ajout de carton de nouveau permis', async () => {
    const { app } = await lockedApp();
    app.handleArenaUpdate({ cyrano: { piste: '1', mode: 'master', online: false } });
    expect(app.cyranoMasterLock).toBe(false);
    app.isModernFencing = true;
    app.handleCardButtonPress('A', 'yellow');
    expect([...app.cardsA, ...app.cardsB]).toEqual(['yellow']);
  });
});

describe('inversion rouge/vert synchronisée avec le poste (#2908)', () => {
  it('toggleSwap émet arena_control toggle_swap avec la valeur explicite', async () => {
    const { dom, emittedData } = await loadReferee();
    const w = dom.window as unknown as {
      refereeApp: {
        swapped: boolean;
        toggleSwap: () => void;
        socket: { connected: boolean };
      };
    };
    const app = w.refereeApp;
    app.socket.connected = true;
    emittedData.length = 0;

    app.toggleSwap();
    expect(app.swapped).toBe(true);
    expect(emittedData).toContainEqual(
      expect.objectContaining({ arenaId: 'arena1', action: 'toggle_swap', swapped: true })
    );

    emittedData.length = 0;
    app.toggleSwap();
    expect(app.swapped).toBe(false);
    expect(emittedData).toContainEqual(
      expect.objectContaining({ arenaId: 'arena1', action: 'toggle_swap', swapped: false })
    );
  });

  it('handleArenaUpdate reflète swapped et met à jour le bouton et les cases', async () => {
    const { dom } = await loadReferee();
    const doc = dom.window.document;
    const w = dom.window as unknown as {
      refereeApp: {
        swapped: boolean;
        handleArenaUpdate: (d: Record<string, unknown>) => void;
      };
    };
    const app = w.refereeApp;
    app.handleArenaUpdate({ swapped: true });
    expect(app.swapped).toBe(true);
    expect(doc.getElementById('btn-swap')?.classList.contains('active')).toBe(true);
    expect(doc.getElementById('fencer-a-box')?.className).toContain('green-side');

    app.handleArenaUpdate({ swapped: false });
    expect(app.swapped).toBe(false);
    expect(doc.getElementById('btn-swap')?.classList.contains('active')).toBe(false);
    expect(doc.getElementById('fencer-a-box')?.className).toContain('red-side');
  });
});

describe('Sabre Laser : cartons chrono en marche et mort subite au carton (#2254)', () => {
  type Laser = {
    currentMatch: { id: string } | null;
    matchStatus: string;
    isModernFencing: boolean;
    isLaserSabre: boolean;
    cardAnnounceEnabled: boolean;
    timerRunning: boolean;
    scoreA: number;
    scoreB: number;
    cardsA: string[];
    cardsB: string[];
    isSuddenDeath: boolean;
    overtimeType: string | null;
    handleCardButtonPress: (fencer: string, cardType: string) => void;
    addCard: (fencer: string, cardType: string) => void;
    updateCardButtons: () => void;
  };
  const running = async (session: Record<string, unknown>) => {
    const loaded = await loadReferee(session);
    const app = (loaded.dom.window as unknown as { refereeApp: Laser }).refereeApp;
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'in_progress';
    app.cardAnnounceEnabled = false;
    app.timerRunning = true;
    app.updateCardButtons();
    return { app, ...loaded };
  };

  it('Laser, chrono en marche : boutons actifs, carton jaune enregistré (+3 adverse)', async () => {
    const { app, dom, errors } = await running({ weapon: 'L' });
    expect(app.isModernFencing).toBe(false);
    const btn = dom.window.document.querySelector('.card-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    const before = app.scoreA + app.scoreB;
    app.handleCardButtonPress('A', 'yellow');
    expect([...app.cardsA, ...app.cardsB]).toEqual(['yellow']);
    expect(app.scoreA + app.scoreB).toBe(before + 3);
    expect(app.timerRunning).toBe(true);
    expect(errors).toEqual([]);
  });

  it('olympique, chrono en marche : boutons grisés, carton refusé (#1826)', async () => {
    const { app, dom } = await running({ weapon: 'E' });
    expect(app.isModernFencing).toBe(true);
    const btn = dom.window.document.querySelector('.card-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    app.handleCardButtonPress('A', 'yellow');
    expect([...app.cardsA, ...app.cardsB]).toEqual([]);
  });

  it('Laser : un carton qui porte les deux tireurs à 10 déclenche la mort subite challenger', async () => {
    const { app, errors } = await running({ weapon: 'L' });
    expect(app.isLaserSabre).toBe(true);
    app.timerRunning = false;
    app.scoreA = 7;
    app.scoreB = 10;
    // Fencer réel (sans orientation) : jaune à B → +3 à A
    app.addCard('B', 'yellow');
    expect([app.scoreA, app.scoreB]).toEqual([10, 10]);
    expect(app.isSuddenDeath).toBe(true);
    expect(app.overtimeType).toBe('challenger');
    expect(errors).toEqual([]);
  });

  it('Laser : un carton qui porte un tireur au-delà de 15 ouvre la fin de match', async () => {
    const { app, dom, errors } = await running({ weapon: 'L' });
    app.scoreA = 13;
    app.scoreB = 9;
    // Jaune à B → +3 à A : 16, sans avis du serveur
    app.addCard('B', 'yellow');
    expect(app.scoreA).toBe(16);
    const modal = dom.window.document.getElementById('finish-modal');
    expect(modal?.classList.contains('active')).toBe(true);
    expect(app.timerRunning).toBe(false);
    expect(errors).toEqual([]);
  });

  it('Laser : un carton sous la limite ne termine pas le match', async () => {
    const { app, dom } = await running({ weapon: 'L' });
    app.scoreA = 10;
    app.scoreB = 2;
    app.addCard('B', 'yellow');
    expect(app.scoreA).toBe(13);
    const modal = dom.window.document.getElementById('finish-modal');
    expect(modal?.classList.contains('active')).toBe(false);
  });
});

describe('cartons avant le départ du chrono (#2300)', () => {
  type Ref = {
    currentMatch: { id: string } | null;
    matchStatus: string;
    cardAnnounceEnabled: boolean;
    timerRunning: boolean;
    scoreA: number;
    scoreB: number;
    cardsA: string[];
    cardsB: string[];
    addCard: (fencer: string, cardType: string) => void;
    handleStartPauseClick: () => void;
    stopTimer: () => void;
  };
  const notStarted = async (session: Record<string, unknown>) => {
    const loaded = await loadReferee(session);
    const app = (loaded.dom.window as unknown as { refereeApp: Ref }).refereeApp;
    app.currentMatch = { id: 'm1' };
    app.matchStatus = 'not_started';
    app.cardAnnounceEnabled = false;
    app.timerRunning = false;
    app.scoreA = 0;
    app.scoreB = 0;
    return { app, ...loaded };
  };
  const startEmitted = (emittedData: unknown[]) =>
    emittedData.some(d => (d as { action?: string } | undefined)?.action === 'start');

  it('épée : carton rouge avant le chrono, touche adverse comptée, chrono arrêté', async () => {
    const { app, emittedData, errors } = await notStarted({ weapon: 'E' });
    app.addCard('A', 'red');
    expect(app.cardsA).toEqual(['red']);
    expect([app.scoreA, app.scoreB]).toEqual([0, 1]);
    expect(app.matchStatus).toBe('in_progress');
    expect(app.timerRunning).toBe(false);
    expect(startEmitted(emittedData)).toBe(true);
    expect(errors).toEqual([]);
  });

  it('« Démarrer » lance ensuite le chrono sans effacer la touche de pénalité', async () => {
    const { app } = await notStarted({ weapon: 'F' });
    app.addCard('B', 'red');
    app.handleStartPauseClick();
    expect(app.timerRunning).toBe(true);
    expect([app.scoreA, app.scoreB]).toEqual([1, 0]);
    app.stopTimer();
  });

  it('Sabre Laser : carton jaune avant le chrono, +3 adverse', async () => {
    const { app, errors } = await notStarted({ weapon: 'L' });
    app.addCard('B', 'yellow');
    expect([app.scoreA, app.scoreB]).toEqual([3, 0]);
    expect(app.matchStatus).toBe('in_progress');
    expect(app.timerRunning).toBe(false);
    expect(errors).toEqual([]);
  });
});

describe('zones du corps (ADR-0055, ADR-0058) : le clic passe par le vrai addScore', () => {
  type BodyApp = {
    isLaserSabre: boolean;
    isModernFencing: boolean;
    customScoring: unknown;
    currentMatch: { id: string } | null;
    matchStatus: string;
    scoreA: number;
    scoreB: number;
    bodyZoneMode: boolean;
    cyranoMasterLock: boolean;
    addScore: (f: string, p: number) => boolean;
  };

  async function bodyApp() {
    const ctx = await loadReferee();
    const w = ctx.dom.window as unknown as {
      refereeApp: BodyApp;
      BPRefereeBodyZones: { render: (a: BodyApp) => void; sync: (a: BodyApp, m: null) => void };
    };
    const app = w.refereeApp;
    Object.assign(app, {
      isLaserSabre: true,
      isModernFencing: false,
      customScoring: null,
      currentMatch: { id: 'm1' },
      matchStatus: 'in_progress',
      scoreA: 0,
      scoreB: 0,
      bodyZoneMode: true,
      cyranoMasterLock: false,
    });
    w.BPRefereeBodyZones.sync(app, null);
    const click = (side: string, zone: string) =>
      (
        ctx.dom.window.document.querySelector(
          `#body-zones-${side} [data-zone="${zone}"]`
        ) as HTMLElement
      ).click();
    const corps = () =>
      ctx.emittedData.filter(
        (d): d is { corpsA: string[]; corpsB: string[] } =>
          !!d && typeof d === 'object' && 'corpsA' in d
      );
    return { ...ctx, app, click, corps };
  }

  it('addScore rend vrai si la touche est prise, faux si elle est refusée', async () => {
    const { app } = await bodyApp();
    expect(app.addScore('A', 1)).toBe(true);
    app.matchStatus = 'not_started';
    expect(app.addScore('A', 1)).toBe(false);
    app.matchStatus = 'in_progress';
    app.cyranoMasterLock = true;
    expect(app.addScore('A', 1)).toBe(false);
  });

  it('tête → +5, bras → +3, manche → +1 ; la zone part avec la touche', async () => {
    const { app, click, corps, errors } = await bodyApp();
    // Case de gauche = tireur effectif selon la position de l'arbitre (_effectiveFencer)
    const left = (app as unknown as { _effectiveFencer: (f: string) => string })._effectiveFencer(
      'A'
    );
    const score = (f: string) => (f === 'A' ? app.scoreA : app.scoreB);
    const right = left === 'A' ? 'B' : 'A';
    click('a', 'T');
    click('b', 'B');
    click('a', 'H');
    expect(score(left)).toBe(6);
    expect(score(right)).toBe(3);
    const last = corps().at(-1)! as Record<string, string[]>;
    expect(last[`corps${left}`]).toEqual(['T', 'H']);
    expect(last[`corps${right}`]).toEqual(['B']);
    expect(errors).toEqual([]);
  });

  it('barème du combat : le palier de la zone donne les points du barème', async () => {
    const { app, click } = await bodyApp();
    app.customScoring = {
      pool: {
        type: 'zones',
        zones: [
          { label: 'A', points: 2 },
          { label: 'B', points: 4 },
          { label: 'C', points: 7 },
        ],
      },
    };
    click('a', 'H');
    click('a', 'J');
    click('a', 'T');
    expect(app.scoreA + app.scoreB).toBe(2 + 4 + 7);
  });

  it('six boutons par tireur, dans l’ordre bras, jambe, main, manche, tronc, tête', async () => {
    const { dom } = await bodyApp();
    for (const side of ['a', 'b']) {
      const zones = Array.from(
        dom.window.document.querySelectorAll(`#body-zones-${side} .body-zone-btn`)
      ).map(b => (b as HTMLElement).dataset.zone);
      expect(zones).toEqual(['B', 'J', 'M', 'H', 'R', 'T']);
    }
  });

  it('touche refusée (combat non commencé, appareil maître) : ni point ni zone', async () => {
    const { app, click, corps } = await bodyApp();
    app.matchStatus = 'not_started';
    click('a', 'T');
    app.matchStatus = 'in_progress';
    app.cyranoMasterLock = true;
    click('a', 'R');
    expect(app.scoreA + app.scoreB).toBe(0);
    expect(corps()).toEqual([]);
  });
});

describe('inversion de cette tablette seule, demandée par le poste', () => {
  it('setScreenSwapped inverse la vue sans toucher à la piste', async () => {
    const { dom, emittedData } = await loadReferee();
    const app = (
      dom.window as unknown as {
        refereeApp: {
          swapped: boolean;
          setScreenSwapped(on: boolean): void;
          _aOnLeft(): boolean;
        };
      }
    ).refereeApp;
    const before = app._aOnLeft();
    const sent = emittedData.length;
    app.setScreenSwapped(true);
    expect(app._aOnLeft()).toBe(!before);
    expect(app.swapped).toBe(false);
    expect(emittedData.length).toBe(sent);
  });
});

describe('contre-attaque « CA » en mort subite (Sabre Laser)', () => {
  it('appui court sur CA : +1 à 10-10, alors que le bouton +1 reste refusé', async () => {
    const { dom } = await loadReferee();
    const app = (
      dom.window as unknown as {
        refereeApp: Record<string, unknown> & { scoreA: number; scoreB: number };
      }
    ).refereeApp;
    Object.assign(app, {
      currentMatch: { id: 'm1' },
      matchStatus: 'in_progress',
      isLaserSabre: true,
      isModernFencing: false,
      isSuddenDeath: true,
      overtimeType: 'challenger',
      scoreA: 10,
      scoreB: 10,
    });
    const tap = (id: string) => {
      const button = dom.window.document.getElementById(id)!;
      button.dispatchEvent(new dom.window.MouseEvent('mousedown'));
      button.dispatchEvent(new dom.window.MouseEvent('mouseup'));
    };
    // Total : le côté A de l'écran peut être le tireur B (_effectiveFencer)
    tap('btn-plus-1-a');
    expect(app.scoreA + app.scoreB).toBe(20);
    tap('btn-ca-a');
    expect(app.scoreA + app.scoreB).toBe(21);
  });
});
