/**
 * BPM - Escrime - Vue en perspective d'une chorégraphie (docs/adr/0123, lot 4) : dessine les formes
 * de `projectScene`, sans règle. Glisser ou curseurs pour tourner autour du plateau.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  eyeCamera,
  orbitCamera,
  projectPoint,
  projectScene,
  sceneCenter,
  viewPresets,
  type FighterPose,
  type Shape,
  type StageSetting,
} from '../../../shared/domain/choreography/scene';
import type { ChoreographyStage } from '../../../shared/domain/choreography';
import { surfaceStyle } from './choreographySurface';
import { ChoreographyBubble } from './ChoreographyBubble';
import { Defs, ShapeView } from './ChoreographyShape3d';
import { Button } from '../common/Button';
import { useTranslation } from '../../hooks/useTranslation';

interface Layer {
  items: [Shape, number][];
  /** Mannequin translucide : ses formes sont peintes opaques puis le groupe est rendu pâle */
  ghost?: number;
}

/**
 * Découpe les formes en couches, sans changer leur ordre, sauf pour un mannequin translucide : il
 * tient en un seul groupe, placé à sa profondeur médiane, pour que ses membres ne se cumulent pas.
 */
function layers(shapes: readonly Shape[]): Layer[] {
  const standing = shapes
    .map((s, i): [Shape, number] => [s, i])
    .filter(([s]) => s.depth !== Infinity);
  const ghosts = new Map<number, [Shape, number][]>();
  for (const item of standing) {
    const [s] = item;
    if ('faded' in s && s.faded && s.fighterId !== undefined) {
      ghosts.set(s.fighterId, [...(ghosts.get(s.fighterId) ?? []), item]);
    }
  }
  return standing.flatMap(item => {
    const [s] = item;
    const mine = s.fighterId === undefined ? undefined : ghosts.get(s.fighterId);
    if (!mine?.includes(item)) return [{ items: [item] }];
    return item === mine[mine.length >> 1] ? [{ items: mine, ghost: s.fighterId }] : [];
  });
}

interface Props {
  poses: readonly FighterPose[];
  stage: ChoreographyStage;
  colors: readonly string[];
  /** Combattant par les yeux duquel on regarde ; absent : caméra libre */
  eyesOf?: number;
  setting?: StageSetting;
  /** Poses des instants précédents : traînée des lames */
  past?: readonly (readonly FighterPose[])[];
}

const ZOOM = { min: 400, max: 2000 };

export const ChoreographyStage3d: React.FC<Props> = ({
  poses,
  stage,
  colors,
  eyesOf,
  setting,
  past,
}) => {
  const { t } = useTranslation();
  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(12);
  const [zoom, setZoom] = useState(750);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const [follow, setFollow] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const me = poses.find(p => p.fighterId === eyesOf);
  const camera = me
    ? eyeCamera(me)
    : orbitCamera(yaw, pitch, zoom, follow ? sceneCenter(poses) : undefined);
  const shapes = projectScene(poses, stage, camera, me?.fighterId, setting, past);
  const free = !me;

  // Molette : écoute native, pour pouvoir retenir le défilement de la page
  useEffect(() => {
    const element = svg.current;
    if (!element || !free) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom(z => Math.round(Math.max(ZOOM.min, Math.min(ZOOM.max, z * (1 + e.deltaY / 1000)))));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [free]);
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
        ref={svg}
        viewBox="-400 -250 800 500"
        className="choreo-stage choreo-stage-3d"
        style={surfaceStyle(stage)}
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
        <filter
          id={`${ids}soft`}
          filterUnits="userSpaceOnUse"
          x={-400}
          y={-250}
          width={800}
          height={500}
        >
          <feGaussianBlur stdDeviation={3} />
        </filter>
        <g opacity={0.28} filter={`url(#${ids}soft)`}>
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
        {layers(shapes).map(layer => {
          const drawn = layer.items.map(([s, i]) => (
            <ShapeView
              key={i}
              shape={s}
              color={color(s.fighterId)}
              ids={ids}
              gradient={`${ids}g${i}`}
            />
          ));
          return layer.ghost === undefined ? (
            drawn
          ) : (
            <g key={`ghost-${layer.ghost}`} data-ghost={layer.ghost} opacity={0.4}>
              {drawn}
            </g>
          );
        })}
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
          {slider('choreo.stage_zoom', zoom, ZOOM.min, ZOOM.max, setZoom)}
          {Object.entries(viewPresets(stage.audience)).map(([name, preset]) => (
            <Button
              key={name}
              onClick={() => {
                setYaw(preset.yaw);
                setPitch(preset.pitch);
              }}
            >
              {t(`choreo.camera_${name}`)}
            </Button>
          ))}
          <label>
            <input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} />
            {t('choreo.camera_follow')}
          </label>
        </div>
      )}
    </>
  );
};
