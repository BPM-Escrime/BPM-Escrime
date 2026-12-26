/**
 * BPM - Escrime - Arbitre : identification des tireurs par leur carte de club (#1872).
 * Séance du Mode Club reliée au serveur d'entraînement : combat déjà sur la piste (scanné ou
 * lancé depuis le poste) → vue arbitre directe ; sinon la tablette demande la carte du tireur A
 * puis celle du tireur B (caméra, code en clair ou liste des présents de la séance), chacune pouvant être passée. Bouton
 * « Cartes » (en-tête et vue du combat) : nouvelle identification. Deux cartes : combat enregistré dans la séance ; sinon combat libre.
 * Caméra : BarcodeDetector si disponible, sinon jsQR (/js/jsQR.js) ; HTTPS requis.
 * Script classique : window.BPRefereeClubCards. Servi en /js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  var CODE_RE = /^[0-9A-F]{10}$/;

  function tr(key, fallback, params) {
    var s = root && root.T ? root.T(key, params) : null;
    return s && s !== key ? s : fallback;
  }

  /** Texte lu (QR `BPC1:M:<code>` ou code saisi) → code carte, sinon null */
  function parseCard(text) {
    if (typeof text !== 'string') return null;
    var t = text.trim().toUpperCase();
    var parts = t.split(':');
    if (parts.length === 3 && parts[0] === 'BPC1' && parts[1] === 'M') t = parts[2];
    return CODE_RE.test(t) ? t : null;
  }

  /** Numéro de piste de l'URL (/areneN/arbitre), null si absent */
  function arenaFromPath(pathname) {
    var m = /arene(\d+)/i.exec(pathname || '') || /arena(\d+)/i.exec(pathname || '');
    return m ? Number(m[1]) : null;
  }

  function el(doc, tag, css, text) {
    var e = doc.createElement(tag);
    if (css) e.style.cssText = css;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // ─── Lecture caméra ─────────────────────────────────────────────────────────

  /** Caméra accessible : contexte sécurisé (HTTPS ou localhost) et getUserMedia présent */
  function cameraUsable(win) {
    var md = win && win.navigator && win.navigator.mediaDevices;
    return !!(win && win.isSecureContext && md && md.getUserMedia);
  }

  var jsQrPromise = null;
  function loadJsQr(win) {
    if (win.jsQR) return Promise.resolve(win.jsQR);
    if (!jsQrPromise) {
      jsQrPromise = new Promise(function (resolve) {
        var s = win.document.createElement('script');
        s.src = '/js/jsQR.js';
        s.onload = function () {
          resolve(win.jsQR || null);
        };
        s.onerror = function () {
          resolve(null);
        };
        win.document.head.appendChild(s);
      });
    }
    return jsQrPromise;
  }

  /**
   * Motif d'une caméra indisponible : 'insecure' (page en HTTP), 'unsupported' (navigateur
   * intégré d'une appli, ancien navigateur), 'denied', 'busy', 'none', sinon 'error'.
   */
  function cameraFailure(win, err) {
    if (!win || !win.isSecureContext) return 'insecure';
    var md = win.navigator && win.navigator.mediaDevices;
    if (!md || !md.getUserMedia) return 'unsupported';
    switch (err && err.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'denied';
      case 'NotReadableError':
      case 'AbortError':
        return 'busy';
      case 'NotFoundError':
      case 'OverconstrainedError':
        return 'none';
      default:
        return 'error';
    }
  }

  function cameraFailureText(reason) {
    switch (reason) {
      case 'insecure':
        return tr(
          'referee.club_camera_insecure',
          'Caméra bloquée : la page est en HTTP. Activez HTTPS dans les réglages de la saisie distante du club.'
        );
      case 'unsupported':
        return tr(
          'referee.club_camera_unsupported',
          'Ce navigateur ne donne pas accès à la caméra : ouvrez la page dans Chrome ou Safari.'
        );
      case 'denied':
        return tr(
          'referee.club_camera_denied',
          'Accès à la caméra refusé : autorisez-le dans les réglages du navigateur.'
        );
      case 'busy':
        return tr('referee.club_camera_busy', 'Caméra occupée par une autre application.');
      case 'none':
        return tr('referee.club_camera_none', 'Aucune caméra trouvée sur cet appareil.');
      default:
        return '';
    }
  }

  /**
   * Démarre la caméra (arrière de préférence) dans `video` et appelle onText(texte) à chaque
   * QR lu. Renvoie { stop } ou { reason } si la caméra est indisponible.
   */
  async function startCamera(win, video, onText) {
    if (!cameraUsable(win)) return { reason: cameraFailure(win, null) };
    var stream;
    var md = win.navigator.mediaDevices;
    try {
      stream = await md.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (err) {
      // Refus : inutile de redemander. Sinon (pas de caméra arrière…) : n'importe quelle caméra
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        return { reason: cameraFailure(win, err) };
      }
      try {
        stream = await md.getUserMedia({ video: true, audio: false });
      } catch (err2) {
        return { reason: cameraFailure(win, err2) };
      }
    }
    video.srcObject = stream;
    video.setAttribute('playsinline', '');
    video.muted = true;
    try {
      await video.play();
    } catch (_) {
      /* lecture automatique refusée : l'image reste disponible */
    }
    var detector = null;
    if (win.BarcodeDetector) {
      try {
        detector = new win.BarcodeDetector({ formats: ['qr_code'] });
      } catch (_) {
        detector = null;
      }
    }
    var decode = detector ? null : await loadJsQr(win);
    var canvas = win.document.createElement('canvas');
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var stopped = false;
    var timer = null;
    async function tick() {
      if (stopped) return;
      try {
        if (video.readyState >= 2) {
          if (detector) {
            var codes = await detector.detect(video);
            if (codes && codes[0] && codes[0].rawValue) onText(codes[0].rawValue);
          } else if (decode && ctx) {
            var w = video.videoWidth;
            var h = video.videoHeight;
            if (w && h) {
              canvas.width = w;
              canvas.height = h;
              ctx.drawImage(video, 0, 0, w, h);
              var img = ctx.getImageData(0, 0, w, h);
              var qr = decode(img.data, w, h, { inversionAttempts: 'dontInvert' });
              if (qr && qr.data) onText(qr.data);
            }
          }
        }
      } catch (_) {
        /* image illisible : on réessaie */
      }
      if (!stopped) timer = win.setTimeout(tick, 250);
    }
    tick();
    return {
      stop: function stop() {
        stopped = true;
        if (timer) win.clearTimeout(timer);
        stream.getTracks().forEach(function (t) {
          t.stop();
        });
        video.srcObject = null;
      },
    };
  }

  // ─── Fenêtre d'identification ───────────────────────────────────────────────

  /**
   * Liste déroulante des présents de la séance (sans caméra ou carte oubliée).
   * `exclude` : tireur déjà choisi pour l'autre côté. null si aucun présent.
   */
  function memberSelect(doc, members, exclude) {
    var list = (Array.isArray(members) ? members : []).filter(function (m) {
      return m && typeof m.id === 'string' && m.id !== exclude;
    });
    if (!list.length) return null;
    var select = el(
      doc,
      'select',
      'width:100%;padding:10px;border-radius:8px;border:1px solid var(--slate-600);' +
        'background:var(--slate-800);color:var(--color-white);font-size:18px;'
    );
    var label = tr('referee.club_card_pick', 'Choisir un tireur pointé présent');
    select.setAttribute('aria-label', label);
    select.appendChild(el(doc, 'option', '', label)).value = '';
    list.forEach(function (m) {
      var o = el(doc, 'option', '', String(m.name || ''));
      o.value = m.id;
      select.appendChild(o);
    });
    return select;
  }

  /** Choix d'un côté → champs envoyés au serveur (code de carte ou tireur de la liste) */
  function sideFields(choice, side) {
    var out = {};
    if (choice && typeof choice === 'object') out['member' + side] = choice.member;
    else out['code' + side] = choice || null;
    return out;
  }

  /**
   * Demande la carte d'un tireur. Résout le code lu, { member } si choisi dans la liste,
   * null si passé, ou 'cancel' (identification abandonnée : la piste garde son combat libre).
   */
  function askCard(win, side, clubName, errorText, members, exclude) {
    var doc = win.document;
    return new Promise(function (resolve) {
      var overlay = el(
        doc,
        'div',
        'position:fixed;inset:0;z-index:10000;background:var(--slate-900);color:var(--color-white);' +
          'display:flex;align-items:center;justify-content:center;padding:16px;'
      );
      overlay.id = 'club-card-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      var box = el(
        doc,
        'div',
        'width:min(480px,100%);display:flex;flex-direction:column;gap:12px;align-items:stretch;' +
          'text-align:center;font-family:Inter,system-ui,sans-serif;'
      );
      if (clubName) box.appendChild(el(doc, 'div', 'opacity:0.75;font-size:14px;', clubName));
      var title = el(
        doc,
        'h2',
        'margin:0;font-size:24px;color:' +
          (side === 'A' ? 'var(--tw-red-400)' : 'var(--tw-green-400)') +
          ';',
        side === 'A'
          ? tr('referee.club_card_a', 'Carte du tireur A')
          : tr('referee.club_card_b', 'Carte du tireur B')
      );
      overlay.setAttribute('aria-label', title.textContent);
      box.appendChild(title);
      var hint = el(
        doc,
        'p',
        'margin:0;opacity:0.85;',
        tr('referee.club_card_hint', 'Présentez le QR code de la carte de club à la caméra.')
      );
      box.appendChild(hint);
      var video = el(
        doc,
        'video',
        'width:100%;max-height:45vh;background:var(--slate-800);border-radius:12px;object-fit:cover;'
      );
      box.appendChild(video);
      // Relance de la caméra (échec, autorisation donnée entre-temps, geste requis par Safari)
      var scan = el(
        doc,
        'button',
        'display:none;padding:12px 16px;border-radius:8px;border:none;background:var(--blue-600);' +
          'color:var(--color-white);font-size:18px;',
        tr('referee.club_card_scan', 'Scanner le QR code')
      );
      scan.type = 'button';
      scan.id = 'club-card-scan';
      box.appendChild(scan);
      var error = el(
        doc,
        'p',
        'margin:0;color:var(--tw-red-200);min-height:1.2em;',
        errorText || ''
      );
      error.setAttribute('role', 'alert');
      box.appendChild(error);
      var row = el(doc, 'form', 'display:flex;gap:8px;');
      var input = el(
        doc,
        'input',
        'flex:1;min-width:0;padding:10px;border-radius:8px;border:1px solid var(--slate-600);' +
          'background:var(--slate-800);color:var(--color-white);font-size:18px;letter-spacing:2px;text-transform:uppercase;'
      );
      input.maxLength = 40;
      input.autocomplete = 'off';
      input.placeholder = tr('referee.club_card_code', 'Code de la carte');
      input.setAttribute('aria-label', input.placeholder);
      var ok = el(
        doc,
        'button',
        'padding:10px 16px;border-radius:8px;border:none;background:var(--blue-600);color:var(--color-white);font-size:16px;',
        tr('referee.club_card_ok', 'Valider')
      );
      ok.type = 'submit';
      row.appendChild(input);
      row.appendChild(ok);
      box.appendChild(row);
      var select = memberSelect(doc, members, exclude);
      if (select) box.appendChild(select);
      var actions = el(doc, 'div', 'display:flex;gap:8px;justify-content:center;flex-wrap:wrap;');
      var skip = el(
        doc,
        'button',
        'padding:10px 16px;border-radius:8px;border:1px solid var(--slate-500);background:transparent;' +
          'color:var(--color-white);font-size:16px;',
        tr('referee.club_card_skip', 'Passer (tireur non identifié)')
      );
      skip.type = 'button';
      var cancel = el(
        doc,
        'button',
        'padding:10px 16px;border-radius:8px;border:none;background:transparent;color:var(--slate-400);font-size:14px;',
        tr('referee.club_card_cancel', 'Arbitrer sans cartes')
      );
      cancel.type = 'button';
      actions.appendChild(skip);
      actions.appendChild(cancel);
      box.appendChild(actions);
      overlay.appendChild(box);
      doc.body.appendChild(overlay);

      var stopCam = null;
      var done = false;
      function finish(value) {
        if (done) return;
        done = true;
        if (stopCam) stopCam();
        overlay.remove();
        resolve(value);
      }
      function tryText(text) {
        var code = parseCard(text);
        if (code) finish(code);
        else error.textContent = tr('referee.club_card_invalid', 'Carte non reconnue');
      }
      row.addEventListener('submit', function (e) {
        e.preventDefault();
        tryText(input.value);
      });
      if (select) {
        select.addEventListener('change', function () {
          if (select.value) finish({ member: select.value });
        });
      }
      skip.addEventListener('click', function () {
        finish(null);
      });
      cancel.addEventListener('click', function () {
        finish('cancel');
      });
      var starting = false;
      function launch() {
        if (starting || stopCam) return;
        starting = true;
        scan.disabled = true;
        video.style.display = '';
        startCamera(win, video, tryText).then(function (cam) {
          starting = false;
          scan.disabled = false;
          var stop = cam && cam.stop;
          if (done) {
            if (stop) stop();
            return;
          }
          stopCam = stop || null;
          if (stop) {
            scan.style.display = 'none';
            error.textContent = errorText || '';
            hint.textContent = tr(
              'referee.club_card_hint',
              'Présentez le QR code de la carte de club à la caméra.'
            );
            return;
          }
          video.style.display = 'none';
          scan.style.display = '';
          var why = cameraFailureText(cam && cam.reason);
          if (why) error.textContent = errorText ? errorText + ' — ' + why : why;
          hint.textContent = select
            ? tr(
                'referee.club_card_no_camera_list',
                'Caméra indisponible : choisissez le tireur dans la liste ou saisissez le code de sa carte.'
              )
            : tr(
                'referee.club_card_no_camera',
                'Caméra indisponible : saisissez le code imprimé sous le QR code.'
              );
        });
      }
      scan.addEventListener('click', launch);
      launch();
    });
  }

  function errorMessage(res) {
    switch (res && res.error) {
      case 'unknown_card':
        return tr('referee.club_card_unknown', 'Carte inconnue dans ce club');
      case 'same_member':
        return tr('referee.club_card_same', 'Les deux cartes sont celles du même tireur');
      case 'busy':
        return tr('referee.club_card_busy', 'Un combat est en cours sur cette piste');
      default:
        return tr('referee.club_card_error', "Le combat n'a pas pu être lancé");
    }
  }

  /** Cartes A puis B ; erreur serveur : on recommence en indiquant le motif */
  async function identify(win, arena, clubName, members) {
    var message = '';
    for (var attempt = 0; attempt < 5; attempt++) {
      var a = await askCard(win, 'A', clubName, message, members, null);
      if (a === 'cancel') return false;
      var b = await askCard(win, 'B', clubName, '', members, a && a.member);
      if (b === 'cancel') return false;
      if (a === null && b === null) return false; // aucune carte : combat libre inchangé
      var res = null;
      try {
        var r = await win.fetch('/api/club/identify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            Object.assign({ arena: arena }, sideFields(a, 'A'), sideFields(b, 'B'))
          ),
        });
        res = await r.json();
      } catch (_) {
        res = null;
      }
      if (res && res.ok) return true;
      message = errorMessage(res);
    }
    return false;
  }

  /** Recharge la page arbitre sur le combat lancé (ouvert directement) */
  function reloadOnMatch(win) {
    var url = new URL(win.location.href);
    url.searchParams.set('lobby', '1');
    win.location.replace(url.pathname + url.search + url.hash);
  }

  /** Bouton « Cartes » à côté de Retour / Lobby : nouvelle identification */
  function addButton(doc, onClick) {
    var back = doc.getElementById('btn-back-to-list');
    if (!back || !back.parentNode || doc.getElementById('btn-club-cards')) return null;
    var btn = doc.createElement('button');
    btn.id = 'btn-club-cards';
    btn.type = 'button';
    btn.className = back.className;
    btn.textContent = tr('referee.club_cards', 'Cartes');
    btn.title = tr('referee.club_cards_title', 'Identifier les tireurs par leur carte de club');
    btn.addEventListener('click', onClick);
    back.parentNode.insertBefore(btn, back);
    return btn;
  }

  /** Combats terminés de la séance : liste avec suppression (retire aussi leurs statistiques) */
  async function showHistory(win, clubName) {
    var doc = win.document;
    if (doc.getElementById('club-history-overlay')) return;
    var overlay = el(
      doc,
      'div',
      'position:fixed;inset:0;z-index:10000;background:var(--slate-900);color:var(--color-white);' +
        'display:flex;align-items:center;justify-content:center;padding:16px;'
    );
    overlay.id = 'club-history-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    var box = el(
      doc,
      'div',
      'width:min(560px,100%);max-height:100%;display:flex;flex-direction:column;gap:12px;' +
        'font-family:Inter,system-ui,sans-serif;'
    );
    if (clubName) box.appendChild(el(doc, 'div', 'opacity:0.75;font-size:14px;', clubName));
    var title = el(
      doc,
      'h2',
      'margin:0;font-size:24px;',
      tr('referee.club_history', 'Combats de la séance')
    );
    overlay.setAttribute('aria-label', title.textContent);
    box.appendChild(title);
    box.appendChild(
      el(
        doc,
        'p',
        'margin:0;opacity:0.85;',
        tr(
          'referee.club_history_hint',
          'Supprimer un combat le retire aussi des statistiques des deux tireurs.'
        )
      )
    );
    var list = el(doc, 'ul', 'list-style:none;margin:0;padding:0;overflow:auto;');
    box.appendChild(list);
    var error = el(doc, 'p', 'margin:0;color:var(--tw-red-200);min-height:1.2em;');
    error.setAttribute('role', 'alert');
    box.appendChild(error);
    var close = el(
      doc,
      'button',
      'padding:12px 16px;border-radius:8px;border:none;background:var(--slate-700);' +
        'color:var(--color-white);font-size:18px;',
      tr('referee.club_close', 'Fermer')
    );
    close.type = 'button';
    close.addEventListener('click', function () {
      overlay.remove();
    });
    box.appendChild(close);
    overlay.appendChild(box);
    doc.body.appendChild(overlay);

    async function load() {
      var bouts = [];
      try {
        var r = await win.fetch('/api/club/bouts', { cache: 'no-store' });
        var data = await r.json();
        bouts = data && Array.isArray(data.bouts) ? data.bouts : [];
      } catch (_) {
        error.textContent = tr('referee.club_history_error', 'Liste indisponible');
      }
      list.textContent = '';
      if (bouts.length === 0) {
        list.appendChild(
          el(
            doc,
            'li',
            'opacity:0.75;padding:8px 0;',
            tr('referee.club_history_empty', 'Aucun combat terminé')
          )
        );
      }
      bouts.forEach(function (b) {
        var li = el(
          doc,
          'li',
          'display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--slate-700);'
        );
        var label =
          (b.strip ? 'P' + b.strip + ' · ' : '') +
          b.nameA +
          ' ' +
          b.scoreA +
          ' – ' +
          b.scoreB +
          ' ' +
          b.nameB;
        li.appendChild(el(doc, 'span', 'flex:1;text-align:left;', label));
        var del = el(
          doc,
          'button',
          'padding:8px 12px;border-radius:8px;border:none;background:var(--tw-red-600);' +
            'color:var(--color-white);font-size:16px;',
          tr('referee.club_history_delete', 'Supprimer')
        );
        del.type = 'button';
        del.addEventListener('click', async function () {
          del.disabled = true;
          try {
            var r = await win.fetch('/api/club/bouts/cancel', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ boutId: b.id }),
            });
            var res = await r.json();
            if (!res || !res.ok) {
              error.textContent = tr('referee.club_history_error', 'Liste indisponible');
              del.disabled = false;
              return;
            }
            error.textContent = '';
            await load();
          } catch (_) {
            error.textContent = tr('referee.club_history_error', 'Liste indisponible');
            del.disabled = false;
          }
        });
        li.appendChild(del);
        list.appendChild(li);
      });
    }
    await load();
  }

  /** Bouton « Historique » de l'en-tête : combats terminés de la séance, supprimables */
  function addHistoryButton(doc, onClick) {
    var menu = doc.getElementById('btn-header-menu');
    if (!menu || !menu.parentNode || doc.getElementById('btn-club-history')) return null;
    var btn = doc.createElement('button');
    btn.id = 'btn-club-history';
    btn.type = 'button';
    btn.className = 'swap-btn';
    var label = tr('referee.club_history', 'Combats de la séance');
    btn.title = label;
    btn.setAttribute('aria-label', label);
    var icon = doc.createElement('span');
    icon.setAttribute('data-icon', 'list');
    btn.appendChild(icon);
    if (root && root.BPIcons) root.BPIcons.hydrate(btn);
    btn.addEventListener('click', onClick);
    menu.parentNode.insertBefore(btn, menu);
    return btn;
  }

  /** Bouton « Annuler le combat » : visible quand un combat est chargé et le chrono arrêté */
  function addCancelButton(doc, onClick) {
    var cards = doc.getElementById('btn-club-cards');
    if (!cards || !cards.parentNode || doc.getElementById('btn-club-cancel')) return null;
    var btn = doc.createElement('button');
    btn.id = 'btn-club-cancel';
    btn.type = 'button';
    btn.className = cards.className;
    btn.textContent = tr('referee.club_cancel', 'Annuler le combat');
    btn.title = tr(
      'referee.club_cancel_title',
      'Annuler ce combat avant son départ (mauvais tireurs)'
    );
    btn.addEventListener('click', onClick);
    cards.parentNode.insertBefore(btn, cards.nextSibling);
    return btn;
  }

  /** Bouton « Cartes » de l'en-tête : visible aussi depuis la liste des matchs */
  function addHeaderButton(doc, onClick) {
    var menu = doc.getElementById('btn-header-menu');
    if (!menu || !menu.parentNode || doc.getElementById('btn-club-cards-header')) return null;
    var btn = doc.createElement('button');
    btn.id = 'btn-club-cards-header';
    btn.type = 'button';
    btn.className = 'swap-btn';
    var label = tr('referee.club_cards_title', 'Identifier les tireurs par leur carte de club');
    btn.title = label;
    btn.setAttribute('aria-label', label);
    var icon = doc.createElement('span');
    icon.setAttribute('data-icon', 'users');
    btn.appendChild(icon);
    if (root && root.BPIcons) root.BPIcons.hydrate(btn);
    btn.addEventListener('click', onClick);
    menu.parentNode.insertBefore(btn, menu);
    return btn;
  }

  /**
   * Séance du club reliée : boutons « Cartes » ; lecture des cartes à l'ouverture seulement
   * si aucun combat n'est sur la piste. Résout `false` sinon (hors Mode Club, démo, page sans piste).
   */
  async function install(win, app) {
    var arena = arenaFromPath(win.location.pathname);
    if (arena === null) return false;
    var params = new URLSearchParams(win.location.search);
    if (params.get('demo') === '1') return false;
    var info;
    try {
      info = await (await win.fetch('/api/club/identify?arena=' + arena)).json();
    } catch (_) {
      return false;
    }
    if (!info || !info.active) return false;
    var clubName = typeof info.club === 'string' ? info.club : '';
    var running = false;
    /** Présents relus à chaque identification (pointages faits depuis le poste) */
    async function attendees() {
      try {
        var r = await (await win.fetch('/api/club/identify?arena=' + arena)).json();
        return r && Array.isArray(r.members) ? r.members : [];
      } catch (_) {
        return [];
      }
    }
    async function run(initial) {
      var a = app && app();
      if (running || (a && a.timerRunning)) return;
      running = true;
      try {
        var members = Array.isArray(initial) ? initial : await attendees();
        if (await identify(win, arena, clubName, members)) reloadOnMatch(win);
      } finally {
        running = false;
      }
    }
    function onClick() {
      run(null);
    }
    addButton(win.document, onClick);
    addHeaderButton(win.document, onClick);
    addHistoryButton(win.document, function () {
      void showHistory(win, clubName);
    });
    addCancelButton(win.document, async function () {
      var a = app && app();
      if (running || (a && a.timerRunning)) return;
      running = true;
      try {
        var r = await win.fetch('/api/club/cancel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ arena: arena }),
        });
        var res = await r.json();
        if (res && res.ok) reloadOnMatch(win);
      } catch (_) {
        /* piste inchangée */
      } finally {
        running = false;
      }
    });
    if (!info.hasMatch) run(Array.isArray(info.members) ? info.members : []);
    return true;
  }

  var api = {
    parseCard: parseCard,
    arenaFromPath: arenaFromPath,
    cameraUsable: cameraUsable,
    cameraFailure: cameraFailure,
    cameraFailureText: cameraFailureText,
    startCamera: startCamera,
    errorMessage: errorMessage,
    memberSelect: memberSelect,
    sideFields: sideFields,
    addButton: addButton,
    addHeaderButton: addHeaderButton,
    addCancelButton: addCancelButton,
    addHistoryButton: addHistoryButton,
    install: install,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeClubCards = api;
})(typeof window !== 'undefined' ? window : undefined);
