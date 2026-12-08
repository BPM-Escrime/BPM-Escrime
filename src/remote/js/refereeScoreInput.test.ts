// @vitest-environment jsdom
/**
 * Module /js/refereeScoreInput.js (#2563) : bouton « CA » (contre-attaque) et tap olympique.
 * Crayon de correction du score retiré (#2563).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createRequire } from 'module';

const req = createRequire(import.meta.url);
const S = req('./refereeScoring.js');
const I = req('./refereeScoreInput.js');

function fakeApp(overrides: Record<string, unknown> = {}) {
  return {
    currentMatch: { id: 1 },
    matchStatus: 'in_progress',
    isLaserSabre: true,
    isSuddenDeath: false,
    overtimeType: null,
    scoreA: 0,
    scoreB: 0,
    cyranoMasterLock: false,
    isModernFencing: true,
    customScoring: null,
    laserCounterAttack: true,
    addScore: vi.fn(),
    slotPoints: (p: number) => p,
    showNotification: vi.fn(),
    _effectiveFencer: (f: string) => f,
    updateScores: vi.fn(),
    updateSuddenDeathUI: vi.fn(),
    triggerSuddenDeathChallenger: vi.fn(),
    broadcastUpdate: vi.fn(),
    saveScore: vi.fn(),
    ...overrides,
  };
}

function mountDom() {
  document.body.innerHTML = `
    <div class="inl-3aee51"><button id="btn-back-to-list">← Retour</button></div>
    <div id="fencer-a-box"><div id="fencer-a-name">Rouge</div><div class="score-buttons"></div><div class="card-buttons"></div></div>
    <div id="fencer-b-box"><div id="fencer-b-name">Bleu</div><div class="score-buttons"></div><div class="card-buttons"></div></div>
  `;
}

beforeEach(() => {
  mountDom();
  (window as unknown as { T: (k: string) => string }).T = (k: string) => k;
  (window as unknown as { BPRefereeScoring: unknown }).BPRefereeScoring = S;
  (window as unknown as { BPRefereeScoreInput: unknown }).BPRefereeScoreInput = I;
});

describe('setup : contrôles construits', () => {
  it('crée un bouton CA par tireur, sans crayon ni modale de correction', () => {
    I.setup(fakeApp());
    expect(document.querySelector('#fencer-a-box .card-buttons #btn-ca-a')).not.toBeNull();
    expect(document.querySelector('#fencer-b-box .card-buttons #btn-ca-b')).not.toBeNull();
    expect(document.getElementById('btn-score-adjust')).toBeNull();
    expect(document.getElementById('score-adjust-modal')).toBeNull();
    expect(I.adjust).toBeUndefined();
  });

  it('est idempotent : un second setup ne duplique rien', () => {
    const app = fakeApp();
    I.setup(app);
    I.setup(app);
    expect(document.querySelectorAll('#btn-ca-a')).toHaveLength(1);
  });
});

describe('contre-attaque « CA »', () => {
  it('visible seulement si le réglage du poste est allumé (applySession)', () => {
    const app = fakeApp({ laserCounterAttack: false });
    I.setup(app);
    const ca = document.getElementById('btn-ca-a')!;
    expect(ca.classList.contains('ca-on')).toBe(false);
    I.applySession(app, { laserCounterAttack: true });
    expect(app.laserCounterAttack).toBe(true);
    expect(ca.classList.contains('ca-on')).toBe(true);
    I.applySession(app, {});
    expect(ca.classList.contains('ca-on')).toBe(false);
  });
});

describe('victoire « V » (score limite, escrime olympique)', () => {
  const olympic = (over: Record<string, unknown> = {}) =>
    fakeApp({ isLaserSabre: false, scoreLimit: 15, showFinishModal: vi.fn(), ...over });

  it('crée un bouton V par tireur dans la rangée des cartons', () => {
    I.setup(olympic());
    expect(document.querySelector('#fencer-a-box .card-buttons #btn-victory-a')).not.toBeNull();
    expect(document.querySelector('#fencer-b-box .card-buttons #btn-victory-b')).not.toBeNull();
  });

  it('visible en olympique avec score limite ; caché au Sabre Laser, en barème perso ou sans limite', () => {
    const cases: [Record<string, unknown>, boolean][] = [
      [{}, true],
      [{ isLaserSabre: true }, false],
      [{ customScoring: { de: {} } }, false],
      [{ scoreLimit: 0 }, false],
      [{ isModernFencing: false }, false],
    ];
    for (const [over, visible] of cases) {
      mountDom();
      const app = olympic(over);
      I.setup(app);
      I.updateVictoryButtons(app);
      expect(document.getElementById('btn-victory-a')!.classList.contains('v-on')).toBe(visible);
    }
  });

  it('score limite reçu du serveur : mémorisé et bouton V affiché (setLimit)', () => {
    const app = olympic({ scoreLimit: 0 });
    I.setup(app);
    I.updateVictoryButtons(app);
    expect(document.getElementById('btn-victory-b')!.classList.contains('v-on')).toBe(false);
    I.setLimit(app, 15);
    expect(app.scoreLimit).toBe(15);
    expect(document.getElementById('btn-victory-b')!.classList.contains('v-on')).toBe(true);
  });

  it('V porte le tireur à 15 et propose la fin du match', () => {
    const app = olympic({ scoreA: 9, scoreB: 12, addScore: vi.fn(() => true) });
    I.setup(app);
    (document.getElementById('btn-victory-a') as HTMLButtonElement).click();
    expect(app.addScore).toHaveBeenCalledWith('A', 6);
    expect(app.showFinishModal).toHaveBeenCalledTimes(1);
  });

  it('suit le score limite du match (5 en poule)', () => {
    const app = olympic({ scoreLimit: 5, scoreB: 3, addScore: vi.fn(() => true) });
    I.victory(app, 'B');
    expect(app.addScore).toHaveBeenCalledWith('B', 2);
  });

  it('touche refusée (match non commencé, appareil maître) : pas de fin de match', () => {
    const app = olympic({ addScore: vi.fn(() => false) });
    I.victory(app, 'A');
    expect(app.addScore).toHaveBeenCalledWith('A', 15);
    expect(app.showFinishModal).not.toHaveBeenCalled();
  });

  it('score limite déjà atteint par un tireur : V sans effet', () => {
    const app = olympic({ scoreA: 15, scoreB: 10 });
    I.victory(app, 'B');
    I.victory(app, 'A');
    expect(app.addScore).not.toHaveBeenCalled();
  });
});
