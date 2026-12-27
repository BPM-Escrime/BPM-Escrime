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

  // Temps : 1re touche à 0,35 s, 2e à 0,87 s, fondu sur la fin (2 s).
  // Fond assombri au centre seulement : les scores, sur les côtés, restent lisibles.
  const CSS =
    `${O}{position:fixed;inset:0;z-index:9000;pointer-events:none;display:flex;` +
    'flex-direction:column;align-items:center;justify-content:center;overflow:hidden;' +
    'background:radial-gradient(ellipse 62% 90% at center,rgba(2,6,23,.94) 0%,' +
    'rgba(2,6,23,.84) 55%,rgba(2,6,23,.3) 100%);' +
    'animation:bp-salve-fade var(--salve-dur,2s) ease-out forwards}' +
    `${O} .salve-stage{position:relative;width:min(78vw,118vh)}` +
    `${O} .salve-stage svg{display:block;width:100%;height:auto;overflow:visible}` +
    `${O} .salve-marks{position:absolute;inset:0}` +
    `${O}.salve-right .salve-scene{transform:scaleX(-1)}` +
    `${O} .salve-blade{transform-box:view-box;transform-origin:${HAND.x}px ${HAND.y}px;` +
    'animation:bp-salve-strike var(--salve-strike,1.4s) linear forwards}' +
    `${O} .salve-trail{opacity:.34;animation-delay:.035s}` +
    `${O} .salve-trail-2{opacity:.2;animation-delay:.07s}` +
    `${O} .salve-trail-3{opacity:.1;animation-delay:.11s}` +
    `${O} .salve-lunger{animation:bp-salve-lunge .34s cubic-bezier(.2,.9,.3,1) both}` +
    `${O} .salve-foe{transform-box:view-box;transform-origin:151px 112px;` +
    'animation:bp-salve-recoil var(--salve-strike,1.4s) linear both}' +
    `${O} .salve-aura{transform-box:fill-box;transform-origin:center;` +
    'animation:bp-salve-aura .7s ease-out both}' +
    `${O} .salve-streak{opacity:0;animation:bp-salve-streak .8s ease-out forwards}` +
    `${O} .salve-zone{opacity:0;animation:bp-salve-zone .6s ease-out forwards}` +
    `${O} .salve-arc{stroke-dasharray:1;animation:bp-salve-arc .42s ease-out both}` +
    `${O} .salve-burst,${O} .salve-flash,${O} .salve-sparks,${O} .salve-badge{opacity:0;` +
    'transform-box:fill-box;transform-origin:center}' +
    `${O} .salve-flash{animation:bp-salve-flash .42s ease-out forwards}` +
    `${O} .salve-burst{animation:bp-salve-burst .6s cubic-bezier(.1,.8,.3,1) forwards}` +
    `${O} .salve-sparks{animation:bp-salve-sparks .55s cubic-bezier(.1,.8,.3,1) forwards}` +
    `${O} .salve-badge{animation:bp-salve-badge .45s cubic-bezier(.3,1.6,.5,1) forwards}` +
    `${O} .salve-hit{opacity:0;transform-box:fill-box;transform-origin:center;` +
    'animation:bp-salve-hit .4s ease-out forwards}' +
    `${O} .salve-caption{margin-top:2vh;display:flex;align-items:center;gap:.35em;` +
    'padding:.22em .8em;border-radius:999px;border:.08em solid;' +
    'background:linear-gradient(180deg,rgba(30,41,59,.92),rgba(2,6,23,.92));' +
    'box-shadow:0 0 .9em -.1em var(--salve-side),inset 0 0 .6em -.25em var(--salve-side);' +
    'font-size:clamp(1.5rem,min(6vw,8vh),5.5rem);font-weight:900;color:var(--color-white);' +
    'letter-spacing:.08em;text-transform:uppercase;font-style:italic;' +
    'animation:bp-salve-cap .4s cubic-bezier(.2,1.4,.4,1) both}' +
    `${O} .salve-title{text-shadow:0 0 .35em var(--salve-side)}` +
    `${O} .salve-chip{display:inline-flex;align-items:center;justify-content:center;` +
    'min-width:1.4em;height:1.4em;border-radius:50%;color:var(--color-white);opacity:0;' +
    'font-style:normal;letter-spacing:0;box-shadow:0 0 .6em -.1em currentColor, ' +
    'inset 0 -.18em .3em rgba(0,0,0,.35),inset 0 .12em .2em rgba(255,255,255,.45);' +
    'animation:bp-salve-chip .4s cubic-bezier(.3,1.6,.5,1) forwards}' +
    `${O} .salve-arrow{opacity:.55}` +
    '@keyframes bp-salve-lunge{from{transform:translateX(-22px);opacity:0}' +
    'to{transform:none;opacity:1}}' +
    '@keyframes bp-salve-aura{0%{opacity:0;transform:scale(.4)}100%{opacity:1;transform:scale(1)}}' +
    '@keyframes bp-salve-streak{0%{opacity:0;transform:translateX(-60px)}25%{opacity:.8}' +
    '100%{opacity:0;transform:translateX(70px)}}' +
    '@keyframes bp-salve-zone{0%{opacity:0}15%{opacity:1}100%{opacity:.32}}' +
    '@keyframes bp-salve-arc{0%{stroke-dashoffset:1;opacity:0}6%{opacity:1}55%{stroke-dashoffset:0;opacity:.9}' +
    '100%{stroke-dashoffset:0;opacity:0}}' +
    '@keyframes bp-salve-hit{0%{opacity:0;transform:scale(.2)}40%{opacity:1;transform:scale(1.7)}' +
    '100%{opacity:1;transform:scale(1)}}' +
    '@keyframes bp-salve-flash{0%{opacity:0;transform:scale(.2)}18%{opacity:1;transform:scale(1)}' +
    '100%{opacity:0;transform:scale(1.35)}}' +
    '@keyframes bp-salve-burst{0%{opacity:1;transform:scale(.3)}100%{opacity:0;transform:scale(3.6)}}' +
    '@keyframes bp-salve-sparks{0%{opacity:1;transform:scale(.25)}70%{opacity:1}' +
    '100%{opacity:0;transform:scale(1.9) translateY(4px)}}' +
    '@keyframes bp-salve-badge{0%{opacity:0;transform:scale(.2)}100%{opacity:1;transform:scale(1)}}' +
    '@keyframes bp-salve-chip{0%{opacity:0;transform:scale(2.4)}100%{opacity:1;transform:scale(1)}}' +
    '@keyframes bp-salve-cap{from{opacity:0;transform:translateY(16px) scale(.9)}' +
    'to{opacity:1;transform:none}}' +
    '@keyframes bp-salve-fade{0%{opacity:0}6%,84%{opacity:1}100%{opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){' +
    `${O},${O} *{animation:none !important}` +
    `${O} .salve-blade{transform:rotate(var(--a2)) scaleX(var(--k2))}` +
    `${O} .salve-trail,${O} .salve-streak{display:none}` +
    `${O} .salve-hit,${O} .salve-badge,${O} .salve-chip{animation-delay:0s !important}` +
    `${O} .salve-hit,${O} .salve-badge,${O} .salve-chip{opacity:1}` +
    `${O} .salve-zone{opacity:.32}}`;

  function ensureStyle(doc) {
    if (doc.querySelector('style[data-bp="salve-anim"]')) return;
    const st = doc.createElement('style');
    st.setAttribute('data-bp', 'salve-anim');
    st.textContent = CSS;
    doc.head.appendChild(st);
  }

  /** Images clés du recul de l'adversaire : un à-coup à chaque touche */
  function recoilKeyframes(name, zones, totalS) {
    const pct = t => `${Math.min(100, Math.round((t / totalS) * 1000) / 10)}%`;
    const still = 'transform:none';
    const frames = [`0%{${still}}`];
    zones.forEach((_, i) => {
      const t = hitDelay(i + 1);
      frames.push(
        `${pct(t - 0.02)}{${still}}`,
        `${pct(t + 0.07)}{transform:translateX(5px) rotate(4deg)}`,
        `${pct(t + 0.3)}{${still}}`
      );
    });
    frames.push(`100%{${still}}`);
    return `@keyframes ${name}{${frames.join('')}}`;
  }

  /** Images clés de la lame de la salve en cours (remplacées à chaque salve) */
  function setStrikeStyle(doc, zones, totalS) {
    let st = doc.querySelector('style[data-bp="salve-strike"]');
    if (!st) {
      st = doc.createElement('style');
      st.setAttribute('data-bp', 'salve-strike');
      doc.head.appendChild(st);
    }
    st.textContent =
      strikeKeyframes('bp-salve-strike', zones, totalS) +
      recoilKeyframes('bp-salve-recoil', zones, totalS);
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

  const n1 = v => Math.round(v * 10) / 10;

  /** Membre effilé : de (x1, y1, rayon r1) à (x2, y2, rayon r2), bouts ronds */
  function taper([x1, y1, r1], [x2, y2, r2]) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const axis = Math.atan2(y2 - y1, x2 - x1);
    const off = Math.acos((r1 - r2) / len);
    const at = (x, y, r, a) => `${n1(x + r * Math.cos(a))},${n1(y + r * Math.sin(a))}`;
    const big = off > Math.PI / 2 ? 0 : 1;
    return (
      `M${at(x1, y1, r1, axis + off)}A${r1},${r1} 0 ${big} 1 ${at(x1, y1, r1, axis - off)}` +
      `L${at(x2, y2, r2, axis - off)}A${r2},${r2} 0 ${1 - big} 1 ${at(x2, y2, r2, axis + off)}Z`
    );
  }

  /** Membre entier : un segment effilé entre chaque articulation */
  const limbPaths = joints => joints.slice(1).map((joint, i) => taper(joints[i], joint));

  /**
   * Escrimeurs de sabre en tenue, points clés [x, y, rayon]. L'attaquant est fendu vers la droite ;
   * l'adversaire est en garde face à lui.
   */
  const ATTACKER = {
    dir: 1,
    backLeg: [
      [43, 68, 6.6],
      [29, 89, 4.2],
      [14, 108, 2.4],
    ],
    frontLeg: [
      [48, 68, 7],
      [69, 82, 4.6],
      [69, 108, 2.5],
    ],
    backArm: [
      [45, 43, 4.4],
      [33, 36, 3],
      [27, 23, 2.1],
    ],
    frontArm: [
      [54, 43, 4.8],
      [59, 53, 3.4],
      [HAND.x - 2, HAND.y, 2.3],
    ],
    torso:
      'M49,36C59,36 63,42 61,50C59,57 53,61 54,69C50,75 41,75 37,69C40,61 40,55 39,48' +
      'C37,40 42,36 49,36Z',
    head: [54, 27],
  };
  const OPPONENT_POSE = {
    dir: -1,
    backLeg: [
      [154, 68, 6.6],
      [166, 88, 4.3],
      [171, 108, 2.4],
    ],
    frontLeg: [
      [147, 68, 7],
      [137, 86, 4.5],
      [133, 108, 2.5],
    ],
    backArm: [
      [155, 43, 4.3],
      [167, 37, 3],
      [171, 24, 2.1],
    ],
    frontArm: [
      [145, 43, 4.7],
      [139, 53, 3.3],
      [130, 57, 2.3],
    ],
    torso:
      'M152,36C142,36 138,42 140,50C142,57 146,61 145,69C149,74 157,74 161,68' +
      'C158,60 159,54 160,48C162,40 159,36 152,36Z',
    head: [147, 28],
  };

  /** Coque du masque, de profil : grillage devant, bombé derrière (`dir` : 1 vers la droite) */
  function maskPath([x, y], dir) {
    const X = dx => n1(x + dx * dir);
    return (
      `M${X(-1)},${y - 9}C${X(6)},${y - 9} ${X(9)},${y - 3} ${X(8)},${y + 3}` +
      `C${X(7)},${y + 7} ${X(3)},${y + 9} ${X(-2)},${y + 7}` +
      `C${X(-7)},${y + 5} ${X(-8)},${y - 8} ${X(-1)},${y - 9}Z`
    );
  }

  function shoePath([x, y], dir) {
    const X = dx => n1(x + dx * dir);
    return (
      `M${X(-3)},${y - 1}Q${X(1)},${y - 3} ${X(4)},${y}L${X(10)},${y + 2}` +
      `Q${X(11)},${y + 5} ${X(8)},${y + 5}L${X(-3)},${y + 5}Q${X(-5)},${y + 2} ${X(-3)},${y - 1}Z`
    );
  }

  function shape(doc, d, fill, extra) {
    return svgEl(doc, 'path', { d, fill, ...(extra || {}) });
  }

  /**
   * Forme en volume : contour (ou liseré `rim`) tracé dessous, matière puis ombre en dégradé
   * dessus. Plusieurs segments (`d` tableau) forment une seule silhouette, sans trait aux joints.
   */
  function solid(doc, g, d, color, rim) {
    const whole = [].concat(d).join('');
    g.appendChild(
      shape(doc, whole, color, {
        stroke: rim || 'var(--color-black)',
        'stroke-width': rim ? 1 : 1.4,
      })
    );
    [].concat(d).forEach(part => g.appendChild(shape(doc, part, color)));
    g.appendChild(shape(doc, whole, 'url(#bp-salve-shade)'));
  }

  /** `lame` : couleur de la veste ; `cloth` : culotte et chaussettes ; `rim` : liseré */
  function fencer(doc, p, lame, cloth, rim, extra) {
    const g = svgEl(doc, 'g', { class: 'salve-fencer' });
    const paint = (d, color) => solid(doc, g, d, color, rim);
    const leg = joints => {
      paint(limbPaths(joints), cloth);
      paint(shoePath(joints[joints.length - 1], p.dir), MESH);
    };
    const glove = ([x, y]) => paint(taper([x, y, 3], [x + 3.4 * p.dir, y, 2.6]), WHITE);
    leg(p.backLeg);
    paint(limbPaths(p.backArm), lame);
    glove(p.backArm[2]);
    leg(p.frontLeg);
    paint(p.torso, lame);
    // Coutures de la veste lamée
    const [hx, hy] = p.head;
    g.appendChild(
      shape(
        doc,
        `M${hx - 3 * p.dir},${hy + 12}Q${hx + 2 * p.dir},${hy + 24} ${hx - 5 * p.dir},${hy + 40}`,
        'none',
        {
          stroke: 'var(--color-white)',
          'stroke-width': 0.7,
          opacity: 0.4,
        }
      )
    );
    // Masque : bavette, coque, grillage, liseré lamé
    paint(taper([hx, hy + 7, 4.2], [hx - 2 * p.dir, hy + 12, 3]), WHITE);
    paint(maskPath(p.head, p.dir), MESH);
    g.appendChild(
      shape(
        doc,
        [-5, -2, 1, 4]
          .map(dy => `M${hx + p.dir},${hy + dy}q${4 * p.dir},1.4 ${7 * p.dir},0`)
          .concat([2, 4.5, 7].map(dx => `M${hx + dx * p.dir},${hy - 6}v11`))
          .join(''),
        'none',
        { stroke: 'var(--tw-gray-300)', 'stroke-width': 0.35, opacity: 0.7 }
      )
    );
    g.appendChild(
      shape(
        doc,
        `M${hx - p.dir},${hy - 9}C${hx - 8 * p.dir},${hy - 8} ${hx - 7 * p.dir},${hy + 5} ${hx - 2 * p.dir},${hy + 7}`,
        'none',
        { stroke: lame, 'stroke-width': 2.2, 'stroke-linecap': 'round' }
      )
    );
    paint(limbPaths(p.frontArm), lame);
    if (extra) g.appendChild(extra);
    glove(p.frontArm[2]);
    return g;
  }

  function attacker(doc, color) {
    return fencer(doc, ATTACKER, color, WHITE, null);
  }

  /** Adversaire en gris, liseré à la couleur de la lame qui l'éclaire */
  function opponent(doc, rim) {
    const weapon = svgEl(doc, 'line', {
      x1: 129,
      y1: 57,
      x2: 101,
      y2: 40,
      stroke: 'var(--tw-gray-300)',
      'stroke-width': 1.8,
      'stroke-linecap': 'round',
    });
    return fencer(doc, OPPONENT_POSE, 'var(--tw-gray-600)', 'var(--tw-gray-400)', rim, weapon);
  }

  /**
   * Parties allumées par zone, comme la table des zones du corps (docs/adr/0058) :
   * A main et manche du sabre, B bras et jambes, C tronc et tête.
   */
  function zoneParts(zone) {
    const p = OPPONENT_POSE;
    const [x, y] = p.frontArm[2];
    if (zone === 'A') {
      return [
        ['main', taper([x, y, 4], [x - 3.4, y, 3.4])],
        ['manche', taper([x - 1, y, 2.2], [x - 7, y - 3.5, 2.2])],
      ];
    }
    if (zone === 'B') {
      return [
        ['bras', limbPaths(p.frontArm).join('')],
        ['jambe', limbPaths(p.frontLeg).join('')],
      ];
    }
    return [
      ['tronc', p.torso],
      ['tete', maskPath(p.head, p.dir)],
    ];
  }

  /** La partie touchée s'allume à la couleur de la zone, à l'instant de la touche n */
  function zoneGlow(doc, zone, n) {
    const g = svgEl(doc, 'g', { class: 'salve-zone', filter: 'url(#bp-salve-glow)' });
    zoneParts(zone).forEach(([part, d]) =>
      g.appendChild(shape(doc, d, ZONE_COLORS[zone], { 'data-part': part }))
    );
    return delayed(g, n);
  }

  /** Lame laser : halo coloré, cœur blanc, poignée ; `ghost` : rang de la traînée (0 : la lame) */
  function blade(doc, color, ghost) {
    const g = svgEl(doc, 'g', {
      class: ['salve-blade', ghost ? 'salve-trail' : '', ghost > 1 ? `salve-trail-${ghost}` : '']
        .filter(Boolean)
        .join(' '),
    });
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
    // La couleur du côté reste le premier trait de la lame
    g.appendChild(line(color, ghost ? 5 : 6, ghost ? {} : { filter: 'url(#bp-salve-glow)' }));
    if (!ghost) {
      g.appendChild(line(color, 13, { opacity: 0.2 }));
      g.appendChild(line('var(--color-white)', 2.4));
      const hilt = (x, w, h, fill) =>
        svgEl(doc, 'rect', { x, y: HAND.y - h / 2, width: w, height: h, rx: 1.2, fill });
      g.appendChild(hilt(HAND.x - 6, 11, 4.6, 'var(--tw-gray-300)'));
      g.appendChild(hilt(HAND.x + 4, 2.4, 8, 'var(--tw-amber-400)'));
    }
    return g;
  }

  /** Arc lumineux de la lame vers la touche n, depuis la précédente (ou depuis le haut) */
  function arc(doc, zones, i, color) {
    const to = TARGETS[zones[i]];
    const from = i ? TARGETS[zones[i - 1]] : { x: 112, y: 4 };
    const bend = i % 2 ? 1 : -1;
    const d =
      `M${from.x},${from.y}Q${Math.min(from.x, to.x) - 22},${(from.y + to.y) / 2 + bend * 20} ` +
      `${to.x},${to.y}`;
    const g = svgEl(doc, 'g', { fill: 'none' });
    [
      [color, 4.5],
      ['var(--color-white)', 1.1],
    ].forEach(([stroke, width]) => {
      const path = svgEl(doc, 'path', {
        class: 'salve-arc',
        d,
        fill: 'none',
        stroke,
        'stroke-width': width,
        'stroke-linecap': 'round',
        pathLength: 1,
        opacity: 0.12,
      });
      g.appendChild(delayed(path, i + 1, -0.16));
    });
    return g;
  }

  /** Impact sur la cible (dans la scène) : point, onde et étincelles à la couleur de la zone */
  function impact(doc, zone, i) {
    const t = TARGETS[zone];
    const c = ZONE_COLORS[zone];
    const g = svgEl(doc, 'g', { 'data-zone': zone, class: 'salve-impact' });
    const flash = g.appendChild(
      svgEl(doc, 'circle', {
        class: 'salve-flash',
        cx: t.x,
        cy: t.y,
        r: 20,
        fill: `url(#bp-salve-flash-${zone})`,
      })
    );
    delayed(flash, i);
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
    // Étincelles de longueurs inégales, une sur trois blanche
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6 + (k % 2) * 0.17 + i;
      const from = 7 + (k % 3) * 2;
      const to = from + 5 + ((k * 7) % 11);
      const at = r => [
        Math.round((t.x + Math.cos(a) * r) * 10) / 10,
        Math.round((t.y + Math.sin(a) * r) * 10) / 10,
      ];
      const [[x1, y1], [x2, y2]] = [at(from), at(to)];
      const spark = svgEl(doc, 'line', {
        x1,
        y1,
        x2,
        y2,
        'stroke-width': k % 3 ? 0.8 : 1.2,
        'stroke-linecap': 'round',
      });
      if (k % 3 === 0) spark.style.setProperty('stroke', 'var(--color-white)');
      sparks.appendChild(spark);
    }
    g.appendChild(delayed(sparks, i));
    const hit = g.appendChild(
      svgEl(doc, 'circle', {
        class: `salve-hit salve-hit-${i} salve-${i}`,
        'data-zone': zone,
        cx: t.x,
        cy: t.y,
        r: 3,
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
    const fencerColor = SIDE_COLORS[color] || SIDE_COLORS.red;
    // Dégradés : [décalage, couleur, opacité]
    const gradient = (type, id, attrs, stops) => {
      const g = svgEl(doc, type, { id, ...attrs });
      stops.forEach(([offset, stop, opacity]) => {
        const el = svgEl(doc, 'stop', { offset, 'stop-opacity': opacity });
        el.style.setProperty('stop-color', stop);
        g.appendChild(el);
      });
      defs.appendChild(g);
    };
    gradient('linearGradient', 'bp-salve-shade', { x1: 0, y1: 0, x2: 1, y2: 1 }, [
      [0, 'var(--color-white)', 0.3],
      [0.45, 'var(--color-white)', 0],
      [1, 'var(--color-black)', 0.55],
    ]);
    gradient('radialGradient', 'bp-salve-halo', {}, [
      [0, fencerColor, 0.55],
      [1, fencerColor, 0],
    ]);
    ZONES.forEach(z =>
      gradient('radialGradient', `bp-salve-flash-${z}`, {}, [
        [0, 'var(--color-white)', 1],
        [0.25, ZONE_COLORS[z], 0.85],
        [1, ZONE_COLORS[z], 0],
      ])
    );
    svg.appendChild(defs);
    // Halo à la couleur du tireur, lignes de vitesse
    svg.appendChild(
      svgEl(doc, 'ellipse', {
        class: 'salve-aura',
        cx: 52,
        cy: 66,
        rx: 90,
        ry: 68,
        fill: 'url(#bp-salve-halo)',
      })
    );
    [
      [18, 20, 0.02],
      [2, 47, 0.14],
      [30, 74, 0.08],
      [96, 12, 0.22],
      [70, 94, 0.18],
      [120, 70, 0.3],
    ].forEach(([x, y, delay], k) => {
      const streak = svgEl(doc, 'line', {
        class: 'salve-streak',
        x1: x,
        y1: y,
        x2: x + 34 + (k % 3) * 12,
        y2: y,
        stroke: fencerColor,
        'stroke-width': k % 2 ? 0.7 : 1.3,
        'stroke-linecap': 'round',
      });
      streak.style.setProperty('animation-delay', `${delay}s`);
      svg.appendChild(streak);
    });
    // Piste en perspective, bords lumineux, et ombres
    svg.appendChild(
      svgEl(doc, 'polygon', {
        points: '14,107 186,107 208,122 -8,122',
        fill: 'var(--tw-gray-800)',
        opacity: 0.85,
      })
    );
    [
      ['14,107 186,107', 0.9],
      ['-8,122 208,122', 1.6],
      ['100,107 100,122', 0.6],
    ].forEach(([points, width]) => {
      svg.appendChild(
        svgEl(doc, 'polyline', {
          points,
          stroke: fencerColor,
          'stroke-width': width,
          opacity: 0.85,
        })
      );
    });
    [40, 151].forEach(cx =>
      svg.appendChild(
        svgEl(doc, 'ellipse', {
          cx,
          cy: 113,
          rx: 30,
          ry: 3.4,
          fill: 'var(--color-black)',
          opacity: 0.65,
        })
      )
    );
    const foe = svg.appendChild(svgEl(doc, 'g', { class: 'salve-foe' }));
    foe.appendChild(opponent(doc, fencerColor));
    zones.forEach((z, i) => foe.appendChild(zoneGlow(doc, z, i + 1)));
    // Tireur et lame entrent d'un même élan
    const lunger = svg.appendChild(svgEl(doc, 'g', { class: 'salve-lunger' }));
    lunger.appendChild(attacker(doc, fencerColor));
    zones.forEach((_, i) => svg.appendChild(arc(doc, zones, i, fencerColor)));
    const sword = svg.appendChild(svgEl(doc, 'g', { class: 'salve-lunger' }));
    [3, 2, 1, 0].forEach(ghost => sword.appendChild(blade(doc, fencerColor, ghost)));
    zones.forEach((z, i) => svg.appendChild(impact(doc, z, i + 1)));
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
          r: 7.6,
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
    cap.style.setProperty('--salve-side', SIDE_COLORS[color] || SIDE_COLORS.red);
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
