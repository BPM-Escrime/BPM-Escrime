/**
 * BPM - Escrime - Arbitre : liste des prochains matchs (extrait de referee.html #1401)
 * Filtrage, fusion et gabarit HTML (escHtml et T injectés : toute donnée dynamique est
 * échappée). Servi en /js/refereeLists.js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  /** Matchs à jouer ou en cours (réponse de /api/arenas/:id/matches) */
  function pendingMatches(data) {
    return ((data && data.matches) || []).filter(
      m => m.status === 'not_started' || m.status === 'in_progress'
    );
  }

  /** Ajoute à `all` les matchs de `pending` absents (par id) pour que selectMatch() fonctionne (mute) */
  function mergeMatches(all, pending) {
    for (const m of pending) {
      if (!all.find(existing => existing.id === m.id)) all.push(m);
    }
  }

  /** Recherche par nom/prénom des deux tireurs (insensible à la casse) ; requête vide : tout */
  function filterMatches(matches, query) {
    const q = String(query).trim().toLowerCase();
    if (!q) return matches;
    return matches.filter(m => {
      const names = [
        m.fencerA?.lastName,
        m.fencerA?.firstName,
        m.fencerB?.lastName,
        m.fencerB?.firstName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return names.includes(q);
    });
  }

  /**
   * HTML de la liste des prochains matchs.
   * @param {object[]} matches
   * @param {{T: Function, escHtml: Function, arenaNum: string, bpIcon?: Function, tableauStarted?: boolean}} ctx
   */
  function renderNextMatchesHtml(matches, ctx) {
    const { T, escHtml, arenaNum, bpIcon = () => '', tableauStarted = false } = ctx;
    if (matches.length === 0) {
      const signOn = `<a href="/arene${escHtml(arenaNum)}/poule" style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.85rem 1.5rem;background:var(--tw-indigo-600);color:var(--color-white);border-radius:0.75rem;font-size:1rem;font-weight:700;text-decoration:none;">
                  ${bpIcon('sign')} ${escHtml(T('referee.signature_btn'))}
                </a>`;
      // Tableau lancé : les feuilles de poule ne se signent plus (#2956)
      const signOff = `<span aria-disabled="true" style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.85rem 1.5rem;background:var(--slate-600);color:var(--slate-300);border-radius:0.75rem;font-size:1rem;font-weight:700;cursor:not-allowed;">
                  ${bpIcon('sign')} ${escHtml(T('referee.signature_btn'))}
                </span>`;
      return `
              <div class="next-matches-empty">${escHtml(T('referee.all_done'))}</div>
              <div style="display:flex;gap:0.75rem;justify-content:center;margin-top:1.25rem;flex-wrap:wrap;">
                ${/* html */ tableauStarted ? signOff : signOn}
                <a href="/arene${escHtml(arenaNum)}/journal" target="_blank" style="display:inline-flex;align-items:center;gap:0.4rem;padding:0.85rem 1.5rem;background:var(--tw-violet-900);color:var(--tw-violet-300);border-radius:0.75rem;font-size:1rem;font-weight:700;text-decoration:none;">
                  ${bpIcon('list')} ${escHtml(T('referee.journal_btn'))}
                </a>
              </div>`;
    }
    const statusBadge = status => {
      const [bg, key, icon] =
        status === 'in_progress'
          ? ['var(--tw-amber-500)', 'referee.status_in_progress', 'swords']
          : ['var(--blue-500)', 'referee.status_to_play', 'clock'];
      // Texte foncé sur fond vif : 4,9:1 sur le bleu, 8:1 sur l'ambre (blanc : 3,7 et 2,1 — RGAA 3.2)
      return (
        '<span style="background:' +
        bg +
        ';color:var(--slate-900);font-size:0.7rem;padding:0.15rem 0.4rem;border-radius:0.75rem;margin-left:0.4rem;flex-shrink:0;white-space:nowrap;">' +
        bpIcon(icon) +
        ' ' +
        escHtml(T(key)) +
        '</span>'
      );
    };
    return matches
      .map(match => {
        const argsId = escHtml(JSON.stringify([match.id]));
        const clubLine =
          [match.fencerA?.club, match.fencerB?.club].filter(Boolean).map(escHtml).join(' · ') || '';
        return `
              <div class="next-match-card" data-click="refereeApp.selectMatchFromNextScreen" data-args="${/* html */ argsId}">
                <div class="next-match-card-main">
                  <div class="next-match-card-title">
                    <div class="next-match-card-names">
                      ${escHtml(match.fencerA?.lastName) || '?'} <span style="opacity:0.6;font-weight:400">vs</span> ${escHtml(match.fencerB?.lastName) || '?'}
                    </div>
                    ${/* html */ statusBadge(match.status)}
                  </div>
                  <div class="next-match-card-sub">
                    ${/* html */ clubLine}
                  </div>
                </div>
                <div class="next-match-card-arrow">›</div>
              </div>`;
      })
      .join('');
  }

  /** Tableau lancé : signature de poule grisée (#2956) */
  function setSignatureLock(app, started) {
    app.tableauStarted = !!started;
    const btn = document.getElementById('pco-sign-btn');
    if (btn) btn.disabled = app.tableauStarted;
  }

  /** Relit l'état du tableau à l'affichage de « poule terminée » (#2956) */
  async function refreshSignatureLock(app) {
    try {
      const response = await fetch(`/api/arenas/${app.arenaId}/matches`);
      if (response.ok) setSignatureLock(app, (await response.json()).tableauStarted);
    } catch (error) {
      console.error('Erreur état du tableau:', error);
    }
  }

  function showPoolComplete(app) {
    document.getElementById('pool-complete-overlay').classList.add('visible');
    refreshSignatureLock(app);
  }

  function hidePoolComplete() {
    document.getElementById('pool-complete-overlay').classList.remove('visible');
  }

  const api = {
    showPoolComplete,
    hidePoolComplete,
    pendingMatches,
    mergeMatches,
    filterMatches,
    renderNextMatchesHtml,
    setSignatureLock,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeLists = api;
})(typeof window !== 'undefined' ? window : undefined);
