/**
 * BPM - Escrime - Arbitre : mode « zones du corps » (#2530, docs/adr/0055).
 * Bascule entre les boutons de points et huit boutons de zone du corps par tireur
 * (bras, avant-bras, main, jambe, cuisse, pied, tête, tronc). Compteurs indépendants du score.
 * Les compteurs viennent du serveur (sync) ; l'ajout les envoie tout de suite à l'arène.
 * Servi en /js/refereeBodyZones.js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  const SIDES = ['a', 'b'];
  /** Code (alphabet ADR-0055) → clé i18n du libellé */
  const ZONES = [
    ['B', 'referee.body_zone_arm'],
    ['A', 'referee.body_zone_forearm'],
    ['M', 'referee.body_zone_hand'],
    ['J', 'referee.body_zone_leg'],
    ['C', 'referee.body_zone_thigh'],
    ['P', 'referee.body_zone_foot'],
    ['T', 'referee.body_zone_head'],
    ['R', 'referee.body_zone_trunk'],
  ];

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

  /** Crée les huit boutons de zone de chaque tireur (une fois), masqués par défaut */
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
      box.appendChild(row);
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

  /** Compte une zone du corps pour le tireur (effectif) du bouton, et l'envoie à l'arène */
  function add(app, fencer, code) {
    if (!app.currentMatch || app.matchStatus === 'not_started' || app.matchStatus === 'finished') {
      return;
    }
    const ef = app._effectiveFencer(fencer);
    if (navigator.vibrate) navigator.vibrate(30);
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

  const api = { render, toggle, add, sync, preset };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeBodyZones = api;
})(typeof window !== 'undefined' ? window : globalThis);
