/**
 * BPM - Escrime - Heure annoncée sur les pages distantes (#2702, docs/adr/0079 §9)
 * Libellés communs au kiosque, à la page du tireur, à l'écran public d'arène et à la tablette
 * d'arbitre. L'heure est celle de la dernière version publiée, jamais l'estimée ni l'heure
 * prévue : HH:MM locale, tronquée à la minute, sans « ≈ ». Texte seul (textContent), aucune
 * donnée dans du HTML. Servi en /js/announced.js (script 'self', CSP).
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  function pad(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  /** HH:MM locale d'un instant ISO ; chaîne vide si l'instant est illisible */
  function formatTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /** Pistes d'un bloc : « 3 » ou « 3, 4 » */
  function stripsLabel(strips) {
    return (strips || []).join(', ');
  }

  /** Bloc annoncé d'une piste (`announced` d'une mise à jour d'arène) : « Poule 3 · annoncée 10:30 » */
  function arenaText(T, a) {
    if (!a || !a.start) return '';
    var time = formatTime(a.start);
    if (!time) return '';
    if (a.kind === 'pool') return T('announced.arena_pool', { n: a.index, time: time });
    if (a.index === 2) return T('announced.arena_final', { time: time });
    return T('announced.arena_tableau', { n: a.index, time: time });
  }

  /** Poule du tireur (`announcedPool` de son planning) : « Poule 3 · piste 2 · annoncée 10:30 » */
  /**
   * Ligne de la page du tireur (docs/adr/0079 §9) : sa poule annoncée tant qu'il lui reste un
   * match de poule à jouer ; ensuite l'heure est passée et la ligne disparaît ('').
   */
  function fencerScheduleLine(T, data) {
    if (!data || !Array.isArray(data.matches)) return '';
    var poolsLeft = data.matches.some(function (m) {
      return m.phase !== 'tableau' && m.status !== 'finished';
    });
    return poolsLeft ? fencerPoolText(T, data.announcedPool) : '';
  }

  function fencerPoolText(T, p) {
    if (!p || !p.start) return '';
    var time = formatTime(p.start);
    if (!time) return '';
    var n = p.number;
    var count = (p.strips || []).length;
    if (count === 0) return T('announced.fencer_pool_nostrip', { n: n, time: time });
    return T(count === 1 ? 'announced.fencer_pool_one' : 'announced.fencer_pool_many', {
      n: n,
      strips: stripsLabel(p.strips),
      time: time,
    });
  }

  /**
   * Lignes du panneau du kiosque pour un horaire annoncé (`getAnnouncedSchedule`) :
   * poules, tours du tableau (finale comprise), fin de l'épreuve, numéro de version.
   * Null sans horaire.
   */
  function kioskRows(T, schedule) {
    if (!schedule || !Array.isArray(schedule.blocks)) return null;
    var pools = [];
    var rounds = [];
    schedule.blocks.forEach(function (b) {
      var time = formatTime(b.start);
      if (!time) return;
      if (b.kind === 'pool') {
        var count = (b.strips || []).length;
        pools.push(
          count === 0
            ? T('announced.pool_nostrip', { n: b.index, time: time })
            : T(count === 1 ? 'announced.pool_one' : 'announced.pool_many', {
                n: b.index,
                strips: stripsLabel(b.strips),
                time: time,
              })
        );
      } else if (b.index === 2) {
        rounds.push({ size: 2, text: T('announced.final', { time: time }) });
      } else {
        rounds.push({ size: b.index, text: T('announced.tableau', { n: b.index, time: time }) });
      }
    });
    // Tableau du plus grand tour à la finale
    rounds.sort(function (a, b) {
      return b.size - a.size;
    });
    var endTime = schedule.event && schedule.event.end ? formatTime(schedule.event.end) : '';
    return {
      pools: pools,
      rounds: rounds.map(function (r) {
        return r.text;
      }),
      end: endTime ? T('announced.end', { time: endTime }) : null,
      version: T('announced.version', { n: schedule.version }),
    };
  }

  /**
   * Écrit le bloc annoncé d'un `arena:N:update` dans chaque `[data-announced]` (masqué sans bloc).
   * Mise à jour seulement quand l'événement porte `announced` (présent ou null). Retourne le texte.
   */
  function applyArena(doc, data, T) {
    if (!data || !('announced' in data)) return null;
    var text = arenaText(T || root.T, data.announced);
    if (!doc.querySelector('style[data-bp="announced"]')) {
      var st = doc.createElement('style');
      st.setAttribute('data-bp', 'announced');
      st.textContent =
        '[data-announced]{display:block;text-align:center;font-size:.9rem;opacity:.75;' +
        'padding:.15rem .5rem;font-variant-numeric:tabular-nums}[data-announced][hidden]{display:none}';
      (doc.head || doc.documentElement).appendChild(st);
    }
    var els = doc.querySelectorAll('[data-announced]');
    for (var i = 0; i < els.length; i++) {
      els[i].textContent = text;
      els[i].hidden = !text;
    }
    return text || null;
  }

  /**
   * Lignes d'en-tête d'une mise à jour d'arène (écran public, tablette d'arbitre) : code court du
   * match de tableau (#2476, common.js) puis heure annoncée de la piste (docs/adr/0079 §9).
   */
  function applyArenaHeader(doc, data, T) {
    if (root && root.bpApplyMatchCode) root.bpApplyMatchCode(doc, data);
    return applyArena(doc, data, T);
  }

  var api = {
    formatTime: formatTime,
    arenaText: arenaText,
    fencerPoolText: fencerPoolText,
    fencerScheduleLine: fencerScheduleLine,
    kioskRows: kioskRows,
    applyArena: applyArena,
    applyArenaHeader: applyArenaHeader,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) {
    root.BPAnnounced = api;
    root.bpApplyAnnounced = applyArena;
    root.bpApplyArenaHeader = applyArenaHeader;
  }
})(typeof window !== 'undefined' ? window : undefined);
