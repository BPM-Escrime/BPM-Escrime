/**
 * BPM - Escrime - Kiosque : horaire annoncé de l'épreuve (#2702, docs/adr/0079 §9)
 * Remplace la « Fin estimée » (#1077) : le réseau n'affiche que l'heure de la dernière version
 * publiée du plan de la journée (poules et pistes, tours du tableau, finale, fin), jamais
 * l'estimée ni l'heure prévue. Panneau masqué sans version publiée. Chargé au démarrage puis
 * relu à chaque événement de données et à la reconnexion (jamais de polling, #1152).
 * Servi en /js/kioskAnnounced.js (script 'self', CSP) ; textContent seulement.
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  /**
   * Contrôleur du panneau : dépendances injectées pour les tests.
   * @param {{doc: Document, fetchFn: Function, getT: () => Function, rows: Function}} deps
   */
  function createAnnouncedController(deps) {
    var doc = deps.doc;
    var fetchFn = deps.fetchFn;
    var getT = deps.getT;
    var rows = deps.rows;
    var box = doc.getElementById('kiosk-announced');

    function line(text, cls) {
      var div = doc.createElement('div');
      div.className = cls;
      div.textContent = text;
      return div;
    }

    function render(schedule) {
      var data = rows(getT(), schedule);
      var hasRows = data && (data.pools.length || data.rounds.length || data.end);
      if (!hasRows) {
        box.hidden = true;
        return;
      }
      var T = getT();
      box.textContent = '';
      box.appendChild(line(T('announced.title'), 'kiosk-announced-title'));
      if (data.pools.length) {
        var grid = doc.createElement('div');
        grid.className = 'kiosk-announced-pools';
        data.pools.forEach(function (t) {
          grid.appendChild(line(t, 'kiosk-announced-row'));
        });
        box.appendChild(grid);
      }
      data.rounds.forEach(function (t) {
        box.appendChild(line(t, 'kiosk-announced-row'));
      });
      if (data.end) box.appendChild(line(data.end, 'kiosk-announced-row'));
      box.appendChild(line(data.version, 'kiosk-announced-version'));
      box.hidden = false;
    }

    async function refresh() {
      try {
        var res = await fetchFn('/api/public/announced-schedule', { cache: 'no-store' });
        var body = await res.json();
        render(body && body.schedule);
      } catch (e) {
        box.hidden = true;
      }
    }

    return { refresh: refresh, render: render };
  }

  var api = { createAnnouncedController: createAnnouncedController };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && root.document && root.document.getElementById('kiosk-announced')) {
    var ctl = createAnnouncedController({
      doc: root.document,
      fetchFn: function () {
        return root.fetch.apply(root, arguments);
      },
      getT: function () {
        return (
          root.T ||
          function (k) {
            return k;
          }
        );
      },
      rows: function (T, schedule) {
        return root.BPAnnounced ? root.BPAnnounced.kioskRows(T, schedule) : null;
      },
    });
    // Premier affichage après le chargement de la langue (initRemoteI18n)
    setTimeout(ctl.refresh, 2000);
    root.kioskRefreshAnnounced = ctl.refresh; // appelé à chaque événement de données (plus de polling)
  }
})(typeof window !== 'undefined' ? window : undefined);
