/**
 * BPM - Escrime - Arbitre : mode « zones du corps » (#2530, docs/adr/0055).
 * Bascule entre les boutons de points et huit boutons de zone du corps par tireur
 * (bras, avant-bras, main, jambe, cuisse, pied, tête, tronc). Compteurs indépendants du score.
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
          b.textContent = entry ? `${b.dataset.zone} · ${window.T(entry[1])}` : b.dataset.zone;
        });
      }
      const scoreRow = document.querySelector(`#fencer-${side}-box .score-buttons`);
      if (scoreRow) scoreRow.style.display = on ? 'none' : '';
    });
  }

  /** Bascule points / zones du corps (pendant le combat, aucun effet sur le score) */
  function toggle(app) {
    app.bodyZoneMode = !app.bodyZoneMode;
    render(app);
  }

  /** Compte une zone du corps pour le tireur (effectif) du bouton ; diffusé à l'arène */
  function add(app, fencer, code) {
    if (!app.currentMatch || app.matchStatus === 'not_started' || app.matchStatus === 'finished') {
      return;
    }
    const ef = app._effectiveFencer(fencer);
    if (navigator.vibrate) navigator.vibrate(30);
    if (ef === 'A') app.corpsA.push(code);
    else app.corpsB.push(code);
    app.broadcastUpdate();
    app.saveScore();
  }

  /** Recopie les zones du combat (serveur) ou les remet à zéro sans combat */
  function sync(app, match) {
    app.corpsA = match?.corpsA ? [...match.corpsA] : [];
    app.corpsB = match?.corpsB ? [...match.corpsB] : [];
    render(app);
  }

  /** Règles de la séance : zones du corps demandées au lancement → mode activé une fois */
  function applyRules(app, rules) {
    if (rules?.bodyZones === true && !app.bodyZonesPresetApplied) {
      app.bodyZonesPresetApplied = true;
      app.bodyZoneMode = true;
    }
    render(app);
  }

  const api = { render, toggle, add, sync, applyRules };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeBodyZones = api;
})(typeof window !== 'undefined' ? window : globalThis);
