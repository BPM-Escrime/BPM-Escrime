/**
 * BPM - Escrime - Arbitre : bouton Salve (Sabre Laser, entraînement et Mode Club).
 * Un bouton par tireur dans la carte du tireur, affiché seulement en Sabre Laser d'entraînement.
 * Le compte vient du serveur (`match.salvesA` / `salvesB`) ; la tablette l'affiche et signale les salves.
 * Clic : animation de la salve du côté du tireur (salveAnimation.js).
 * Servi en /js/refereeSalve.js (CSP 'self'). Règles pures : refereeScoring.js.
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  const SIDES = ['a', 'b'];

  /** Crée le bouton de chaque tireur (une fois) dans sa carte, sans l'afficher */
  function ensureButtons() {
    SIDES.forEach(side => {
      if (document.getElementById(`btn-salve-${side}`)) return;
      const row = document.querySelector(`#fencer-${side}-box .card-buttons`);
      if (!row) return;
      const btn = document.createElement('button');
      btn.id = `btn-salve-${side}`;
      btn.type = 'button';
      btn.className = 'card-btn card-btn-salve';
      btn.dataset.salveSide = side.toUpperCase();
      row.appendChild(btn);
    });
  }

  /** Texte du bouton : libellé traduit et nombre de salves du tireur affiché sur ce côté */
  function renderButton(app, side) {
    const btn = document.getElementById(`btn-salve-${side}`);
    if (!btn) return;
    const ef = app._effectiveFencer(side.toUpperCase());
    const n = ef === 'A' ? app.salvesA : app.salvesB;
    btn.textContent = `${window.T('referee.salve')} ${n}`;
    btn.title = window.T('referee.salve_title');
    btn.setAttribute('aria-label', window.T('referee.salve_aria'));
  }

  /** Crée les boutons, les affiche selon le mode, et rafraîchit les compteurs */
  function apply(app) {
    ensureButtons();
    const visible = window.BPRefereeScoring.salveButtonVisible({
      isLaserSabre: app.isLaserSabre,
      isTrainingMode: app.isTrainingMode,
    });
    SIDES.forEach(side => {
      const btn = document.getElementById(`btn-salve-${side}`);
      if (!btn) return;
      btn.classList.toggle('salve-on', visible);
      if (!btn.dataset.bound) {
        btn.dataset.bound = '1';
        btn.addEventListener('click', () => app.addSalve(btn.dataset.salveSide));
      }
      renderButton(app, side);
    });
  }

  /** Recopie les compteurs du combat (serveur) ; `match` absent = plus de combat, compteurs à zéro */
  function sync(app, match) {
    app.salvesA = match?.salvesA ?? 0;
    app.salvesB = match?.salvesB ?? 0;
    SIDES.forEach(side => renderButton(app, side));
    // Zones du corps du combat, même recopie (refereeBodyZones.js, docs/adr/0055)
    if (root.BPRefereeBodyZones) root.BPRefereeBodyZones.sync(app, match ?? null);
  }

  /** Compte une salve pour le tireur du bouton ; le serveur fait foi au retour */
  function add(app, fencer) {
    const check = window.BPRefereeScoring.validateSalve({
      hasMatch: !!app.currentMatch,
      matchStatus: app.matchStatus,
    });
    if (!check.ok) {
      if (check.notify) app.showNotification(window.T(check.notify));
      return;
    }
    const ef = app._effectiveFencer(fencer);
    if (navigator.vibrate) navigator.vibrate(40);
    if (ef === 'A') app.salvesA += 1;
    else app.salvesB += 1;
    SIDES.forEach(side => renderButton(app, side));
    animate(fencer);
    app.socket.emit('arena_control', { arenaId: app.arenaId, action: 'salve', fencer: ef });
  }

  /** Animation de la salve, du côté et à la couleur du tireur du bouton (A = gauche) */
  function animate(fencer) {
    const anim = window.BPSalveAnimation;
    if (!anim) return;
    const side = fencer === 'A' ? 'left' : 'right';
    const box = document.getElementById(`fencer-${side === 'left' ? 'a' : 'b'}-box`);
    anim.play(document, {
      side,
      color: anim.sideColor(box, side),
      label: window.T('referee.salve'),
    });
  }

  const api = { apply, sync, add };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeSalve = api;
})(typeof window !== 'undefined' ? window : undefined);
