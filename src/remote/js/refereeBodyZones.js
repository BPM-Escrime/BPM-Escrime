/**
 * BPM - Escrime - Arbitre : mode « zones du corps » (#2530, docs/adr/0055, docs/adr/0058).
 * Bascule entre les boutons de points et les boutons de zone du corps de chaque tireur
 * (bras, jambe, main, manche du sabre, tronc, tête ; épée, fleuret, sabre : sans la manche). Un clic marque la touche de la zone
 * A / B / C correspondante (ADR-0058 : main, manche → A ; bras, jambe → B ;
 * tronc, tête → C) et compte la zone. Les zones viennent du serveur (sync).
 * Servi en /js/refereeBodyZones.js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  const SIDES = ['a', 'b'];
  /**
   * Code (alphabet ADR-0055) → clé i18n, zone de touche. Copie de BODY_ZONE_TOUCH / bodyZoneSlot
   * (src/shared/domain/club/bodyZones.ts) : égalité testée (refereeBodyZones.test.ts)
   */
  const ZONES = [
    ['B', 'referee.body_zone_arm', 'B'],
    ['J', 'referee.body_zone_leg', 'B'],
    ['M', 'referee.body_zone_hand', 'A'],
    ['H', 'referee.body_zone_hilt', 'A'],
    ['R', 'referee.body_zone_trunk', 'C'],
    ['T', 'referee.body_zone_head', 'C'],
  ];
  /** Zone de touche → palier de points (1 / 3 / 5), points réels selon le barème du combat */
  const SLOT = { A: 1, B: 3, C: 5 };

  /** Zone proposée pour l'arme (bodyZoneInputCodes) : pas de manche en épée, fleuret, sabre */
  function offered(app, code) {
    return !(code === 'H' && ['E', 'F', 'S'].includes(app.weapon));
  }

  /** Palier (1 / 3 / 5) d'une zone du corps ; null si zone inconnue */
  function slotOf(code) {
    const entry = ZONES.find(([c]) => c === code);
    return entry ? SLOT[entry[2]] : null;
  }

  /** Points de la touche (bodyZoneSlot) : palier 1 en olympique sans barème, puis barème du combat */
  function pointsOf(app, code) {
    const slot = slotOf(code);
    if (slot === null || !offered(app, code)) return null;
    if (app.isModernFencing && !app.customScoring) return 1;
    return app.slotPoints(slot);
  }

  /** Zones du corps du combat en cours, recopiées du serveur (lettres par touche, dans l'ordre) */
  const corps = { A: [], B: [] };
  let presetDone = false;

  /** Crée le bouton de bascule (une fois) avant les cartes des tireurs */
  function ensureToggle(app) {
    if (document.getElementById('btn-body-zone-mode')) return;
    const anchor = document.querySelector('.fencers-container');
    if (!anchor) return;
    const btn = document.createElement('button');
    btn.id = 'btn-body-zone-mode';
    btn.type = 'button';
    btn.className = 'body-zone-toggle';
    btn.addEventListener('click', () => toggle(app));
    anchor.parentNode.insertBefore(btn, anchor);
  }

  /** Crée les boutons de zone de chaque tireur (une fois), masqués par défaut, à la place des points */
  function ensureZoneRows(app) {
    SIDES.forEach(side => {
      if (document.getElementById(`body-zones-${side}`)) return;
      const box = document.getElementById(`fencer-${side}-box`);
      if (!box) return;
      const row = document.createElement('div');
      row.id = `body-zones-${side}`;
      row.className = 'body-zone-row';
      ZONES.forEach(([code]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'body-zone-btn';
        b.dataset.zone = code;
        b.dataset.side = side.toUpperCase();
        b.addEventListener('click', () => add(app, b.dataset.side, b.dataset.zone));
        row.appendChild(b);
      });
      // À la place des boutons de points (+1 +3 +5), au-dessus des cartons
      const scoreRow = box.querySelector('.score-buttons');
      if (scoreRow) scoreRow.parentNode.insertBefore(row, scoreRow);
      else box.appendChild(row);
    });
  }

  /** Libellés traduits, affichage selon le mode */
  function render(app) {
    ensureToggle(app);
    ensureZoneRows(app);
    const toggleBtn = document.getElementById('btn-body-zone-mode');
    const on = !!app.bodyZoneMode;
    if (toggleBtn) {
      toggleBtn.textContent = window.T('referee.body_zone_mode');
      toggleBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      toggleBtn.classList.toggle('body-zone-on', on);
      toggleBtn.style.display = app.isTrainingMode ? '' : 'none';
    }
    SIDES.forEach(side => {
      const row = document.getElementById(`body-zones-${side}`);
      if (row) {
        row.style.display = on ? '' : 'none';
        row.querySelectorAll('.body-zone-btn').forEach(b => {
          const entry = ZONES.find(([code]) => code === b.dataset.zone);
          b.style.display = offered(app, b.dataset.zone) ? '' : 'none';
          b.textContent = entry ? `${b.dataset.zone}: ${window.T(entry[1])}` : b.dataset.zone;
        });
      }
      const scoreRow = document.querySelector(`#fencer-${side}-box .score-buttons`);
      if (scoreRow) scoreRow.style.display = on ? 'none' : '';
    });
  }

  /** Bascule entre points et zones du corps (pendant le combat, aucun effet sur le score) */
  function toggle(app) {
    app.bodyZoneMode = !app.bodyZoneMode;
    render(app);
  }

  /** Zones demandées au lancement de l'entraînement : mode activé une fois, bascule ensuite libre */
  function preset(app, rules) {
    if (presetDone || rules?.bodyZones !== true) return;
    presetDone = true;
    app.bodyZoneMode = true;
  }

  /**
   * Marque la touche de la zone pour le tireur du bouton (addScore : contrôles, chrono, mort
   * subite, envoi), puis compte la zone du corps et l'envoie à l'arène. Touche refusée : rien.
   */
  function add(app, fencer, code) {
    const points = pointsOf(app, code);
    if (points === null) return;
    if (!app.addScore(fencer, points)) return;
    const ef = app._effectiveFencer(fencer);
    corps[ef === 'A' ? 'A' : 'B'].push(code);
    app.socket.emit('arena_control', {
      arenaId: app.arenaId,
      action: 'update_score',
      scoreA: app.scoreA,
      scoreB: app.scoreB,
      cardsA: app.cardsA,
      cardsB: app.cardsB,
      touchesA: app.touchesA,
      touchesB: app.touchesB,
      corpsA: [...corps.A],
      corpsB: [...corps.B],
    });
  }

  /** Recopie les zones du combat (serveur) ; `match` absent = plus de combat, zones vides */
  function sync(app, match) {
    corps.A = match?.corpsA ? [...match.corpsA] : [];
    corps.B = match?.corpsB ? [...match.corpsB] : [];
    render(app);
  }

  const api = { render, toggle, add, sync, preset, slotOf, pointsOf, ZONES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeBodyZones = api;
})(typeof window !== 'undefined' ? window : globalThis);
