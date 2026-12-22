/**
 * BPM - Escrime - Arbitre : un appareil par piste et déconnexion après 5 minutes d'inactivité
 * (#2921, ADR-0101). Hors démo (?demo=1) et entraînement (le lobby gère ses pistes).
 * Script classique : window.BPRefereeSeat. Servi en /js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  var IDLE_MS = 5 * 60 * 1000;
  var CHECK_MS = 5000;

  function isDemo(win) {
    return new URLSearchParams(win.location.search).get('demo') === '1';
  }

  /** Voile plein écran : motif, et bouton qui recharge la page pour redemander la piste */
  function showBlocked(win, key) {
    var doc = win.document;
    if (doc.getElementById('seat-blocked')) return;
    var box = doc.createElement('div');
    box.id = 'seat-blocked';
    box.setAttribute('role', 'alertdialog');
    box.style.cssText =
      'position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;' +
      'justify-content:center;gap:1.5rem;padding:2rem;text-align:center;font-size:1.3rem;' +
      'background:var(--slate-900);color:var(--color-white)';
    var text = doc.createElement('p');
    text.textContent = win.T(key);
    var btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'control-btn btn-start';
    btn.textContent = win.T('referee.seat_retry');
    btn.addEventListener('click', function () {
      win.location.reload();
    });
    box.appendChild(text);
    box.appendChild(btn);
    doc.body.appendChild(box);
    btn.focus();
  }

  /** Rejoint la piste en annonçant l'appareil ; place prise par un autre : voile (ADR-0101) */
  function join(win, app, screenId) {
    var socket = app.socket;
    if (!app._seatWatched) {
      app._seatWatched = true;
      install(win, function () {
        return app;
      }).catch(function () {});
    }
    if (socket.off) socket.off('arena_busy');
    socket.on('arena_busy', function () {
      showBlocked(win, 'referee.seat_busy');
    });
    socket.emit('join_arena', {
      arenaId: app.arenaId,
      // La démo suit la piste en spectatrice : elle ne prend pas la place (ADR-0101)
      role: isDemo(win) ? 'spectator' : 'referee',
      deviceId: screenId === 'scr_anon' ? undefined : screenId,
    });
  }

  /** Vrai quand la tablette n'a pas été touchée depuis IDLE_MS (chrono en marche = activité) */
  function createIdleWatch(now, busy) {
    var last = now();
    return {
      activity: function () {
        last = now();
      },
      expired: function () {
        if (busy()) last = now();
        return now() - last >= IDLE_MS;
      },
    };
  }

  /** `app()` : instance RefereeApp. Résout sans rien faire en démo ou en entraînement. */
  async function install(win, app) {
    if (isDemo(win)) return false;
    try {
      var info = await (await win.fetch('/api/training/lobby')).json();
      if (info && info.training) return false;
    } catch (_) {
      /* lobby injoignable : hors entraînement */
    }
    var watch = createIdleWatch(Date.now, function () {
      var a = app();
      return !!(a && a.timerRunning);
    });
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      win.document.addEventListener(ev, watch.activity, { passive: true, capture: true });
    });
    var timer = win.setInterval(function () {
      if (!watch.expired()) return;
      win.clearInterval(timer);
      var a = app();
      if (a && a.socket) a.socket.disconnect();
      showBlocked(win, 'referee.seat_idle');
    }, CHECK_MS);
    return true;
  }

  var api = {
    IDLE_MS: IDLE_MS,
    isDemo: isDemo,
    join: join,
    showBlocked: showBlocked,
    createIdleWatch: createIdleWatch,
    install: install,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeSeat = api;
})(typeof window !== 'undefined' ? window : undefined);
