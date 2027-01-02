/**
 * BPM - Escrime - Écran de projecteur d'une épreuve artistique (docs/adr/0128 § 9 à § 11).
 * Lecture seule : une route publique relue toutes les 5 s, aucun socket, aucune commande. Toute
 * donnée est posée par textContent. Servi en /js/artisticScreen.js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function () {
  'use strict';

  const ROWS = 10;
  const PAGE_MS = 8000;
  const POLL_MS = 5000;

  // Identifiant lu dans l'URL /competition/:id/ecran (format validé côté serveur)
  const found = window.location.pathname.match(/^\/competition\/([A-Za-z0-9_-]{1,64})\/ecran/);
  const url = '/api/competitions/' + (found ? found[1] : '') + '/artistic-public';
  const el = id => document.getElementById(id);
  const tk = key => window.T('results.artistic_' + key);

  function node(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }

  const people = p =>
    p.participants
      .map(
        x => (x.lastName.toUpperCase() + ' ' + x.firstName).trim() + (x.club ? ` (${x.club})` : '')
      )
      .join(', ');
  // Arrondi d'affichage, le même que results.html
  const note = r =>
    r.provisional
      ? tk('provisional')
      : r.final === null
        ? '-'
        : String(Math.round(r.final * 100) / 100);

  let results = [];
  let page = 0;
  /** undefined : aucun chargement encore réussi, donc aucune animation */
  let shown;

  function renderTop(view) {
    const top = el('top');
    const p = view.revealed || view.current;
    top.textContent = '';
    const info = top.appendChild(node('div'));
    info.appendChild(node('h2', tk(view.revealed ? 'last' : 'current')));
    info.appendChild(node('div', p ? p.order + '. ' + p.title : tk('none'), 'title'));
    if (p) info.appendChild(node('div', people(p), 'people line'));
    if (p && p.category) info.appendChild(node('div', tk('category_' + p.category), 'category'));
    if (!view.revealed) return;
    const score = node('div', note(p), p.provisional ? 'note wait' : 'note');
    if (p.final !== null && view.max !== null) {
      score.appendChild(node('small', ' / ' + Math.round(view.max * 100) / 100));
    }
    top.appendChild(score);
  }

  function renderNext(next) {
    const line = el('next');
    line.textContent = '';
    line.appendChild(node('b', tk('next') + ' : '));
    line.appendChild(
      node('span', next ? next.order + '. ' + next.title + ' — ' + people(next) : tk('none'))
    );
  }

  function renderBoard() {
    const pages = Math.max(1, Math.ceil(results.length / ROWS));
    page %= pages;
    const board = el('board');
    board.textContent = '';
    const head = board.appendChild(node('div', undefined, 'head'));
    head.appendChild(node('h2', tk('results')));
    if (pages > 1) head.appendChild(node('span', page + 1 + ' / ' + pages));
    if (results.length === 0) {
      board.appendChild(node('p', tk('none')));
      return;
    }
    const table = board.appendChild(node('table'));
    const titles = table.appendChild(node('thead')).appendChild(node('tr'));
    ['rank', 'performance', 'participants', 'score'].forEach(k => {
      titles.appendChild(node('th', tk(k))).scope = 'col';
    });
    const body = table.appendChild(node('tbody'));
    results.slice(page * ROWS, (page + 1) * ROWS).forEach(r => {
      const tr = body.appendChild(node('tr'));
      tr.appendChild(node('td', r.rank === null ? '-' : String(r.rank)));
      tr.appendChild(node('td', r.title));
      tr.appendChild(node('td', people(r)));
      tr.appendChild(node('td', note(r)));
    });
  }

  function render(view) {
    el('title').textContent = view.title;
    renderTop(view);
    renderNext(view.next);
    results = view.results;
    renderBoard();
    const key = view.revealed ? view.revealed.order + '|' + view.revealed.title : null;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Retirée à la relecture suivante : la note n'est révélée qu'une fois
    const fresh = shown !== undefined && key !== null && key !== shown;
    el('top').classList.toggle('reveal', fresh && !still);
    shown = key;
  }

  function unavailable() {
    ['top', 'next', 'board'].forEach(id => (el(id).textContent = ''));
    el('title').textContent = tk('unavailable');
    results = [];
  }

  /** État de la connexion : celui de la dernière réponse ; l'affichage reste en place hors ligne */
  function connection(ok) {
    el('link').className = ok ? '' : 'off';
    el('link').textContent = tk(ok ? 'online' : 'offline');
    return ok;
  }

  async function load() {
    // Une réponse qui ne vient pas compte comme une coupure
    const late = new window.AbortController();
    const timer = window.setTimeout(() => late.abort(), POLL_MS);
    try {
      const r = await window.fetch(url, {
        cache: 'no-store',
        signal: late.signal,
      });
      const view = r.ok || r.status === 404 ? await r.json() : null;
      if (view && view.artistic) render(view);
      else if (view) unavailable();
      return connection(view !== null);
    } catch {
      return connection(false);
    } finally {
      window.clearTimeout(timer);
    }
  }

  function turn() {
    if (results.length > ROWS) {
      page += 1;
      renderBoard();
    }
    window.setTimeout(turn, PAGE_MS);
  }

  window.initRemoteI18n().then(() => {
    window.bpPoll(load, { base: POLL_MS, max: POLL_MS });
    window.setTimeout(turn, PAGE_MS);
  });
})();
