/**
 * BPM - Escrime - Vue en perspective d'une chorégraphie (docs/adr/0123, lot 4) : dessine les formes
 * de `projectScene`, sans règle. Glisser ou curseurs pour tourner autour du plateau.
 * Licensed under GPL-3.0
 */
import React, { useRef, useState } from 'react';
import {
  eyeCamera,
  orbitCamera,
  projectScene,
  type FighterPose,
} from '../../../shared/domain/choreography/scene';
import type { ChoreographyStage } from '../../../shared/domain/choreography';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  poses: readonly FighterPose[];
  stage: ChoreographyStage;
  colors: readonly string[];
  /** Combattant par les yeux duquel on regarde ; absent : caméra libre */
  eyesOf?: number;
}

export const ChoreographyStage3d: React.FC<Props> = ({ poses, stage, colors, eyesOf }) => {
  const { t } = useTranslation();
  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(20);
  const [zoom, setZoom] = useState(900);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const me = poses.find(p => p.fighterId === eyesOf);
  const shapes = projectScene(
    poses,
    stage,
    me ? eyeCamera(me) : orbitCamera(yaw, pitch, zoom),
    me?.fighterId
  );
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
        {shapes.map((s, i) =>
          s.kind === 'line' ? (
            <line
              key={i}
              data-part={s.part}
              x1={s.from.x}
              y1={s.from.y}
              x2={s.to.x}
              y2={s.to.y}
              stroke={s.part === 'body' ? color(s.fighterId) : 'currentColor'}
              strokeWidth={Math.max(1, s.width)}
              strokeLinecap="round"
              opacity={s.faded ? 0.4 : 1}
            />
          ) : (
            <circle
              key={i}
              data-part={s.part}
              cx={s.at.x}
              cy={s.at.y}
              r={s.radius}
              fill={s.part === 'contact' ? 'none' : color(s.fighterId)}
              stroke={s.part === 'contact' ? 'currentColor' : 'none'}
              strokeWidth={3}
              opacity={s.faded ? 0.4 : 1}
            />
          )
        )}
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
