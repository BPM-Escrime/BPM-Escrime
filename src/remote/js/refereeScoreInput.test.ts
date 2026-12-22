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

describe('pas de bouton « V » (#2937)', () => {
  it('escrime olympique avec score limite : aucun bouton de victoire', () => {
    const app = fakeApp({ isLaserSabre: false, scoreLimit: 15 });
    I.setup(app);
    I.applySession(app, {});
    expect(document.querySelector('.btn-victory')).toBeNull();
    expect(I.victory).toBeUndefined();
    expect(S.victoryPoints).toBeUndefined();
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
