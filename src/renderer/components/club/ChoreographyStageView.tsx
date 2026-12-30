/**
 * BPM - Escrime - Vue de dessus animée d'une chorégraphie (docs/adr/0123, lot 2). Dessine les points
 * calculés par `sceneAt` : aucune règle ici.
 * Licensed under GPL-3.0
 */
import { suitColor } from '../../../shared/domain/choreography';
import React, { useEffect, useMemo, useState } from 'react';
import { Maximize, Pause, Play } from 'lucide-react';
import type { Choreography } from '../../../shared/domain/choreography';
import {
  DEFAULT_STAGE,
  sceneAt,
  sceneDuration,
  sceneWarnings,
  stageSetting,
  timeline,
  quillons,
  WEAPON_STYLES,
  type FighterPose,
  type Vec3,
} from '../../../shared/domain/choreography/scene';
import { ChoreographyBubble } from './ChoreographyBubble';
import { surfaceStyle } from './choreographySurface';
import { ChoreographyStage3d } from './ChoreographyStage3d';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';

/** y de la scène (vers le fond) → y de l'écran (vers le bas) */
const screen = (p: Vec3): string => `${p.x},${-p.y}`;

const Figure: React.FC<{ pose: FighterPose; color: string }> = ({ pose, color }) => {
  const s = pose.skeleton;
  const line = (points: Vec3[], width: number, stroke = color) => (
    <polyline
      points={points.map(screen).join(' ')}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeLinecap="round"
    />
  );
  return (
    <g opacity={pose.unknownLabel || pose.origin === 'unknown' ? 0.4 : 1}>
      <circle cx={s.rightFoot.x} cy={-s.rightFoot.y} r={7} fill={color} />
      <circle cx={s.leftFoot.x} cy={-s.leftFoot.y} r={7} fill={color} />
      {line([s.rightShoulder, s.leftShoulder], 12)}
      {line([s.rightShoulder, s.rightElbow, s.rightHand], 7)}
      {line([s.leftShoulder, s.leftElbow, s.leftHand], 7)}
      {pose.blades.map(b => {
        const { width, guard, quillon } = WEAPON_STYLES[b.kind];
        const chosen = b.hand === 'right' ? pose.look?.bladeRight : pose.look?.bladeLeft;
        const stroke = chosen ?? 'currentColor';
        return (
          <g key={`${b.hand}${b.rear ? '-rear' : ''}`} data-weapon={b.kind}>
            {line([b.base, b.tip], width * 1.8, stroke)}
            {!b.rear && quillon > 0 && line(quillons(b.base, b.tip, quillon), 3, stroke)}
            {!b.rear && guard > 0 && (
              <circle cx={b.base.x} cy={-b.base.y} r={guard} fill={stroke} />
            )}
          </g>
        );
      })}
      <circle cx={s.head.x} cy={-s.head.y} r={13} fill={pose.look?.mask ?? color} />
      <text x={s.head.x} y={-s.head.y + 6} textAnchor="middle" fontSize={17} fill="#fff">
        {pose.fighterId}
      </text>
    </g>
  );
};

/** Instants passés dont les pointes forment la traînée, du plus ancien au plus récent */
const TRAIL_MS = [200, 180, 160, 140, 120, 100, 80, 60, 40, 20];

/** Vitesses de lecture : le ralenti sert à la répétition */
const SPEEDS = [0.25, 0.5, 1, 2];

export const ChoreographyStageView: React.FC<{ doc: Choreography }> = ({ doc }) => {
  const { t } = useTranslation();
  const [ms, setMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(false);
  /** Carte étalée sur la fenêtre : le plein écran du navigateur est refusé par l'application */
  const [expanded, setExpanded] = useState(false);
  /** 'top', '3d', ou le numéro du combattant dont on prend les yeux */
  const [view, setView] = useState('top');
  const duration = sceneDuration(doc);
  const time = Math.min(ms, duration);
  const stage = doc.stage ?? DEFAULT_STAGE;

  // Lecture calée sur l'affichage : un pas par image
  useEffect(() => {
    if (!playing) return;
    let previous = Date.now();
    let frame = requestAnimationFrame(function step() {
      const now = Date.now();
      const elapsed = (now - previous) * speed;
      previous = now;
      setMs(v => Math.min(v + elapsed, duration));
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, duration, speed]);

  useEffect(() => {
    if (!playing || time < duration) return;
    if (loop) setMs(0);
    else setPlaying(false);
  }, [playing, time, duration, loop]);

  useEffect(() => {
    if (!expanded) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [expanded]);

  const warnings = useMemo(() => sceneWarnings(doc), [doc]);

  const trails = useMemo(() => {
    const instants = timeline(doc).flatMap(s =>
      [0, 0.25, 0.5, 0.75, 1].map(f => s.startMs + f * s.durationMs)
    );
    const samples = instants.map(i => sceneAt(doc, i));
    return doc.fighters.map((_, i) => samples.map(p => screen(p[i].skeleton.pelvis)).join(' '));
  }, [doc]);

  if (doc.fighters.length === 0) return null;
  const poses = sceneAt(doc, time);
  const setting = stageSetting(doc);
  const w = stage.widthCm;
  const d = stage.depthCm;
  const edges = {
    front: [-w / 2, d / 2, w / 2, d / 2],
    back: [-w / 2, -d / 2, w / 2, -d / 2],
    left: [-w / 2, -d / 2, -w / 2, d / 2],
    right: [w / 2, -d / 2, w / 2, d / 2],
  };
  const [x1, y1, x2, y2] = edges[stage.audience];
  // Une bulle dépasse du plateau : la marge s'élargit s'il y a un dialogue
  const talks = doc.sequences.some(q => q.actions.some(x => x.moves.some(m => m.speech)));
  const margin = talks ? 190 : 20;

  return (
    <section
      className={`club-card choreo-stage-card${expanded ? ' choreo-stage-card--expanded' : ''}`}
    >
      <h3 className="club-card-title">{t('choreo.stage_title')}</h3>
      <select
        value={view}
        aria-label={t('choreo.stage_view')}
        onChange={e => setView(e.target.value)}
      >
        <option value="top">{t('choreo.stage_view_top')}</option>
        <option value="3d">{t('choreo.stage_view_3d')}</option>
        {doc.fighters.map(f => (
          <option key={f.id} value={String(f.id)}>
            {t('choreo.stage_view_eyes', { fighter: f.id })}
          </option>
        ))}
      </select>
      {view !== 'top' && (
        <ChoreographyStage3d
          poses={poses}
          stage={stage}
          colors={doc.fighters.map(f => suitColor(doc.fighters, f.id)!)}
          eyesOf={view === '3d' ? undefined : Number(view)}
          setting={setting}
          past={TRAIL_MS.filter(ago => ago <= time).map(ago => sceneAt(doc, time - ago))}
        />
      )}
      {view === 'top' && (
        <svg
          viewBox={`${-w / 2 - margin} ${-d / 2 - margin} ${w + 2 * margin} ${d + 2 * margin}`}
          className="choreo-stage"
          style={surfaceStyle(stage)}
          role="img"
          aria-label={t('choreo.stage_title')}
        >
          <rect
            x={-w / 2}
            y={-d / 2}
            width={w}
            height={d}
            fill={stage.floor ?? 'none'}
            stroke="currentColor"
          />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={10}>
            <title>{t('choreo.stage_audience')}</title>
          </line>
          {setting.decor.map((item, i) => (
            <g key={`decor-${i}`} opacity={0.6}>
              <rect
                data-part="decor"
                x={item.xCm - item.widthCm / 2}
                y={-item.yCm - item.depthCm / 2}
                width={item.widthCm}
                height={item.depthCm}
                fill="none"
                stroke="currentColor"
                strokeWidth={4}
              />
              <text
                x={item.xCm}
                y={-item.yCm}
                textAnchor="middle"
                fontSize={20}
                fill="currentColor"
              >
                {item.label}
              </text>
            </g>
          ))}
          {setting.extras.map((extra, i) => (
            <g key={`extra-${i}`} data-part="extra" opacity={0.6}>
              <circle cx={extra.at.xCm} cy={-extra.at.yCm} r={16} fill="currentColor" />
              <text
                x={extra.at.xCm}
                y={-extra.at.yCm + 40}
                textAnchor="middle"
                fontSize={20}
                fill="currentColor"
              >
                {extra.name}
              </text>
            </g>
          ))}
          {trails.map((points, i) => (
            <polyline
              key={doc.fighters[i].id}
              points={points}
              fill="none"
              stroke={suitColor(doc.fighters, doc.fighters[i].id)!}
              strokeWidth={3}
              strokeDasharray="10 8"
              opacity={0.5}
            />
          ))}
          {poses.map((pose, i) => (
            <Figure
              key={pose.fighterId}
              pose={pose}
              color={suitColor(doc.fighters, doc.fighters[i].id)!}
            />
          ))}
          {poses.map(
            pose =>
              pose.contact && (
                <circle
                  key={`contact-${pose.fighterId}`}
                  className="choreo-contact"
                  cx={pose.contact.x}
                  cy={-pose.contact.y}
                  r={14}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={5}
                >
                  <title>{t('choreo.stage_contact')}</title>
                </circle>
              )
          )}
          {poses.map(
            (pose, i) =>
              pose.speech && (
                <ChoreographyBubble
                  key={`speech-${pose.fighterId}`}
                  x={pose.skeleton.head.x}
                  y={-pose.skeleton.head.y - 15}
                  text={pose.speech}
                  color={suitColor(doc.fighters, doc.fighters[i].id)!}
                  fontSize={22}
                />
              )
          )}
        </svg>
      )}
      <div className="club-row">
        <Button
          icon={playing ? <Pause size={15} /> : <Play size={15} />}
          aria-label={t(playing ? 'choreo.stage_pause' : 'choreo.stage_play')}
          disabled={duration === 0}
          onClick={() => {
            if (time >= duration) setMs(0);
            setPlaying(!playing);
          }}
        />
        <input
          type="range"
          className="choreo-stage-time"
          aria-label={t('choreo.stage_time')}
          min={0}
          max={duration}
          step={50}
          value={time}
          onChange={e => {
            setPlaying(false);
            setMs(Number(e.target.value));
          }}
        />
        <span className="club-muted">
          {(time / 1000).toFixed(1)} / {(duration / 1000).toFixed(1)} s
        </span>
        <select
          value={speed}
          aria-label={t('choreo.stage_speed')}
          onChange={e => setSpeed(Number(e.target.value))}
        >
          {SPEEDS.map(s => (
            <option key={s} value={s}>
              ×{s}
            </option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)} />
          {t('choreo.stage_loop')}
        </label>
        <Button
          icon={<Maximize size={15} />}
          aria-label={t('choreo.stage_fullscreen')}
          aria-pressed={expanded}
          onClick={() => setExpanded(!expanded)}
        />
      </div>
      <ul className="choreo-dialogue" aria-live="polite">
        {poses.map(
          pose =>
            pose.speech && (
              <li key={pose.fighterId}>
                {pose.fighterId} : « {pose.speech} »
              </li>
            )
        )}
      </ul>
      <ul className="club-muted">
        {poses.map(pose => (
          <li key={pose.fighterId}>
            {pose.fighterId} : {t(`choreo.origin_${pose.origin}`)}
            {pose.unknownLabel ? ` (${pose.unknownLabel})` : ''}
            {pose.limited ? ` — ${t('choreo.stage_limited')}` : ''}
            {pose.outOfMeasure ? ` — ${t('choreo.stage_out_of_measure')}` : ''}
            {pose.zoneUnconfirmed ? ` — ${t('choreo.stage_zone_unconfirmed')}` : ''}
          </li>
        ))}
      </ul>
      {warnings.length > 0 && (
        <>
          <p className="club-muted">{t('choreo.stage_review_note')}</p>
          <ul className="club-muted choreo-warnings">
            {warnings.map((w, i) => (
              <li key={i}>
                {t(`choreo.stage_warning_${w.kind}`, {
                  fighter: w.fighter,
                  other: w.kind === 'crossing' ? w.other : '',
                  sequence: w.sequence + 1,
                  action: w.action + 1,
                })}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
