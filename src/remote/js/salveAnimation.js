/**
 * BPM - Escrime - Animation d'une salve (Sabre Laser, entraînement et Mode Club).
 * Salve : une seule action, deux touches enchaînées sans réarmer, sur deux zones différentes
 * (A main/arme, B bras/jambes, C tête/tronc). La lame part du côté du tireur qui salve,
 * à sa couleur, touche une zone de l'adversaire, puis une autre.
 * Tablette arbitre (clic sur Salve) et écran d'arène (compteur de salves qui monte).
 * Servi en /js/salveAnimation.js (CSP 'self'). Pas d'innerHTML : DOM seulement.
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ZONES = ['A', 'B', 'C'];
  /** Point touché par zone, adversaire à droite (scène vue pour un tireur à gauche) */
  const TARGETS = { A: { x: 126, y: 60 }, B: { x: 147, y: 100 }, C: { x: 150, y: 30 } };
  /** Couleurs des zones et des côtés : jetons de /tokens.css (appliqués en style, pas en attribut) */
  const ZONE_COLORS = {
    A: 'var(--tw-blue-400)',
    B: 'var(--tw-violet-500)',
    C: 'var(--tw-pink-500)',
  };
  const SIDE_COLORS = { red: 'var(--red-500)', green: 'var(--green-500)' };
  /** Main du tireur qui salve : origine de la lame */
  const HAND = { x: 52, y: 58 };
  const BLADE_LEN = 70;
  const DURATION_MS = 1600;
  const OVERLAY_ID = 'bp-salve-anim';

  /** Deux zones différentes ; `rand` injecté (0 ≤ r < 1) */
  function pickSalveZones(rand) {
    const r = typeof rand === 'function' ? rand : Math.random;
    const first = ZONES[Math.min(2, Math.floor(r() * 3))];
    const others = ZONES.filter(z => z !== first);
    const second = others[Math.min(1, Math.floor(r() * 2))];
    return [first, second];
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

  const CSS =
    `#${OVERLAY_ID}{position:fixed;inset:0;z-index:9000;pointer-events:none;display:flex;` +
    'flex-direction:column;align-items:center;justify-content:center;' +
    'background:rgba(0,0,0,.35);animation:bp-salve-fade 1.6s ease-out forwards}' +
    `#${OVERLAY_ID} svg{width:min(90vw,640px);height:auto;overflow:visible}` +
    `#${OVERLAY_ID}.salve-right svg{transform:scaleX(-1)}` +
    `#${OVERLAY_ID} .salve-caption{margin-top:.5rem;font-size:clamp(1.4rem,5vw,3rem);` +
    'font-weight:800;color:var(--color-white);text-shadow:0 2px 6px var(--color-black);letter-spacing:.05em}' +
    `#${OVERLAY_ID} .salve-blade{transform-box:view-box;transform-origin:${HAND.x}px ${HAND.y}px;` +
    'animation:bp-salve-strike 1.2s ease-in-out forwards}' +
    `#${OVERLAY_ID} .salve-hit{opacity:0;transform-box:fill-box;transform-origin:center}` +
    `#${OVERLAY_ID} .salve-hit-1{animation:bp-salve-hit .5s ease-out .3s forwards}` +
    `#${OVERLAY_ID} .salve-hit-2{animation:bp-salve-hit .5s ease-out .75s forwards}` +
    '@keyframes bp-salve-strike{' +
    '0%{transform:rotate(-70deg) scaleX(.8)}' +
    '25%{transform:rotate(var(--a1)) scaleX(var(--k1))}' +
    '42%{transform:rotate(calc(var(--a1) - 25deg)) scaleX(.85)}' +
    '62%,100%{transform:rotate(var(--a2)) scaleX(var(--k2))}}' +
    '@keyframes bp-salve-hit{0%{opacity:0;transform:scale(.3)}' +
    '40%{opacity:1;transform:scale(1.4)}100%{opacity:.9;transform:scale(1)}}' +
    '@keyframes bp-salve-fade{0%,80%{opacity:1}100%{opacity:0}}' +
    '@media (prefers-reduced-motion:reduce){' +
    `#${OVERLAY_ID},#${OVERLAY_ID} .salve-blade,#${OVERLAY_ID} .salve-hit{animation:none}` +
    `#${OVERLAY_ID} .salve-blade{transform:rotate(var(--a2)) scaleX(var(--k2))}` +
    `#${OVERLAY_ID} .salve-hit{opacity:.9}}`;

  function ensureStyle(doc) {
    if (doc.querySelector('style[data-bp="salve-anim"]')) return;
    const st = doc.createElement('style');
    st.setAttribute('data-bp', 'salve-anim');
    st.textContent = CSS;
    doc.head.appendChild(st);
  }

  function svgEl(doc, tag, attrs) {
    const el = doc.createElementNS(SVG_NS, tag);
    Object.keys(attrs).forEach(k => {
      // var(--…) n'est pas lu dans un attribut de présentation SVG : propriété de style
      if (k === 'fill' || k === 'stroke') el.style.setProperty(k, String(attrs[k]));
      else el.setAttribute(k, String(attrs[k]));
    });
    return el;
  }

  /** Silhouette simple : tête, tronc, bras arrière, jambes */
  function figure(doc, cx, fill) {
    const g = svgEl(doc, 'g', { fill, stroke: fill, 'stroke-linecap': 'round' });
    g.appendChild(svgEl(doc, 'circle', { cx, cy: 30, r: 10 }));
    g.appendChild(svgEl(doc, 'rect', { x: cx - 10, y: 42, width: 20, height: 38, rx: 6 }));
    g.appendChild(
      svgEl(doc, 'line', { x1: cx - 6, y1: 80, x2: cx - 14, y2: 112, 'stroke-width': 7 })
    );
    g.appendChild(
      svgEl(doc, 'line', { x1: cx + 6, y1: 80, x2: cx + 12, y2: 112, 'stroke-width': 7 })
    );
    return g;
  }

  /** Scène : tireur qui salve à gauche (miroir CSS s'il est à droite), adversaire à droite */
  function buildScene(doc, color, zones) {
    const svg = svgEl(doc, 'svg', { viewBox: '0 0 200 120', 'aria-hidden': 'true' });
    const fencerFill = SIDE_COLORS[color] || SIDE_COLORS.red;
    // Adversaire : bras avant et arme tendus vers le tireur
    const opp = figure(doc, 150, 'var(--tw-gray-400)');
    opp.appendChild(svgEl(doc, 'line', { x1: 142, y1: 50, x2: 128, y2: 60, 'stroke-width': 6 }));
    opp.appendChild(svgEl(doc, 'line', { x1: 128, y1: 60, x2: 96, y2: 46, 'stroke-width': 3 }));
    svg.appendChild(opp);
    // Tireur qui salve : bras avant jusqu'à la main
    const me = figure(doc, 30, fencerFill);
    me.appendChild(
      svgEl(doc, 'line', { x1: 38, y1: 50, x2: HAND.x, y2: HAND.y, 'stroke-width': 6 })
    );
    svg.appendChild(me);
    // Points touchés, dans l'ordre de la salve
    zones.forEach((z, i) => {
      const t = TARGETS[z];
      svg.appendChild(
        svgEl(doc, 'circle', {
          class: `salve-hit salve-hit-${i + 1}`,
          'data-zone': z,
          cx: t.x,
          cy: t.y,
          r: 7,
          fill: ZONE_COLORS[z],
          stroke: 'var(--color-white)',
          'stroke-width': 2,
        })
      );
    });
    // Lame : tracée à l'horizontale depuis la main, tournée et allongée vers chaque zone
    const blade = svgEl(doc, 'g', { class: 'salve-blade' });
    blade.appendChild(
      svgEl(doc, 'line', {
        x1: HAND.x,
        y1: HAND.y,
        x2: HAND.x + BLADE_LEN,
        y2: HAND.y,
        stroke: fencerFill,
        'stroke-width': 4,
        'stroke-linecap': 'round',
      })
    );
    const b1 = bladeTo(zones[0]);
    const b2 = bladeTo(zones[1]);
    blade.style.setProperty('--a1', `${b1.angle}deg`);
    blade.style.setProperty('--k1', String(b1.scale));
    blade.style.setProperty('--a2', `${b2.angle}deg`);
    blade.style.setProperty('--k2', String(b2.scale));
    svg.appendChild(blade);
    return svg;
  }

  /**
   * Joue la salve. opts : { side: 'left'|'right', color: 'red'|'green', zones?, rand?, label?,
   * setTimeout? }. Une nouvelle salve remplace la précédente. Retourne l'overlay.
   */
  function play(doc, opts) {
    const d = doc || (root && root.document);
    if (!d || !d.body) return null;
    const o = opts || {};
    const side = o.side === 'right' ? 'right' : 'left';
    const color = o.color === 'green' ? 'green' : o.color === 'red' ? 'red' : sideColor(null, side);
    const zones = o.zones && o.zones.length === 2 ? o.zones : pickSalveZones(o.rand);
    ensureStyle(d);
    const prev = d.getElementById(OVERLAY_ID);
    if (prev) prev.remove();
    const overlay = d.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = `salve-${side} salve-${color}`;
    overlay.setAttribute('data-side', side);
    overlay.setAttribute('data-color', color);
    overlay.setAttribute('data-zones', zones.join(''));
    overlay.setAttribute('aria-hidden', 'true');
    overlay.appendChild(buildScene(d, color, zones));
    const cap = d.createElement('div');
    cap.className = 'salve-caption';
    cap.textContent = `${o.label || 'Salve'} ${zones[0]} → ${zones[1]}`;
    overlay.appendChild(cap);
    d.body.appendChild(overlay);
    const later = o.setTimeout || (root && root.setTimeout) || setTimeout;
    later(() => overlay.remove(), DURATION_MS);
    return overlay;
  }

  const api = {
    pickSalveZones,
    salveSide,
    sideColor,
    bladeTo,
    play,
    ZONES,
    TARGETS,
    DURATION_MS,
    OVERLAY_ID,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPSalveAnimation = api;
})(typeof window !== 'undefined' ? window : undefined);
