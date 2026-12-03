// @vitest-environment jsdom
/**
 * Module /js/refereeScoreInput.js (#2563) : crayon (correction du score par paliers 1/3/5),
 * bouton « CA » (contre-attaque) et tap olympique. La modale est construite par le module.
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
  it('crée le crayon après « Retour », un bouton CA par tireur et une modale dialogue', () => {
    I.setup(fakeApp());
    expect(document.getElementById('btn-score-adjust')).not.toBeNull();
    expect(document.querySelector('#btn-back-to-list + #btn-score-adjust')).not.toBeNull();
    expect(document.querySelector('#fencer-a-box .card-buttons #btn-ca-a')).not.toBeNull();
    expect(document.querySelector('#fencer-b-box .card-buttons #btn-ca-b')).not.toBeNull();
    const modal = document.getElementById('score-adjust-modal')!;
    expect(modal.getAttribute('role')).toBe('dialog');
    expect(modal.querySelectorAll('[data-adjust-fencer]')).toHaveLength(12);
  });

  it('est idempotent : un second setup ne duplique rien', () => {
    const app = fakeApp();
    I.setup(app);
    I.setup(app);
    expect(document.querySelectorAll('#btn-score-adjust')).toHaveLength(1);
    expect(document.querySelectorAll('#score-adjust-modal .modal-content')).toHaveLength(1);
  });
});

describe('crayon : correction du score', () => {
  it('ajoute et retire par paliers, sans descendre sous 0', () => {
    const app = fakeApp({ scoreA: 2 });
    I.setup(app);
    I.adjust(app, 'A', 5);
    expect(app.scoreA).toBe(7);
    I.adjust(app, 'A', -3);
    expect(app.scoreA).toBe(4);
    I.adjust(app, 'A', -5);
    expect(app.scoreA).toBe(0);
    expect(app.broadcastUpdate).toHaveBeenCalled();
    expect(app.saveScore).toHaveBeenCalled();
  });

  it('fonctionne en mort subite : sort du mode si un score repasse sous 10', () => {
    const app = fakeApp({
      scoreA: 10,
      scoreB: 10,
      isSuddenDeath: true,
      overtimeType: 'challenger',
    });
    I.setup(app);
    I.adjust(app, 'B', -1);
    expect(app.scoreB).toBe(9);
    expect(app.isSuddenDeath).toBe(false);
    expect(app.overtimeType).toBeNull();
    expect(app.updateSuddenDeathUI).toHaveBeenCalled();
  });

  it('refusé avant le départ et après la fin du combat', () => {
    const notStarted = fakeApp({ matchStatus: 'not_started' });
    I.setup(notStarted);
    expect(I.adjust(notStarted, 'A', 1)).toBe(false);
    const finished = fakeApp({ matchStatus: 'finished' });
    expect(I.adjust(finished, 'A', 1)).toBe(false);
    expect(finished.scoreA).toBe(0);
  });

  it('le clic sur le crayon ouvre la modale, « Fermer » la referme', () => {
    const app = fakeApp();
    I.setup(app);
    (document.getElementById('btn-score-adjust') as HTMLButtonElement).click();
    const modal = document.getElementById('score-adjust-modal')!;
    expect(modal.classList.contains('active')).toBe(true);
    (document.getElementById('score-adjust-close') as HTMLButtonElement).click();
    expect(modal.classList.contains('active')).toBe(false);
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
