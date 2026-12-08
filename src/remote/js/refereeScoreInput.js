/**
 * BPM - Escrime - Arbitre : saisie du score hors touche (extrait de refereeAppBase.js, #2563).
 * - Tap sur le score en escrime olympique (+1) ;
 * - contre-attaque « CA » (Sabre Laser, réglage du poste `laserCounterAttack`) ;
 * - « V » : victoire au score limite (escrime olympique, 15 touches en élimination directe).
 * Les règles pures sont dans refereeScoring.js. Servi en /js/refereeScoreInput.js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** Bouton « CA » visible selon le réglage du poste (classe `ca-on`, CSS dans refereeLaser.css) */
  function updateCounterAttackButtons(app) {
    const visible = root.BPRefereeScoring.counterAttackVisible({
      isLaserSabre: app.isLaserSabre,
      laserCounterAttack: app.laserCounterAttack,
    });
    ['a', 'b'].forEach(side => {
      const btn = document.getElementById(`btn-ca-${side}`);
      if (btn) btn.classList.toggle('ca-on', visible);
    });
  }

  /** Bouton « V » visible en escrime olympique, score limite connu (classe `v-on`) */
  function updateVictoryButtons(app) {
    const visible = root.BPRefereeScoring.victoryButtonVisible({
      isModernFencing: app.isModernFencing,
      customScoring: app.customScoring,
      isLaserSabre: app.isLaserSabre,
      scoreLimit: app.scoreLimit,
    });
    ['a', 'b'].forEach(side => {
      const btn = document.getElementById(`btn-victory-${side}`);
      if (btn) btn.classList.toggle('v-on', visible);
    });
  }

  /** Score limite du match envoyé par le serveur (#2214) : visibilité du bouton « V » */
  function setLimit(app, scoreLimit) {
    app.scoreLimit = scoreLimit;
    updateVictoryButtons(app);
  }

  /** Réglage du poste lu dans /api/session (appelé à chaque chargement de session) */
  function applySession(app, session) {
    app.laserCounterAttack = session.laserCounterAttack === true;
    updateCounterAttackButtons(app);
    updateVictoryButtons(app);
  }

  /**
   * « V » : porte le tireur au score limite (V de la feuille de match), puis propose la fin du
   * match. Même chemin qu'une touche (addScore : historique, annulation, verrou Cyrano maître).
   */
  function victory(app, fencer) {
    if (!app.currentMatch) return;
    const ef = app._effectiveFencer(fencer);
    const points = root.BPRefereeScoring.victoryPoints({
      scoreLimit: app.scoreLimit,
      own: ef === 'A' ? app.scoreA : app.scoreB,
      opponent: ef === 'A' ? app.scoreB : app.scoreA,
    });
    if (!points) return;
    if (!app.addScore(fencer, points)) return;
    if (typeof app.showFinishModal === 'function') app.showFinishModal();
  }

  /** Crée les boutons « CA » et « V » (crayon de correction retiré, #2563) */
  function buildControls(app) {
    ['a', 'b'].forEach(side => {
      // Rangée des cartons, à côté du bouton Salve (plus de ligne pleine sous +1 / +3 / +5)
      const row = document.querySelector(`#fencer-${side}-box .card-buttons`);
      if (!row || document.getElementById(`btn-ca-${side}`)) return;
      const ca = el('button', 'score-btn btn-ca', window.T('referee.counter_attack'));
      ca.type = 'button';
      ca.id = `btn-ca-${side}`;
      ca.title = window.T('referee.counter_attack_title');
      row.appendChild(ca);
      const v = el('button', 'card-btn btn-victory', 'V');
      v.type = 'button';
      v.id = `btn-victory-${side}`;
      v.title = window.T('referee.victory_title');
      v.setAttribute('aria-label', window.T('referee.victory_title'));
      v.addEventListener('click', () => victory(app, side.toUpperCase()));
      row.appendChild(v);
    });
  }

  /** Câblage une fois : boutons « CA » et « V » (l'appui long est branché par refereeAppBase.js) */
  function setup(app) {
    buildControls(app);
  }

  /** Tap sur le score (escrime olympique) : +1 point, hors règles de carton / Cyrano */
  function olympicTap(app) {
    ['A', 'B'].forEach(fencer => {
      const node = document.getElementById(`score-${fencer.toLowerCase()}`);
      if (!node || node.dataset.tapBound) return;
      node.dataset.tapBound = '1';
      node.style.cursor = 'pointer';
      node.addEventListener('click', () => {
        if (!app.isModernFencing || app.customScoring) return;
        app.addScore(fencer, app.slotPoints(1));
      });
    });
  }

  const api = {
    setup,
    applySession,
    olympicTap,
    updateCounterAttackButtons,
    updateVictoryButtons,
    setLimit,
    victory,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeScoreInput = api;
})(typeof window !== 'undefined' ? window : undefined);
