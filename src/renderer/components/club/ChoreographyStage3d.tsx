/**
 * BPM - Escrime - Vue en perspective d'une chorégraphie (docs/adr/0123, lot 4) : dessine les formes
 * de `projectScene`, sans règle. Glisser ou curseurs pour tourner autour du plateau.
 * Licensed under GPL-3.0
 */
import React, { useId, useRef, useState } from 'react';
import {
  eyeCamera,
  orbitCamera,
  projectPoint,
  projectScene,
  type FighterPose,
  type Shape,
  type StageSetting,
} from '../../../shared/domain/choreography/scene';
import type { ChoreographyStage } from '../../../shared/domain/choreography';
import { ChoreographyBubble } from './ChoreographyBubble';
import { useTranslation } from '../../hooks/useTranslation';

/** Teinte d'une forme : le combattant, assombri du côté éloigné ; cuir, acier, sol */
function paint(shape: Shape, color: string): string {
  if (shape.color) {
    return 'far' in shape && shape.far ? mix(shape.color, 62, 'black') : shape.color;
  }
  if (shape.part === 'blade') return '#94a3b8';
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

const ShapeView: React.FC<{ shape: Shape; color: string; ids: string; gradient?: string }> = ({
  shape: s,
  color,
  ids,
  gradient,
}) => {
  const fill = paint(s, color);
  const faded = 'faded' in s && s.faded;
  const opacity = faded ? 0.4 : s.part === 'grid' ? 0.18 : 1;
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
    const solid = !!gradient && (s.part === 'body' || s.part === 'shoe' || s.part === 'blade');
    return (
      <>
        {solid && (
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
          strokeLinecap="round"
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
const Defs: React.FC<{ ids: string }> = ({ ids }) => (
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

/** Traits du plateau lisibles sur une ambiance choisie, quel que soit le thème de l'interface */
function ink(surface: string): string {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(surface.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 128 ? '#e2e8f0' : '#1f2937';
}

interface Props {
  poses: readonly FighterPose[];
  stage: ChoreographyStage;
  colors: readonly string[];
  /** Combattant par les yeux duquel on regarde ; absent : caméra libre */
  eyesOf?: number;
  setting?: StageSetting;
}

export const ChoreographyStage3d: React.FC<Props> = ({ poses, stage, colors, eyesOf, setting }) => {
  const { t } = useTranslation();
  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(12);
  const [zoom, setZoom] = useState(750);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const me = poses.find(p => p.fighterId === eyesOf);
  const camera = me ? eyeCamera(me) : orbitCamera(yaw, pitch, zoom);
  const shapes = projectScene(poses, stage, camera, me?.fighterId, setting);
  const ids = useId();
  const color = (id?: number) => {
    const i = poses.findIndex(p => p.fighterId === id);
    return i < 0 ? 'currentColor' : colors[i % colors.length];
  };
  const tilt = (value: number) => setPitch(Math.max(0, Math.min(80, value)));
  const slider = (
    label: string,
    value: number,
    min: number,
    max: number,
    set: (v: number) => void
  ) => (
    <label>
      {t(label)}
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={e => set(Number(e.target.value))}
      />
    </label>
  );

  return (
    <>
      <svg
        viewBox="-400 -250 800 500"
        className="choreo-stage choreo-stage-3d"
        style={{
          ...(stage.backdrop && { background: stage.backdrop }),
          ...((stage.floor ?? stage.backdrop) && { color: ink(stage.floor ?? stage.backdrop!) }),
        }}
        role="img"
        aria-label={t('choreo.stage_view_3d')}
        onPointerDown={e => {
          drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = undefined)}
        onPointerLeave={() => (drag.current = undefined)}
        onPointerMove={e => {
          if (!drag.current || me) return;
          setYaw(v => ((v - (e.clientX - drag.current!.x) / 2 + 540) % 360) - 180);
          tilt(pitch + (e.clientY - drag.current.y) / 3);
          drag.current = { x: e.clientX, y: e.clientY };
        }}
      >
        <Defs ids={ids} />
        {shapes.map((s, i) =>
          s.part === 'shadow' ? null : s.depth === Infinity ? (
            <ShapeView key={i} shape={s} color={color(s.fighterId)} ids={ids} />
          ) : null
        )}
        {/* Opacité sur le groupe : les ombres qui se recouvrent ne noircissent pas */}
        <g opacity={0.22}>
          {shapes.map((s, i) =>
            s.kind === 'line' && s.part === 'shadow' ? (
              <line
                key={i}
                data-part={s.part}
                x1={s.from.x}
                y1={s.from.y}
                x2={s.to.x}
                y2={s.to.y}
                stroke="#000"
                strokeWidth={Math.max(1, s.width)}
                strokeLinecap="round"
              />
            ) : null
          )}
        </g>
        {shapes.map((s, i) =>
          s.depth === Infinity ? null : (
            <ShapeView
              key={i}
              shape={s}
              color={color(s.fighterId)}
              ids={ids}
              gradient={`${ids}g${i}`}
            />
          )
        )}
        {poses.map(pose => {
          // Sa propre réplique n'a pas de tête où s'accrocher : elle reste dans la liste
          const { x, y, z } = pose.skeleton.head;
          const at = pose.speech && pose !== me && projectPoint(camera, { x, y, z: z + 18 });
          return (
            at && (
              <ChoreographyBubble
                key={`speech-${pose.fighterId}`}
                x={at.x}
                y={at.y}
                text={pose.speech!}
                color={color(pose.fighterId)}
                fontSize={16}
              />
            )
          );
        })}
      </svg>
      {!me && (
        <div className="club-row">
          {slider('choreo.stage_rotate', Math.round(yaw), -180, 180, setYaw)}
          {slider('choreo.stage_tilt', Math.round(pitch), 0, 80, tilt)}
          {slider('choreo.stage_zoom', zoom, 400, 2000, setZoom)}
        </div>
      )}
    </>
  );
};
