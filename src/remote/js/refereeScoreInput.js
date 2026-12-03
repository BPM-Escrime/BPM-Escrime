/**
 * BPM - Escrime - Arbitre : saisie du score hors touche (extrait de refereeAppBase.js, #2563).
 * - Tap sur le score en escrime olympique (+1) ;
 * - contre-attaque « CA » (Sabre Laser, réglage du poste `laserCounterAttack`) ;
 * - crayon : correction manuelle du score par paliers de 1, 3 ou 5 points, sans règle de saisie.
 * Les règles pures sont dans refereeScoring.js. Servi en /js/refereeScoreInput.js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  const ADJUST = [-5, -3, -1, 1, 3, 5];

  /** Lie un écouteur une seule fois par élément */
  function bindOnce(el, handler) {
    if (!el || el.dataset.bound) return;
    el.dataset.bound = '1';
    el.addEventListener('click', handler);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** Une ligne par tireur : nom, score courant et les six paliers */
  function adjustRow(side) {
    const row = el('div', 'score-adjust-row');
    const name = el('div', 'score-adjust-name');
    name.id = `score-adjust-name-${side.toLowerCase()}`;
    const value = el('div', 'score-adjust-value', '0');
    value.id = `score-adjust-value-${side.toLowerCase()}`;
    const steps = el('div', 'score-adjust-steps');
    ADJUST.forEach(delta => {
      const btn = el('button', null, delta > 0 ? `+${delta}` : String(delta));
      btn.type = 'button';
      btn.dataset.adjustFencer = side;
      btn.dataset.adjustDelta = String(delta);
      steps.appendChild(btn);
    });
    row.append(name, value, steps);
    return row;
  }

  /** Construit la modale de correction dans le conteneur statique de referee.html (une fois) */
  function buildModal() {
    const overlay = document.getElementById('score-adjust-modal');
    if (!overlay || overlay.childElementCount > 0) return;
    const box = el('div', 'modal-content');
    const title = el('div', 'modal-title');
    title.id = 'score-adjust-title';
    title.append(el('span'), document.createTextNode(' '));
    title.firstChild.dataset.icon = 'pencil';
    title.appendChild(el('span', null, window.T('referee.score_adjust_title')));
    const body = el('div', 'modal-body');
    body.appendChild(el('p', 'score-adjust-hint', window.T('referee.score_adjust_hint')));
    body.append(adjustRow('A'), adjustRow('B'));
    const buttons = el('div', 'modal-buttons');
    const close = el(
      'button',
      'modal-btn modal-btn-cancel',
      window.T('referee.score_adjust_close')
    );
    close.type = 'button';
    close.id = 'score-adjust-close';
    buttons.appendChild(close);
    box.append(title, body, buttons);
    overlay.appendChild(box);
    // Icône crayon : rendue par icons.js sur le DOM construit après le chargement
    if (root.BPIcons) root.BPIcons.hydrate(overlay);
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

  /** Réglage du poste lu dans /api/session (appelé à chaque chargement de session) */
  function applySession(app, session) {
    app.laserCounterAttack = session.laserCounterAttack === true;
    updateCounterAttackButtons(app);
  }

  function renderModal(app) {
    const text = (id, value) => {
      const node = document.getElementById(id);
      if (node) node.textContent = value;
    };
    text('score-adjust-name-a', document.getElementById('fencer-a-name')?.textContent || 'A');
    text('score-adjust-name-b', document.getElementById('fencer-b-name')?.textContent || 'B');
    text('score-adjust-value-a', String(app.scoreA));
    text('score-adjust-value-b', String(app.scoreB));
  }

  function openModal(app) {
    if (!app.currentMatch) return;
    if (app.matchStatus === 'not_started') {
      app.showNotification(window.T('referee.start_first'));
      return;
    }
    if (app.matchStatus === 'finished') return;
    renderModal(app);
    document.getElementById('score-adjust-modal')?.classList.add('active');
  }

  function closeModal() {
    document.getElementById('score-adjust-modal')?.classList.remove('active');
  }

  /**
   * Correction manuelle : sans règle de saisie (zones, mort subite zone C), score ≥ 0.
   * Recalcule la mort subite comme addScore / removeScore. Vrai si le score a été modifié.
   */
  function adjust(app, fencer, delta) {
    if (!app.currentMatch) return false;
    if (app.matchStatus === 'not_started' || app.matchStatus === 'finished') return false;
    if (delta > 0 && app.cyranoMasterLock) {
      app.showNotification(window.T('referee.cyrano_master_lock'));
      return false;
    }
    if (navigator.vibrate) navigator.vibrate(30);
    const S = root.BPRefereeScoring;
    if (app._effectiveFencer(fencer) === 'A') app.scoreA = S.adjustedScore(app.scoreA, delta);
    else app.scoreB = S.adjustedScore(app.scoreB, delta);

    const exit = S.challengerExit(app);
    if (exit) {
      app.overtimeType = exit.overtimeType;
      app.isSuddenDeath = exit.isSuddenDeath;
      app.updateSuddenDeathUI();
    }
    app.updateScores();
    if (S.shouldTriggerChallenger(app)) app.triggerSuddenDeathChallenger();
    app.broadcastUpdate();
    app.saveScore();
    renderModal(app);
    return true;
  }

  /** Crée le crayon (à côté de « Retour »), les boutons « CA » et le conteneur de la modale */
  function buildControls() {
    const back = document.getElementById('btn-back-to-list');
    if (back && !document.getElementById('btn-score-adjust')) {
      const pencil = el('button', 'dt-icon-btn');
      pencil.type = 'button';
      pencil.id = 'btn-score-adjust';
      pencil.title = window.T('referee.score_adjust_title');
      pencil.setAttribute('aria-label', window.T('referee.score_adjust_title'));
      pencil.appendChild(el('span'));
      pencil.firstChild.dataset.icon = 'pencil';
      back.insertAdjacentElement('afterend', pencil);
    }
    ['a', 'b'].forEach(side => {
      // Rangée des cartons, à côté du bouton Salve (plus de ligne pleine sous +1 / +3 / +5)
      const row = document.querySelector(`#fencer-${side}-box .card-buttons`);
      if (!row || document.getElementById(`btn-ca-${side}`)) return;
      const ca = el('button', 'score-btn btn-ca', window.T('referee.counter_attack'));
      ca.type = 'button';
      ca.id = `btn-ca-${side}`;
      ca.title = window.T('referee.counter_attack_title');
      row.appendChild(ca);
    });
    if (!document.getElementById('score-adjust-modal')) {
      const overlay = el('div', 'modal-overlay');
      overlay.id = 'score-adjust-modal';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'score-adjust-title');
      document.body.appendChild(overlay);
    }
    if (root.BPIcons) root.BPIcons.hydrate(document);
  }

  /** Câblage une fois : contrôles, crayon, fermeture, paliers ; construit la modale */
  function setup(app) {
    buildControls();
    buildModal();
    bindOnce(document.getElementById('btn-score-adjust'), () => openModal(app));
    bindOnce(document.getElementById('score-adjust-close'), closeModal);
    document.querySelectorAll('[data-adjust-fencer][data-adjust-delta]').forEach(btn => {
      bindOnce(btn, () => adjust(app, btn.dataset.adjustFencer, Number(btn.dataset.adjustDelta)));
    });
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

  const api = { setup, applySession, olympicTap, adjust, updateCounterAttackButtons };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeScoreInput = api;
})(typeof window !== 'undefined' ? window : undefined);
