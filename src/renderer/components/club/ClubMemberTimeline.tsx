/**
 * BPM - Escrime - Mode Club (#1872) : frise d'un membre — courbe de forme (% de victoires
 * glissant, un point par combat) au-dessus de la frise d'assiduité (un point par séance).
 * Axe partagé : une colonne par jour, combats du jour répartis dans la colonne.
 * Licensed under GPL-3.0
 */
import React, { useMemo } from 'react';
import type { ClubFormPoint, ClubMemberTimeline as Timeline } from '../../../shared/types/club';
import { useTranslation } from '../../hooks/useTranslation';

const W = 720;
const PAD_L = 40;
const PAD_R = 12;
const FORM_TOP = 10;
const FORM_H = 130;
const STRIP_Y = FORM_TOP + FORM_H + 28;
const AXIS_Y = STRIP_Y + 22;
const H = AXIS_Y + 16;

const RESULT_COLOR: Record<ClubFormPoint['result'], string> = {
  V: 'var(--color-success)',
  D: 'var(--color-danger)',
  N: 'var(--color-text-muted)',
};

/** Couleur d'une séance : bilan du jour (plus de victoires → vert, plus de défaites → rouge) */
function sessionColor(v: number, d: number): string {
  if (v > d) return RESULT_COLOR.V;
  if (d > v) return RESULT_COLOR.D;
  return RESULT_COLOR.N;
}

export const ClubMemberTimeline: React.FC<{
  timeline: Timeline;
  opponentName: (id: string) => string;
}> = ({ timeline, opponentName }) => {
  const { t } = useTranslation();

  const layout = useMemo(() => {
    const dates = [
      ...new Set([...timeline.sessions.map(s => s.date), ...timeline.form.map(p => p.date)]),
    ].sort();
    const col = (W - PAD_L - PAD_R) / Math.max(1, dates.length);
    const colX = new Map(dates.map((d, i) => [d, PAD_L + col * (i + 0.5)]));
    // Combats du jour répartis dans la colonne (80 % de sa largeur)
    const perDay = new Map<string, ClubFormPoint[]>();
    for (const p of timeline.form) perDay.set(p.date, [...(perDay.get(p.date) ?? []), p]);
    const pointX = new Map<string, number>();
    for (const [d, list] of perDay) {
      const step = (col * 0.8) / list.length;
      list.forEach((p, i) => pointX.set(p.boutId, colX.get(d)! - col * 0.4 + step * (i + 0.5)));
    }
    // Étiquettes de l'axe : au plus ~8, la première de chaque mois en priorité
    const every = Math.max(1, Math.ceil(dates.length / 8));
    const ticks = dates.filter((_, i) => i % every === 0);
    return { dates, colX, pointX, ticks };
  }, [timeline]);

  if (layout.dates.length === 0) return null;

  const y = (rate: number) => FORM_TOP + FORM_H * (1 - rate);
  const line = timeline.form
    .map(
      (p, i) =>
        `${i ? 'L' : 'M'}${layout.pointX.get(p.boutId)!.toFixed(1)},${y(p.rollingWinRate).toFixed(1)}`
    )
    .join(' ');
  const present = timeline.sessions.filter(s => s.present).length;
  const total = timeline.sessions.length;
  const last = timeline.form[timeline.form.length - 1];
  const resultLabel = (r: ClubFormPoint['result']) =>
    t(
      r === 'V'
        ? 'clubStats.timeline_win'
        : r === 'D'
          ? 'clubStats.timeline_loss'
          : 'clubStats.timeline_draw'
    );

  return (
    <figure className="club-timeline">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={t('clubStats.timeline_aria', {
          present,
          total,
          rate: last ? Math.round(last.rollingWinRate * 100) : 0,
        })}
      >
        {/* Grille 0 / 50 / 100 % */}
        {[0, 0.5, 1].map(r => (
          <g key={r}>
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={y(r)}
              y2={y(r)}
              stroke="var(--color-border)"
              strokeDasharray={r === 0.5 ? '4 4' : undefined}
            />
            <text x={PAD_L - 6} y={y(r) + 4} textAnchor="end" className="club-timeline-tick">
              {Math.round(r * 100)} %
            </text>
          </g>
        ))}
        {timeline.form.length > 1 && (
          <path d={line} fill="none" stroke="var(--color-primary)" strokeWidth={2} />
        )}
        {timeline.form.map(p => (
          <circle
            key={p.boutId}
            cx={layout.pointX.get(p.boutId)}
            cy={y(p.rollingWinRate)}
            r={4}
            fill={RESULT_COLOR[p.result]}
            stroke={p.competition ? 'var(--color-text)' : 'var(--color-surface)'}
            strokeWidth={p.competition ? 2 : 1.5}
          >
            <title>
              {`${p.competition ? `[${t('clubCompetition.badge')}] ` : ''}${p.date} · ${resultLabel(p.result)} ${p.touchesScored}-${p.touchesReceived} · ${opponentName(p.opponentId)}\n${t('clubStats.timeline_form_point', { rate: Math.round(p.rollingWinRate * 100), indice: p.rollingIndice.toFixed(1) })}`}
            </title>
          </circle>
        ))}

        {/* Frise d'assiduité */}
        <line x1={PAD_L} x2={W - PAD_R} y1={STRIP_Y} y2={STRIP_Y} stroke="var(--color-border)" />
        {timeline.sessions.map(s => {
          const color = s.present
            ? sessionColor(s.victories, s.defeats)
            : 'var(--color-text-muted)';
          return (
            <circle
              key={s.sessionId}
              cx={layout.colX.get(s.date)}
              cy={STRIP_Y}
              r={s.present ? 6 : 5}
              fill={s.present ? color : 'var(--color-surface)'}
              stroke={color}
              strokeWidth={2}
            >
              <title>
                {[
                  `${s.date}${s.label ? ` · ${s.label}` : ''}`,
                  s.present
                    ? t('clubStats.timeline_session_present', {
                        v: s.victories,
                        d: s.defeats,
                        n: s.draws,
                      })
                    : t('clubStats.timeline_absent'),
                  s.remark ?? '',
                ]
                  .filter(Boolean)
                  .join('\n')}
              </title>
            </circle>
          );
        })}
        {layout.ticks.map(d => (
          <text
            key={d}
            x={layout.colX.get(d)}
            y={AXIS_Y + 8}
            textAnchor="middle"
            className="club-timeline-tick"
          >
            {d.slice(5)}
          </text>
        ))}
      </svg>
      <figcaption className="club-timeline-legend">
        <span>
          <i className="club-timeline-form" />
          {t('clubStats.timeline_form', { n: timeline.window })}
        </span>
        <span>
          <i className="club-timeline-win" />
          {t('clubStats.timeline_win')}
        </span>
        <span>
          <i className="club-timeline-loss" />
          {t('clubStats.timeline_loss')}
        </span>
        <span>
          <i className="club-timeline-hollow" />
          {t('clubStats.timeline_absent')}
        </span>
        <span className="club-muted">{t('clubStats.timeline_attendance', { present, total })}</span>
      </figcaption>
    </figure>
  );
};
