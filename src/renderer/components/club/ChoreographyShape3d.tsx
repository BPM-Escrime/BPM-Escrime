/**
 * BPM - Escrime - Peinture des formes de la scène en perspective (docs/adr/0123) : teintes, relief
 * et lumière. Aucune géométrie ni règle : les formes viennent de `projectScene`.
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { Shape } from '../../../shared/domain/choreography/scene';

/** Teinte d'une forme : le combattant, assombri du côté éloigné ; cuir, acier, sol */
function paint(shape: Shape, color: string): string {
  if (shape.color) {
    return 'far' in shape && shape.far ? mix(shape.color, 62, 'black') : shape.color;
  }
  if (shape.part === 'blade' || shape.part === 'trail') return '#94a3b8';
  if (shape.part === 'belt') return '#1f2937';
  if (shape.part === 'thumb') return '#1f2937';
  if (shape.part === 'bib') return mix(color, 85, 'black');
  if (shape.part === 'guard') return '#94a3b8';
  if (shape.part === 'shoe' || shape.part === 'hand') return '#1f2937';
  if (shape.part === 'mask') return '#334155';
  if (shape.part === 'grid' || shape.part === 'floor' || shape.part === 'audience') {
    return 'currentColor';
  }
  return 'far' in shape && shape.far ? `color-mix(in srgb, ${color} 62%, black)` : color;
}

const mix = (color: string, percent: number, other: 'white' | 'black') =>
  `color-mix(in srgb, ${color} ${percent}%, ${other})`;

/**
 * Dégradé en travers d'un segment : un cylindre éclairé d'en haut à gauche. Il se prolonge sans
 * couture sur les segments suivants du même membre, dont les bouts se recouvrent.
 */
function cylinder(s: Extract<Shape, { kind: 'line' }>, width: number) {
  const dx = s.to.x - s.from.x;
  const dy = s.to.y - s.from.y;
  const length = Math.hypot(dx, dy) || 1;
  const half = ((dx - dy > 0 ? -1 : 1) * width) / 2 / length;
  const nx = -dy * half;
  const ny = dx * half;
  return {
    x1: s.from.x + nx,
    y1: s.from.y + ny,
    x2: s.from.x - nx,
    y2: s.from.y - ny,
    gradientUnits: 'userSpaceOnUse' as const,
  };
}

const SOLID: readonly Shape['part'][] = ['body', 'shoe', 'blade', 'bib', 'belt'];

/**
 * Clé du dégradé d'un segment plein : même teinte et même droite, donc même dégradé. Les segments
 * d'un membre le partagent : un dégradé par membre et non par segment, pour l'animation.
 */
export function gradientKey(s: Shape, color: string): string | undefined {
  if (s.kind !== 'line' || !SOLID.includes(s.part)) return undefined;
  const angle = Math.atan2(s.to.y - s.from.y, s.to.x - s.from.x);
  const offset = s.from.y * Math.cos(angle) - s.from.x * Math.sin(angle);
  return `${paint(s, color)}|${angle.toFixed(2)}|${Math.round(offset)}`;
}

export const ShapeView: React.FC<{
  shape: Shape;
  color: string;
  ids: string;
  gradient?: string;
  /** Première forme à employer ce dégradé : elle le déclare */
  defines?: boolean;
}> = ({ shape: s, color, ids, gradient, defines }) => {
  const fill = paint(s, color);
  const faded = 'faded' in s && s.faded;
  const trail = s.kind === 'line' ? s.fade : undefined;
  const opacity = faded ? 0.4 : s.part === 'grid' ? 0.18 : (trail ?? 1);
  if (s.kind === 'area') {
    return (
      <polygon
        data-part={s.part}
        points={s.points.map(p => `${p.x},${p.y}`).join(' ')}
        fill={fill}
      />
    );
  }
  if (s.kind === 'line') {
    const width = Math.max(1, s.width);
    const solid = !!gradient && SOLID.includes(s.part);
    return (
      <>
        {solid && defines && (
          <linearGradient id={gradient} {...cylinder(s, width)}>
            <stop offset="0" stopColor={mix(fill, 85, 'white')} />
            <stop offset="0.3" stopColor={mix(fill, 70, 'white')} />
            <stop offset="0.55" stopColor={fill} />
            <stop offset="1" stopColor={mix(fill, 60, 'black')} />
          </linearGradient>
        )}
        {/* Halo d'une lame lumineuse : deux traits larges et translucides sous la lame */}
        {s.glow &&
          [5, 2.6].map(k => (
            <line
              key={k}
              x1={s.from.x}
              y1={s.from.y}
              x2={s.to.x}
              y2={s.to.y}
              stroke={s.color ?? color}
              strokeWidth={width * k}
              strokeLinecap="round"
              opacity={0.25}
            />
          ))}
        <line
          data-part={s.part}
          x1={s.from.x}
          y1={s.from.y}
          x2={s.to.x}
          y2={s.to.y}
          stroke={solid ? `url(#${gradient})` : fill}
          strokeWidth={width}
          // Traînée : bouts droits, des bouts ronds translucides se verraient en perles
          strokeLinecap={s.part === 'trail' ? 'butt' : 'round'}
          opacity={opacity}
        />
      </>
    );
  }
  if (s.part === 'contact') {
    return (
      <g data-part={s.part} opacity={opacity}>
        <circle cx={s.at.x} cy={s.at.y} r={s.radius * 2} fill={`url(#${ids}flash)`} />
        <circle
          cx={s.at.x}
          cy={s.at.y}
          r={s.radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
        />
      </g>
    );
  }
  const round = { cx: s.at.x, cy: s.at.y, r: s.radius };
  return (
    <>
      <circle data-part={s.part} {...round} fill={fill} opacity={opacity} />
      {s.part === 'mask' && <circle {...round} fill={`url(#${ids}mesh)`} opacity={opacity} />}
      <circle {...round} fill={`url(#${ids}shine)`} opacity={opacity} />
    </>
  );
};

/** Lumière des sphères, grillage du masque et éclat du contact */
export const Defs: React.FC<{ ids: string }> = ({ ids }) => (
  <defs>
    <radialGradient id={`${ids}shine`} cx="0.35" cy="0.3" r="0.75">
      <stop offset="0" stopColor="#fff" stopOpacity={0.55} />
      <stop offset="0.45" stopColor="#fff" stopOpacity={0} />
      <stop offset="1" stopColor="#000" stopOpacity={0.45} />
    </radialGradient>
    <radialGradient id={`${ids}flash`}>
      <stop offset="0" stopColor="#fde047" stopOpacity={0.95} />
      <stop offset="1" stopColor="#f59e0b" stopOpacity={0} />
    </radialGradient>
    <pattern id={`${ids}mesh`} width={3} height={3} patternUnits="userSpaceOnUse">
      <path d="M0 0H3M0 0V3" stroke="#cbd5e1" strokeWidth={0.6} fill="none" />
    </pattern>
  </defs>
);
