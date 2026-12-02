/**
 * BPM - Escrime - Animation d'une salve (Sabre Laser, entraînement et Mode Club).
 * Salve : une seule action, touches enchaînées sans réarmer (A main/arme, B bras/jambes,
 * C tête/tronc). L'arbitre saisit les zones dans l'ordre (ex. B, A, C, A) ; la lame laser part du
 * côté du tireur qui salve, à sa couleur, et touche chaque zone tour à tour (éclat + pastille).
 * Sans zones saisies (ancien combat), salve tirée au hasard d'une zone inférieure vers une
 * supérieure. Tablette arbitre (Fin de salve) et écran d'arène (compteur de salves qui monte).
 * Servi en /js/salveAnimation.js (CSP 'self'). Pas d'innerHTML : DOM seulement.
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ZONES = ['A', 'B', 'C'];
  /** Point touché par zone, adversaire à droite (scène vue pour un tireur à gauche) */
  const TARGETS = { A: { x: 129, y: 57 }, B: { x: 139, y: 84 }, C: { x: 147, y: 29 } };
  /** Couleurs des zones et des côtés : jetons de /tokens.css (appliqués en style, pas en attribut) */
  const ZONE_COLORS = {
    A: 'var(--tw-blue-400)',
    B: 'var(--tw-violet-500)',
    C: 'var(--tw-pink-500)',
  };
  const SIDE_COLORS = { red: 'var(--red-500)', green: 'var(--green-500)' };
  const OPPONENT = 'var(--tw-gray-500)';
  const WHITE = 'var(--tw-gray-100)';
  const MESH = 'var(--tw-gray-700)';
  /** Main du tireur qui salve : origine de la lame */
  const HAND = { x: 66, y: 51 };
  const BLADE_LEN = 70;
  /** Durée d'une salve de deux touches ; chaque touche de plus allonge l'animation */
  const DURATION_MS = 2000;
  /** Touches animées au plus : au-delà, les dernières seulement */
  const MAX_ZONES = 8;
  /** 1re touche à 0,35 s, puis une touche toutes les 0,52 s */
  const FIRST_HIT_S = 0.35;
  const STEP_S = 0.52;
  const OVERLAY_ID = 'bp-salve-anim';
  const O = `#${OVERLAY_ID}`;

  /** Salves valables : d'une zone inférieure vers une zone supérieure, jamais l'inverse */
  const SALVES = [
    ['A', 'B'],
    ['A', 'C'],
    ['B', 'C'],
  ];

  /** Salve valable tirée au hasard ; `rand` injecté (0 ≤ r < 1) */
  function pickSalveZones(rand) {
    const r = typeof rand === 'function' ? rand : Math.random;
    return SALVES[Math.min(SALVES.length - 1, Math.floor(r() * SALVES.length))].slice();
  }

  /** Salve tirée au hasard valable : deux zones, la seconde strictement supérieure à la première */
  function isValidSalve(zones) {
    return (
      Array.isArray(zones) &&
      zones.length === 2 &&
      ZONES.indexOf(zones[0]) >= 0 &&
      ZONES.indexOf(zones[0]) < ZONES.indexOf(zones[1])
    );
  }

  /** Zones saisies par l'arbitre : lettres A/B/C seulement, les MAX_ZONES dernières ; [] sinon */
  function cleanZones(zones) {
    if (!Array.isArray(zones)) return [];
    return zones.filter(z => ZONES.indexOf(z) >= 0).slice(-MAX_ZONES);
  }

  /** Zone la plus haute d'une salve (C > B > A), null si aucune */
  function bestZone(zones) {
    let best = -1;
    cleanZones(zones).forEach(z => {
      best = Math.max(best, ZONES.indexOf(z));
    });
    return best < 0 ? null : ZONES[best];
  }

  /** Instant (s) de la touche n (1…) */
  function hitDelay(n) {
    return Math.round((FIRST_HIT_S + (n - 1) * STEP_S) * 100) / 100;
  }

  /** Durée totale (ms) pour `count` touches : 2 s jusqu'à deux touches */
  function durationMs(count) {
    return Math.max(DURATION_MS, Math.round((hitDelay(count) + 1.13) * 1000));
  }

  /**
   * Images clés de la lame pour la suite de zones : elle vise chaque zone à son instant,
   * se retire un peu entre deux touches, puis reste sur la dernière.
   */
  function strikeKeyframes(name, zones, totalS) {
    const pct = t => `${Math.min(100, Math.round((t / totalS) * 1000) / 10)}%`;
    const rot = (z, d, k) => `transform:rotate(${bladeTo(z).angle + d}deg) scaleX(${k})`;
    const frames = ['0%{transform:rotate(-80deg) scaleX(.75)}'];
    zones.forEach((z, i) => {
      const t = hitDelay(i + 1);
      const k = bladeTo(z).scale;
      frames.push(`${pct(t - 0.05)}{${rot(z, 0, k)}}`, `${pct(t + 0.12)}{${rot(z, 0, k)}}`);
      if (i < zones.length - 1) frames.push(`${pct(t + 0.3)}{${rot(z, -30, 0.8)}}`);
    });
    const last = zones[zones.length - 1];
    frames.push(`100%{${rot(last, -12, 0.85)}}`);
    return `@keyframes ${name}{${frames.join('')}}`;
  }

  /** Côté d'écran du tireur qui salve : `aOnLeft` = tireur A affiché à gauche */
  function salveSide(fencer, aOnLeft) {
    return (fencer === 'A') === !!aOnLeft ? 'left' : 'right';
  }

  /** Couleur d'un élément de côté (classe red-side / green-side), rouge à gauche par défaut */
  function sideColor(el, side) {
    const cl = el && el.classList;
    if (cl && cl.contains('green-side')) return 'green';
    if (cl && cl.contains('red-side')) return 'red';
    return side === 'right' ? 'green' : 'red';
  }

  /** Angle (degrés) et allongement de la lame pour toucher une zone depuis la main */
  function bladeTo(zone) {
    const t = TARGETS[zone];
    const dx = t.x - HAND.x;
    const dy = t.y - HAND.y;
    return {
      angle: Math.round((Math.atan2(dy, dx) * 180) / Math.PI),
      scale: Math.round((Math.hypot(dx, dy) / BLADE_LEN) * 100) / 100,
    };
  }

  // Temps : 1re touche à 0,35 s, 2e à 0,87 s, fondu sur la fin (2 s)
  const CSS =
    `${O}{position:fixed;inset:0;z-index:9000;pointer-events:none;display:flex;` +
    'flex-direction:column;align-items:center;justify-content:center;' +
    'background:radial-gradient(ellipse at center,rgba(15,23,42,.55) 0%,rgba(0,0,0,.78) 75%);' +
    'animation:bp-salve-fade var(--salve-dur,2s) ease-out forwards}' +
    `${O} .salve-stage{position:relative;width:min(92vw,680px)}` +
    `${O} .salve-stage svg{display:block;width:100%;height:auto;overflow:visible}` +
    `${O} .salve-marks{position:absolute;inset:0}` +
    `${O}.salve-right .salve-scene{transform:scaleX(-1)}` +
    `${O} .salve-blade{transform-box:view-box;transform-origin:${HAND.x}px ${HAND.y}px;` +
    'animation:bp-salve-strike var(--salve-strike,1.4s) linear forwards}' +
    `${O} .salve-trail{opacity:.3;animation-delay:.07s}` +
    `${O} .salve-burst,${O} .salve-sparks,${O} .salve-badge{opacity:0;transform-box:fill-box;` +
    'transform-origin:center}' +
    `${O} .salve-burst{animation:bp-salve-burst .6s ease-out forwards}` +
    `${O} .salve-sparks{animation:bp-salve-sparks .5s ease-out forwards}` +
    `${O} .salve-badge{animation:bp-salve-badge .45s cubic-bezier(.3,1.6,.5,1) forwards}` +
    `${O} .salve-hit{opacity:0;transform-box:fill-box;transform-origin:center;` +
    'animation:bp-salve-hit .4s ease-out forwards}' +
    `${O} .salve-caption{margin-top:.8rem;display:flex;align-items:center;gap:.6rem;` +
    'padding:.45rem 1.1rem;border-radius:999px;border:3px solid;background:rgba(0,0,0,.55);' +
    'font-size:clamp(1.2rem,4.5vw,2.6rem);font-weight:800;color:var(--color-white);' +
    'letter-spacing:.06em;text-transform:uppercase;animation:bp-salve-cap .4s ease-out}' +
    `${O} .salve-chip{display:inline-flex;align-items:center;justify-content:center;` +
    'min-width:1.6em;height:1.6em;border-radius:50%;color:var(--color-white);opacity:0;' +
    'animation:bp-salve-badge .4s ease-out forwards}' +
    `${O} .salve-arrow{opacity:.7}` +
    '@keyframes bp-salve-hit{0%{opacity:0;transform:scale(.2)}40%{opacity:1;transform:scale(1.5)}' +
    '100%{opacity:1;transform:scale(1)}}' +
    '@keyframes bp-salve-burst{0%{opacity:.95;transform:scale(.3)}100%{opacity:0;transform:scale(2.6)}}' +
    '@keyframes bp-salve-sparks{0%{opacity:1;transform:scale(.3) rotate(0)}' +
    '100%{opacity:0;transform:scale(1.5) rotate(20deg)}}' +
    '@keyframes bp-salve-badge{0%{opacity:0;transform:scale(.2)}100%{opacity:1;transform:scale(1)}}' +
    '@keyframes bp-salve-cap{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}' +
    '@keyframes bp-salve-fade{0%,82%{opacity:1}100%{opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){' +
    `${O},${O} *{animation:none !important}` +
    `${O} .salve-blade{transform:rotate(var(--a2)) scaleX(var(--k2))}` +
    `${O} .salve-hit,${O} .salve-badge,${O} .salve-chip{animation-delay:0s !important}` +
    `${O} .salve-hit,${O} .salve-badge,${O} .salve-chip{opacity:1}}`;

  function ensureStyle(doc) {
    if (doc.querySelector('style[data-bp="salve-anim"]')) return;
    const st = doc.createElement('style');
    st.setAttribute('data-bp', 'salve-anim');
    st.textContent = CSS;
    doc.head.appendChild(st);
  }

  /** Images clés de la lame de la salve en cours (remplacées à chaque salve) */
  function setStrikeStyle(doc, zones, totalS) {
    let st = doc.querySelector('style[data-bp="salve-strike"]');
    if (!st) {
      st = doc.createElement('style');
      st.setAttribute('data-bp', 'salve-strike');
      doc.head.appendChild(st);
    }
    st.textContent = strikeKeyframes('bp-salve-strike', zones, totalS);
  }

  /** Décale l'animation d'un élément de la touche n */
  function delayed(el, n, extraS) {
    el.style.setProperty('animation-delay', `${hitDelay(n) + (extraS || 0)}s`);
    return el;
  }

  function svgEl(doc, tag, attrs) {
    const el = doc.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(k => {
      // var(--…) n'est pas lu dans un attribut de présentation SVG : propriété de style
      if (k === 'fill' || k === 'stroke') el.style.setProperty(k, String(attrs[k]));
      else el.setAttribute(k, String(attrs[k]));
    });
    return el;
  }

  /**
   * Escrimeur de sabre : veste et manches lamées (couleur du côté), masque à bavette,
   * culotte et chaussettes blanches, gant, chaussures. `p` : points clés (tourné vers la droite).
   */
  function fencer(doc, p, lame, extra) {
    const g = svgEl(doc, 'g', { class: 'salve-fencer' });
    // Jambes : culotte jusqu'au genou, chaussette, chaussure
    [p.backLeg, p.frontLeg].forEach(leg => {
      g.appendChild(
        svgEl(doc, 'polyline', {
          points: leg.join(' '),
          fill: 'none',
          stroke: WHITE,
          'stroke-width': 7,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        })
      );
      const foot = leg[leg.length - 1].split(',').map(Number);
      g.appendChild(
        svgEl(doc, 'line', {
          x1: foot[0] - 1 * p.dir,
          y1: foot[1] + 1,
          x2: foot[0] + 7 * p.dir,
          y2: foot[1] + 1,
          stroke: MESH,
          'stroke-width': 4,
          'stroke-linecap': 'round',
        })
      );
    });
    // Bras arrière levé (lamé)
    g.appendChild(limb(doc, p.backArm.join(' '), 5, lame));
    // Buste (veste lamée)
    g.appendChild(
      svgEl(doc, 'polygon', {
        points: p.torso.join(' '),
        fill: lame,
        stroke: lame,
        'stroke-width': 3,
        'stroke-linejoin': 'round',
      })
    );
    // Bras armé (lamé) et gant blanc
    g.appendChild(limb(doc, p.frontArm.join(' '), 5, lame));
    const hand = p.frontArm[p.frontArm.length - 1].split(',').map(Number);
    g.appendChild(svgEl(doc, 'circle', { cx: hand[0], cy: hand[1], r: 3.2, fill: WHITE }));
    // Masque : bavette blanche, grillage sombre, bord lamé
    g.appendChild(svgEl(doc, 'polygon', { points: p.bib.join(' '), fill: WHITE }));
    g.appendChild(
      svgEl(doc, 'ellipse', {
        cx: p.head[0],
        cy: p.head[1],
        rx: 6.5,
        ry: 8,
        fill: MESH,
        stroke: lame,
        'stroke-width': 2,
      })
    );
    if (extra) g.appendChild(extra);
    return g;
  }

  function limb(doc, points, width, color) {
    return svgEl(doc, 'polyline', {
      points,
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
  }

  /** Tireur qui salve : fente vers la droite, bras armé tendu, bras arrière levé */
  function attacker(doc, color) {
    return fencer(
      doc,
      {
        dir: 1,
        head: [52, 29],
        bib: ['48,35', '57,35', '53,40'],
        torso: ['41,66', '50,66', '56,41', '45,39'],
        frontArm: ['54,43', `${HAND.x - 3},${HAND.y}`],
        backArm: ['46,42', '34,36', '28,25'],
        frontLeg: ['48,65', '66,82', '68,111'],
        backLeg: ['43,65', '12,110'],
      },
      color
    );
  }

  /** Adversaire en garde face au tireur, genoux fléchis, lame en ligne */
  function opponent(doc) {
    const weapon = svgEl(doc, 'line', {
      x1: 129,
      y1: 57,
      x2: 101,
      y2: 40,
      stroke: OPPONENT,
      'stroke-width': 3,
      'stroke-linecap': 'round',
      opacity: 0.7,
      filter: 'url(#bp-salve-glow)',
    });
    return fencer(
      doc,
      {
        dir: -1,
        head: [147, 29],
        bib: ['143,35', '151,35', '146,40'],
        torso: ['145,66', '156,66', '154,40', '143,41'],
        frontArm: ['145,43', '137,51', '130,57'],
        backArm: ['155,43', '165,37', '169,27'],
        frontLeg: ['146,65', '135,85', '131,111'],
        backLeg: ['155,65', '166,88', '172,111'],
      },
      OPPONENT,
      weapon
    );
  }

  /** Lame laser : halo coloré, cœur blanc, poignée ; tracée à l'horizontale depuis la main */
  function blade(doc, color, trail) {
    const g = svgEl(doc, 'g', { class: trail ? 'salve-blade salve-trail' : 'salve-blade' });
    const line = (stroke, w, extra) =>
      svgEl(doc, 'line', {
        x1: HAND.x + 4,
        y1: HAND.y,
        x2: HAND.x + BLADE_LEN,
        y2: HAND.y,
        stroke,
        'stroke-width': w,
        'stroke-linecap': 'round',
        ...(extra || {}),
      });
    g.appendChild(line(color, 7, { filter: 'url(#bp-salve-glow)' }));
    if (!trail) {
      g.appendChild(line('var(--color-white)', 2.2));
      g.appendChild(
        svgEl(doc, 'rect', {
          x: HAND.x - 4,
          y: HAND.y - 2.5,
          width: 9,
          height: 5,
          rx: 1.5,
          fill: 'var(--tw-gray-300)',
        })
      );
    }
    return g;
  }

  /** Impact sur la cible (dans la scène) : point, onde et étincelles à la couleur de la zone */
  function impact(doc, zone, i) {
    const t = TARGETS[zone];
    const c = ZONE_COLORS[zone];
    const g = svgEl(doc, 'g', { 'data-zone': zone, class: 'salve-impact' });
    const burst = g.appendChild(
      svgEl(doc, 'circle', {
        class: `salve-burst salve-${i}`,
        cx: t.x,
        cy: t.y,
        r: 6,
        fill: 'none',
        stroke: c,
        'stroke-width': 2,
      })
    );
    delayed(burst, i);
    const sparks = svgEl(doc, 'g', { class: `salve-sparks salve-${i}`, stroke: c });
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      sparks.appendChild(
        svgEl(doc, 'line', {
          x1: Math.round((t.x + Math.cos(a) * 7) * 10) / 10,
          y1: Math.round((t.y + Math.sin(a) * 7) * 10) / 10,
          x2: Math.round((t.x + Math.cos(a) * 13) * 10) / 10,
          y2: Math.round((t.y + Math.sin(a) * 13) * 10) / 10,
          'stroke-width': 1.6,
          'stroke-linecap': 'round',
        })
      );
    }
    g.appendChild(delayed(sparks, i));
    const hit = g.appendChild(
      svgEl(doc, 'circle', {
        class: `salve-hit salve-hit-${i} salve-${i}`,
        'data-zone': zone,
        cx: t.x,
        cy: t.y,
        r: 5,
        fill: c,
        stroke: 'var(--color-white)',
        'stroke-width': 1.5,
        filter: 'url(#bp-salve-glow)',
      })
    );
    delayed(hit, i);
    return g;
  }

  /** Scène (miroir CSS si le tireur est à droite) */
  function buildScene(doc, color, zones) {
    const svg = svgEl(doc, 'svg', {
      class: 'salve-scene',
      viewBox: '0 0 200 120',
      'aria-hidden': 'true',
    });
    const defs = svgEl(doc, 'defs');
    // Zone du filtre en coordonnées absolues : une lame horizontale a une boîte de hauteur nulle
    const filter = svgEl(doc, 'filter', {
      id: 'bp-salve-glow',
      filterUnits: 'userSpaceOnUse',
      x: -100,
      y: -100,
      width: 400,
      height: 320,
    });
    filter.appendChild(svgEl(doc, 'feGaussianBlur', { stdDeviation: 2.2, result: 'b' }));
    const merge = svgEl(doc, 'feMerge');
    merge.appendChild(svgEl(doc, 'feMergeNode', { in: 'b' }));
    merge.appendChild(svgEl(doc, 'feMergeNode', { in: 'SourceGraphic' }));
    filter.appendChild(merge);
    defs.appendChild(filter);
    svg.appendChild(defs);
    // Piste et ombres
    svg.appendChild(
      svgEl(doc, 'line', {
        x1: 4,
        y1: 114,
        x2: 196,
        y2: 114,
        stroke: 'var(--tw-gray-500)',
        'stroke-width': 1,
        opacity: 0.5,
      })
    );
    [40, 151].forEach(cx =>
      svg.appendChild(
        svgEl(doc, 'ellipse', {
          cx,
          cy: 115,
          rx: 24,
          ry: 3,
          fill: 'var(--color-black)',
          opacity: 0.5,
        })
      )
    );
    const fencerColor = SIDE_COLORS[color] || SIDE_COLORS.red;
    svg.appendChild(opponent(doc));
    svg.appendChild(attacker(doc, fencerColor));
    zones.forEach((z, i) => svg.appendChild(impact(doc, z, i + 1)));
    svg.appendChild(blade(doc, fencerColor, true));
    svg.appendChild(blade(doc, fencerColor, false));
    return svg;
  }

  /** Pastilles de zone au-dessus des impacts, hors miroir (lettres lisibles) */
  function buildMarks(doc, side, zones) {
    const svg = svgEl(doc, 'svg', {
      class: 'salve-marks',
      viewBox: '0 0 200 120',
      'aria-hidden': 'true',
    });
    zones.forEach((z, idx) => {
      const t = TARGETS[z];
      const x = side === 'right' ? 200 - t.x : t.x;
      const dx = side === 'right' ? -14 : 14;
      const g = delayed(
        svgEl(doc, 'g', { class: `salve-badge salve-${idx + 1}`, 'data-zone': z }),
        idx + 1
      );
      g.appendChild(
        svgEl(doc, 'circle', {
          cx: x + dx,
          cy: t.y - 10,
          r: 7,
          fill: ZONE_COLORS[z],
          stroke: 'var(--color-white)',
          'stroke-width': 1.2,
        })
      );
      const txt = svgEl(doc, 'text', {
        x: x + dx,
        y: t.y - 7.4,
        'text-anchor': 'middle',
        'font-size': 7.5,
        'font-weight': 800,
        fill: 'var(--color-white)',
      });
      txt.textContent = z;
      g.appendChild(txt);
      svg.appendChild(g);
    });
    return svg;
  }

  function buildCaption(doc, color, zones, label, best) {
    const cap = doc.createElement('div');
    cap.className = 'salve-caption';
    cap.style.setProperty('border-color', SIDE_COLORS[color] || SIDE_COLORS.red);
    const title = doc.createElement('span');
    title.className = 'salve-title';
    title.textContent = label || 'Salve';
    cap.appendChild(title);
    zones.forEach((z, i) => {
      if (i) {
        const arrow = doc.createElement('span');
        arrow.className = 'salve-arrow';
        arrow.textContent = '→';
        cap.appendChild(arrow);
      }
      const chip = doc.createElement('span');
      chip.className = `salve-chip salve-${i + 1}`;
      delayed(chip, i + 1, 0.05);
      chip.dataset.zone = z;
      chip.style.setProperty('background', ZONE_COLORS[z]);
      chip.textContent = z;
      cap.appendChild(chip);
    });
    // Zone retenue (la plus haute), rappelée si la salve ne finit pas sur elle (ex. B→A→C→A = C)
    if (best && zones.length > 1 && zones[zones.length - 1] !== best) {
      const eq = doc.createElement('span');
      eq.className = 'salve-arrow';
      eq.textContent = '=';
      cap.appendChild(eq);
      const chip = doc.createElement('span');
      chip.className = 'salve-chip salve-best';
      chip.dataset.zone = best;
      chip.style.setProperty('background', ZONE_COLORS[best]);
      chip.style.setProperty('outline', '3px solid var(--color-white)');
      chip.textContent = best;
      delayed(chip, zones.length, 0.3);
      cap.appendChild(chip);
    }
    return cap;
  }

  /**
   * Joue la salve. opts : { side: 'left'|'right', color: 'red'|'green', zones?, rand?, label?,
   * setTimeout? }. `zones` : touches saisies dans l'ordre (ex. ['B','A','C','A']) ; absentes →
   * salve tirée au hasard. Une nouvelle salve remplace la précédente. Retourne l'overlay.
   */
  function play(doc, opts) {
    const d = doc || (root && root.document);
    if (!d || !d.body) return null;
    const o = opts || {};
    const side = o.side === 'right' ? 'right' : 'left';
    const color = o.color === 'green' ? 'green' : o.color === 'red' ? 'red' : sideColor(null, side);
    const given = cleanZones(o.zones);
    const zones = given.length > 0 ? given : pickSalveZones(o.rand);
    const best = bestZone(zones);
    const durMs = durationMs(zones.length);
    const strikeS = Math.round((hitDelay(zones.length) + 0.5) * 100) / 100;
    ensureStyle(d);
    setStrikeStyle(d, zones, strikeS);
    const prev = d.getElementById(OVERLAY_ID);
    if (prev) prev.remove();
    const overlay = d.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = `salve-${side} salve-${color}`;
    overlay.setAttribute('data-side', side);
    overlay.setAttribute('data-color', color);
    overlay.setAttribute('data-zones', zones.join(''));
    overlay.setAttribute('data-best', best);
    overlay.setAttribute('aria-hidden', 'true');
    // Position finale de la lame (mouvement réduit) : dernière touche
    const bLast = bladeTo(zones[zones.length - 1]);
    overlay.style.setProperty('--a2', `${bLast.angle}deg`);
    overlay.style.setProperty('--k2', String(bLast.scale));
    overlay.style.setProperty('--salve-dur', `${durMs / 1000}s`);
    overlay.style.setProperty('--salve-strike', `${strikeS}s`);
    const stage = d.createElement('div');
    stage.className = 'salve-stage';
    stage.appendChild(buildScene(d, color, zones));
    stage.appendChild(buildMarks(d, side, zones));
    overlay.appendChild(stage);
    overlay.appendChild(buildCaption(d, color, zones, o.label, best));
    d.body.appendChild(overlay);
    const later = o.setTimeout || (root && root.setTimeout) || setTimeout;
    later(() => overlay.remove(), durMs);
    return overlay;
  }

  const api = {
    pickSalveZones,
    isValidSalve,
    cleanZones,
    bestZone,
    durationMs,
    SALVES,
    salveSide,
    sideColor,
    bladeTo,
    play,
    ZONES,
    TARGETS,
    DURATION_MS,
    MAX_ZONES,
    OVERLAY_ID,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPSalveAnimation = api;
})(typeof window !== 'undefined' ? window : undefined);
