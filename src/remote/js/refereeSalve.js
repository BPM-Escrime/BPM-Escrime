/**
 * BPM - Escrime - Arbitre : bouton Salve (Sabre Laser, entraînement et Mode Club).
 * Un bouton par tireur dans la carte du tireur, affiché seulement en Sabre Laser d'entraînement.
 * 1er clic : la salve s'ouvre, le bouton passe à « Fin de salve » et clignote ; les boutons de
 * touche du tireur (+1 / +3 / +5) saisissent alors les zones (ex. B, A, C, A) sans marquer.
 * 2e clic : la salve se ferme, seule la zone la plus haute est marquée (ici C), la salve est
 * comptée et l'animation joue les zones saisies. Salve vide : annulée, rien n'est compté.
 * Le compte vient du serveur (`match.salvesA` / `salvesB`) ; la tablette l'affiche et signale les salves.
 * Servi en /js/refereeSalve.js (CSP 'self'). Règles pures : refereeScoring.js.
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  const SIDES = ['a', 'b'];
  /** Points du bouton de palier pour chaque zone */
  const ZONE_SLOT = { A: 1, B: 3, C: 5 };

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
      // Salve puis CA : insérée avant « CA » s'il existe déjà (refereeScoreInput.js)
      row.insertBefore(btn, document.getElementById(`btn-ca-${side}`));
    });
  }

  /** Texte du bouton : « Salve n », ou « Fin de salve » et zones saisies pendant la salve */
  function renderButton(app, side) {
    const btn = document.getElementById(`btn-salve-${side}`);
    if (!btn) return;
    const ef = app._effectiveFencer(side.toUpperCase());
    const rec = app.salveRecording;
    const recording = !!rec && rec.fencer === ef;
    btn.classList.toggle('salve-recording', recording);
    btn.disabled = !!rec && !recording;
    btn.setAttribute('aria-pressed', recording ? 'true' : 'false');
    if (recording) {
      const zones = rec.zones.length ? ` ${rec.zones.join(' ')}` : '';
      btn.textContent = `${window.T('referee.salve_end')}${zones}`;
      btn.title = window.T('referee.salve_end_title');
      btn.setAttribute('aria-label', window.T('referee.salve_end_title'));
      return;
    }
    const n = ef === 'A' ? app.salvesA : app.salvesB;
    btn.textContent = `${window.T('referee.salve')} ${n}`;
    btn.title = window.T('referee.salve_title');
    btn.setAttribute('aria-label', window.T('referee.salve_aria'));
  }

  function renderAll(app) {
    SIDES.forEach(side => renderButton(app, side));
  }

  /** Crée les boutons, les affiche selon le mode, et rafraîchit les compteurs */
  function apply(app, session) {
    // Réglage du poste lu dans /api/session : animation de la salve (Paramètres → Club / Entraînement)
    if (session) app.salveAnimation = session.salveAnimation !== false;
    // Réglage du poste « Sabre Laser » : bouton Salve allumé ou non
    if (session) app.laserSalve = session.laserSalve !== false;
    ensureButtons();
    const visible = window.BPRefereeScoring.salveButtonVisible({
      isLaserSabre: app.isLaserSabre,
      isTrainingMode: app.isTrainingMode,
      laserSalve: app.laserSalve,
    });
    if (!visible) app.salveRecording = null;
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
    // Autre combat, ou combat terminé : la salve ouverte est abandonnée
    const rec = app.salveRecording;
    if (rec && (!match || match.id !== rec.matchId || match.status === 'finished')) {
      app.salveRecording = null;
    }
    renderAll(app);
    // Zones du corps du combat, même recopie (refereeBodyZones.js, docs/adr/0055)
    if (root.BPRefereeBodyZones) root.BPRefereeBodyZones.sync(app, match ?? null);
  }

  /** Clic sur Salve : ouvre la salve, ou la ferme si elle est ouverte pour ce tireur */
  function add(app, fencer) {
    const ef = app._effectiveFencer(fencer);
    if (app.salveRecording) {
      if (app.salveRecording.fencer === ef) finish(app, fencer);
      return;
    }
    const check = window.BPRefereeScoring.validateSalve({
      hasMatch: !!app.currentMatch,
      matchStatus: app.matchStatus,
    });
    if (!check.ok) {
      if (check.notify) app.showNotification(window.T(check.notify));
      return;
    }
    if (navigator.vibrate) navigator.vibrate(40);
    app.salveRecording = { fencer: ef, matchId: app.currentMatch.id ?? null, zones: [] };
    renderAll(app);
  }

  /**
   * Touche saisie pendant une salve (appelée par addScore, touche déjà validée) : la zone est
   * retenue au lieu d'être marquée. Vrai si la touche est prise par la salve.
   */
  function record(app, fencer, zone) {
    const rec = app.salveRecording;
    if (!rec || app._effectiveFencer(fencer) !== rec.fencer) return false;
    if (window.BPSalveAnimation.ZONES.indexOf(zone) < 0) return false;
    if (rec.zones.length >= window.BPSalveAnimation.MAX_ZONES) rec.zones.shift();
    rec.zones.push(zone);
    if (navigator.vibrate) navigator.vibrate(30);
    renderAll(app);
    return true;
  }

  /** Fin de salve : marque la zone la plus haute, compte la salve, joue l'animation */
  function finish(app, fencer) {
    const rec = app.salveRecording;
    app.salveRecording = null;
    const best = window.BPSalveAnimation.bestZone(rec.zones);
    if (!best) {
      renderAll(app); // salve vide : annulée
      return;
    }
    const zones = rec.zones.slice();
    // Zone A en mort subite : vient forcément de « CA » (+1 refusé à la saisie), elle doit passer
    app.addScore(fencer, app.slotPoints(ZONE_SLOT[best]), { counterAttack: best === 'A' });
    if (rec.fencer === 'A') app.salvesA += 1;
    else app.salvesB += 1;
    renderAll(app);
    if (app.salveAnimation !== false) animate(fencer, zones);
    app.socket.emit('arena_control', {
      arenaId: app.arenaId,
      action: 'salve',
      fencer: rec.fencer,
      zones,
    });
  }

  /** Animation de la salve, du côté et à la couleur du tireur du bouton (A = gauche) */
  function animate(fencer, zones) {
    const anim = window.BPSalveAnimation;
    if (!anim) return;
    const side = fencer === 'A' ? 'left' : 'right';
    const box = document.getElementById(`fencer-${side === 'left' ? 'a' : 'b'}-box`);
    anim.play(document, {
      side,
      color: anim.sideColor(box, side),
      zones,
      label: window.T('referee.salve'),
    });
  }

  const api = { apply, sync, add, record };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeSalve = api;
})(typeof window !== 'undefined' ? window : undefined);
