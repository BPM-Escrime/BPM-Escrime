/**
 * BPM - Escrime - Vue « Plan » de l'onglet Salle (#1958, docs/adr/0069)
 * Plan de la journée servi par getDayTimeline (même appel du planificateur que la fin estimée) :
 * tableau des épreuves (équivalent textuel du Gantt), alertes en toutes lettres, Gantt par piste
 * (blocs commencés distingués, fenêtres des pistes grisées, trait « maintenant »), charge des
 * arbitres par arme. Lecture seule ; rendu SVG, sans bibliothèque.
 * Licensed under GPL-3.0
 */
import React, { useMemo } from 'react';
import type { DayPlanAlert, DayPlanBlock, DayTimeline } from '../../../shared/types/eventDay';
import { formatTime } from '../../../shared/utils/localeFormat';
import { useTranslation } from '../../../renderer/hooks/useTranslation';

const HOUR = 3_600_000;
/** Couleurs des épreuves (classes CSS day-plan-c0 … c7) */
const PALETTE = 8;
const W = 1000;
const LABEL = 72;
const ROW = 26;
const AXIS = 22;

const WEAPON_KEYS: Record<string, string> = {
  E: 'epee',
  F: 'foil',
  S: 'sabre',
  L: 'laser',
  C: 'custom',
};

const hhmm = (iso: string | null): string =>
  iso ? formatTime(iso, { hour: '2-digit', minute: '2-digit' }) : '—';

interface DayPlanViewProps {
  timeline: DayTimeline;
  onOpenCompetition: (competitionId: string) => void;
}

export const DayPlanView: React.FC<DayPlanViewProps> = ({ timeline, onOpenCompetition }) => {
  const { t } = useTranslation();
  const { plan } = timeline;

  const titleOf = useMemo(
    () => new Map(timeline.competitions.map(c => [c.competitionId, c.title])),
    [timeline.competitions]
  );
  const colorOf = useMemo(
    () => new Map(timeline.competitions.map((c, i) => [c.competitionId, i % PALETTE])),
    [timeline.competitions]
  );
  const blockById = useMemo(() => new Map(plan.blocks.map(b => [b.id, b])), [plan.blocks]);

  const weaponText = (w: string) => (WEAPON_KEYS[w] ? t(`weapons.${WEAPON_KEYS[w]}`) : w);
  const blockName = (kind: 'pool' | 'tableau', index: number) =>
    kind === 'pool'
      ? t('dayRoom.plan_pool', { n: index })
      : index === 2
        ? t('dayRoom.plan_final')
        : t('dayRoom.plan_tableau', { n: index });
  /** Bloc d'une alerte : placé, sinon lu dans son identifiant */
  const blockLabel = (blockId: string) => {
    const b = blockById.get(blockId);
    if (b) return blockName(b.kind, b.index);
    const pool = /:pool:(\d+)$/.exec(blockId);
    if (pool) return blockName('pool', Number(pool[1]));
    const round = /:T(\d+)$/.exec(blockId);
    return round ? blockName('tableau', Number(round[1])) : blockId;
  };
  const alertText = (a: DayPlanAlert) => {
    const title = titleOf.get(a.competitionId) ?? '';
    if (a.type === 'no_strip')
      return t('dayRoom.plan_alert_no_strip', { title, block: blockLabel(a.blockId) });
    // Tireur commun à deux épreuves, arbitre qui tire (docs/adr/0071)
    if (a.type === 'fencer_overlap')
      return t(a.certain ? 'dayRoom.plan_alert_fencer' : 'dayRoom.plan_alert_fencer_maybe', {
        name: a.name,
        title,
        block: blockLabel(a.blockId),
        other: titleOf.get(a.otherCompetitionId) ?? '',
        otherBlock: blockLabel(a.otherBlockId),
        at: hhmm(a.at),
      });
    if (a.type === 'referee_fencing')
      return t(
        a.certain
          ? 'dayRoom.plan_alert_referee_fencing'
          : 'dayRoom.plan_alert_referee_fencing_maybe',
        { name: a.name, title, block: blockLabel(a.blockId), at: hhmm(a.at) }
      );
    return t('dayRoom.plan_alert_referees', {
      from: hhmm(a.from),
      to: hhmm(a.to),
      title,
      block: blockLabel(a.blockId),
      needed: a.needed,
      available: a.available,
      weapon: weaponText(a.weapon),
    });
  };

  if (plan.blocks.length === 0 && plan.events.length === 0) {
    return <p className="day-room-empty">{t('dayRoom.plan_empty')}</p>;
  }

  // ── Axe horaire : de l'heure pleine avant le premier bloc (ou maintenant) à celle d'après ──
  const now = Date.parse(timeline.now);
  const starts = plan.blocks.map(b => Date.parse(b.start));
  const ends = plan.blocks.map(b => Date.parse(b.end));
  const lo = Math.floor(Math.min(now, ...starts) / HOUR) * HOUR;
  const hi = Math.max(lo + HOUR, Math.ceil(Math.max(now, ...ends) / HOUR) * HOUR);
  const x = (ms: number) =>
    LABEL + ((Math.min(Math.max(ms, lo), hi) - lo) / (hi - lo)) * (W - LABEL - 8);
  const hours: number[] = [];
  for (let h = lo; h <= hi; h += HOUR) hours.push(h);

  const stripRows = Math.max(plan.stripCount, ...plan.blocks.flatMap(b => b.strips), 0);
  const strips = Array.from({ length: stripRows }, (_, i) => i + 1);
  // Blocs commencés sans piste connue (tour de tableau en cours) : lignes « piste inconnue »
  // sous les pistes, un bloc par ligne tant qu'ils se chevauchent
  const laneEnds: number[] = [];
  const unplaced = plan.blocks
    .filter(b => b.strips.length === 0)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map(b => {
      const start = Date.parse(b.start);
      let lane = laneEnds.findIndex(e => e <= start);
      if (lane < 0) lane = laneEnds.push(0) - 1;
      laneEnds[lane] = Date.parse(b.end);
      return { block: b, row: stripRows + lane + 1 };
    });
  const placed = plan.blocks.flatMap(b => b.strips.map(row => ({ block: b, row })));
  const ganttHeight = AXIS + (strips.length + laneEnds.length) * ROW + 4;
  const rowY = (strip: number) => AXIS + (strip - 1) * ROW;

  const blockTitle = (b: DayPlanBlock) =>
    t('dayRoom.plan_block_title', {
      title: titleOf.get(b.competitionId) ?? '',
      block: blockName(b.kind, b.index),
      from: hhmm(b.start),
      to: hhmm(b.end),
      matches: b.matches,
    }) + (b.fixed ? ` · ${t('dayRoom.plan_started')}` : '');

  const weapons = [...new Set(plan.refereeLoad.map(l => l.weapon))];
  const loadHeight = AXIS + weapons.length * ROW + 4;

  const axis = (
    <g className="day-plan-axis">
      {hours.map(h => (
        <g key={h}>
          <line x1={x(h)} x2={x(h)} y1={AXIS - 4} y2="100%" className="day-plan-tick" />
          <text x={x(h) + 2} y={AXIS - 8} className="day-plan-hour">
            {hhmm(new Date(h).toISOString())}
          </text>
        </g>
      ))}
    </g>
  );
  const nowLine = now >= lo && now <= hi && (
    <line x1={x(now)} x2={x(now)} y1={AXIS - 4} y2="100%" className="day-plan-now">
      <title>{t('dayRoom.plan_now', { time: hhmm(timeline.now) })}</title>
    </line>
  );

  return (
    <div className="day-plan">
      <table className="day-room-table">
        <caption className="sr-only">
          {t('dayRoom.plan_caption', { name: timeline.day.name })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t('dayRoom.col_competition')}</th>
            <th scope="col">{t('dayRoom.plan_col_pools')}</th>
            <th scope="col">{t('dayRoom.plan_col_tableau')}</th>
            <th scope="col">{t('dayRoom.plan_col_final')}</th>
            <th scope="col">{t('dayRoom.col_end')}</th>
          </tr>
        </thead>
        <tbody>
          {plan.events.map(e => (
            <tr key={e.competitionId}>
              <td>
                <span
                  className={`day-plan-swatch day-plan-c${colorOf.get(e.competitionId) ?? 0}`}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  className="day-room-open"
                  onClick={() => onOpenCompetition(e.competitionId)}
                >
                  {titleOf.get(e.competitionId) ?? e.competitionId}
                </button>
              </td>
              <td>{e.poolsEnd ? `${hhmm(e.start)}–${hhmm(e.poolsEnd)}` : '—'}</td>
              <td>{e.tableauStart ? `${hhmm(e.tableauStart)}–${hhmm(e.end)}` : '—'}</td>
              <td>{e.finalAt ? `≈ ${hhmm(e.finalAt)}` : '—'}</td>
              <td>{hhmm(e.end)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {plan.alerts.length > 0 && (
        <ul className="day-plan-alerts" aria-label={t('dayRoom.plan_alerts')}>
          {plan.alerts.map((a, i) => (
            <li key={`${a.type}-${a.blockId}-${i}`}>{alertText(a)}</li>
          ))}
        </ul>
      )}

      <h3 className="day-plan-heading">{t('dayRoom.plan_gantt')}</h3>
      <svg
        className="day-plan-gantt"
        viewBox={`0 0 ${W} ${ganttHeight}`}
        role="img"
        aria-label={t('dayRoom.plan_gantt_label', { name: timeline.day.name })}
      >
        {axis}
        {strips.map(s => (
          <g key={s}>
            <rect x={0} y={rowY(s)} width={W} height={ROW} className="day-plan-row" />
            <text x={4} y={rowY(s) + ROW / 2 + 4} className="day-plan-label">
              {t('dayRoom.plan_strip', { n: s })}
            </text>
          </g>
        ))}
        {laneEnds.map((_, i) => (
          <g key={`unknown-${i}`}>
            <rect
              x={0}
              y={rowY(stripRows + i + 1)}
              width={W}
              height={ROW}
              className="day-plan-row"
            />
            <text x={4} y={rowY(stripRows + i + 1) + ROW / 2 + 4} className="day-plan-label">
              {t('dayRoom.plan_strip_unknown')}
            </text>
          </g>
        ))}
        {plan.stripWindows.map(w => {
          const from = w.start ? Date.parse(w.start) : lo;
          const to = w.end ? Date.parse(w.end) : hi;
          if (to <= lo || from >= hi) return null;
          return (
            <rect
              key={w.id}
              x={x(from)}
              y={rowY(w.strip) + 2}
              width={Math.max(1, x(to) - x(from))}
              height={ROW - 4}
              className="day-plan-window"
            >
              <title>
                {t('dayRoom.plan_window', {
                  strip: w.strip,
                  from: hhmm(w.start),
                  to: hhmm(w.end),
                  reason: t(`eventDay.reason_${w.reason}`),
                })}
              </title>
            </rect>
          );
        })}
        {[...placed, ...unplaced].map(({ block: b, row: s }) => {
          const x0 = x(Date.parse(b.start));
          const width = Math.max(2, x(Date.parse(b.end)) - x0);
          const short = b.kind === 'pool' ? `P${b.index}` : b.index === 2 ? 'F' : `T${b.index}`;
          return (
            <g key={`${b.id}-${s}`}>
              <rect
                x={x0}
                y={rowY(s) + 3}
                width={width}
                height={ROW - 6}
                rx={3}
                className={`day-plan-block day-plan-c${colorOf.get(b.competitionId) ?? 0}${b.fixed ? ' day-plan-block--fixed' : ''}`}
              >
                <title>{blockTitle(b)}</title>
              </rect>
              {width > 26 && (
                <text x={x0 + 4} y={rowY(s) + ROW / 2 + 4} className="day-plan-block-text">
                  {short}
                </text>
              )}
            </g>
          );
        })}
        {nowLine}
      </svg>

      {weapons.length > 0 && (
        <>
          <h3 className="day-plan-heading">{t('dayRoom.plan_load')}</h3>
          <svg
            className="day-plan-gantt"
            viewBox={`0 0 ${W} ${loadHeight}`}
            role="img"
            aria-label={t('dayRoom.plan_load_label')}
          >
            {axis}
            {weapons.map((w, i) => (
              <g key={w}>
                <rect x={0} y={AXIS + i * ROW} width={W} height={ROW} className="day-plan-row" />
                <text x={4} y={AXIS + i * ROW + ROW / 2 + 4} className="day-plan-label">
                  {weaponText(w)}
                </text>
              </g>
            ))}
            {plan.refereeLoad.map(l => {
              const row = weapons.indexOf(l.weapon);
              const x0 = x(Date.parse(l.from));
              const width = Math.max(2, x(Date.parse(l.to)) - x0);
              const short = l.available !== null && l.needed > l.available;
              const text = l.available === null ? `${l.needed}` : `${l.needed}/${l.available}`;
              return (
                <g key={`${l.weapon}-${l.from}`}>
                  <rect
                    x={x0}
                    y={AXIS + row * ROW + 3}
                    width={width}
                    height={ROW - 6}
                    className={`day-plan-load${short ? ' day-plan-load--short' : ''}`}
                  >
                    <title>
                      {t(
                        l.available === null
                          ? 'dayRoom.plan_load_free'
                          : short
                            ? 'dayRoom.plan_load_short'
                            : 'dayRoom.plan_load_ok',
                        {
                          weapon: weaponText(l.weapon),
                          from: hhmm(l.from),
                          to: hhmm(l.to),
                          needed: l.needed,
                          available: l.available ?? 0,
                        }
                      )}
                    </title>
                  </rect>
                  {width > 26 && (
                    <text
                      x={x0 + 4}
                      y={AXIS + row * ROW + ROW / 2 + 4}
                      className="day-plan-block-text"
                    >
                      {text}
                    </text>
                  )}
                </g>
              );
            })}
            {nowLine}
          </svg>
        </>
      )}
      <p className="day-room-hint">{t('dayRoom.plan_legend', { rest: plan.restMinutes })}</p>
    </div>
  );
};

export default DayPlanView;
