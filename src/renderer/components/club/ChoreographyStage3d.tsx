/**
 * BPM - Escrime - Vue en perspective d'une chorégraphie (docs/adr/0123, lot 4) : dessine les formes
 * de `projectScene`, sans règle. Glisser ou curseurs pour tourner autour du plateau.
 * Licensed under GPL-3.0
 */
import React, { useRef, useState } from 'react';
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
  if (shape.part === 'blade') return '#64748b';
  if (shape.part === 'guard') return '#94a3b8';
  if (shape.part === 'shoe' || shape.part === 'hand') return '#1f2937';
  if (shape.part === 'mask') return '#334155';
  if (shape.part === 'shadow') return '#000';
  if (shape.part === 'grid' || shape.part === 'floor' || shape.part === 'audience') {
    return 'currentColor';
  }
  return 'far' in shape && shape.far ? `color-mix(in srgb, ${color} 62%, black)` : color;
}

const ShapeView: React.FC<{ shape: Shape; color: string }> = ({ shape: s, color }) => {
  const fill = paint(s, color);
  const faded = 'faded' in s && s.faded;
  const opacity = faded ? 0.4 : s.part === 'shadow' ? 0.16 : s.part === 'grid' ? 0.18 : 1;
  if (s.kind === 'line') {
    return (
      <line
        data-part={s.part}
        x1={s.from.x}
        y1={s.from.y}
        x2={s.to.x}
        y2={s.to.y}
        stroke={fill}
        strokeWidth={Math.max(1, s.width)}
        strokeLinecap="round"
        opacity={opacity}
      />
    );
  }
  return (
    <circle
      data-part={s.part}
      cx={s.at.x}
      cy={s.at.y}
      r={s.radius}
      fill={s.part === 'contact' ? 'none' : fill}
      stroke={s.part === 'contact' ? 'currentColor' : 'none'}
      strokeWidth={3}
      opacity={opacity}
    />
  );
};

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
        {shapes.map((s, i) => (
          <ShapeView key={i} shape={s} color={color(s.fighterId)} />
        ))}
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
