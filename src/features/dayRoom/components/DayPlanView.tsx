/**
 * BPM - Escrime - Vue « Plan » de l'onglet Salle (#1958, docs/adr/0069)
 * Plan de la journée servi par getDayTimeline (même appel du planificateur que la fin estimée) :
 * tableau des épreuves (équivalent textuel du Gantt), alertes en toutes lettres, Gantt par piste
 * (blocs commencés distingués, fenêtres des pistes grisées, trait « maintenant »), charge des
 * arbitres par arme. Rendu SVG, sans bibliothèque.
 * Plan publié (#2702, docs/adr/0079) : bloc à venir déplacé à la souris (glisser-déposer) ou par
 * le formulaire (piste + heure) du tableau des blocs, épingle libérable, position annoncée en
 * contour, publication de la version suivante (convocations déplacées confirmées), bandeau
 * « Publier » quand le brouillon s'écarte.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pin } from 'lucide-react';
import type {
  DayPlanAlert,
  DayPlanBlock,
  DayPlanMove,
  DayPlanVersionInfo,
  DayTimeline,
  PublishedDayPlan,
} from '../../../shared/types/eventDay';
import { ApiError } from '../../../shared/api/client';
import {
  DEFAULT_LATE_MINUTES,
  lateThresholdMinutes,
  pinError,
  publishSuggested,
  roundLateMinutes,
} from '../../../shared/domain/dayPlan/dayPlan';
import { formatTime } from '../../../shared/utils/localeFormat';
import { useTranslation } from '../../../renderer/hooks/useTranslation';
import { useStationApi } from '../../../renderer/api/stationApi';
import { useConfirm } from '../../../renderer/components/ConfirmDialog';
import { Modal } from '../../../renderer/components/common/Modal';
import { Button } from '../../../renderer/components/common/Button';
import { TimeInput } from '../../../renderer/components/common/TimeInput';
import { isoAtLocalTime, localHhmm, moveStrips, roundToMinute } from '../planMove';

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

/** Seuil de glissement (unités du viewBox) sous lequel le geste est un simple clic */
const DRAG_THRESHOLD = 4;
const PIN_CAUSES = ['strip_busy', 'strip_closed', 'rest', 'past'];

interface DayPlanViewProps {
  timeline: DayTimeline;
  onOpenCompetition: (competitionId: string) => void;
  /** Relit la journée après un déplacement ou une publication */
  onChanged?: () => Promise<void>;
}

/** Bloc en cours de glisser-déposer : piste saisie, point de départ et point courant (viewBox) */
interface DragState {
  block: DayPlanBlock;
  grabbedRow: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
}

interface Notice {
  kind: 'info' | 'error';
  text: string;
}

export const DayPlanView: React.FC<DayPlanViewProps> = ({
  timeline,
  onOpenCompetition,
  onChanged,
}) => {
  const { t } = useTranslation();
  const { plan } = timeline;
  const dayId = timeline.day.id;
  const stationApi = useStationApi();
  const api = stationApi.eventDay;
  const { confirm } = useConfirm();
  const svgRef = useRef<SVGSVGElement>(null);
  const [lateSetting, setLateSetting] = useState(DEFAULT_LATE_MINUTES);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formStrip, setFormStrip] = useState('1');
  const [formTime, setFormTime] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pendingMoves, setPendingMoves] = useState<DayPlanMove[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [versions, setVersions] = useState<DayPlanVersionInfo[] | null>(null);
  const [viewed, setViewed] = useState<PublishedDayPlan | null>(null);

  // Seuil du bandeau « Publier » : réglage du poste dayLateMinutes (docs/adr/0079 §7)
  useEffect(() => {
    let alive = true;
    void stationApi.settings
      .get()
      .then(s => {
        if (alive) setLateSetting(lateThresholdMinutes(s.dayLateMinutes));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [stationApi]);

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
        // Heure du brouillon : estimée « ≈ HH:MM » (ADR-0079 §7)
        at: `≈ ${hhmm(a.at)}`,
      });
    if (a.type === 'referee_fencing')
      return t(
        a.certain
          ? 'dayRoom.plan_alert_referee_fencing'
          : 'dayRoom.plan_alert_referee_fencing_maybe',
        { name: a.name, title, block: blockLabel(a.blockId), at: `≈ ${hhmm(a.at)}` }
      );
    // Bloc déplacé placé plus tard que demandé (docs/adr/0079 §4)
    if (a.type === 'pin_shifted')
      return t(`dayRoom.plan_alert_pin_${a.cause}`, {
        title,
        block: blockLabel(a.blockId),
        requested: hhmm(a.requested),
        // Heure obtenue : celle du brouillon, estimée « ≈ HH:MM » (ADR-0079 §7)
        start: `≈ ${hhmm(a.start)}`,
      });
    // Créneau du brouillon : « ≈ HH:MM–HH:MM » (ADR-0079 §7, ADR-0069 §1)
    return t('dayRoom.plan_alert_referees', {
      from: `≈ ${hhmm(a.from)}`,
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
      // Heure estimée « ≈ HH:MM » (ADR-0079 §7)
      from: `≈ ${hhmm(b.start)}`,
      to: hhmm(b.end),
      matches: b.matches,
    }) +
    (b.fixed ? ` · ${t('dayRoom.plan_started')}` : '') +
    (b.pinned ? ` · ${t('dayRoom.plan_pinned')}` : '');

  // ── Déplacement d'un bloc à venir (docs/adr/0079 §4) ──
  const pxToMs = (hi - lo) / (W - LABEL - 8);
  const blockLabelOf = (b: DayPlanBlock) => blockName(b.kind, b.index);
  const stripsText = (list: number[]) => (list.length > 0 ? list.join(', ') : '?');
  const errorText = (e: unknown): string => {
    if (e instanceof ApiError) {
      if (e.code === 'day_plan_block_started') return t('dayRoom.plan_err_started');
      if (e.code === 'invalid_input') return t('dayRoom.plan_err_strips');
      if (e.code === 'day_plan_stale') return t('dayRoom.plan_stale');
      return t('dayRoom.plan_error', { message: e.message });
    }
    return t('dayRoom.plan_error', { message: e instanceof Error ? e.message : '' });
  };
  const refresh = async () => {
    if (onChanged) await onChanged();
  };

  /** Pistes et début au plus tôt où tombe un bloc glissé */
  const dropOf = (d: DragState) => {
    const sorted = [...d.block.strips].sort((a, b) => a - b);
    const target = Math.min(
      Math.max(Math.floor((d.y - AXIS) / ROW) + 1, 1),
      Math.max(1, plan.stripCount)
    );
    return {
      start: roundToMinute(Date.parse(d.block.start) + (d.x - d.startX) * pxToMs),
      strips: moveStrips(
        Math.max(1, sorted.length),
        Math.max(0, sorted.indexOf(d.grabbedRow)),
        target,
        plan.stripCount
      ),
    };
  };

  const requestMove = async (b: DayPlanBlock, strips: number[], startMs: number) => {
    const refused = pinError(b, strips, plan.stripCount);
    if (refused) {
      setNotice({
        kind: 'error',
        text: t(refused === 'started' ? 'dayRoom.plan_err_started' : 'dayRoom.plan_err_strips'),
      });
      return;
    }
    const names = { title: titleOf.get(b.competitionId) ?? '', block: blockLabelOf(b) };
    // Bloc déjà publié : confirmation dans l'application avant de déplacer
    if (b.announcedStart !== null) {
      const ok = await confirm({
        message: t('dayRoom.plan_move_confirm', { ...names, announced: hhmm(b.announcedStart) }),
        confirmLabel: t('dayRoom.plan_move'),
      });
      if (!ok) return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const r = await api.pinPlanBlock(dayId, b.id, strips, new Date(startMs).toISOString());
      setNotice(
        r.shifted
          ? {
              kind: 'info',
              text: t(
                PIN_CAUSES.includes(r.shifted.cause)
                  ? `dayRoom.plan_alert_pin_${r.shifted.cause}`
                  : 'dayRoom.plan_alert_pin_strip_busy',
                {
                  ...names,
                  requested: hhmm(r.shifted.requested),
                  start: `≈ ${hhmm(r.shifted.start)}`,
                }
              ),
            }
          : {
              kind: 'info',
              text: t('dayRoom.plan_moved', {
                ...names,
                start: `≈ ${hhmm(new Date(startMs).toISOString())}`,
              }),
            }
      );
      setSelectedId(null);
    } catch (e) {
      setNotice({ kind: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
    await refresh();
  };

  const release = async (b: DayPlanBlock) => {
    setBusy(true);
    setNotice(null);
    try {
      await api.unpinPlanBlock(dayId, b.id);
      setNotice({
        kind: 'info',
        text: t('dayRoom.plan_released', {
          title: titleOf.get(b.competitionId) ?? '',
          block: blockLabelOf(b),
        }),
      });
      setSelectedId(null);
    } catch (e) {
      setNotice({ kind: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
    await refresh();
  };

  const selected = selectedId ? (blockById.get(selectedId) ?? null) : null;
  const select = (b: DayPlanBlock) => {
    if (b.fixed) return;
    setSelectedId(b.id);
    setFormStrip(String(b.strips.length > 0 ? Math.min(...b.strips) : 1));
    setFormTime(localHhmm(b.start));
  };
  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const first = Number(formStrip);
    const start = isoAtLocalTime(selected.start, formTime);
    if (!Number.isInteger(first) || start === null) {
      setNotice({ kind: 'error', text: t('dayRoom.plan_err_strips') });
      return;
    }
    void requestMove(
      selected,
      moveStrips(Math.max(1, selected.strips.length), 0, first, plan.stripCount),
      Date.parse(start)
    );
  };

  // Glisser-déposer à la souris : coordonnées du pointeur dans le viewBox du Gantt
  const toSvg = (e: React.PointerEvent) => {
    const rect = svgRef.current?.getBoundingClientRect();
    const scale = rect && rect.width > 0 ? W / rect.width : 1;
    return {
      x: (e.clientX - (rect?.left ?? 0)) * scale,
      y: (e.clientY - (rect?.top ?? 0)) * scale,
    };
  };
  const onBlockDown = (e: React.PointerEvent, b: DayPlanBlock, row: number) => {
    if (b.fixed || e.button !== 0 || busy) return;
    const p = toSvg(e);
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ block: b, grabbedRow: row, startX: p.x, startY: p.y, x: p.x, y: p.y, moved: false });
  };
  const onGanttMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toSvg(e);
    const moved = drag.moved || Math.hypot(p.x - drag.startX, p.y - drag.startY) >= DRAG_THRESHOLD;
    setDrag({ ...drag, x: p.x, y: p.y, moved });
  };
  const onGanttUp = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toSvg(e);
    const done = { ...drag, x: p.x, y: p.y };
    setDrag(null);
    svgRef.current?.releasePointerCapture?.(e.pointerId);
    if (!drag.moved && Math.hypot(p.x - drag.startX, p.y - drag.startY) < DRAG_THRESHOLD) {
      select(drag.block);
      return;
    }
    const drop = dropOf(done);
    void requestMove(drag.block, drop.strips, drop.start);
  };

  // ── Publication (docs/adr/0079 §5) ──
  const publish = async (confirmMoves: boolean) => {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api.publishPlan(dayId, timeline.publishedVersion ?? 0, confirmMoves);
      setPendingMoves(null);
      setVersions(null);
      setViewed(null);
      setNotice({ kind: 'info', text: t('dayRoom.plan_published_done', { n: r.version }) });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'day_plan_moves_unconfirmed') {
        setPendingMoves((e.data as { moves?: DayPlanMove[] } | undefined)?.moves ?? []);
      } else {
        setPendingMoves(null);
        setNotice({ kind: 'error', text: errorText(e) });
      }
    } finally {
      setBusy(false);
    }
    await refresh();
  };

  const loadVersions = async () => {
    try {
      setVersions(await api.listPlanVersions(dayId));
    } catch (e) {
      setNotice({ kind: 'error', text: errorText(e) });
    }
  };
  const viewVersion = async (version: number) => {
    try {
      setViewed(await api.getPublishedPlan(dayId, version));
    } catch (e) {
      setNotice({ kind: 'error', text: errorText(e) });
    }
  };

  const suggest = publishSuggested(plan.blocks, timeline.publishedVersion, lateSetting);
  const ghost = drag?.moved ? dropOf(drag) : null;
  const sortedBlocks = [...plan.blocks].sort(
    (a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id)
  );
  const pinnedBlocks = sortedBlocks.filter(b => b.pinned);
  const gapOf = (late: number | null) => {
    if (late === null || late === 0) return '—';
    return t(late > 0 ? 'dayRoom.plan_block_late' : 'dayRoom.plan_block_early', {
      n: Math.abs(late),
    });
  };
  const gapText = (b: DayPlanBlock) => gapOf(b.lateMinutes);
  // Retard d'un tour : le plus grand de ses blocs (ADR-0079 §1) ; tour de tableau = son bloc
  const roundLate = roundLateMinutes(plan.blocks);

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

  const announcedEndOf = new Map(timeline.competitions.map(c => [c.competitionId, c.announcedEnd]));

  return (
    <div className="day-plan">
      <div className="day-plan-publish">
        <span className="day-plan-version">
          {timeline.publishedVersion
            ? t('dayRoom.plan_published_version', { n: timeline.publishedVersion })
            : t('dayRoom.plan_unpublished')}
        </span>
        <Button variant="primary" size="sm" disabled={busy} onClick={() => void publish(false)}>
          {t('dayRoom.plan_publish')}
        </Button>
      </div>
      {suggest && (
        <p className="day-plan-suggest" role="status">
          {t('dayRoom.plan_suggest_publish')}
        </p>
      )}
      {notice && (
        <p
          className={`day-plan-notice day-plan-notice--${notice.kind}`}
          role={notice.kind === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      )}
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
              <td>
                {e.poolsEnd ? `≈ ${hhmm(e.start)}–${hhmm(e.poolsEnd)}` : '—'}
                {(roundLate.get(`${e.competitionId}:pool`) ?? 0) !== 0 && (
                  <span className="day-plan-announced-end">
                    {gapOf(roundLate.get(`${e.competitionId}:pool`) ?? null)}
                  </span>
                )}
              </td>
              <td>{e.tableauStart ? `≈ ${hhmm(e.tableauStart)}–${hhmm(e.end)}` : '—'}</td>
              <td>{e.finalAt ? `≈ ${hhmm(e.finalAt)}` : '—'}</td>
              <td>
                <span>≈ {hhmm(e.end)}</span>
                {announcedEndOf.get(e.competitionId) && (
                  <span className="day-plan-announced-end">
                    {t('dayRoom.end_announced', {
                      time: hhmm(announcedEndOf.get(e.competitionId) ?? null),
                    })}
                  </span>
                )}
              </td>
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
        ref={svgRef}
        className={`day-plan-gantt${drag?.moved ? ' day-plan-gantt--dragging' : ''}`}
        viewBox={`0 0 ${W} ${ganttHeight}`}
        role="img"
        aria-label={t('dayRoom.plan_gantt_label', { name: timeline.day.name })}
        onPointerMove={onGanttMove}
        onPointerUp={onGanttUp}
        onPointerCancel={() => setDrag(null)}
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
          const announced =
            b.announcedStart && b.announcedEnd
              ? { from: Date.parse(b.announcedStart), to: Date.parse(b.announcedEnd) }
              : null;
          const differs =
            announced &&
            (announced.from !== Date.parse(b.start) || announced.to !== Date.parse(b.end));
          return (
            <g key={`${b.id}-${s}`}>
              <rect
                x={x0}
                y={rowY(s) + 3}
                width={width}
                height={ROW - 6}
                rx={3}
                className={`day-plan-block day-plan-c${colorOf.get(b.competitionId) ?? 0}${b.fixed ? ' day-plan-block--fixed' : ' day-plan-block--movable'}${b.pinned ? ' day-plan-block--pinned' : ''}${drag?.block.id === b.id && drag.moved ? ' day-plan-block--dragged' : ''}`}
                onPointerDown={e => onBlockDown(e, b, s)}
              >
                <title>{blockTitle(b)}</title>
              </rect>
              {differs && announced && (
                <rect
                  x={x(announced.from)}
                  y={rowY(s) + 1}
                  width={Math.max(2, x(announced.to) - x(announced.from))}
                  height={ROW - 2}
                  rx={3}
                  className="day-plan-announced"
                >
                  <title>
                    {t('dayRoom.plan_announced_title', {
                      from: hhmm(b.announcedStart),
                      to: hhmm(b.announcedEnd),
                    })}
                  </title>
                </rect>
              )}
              {width > 26 && (
                <text x={x0 + 4} y={rowY(s) + ROW / 2 + 4} className="day-plan-block-text">
                  {short}
                </text>
              )}
              {b.pinned && width > 44 && (
                <Pin
                  x={x0 + width - 15}
                  y={rowY(s) + 7}
                  size={12}
                  className="day-plan-pin"
                  aria-hidden="true"
                />
              )}
            </g>
          );
        })}
        {drag?.moved &&
          ghost &&
          ghost.strips.map(row => (
            <rect
              key={`ghost-${row}`}
              x={x(ghost.start)}
              y={rowY(row) + 3}
              width={Math.max(
                2,
                x(ghost.start + (Date.parse(drag.block.end) - Date.parse(drag.block.start))) -
                  x(ghost.start)
              )}
              height={ROW - 6}
              rx={3}
              className="day-plan-ghost"
            />
          ))}
        {nowLine}
      </svg>

      {ghost && (
        <p className="day-room-hint" role="status">
          {t('dayRoom.plan_drag_hint', {
            start: hhmm(new Date(ghost.start).toISOString()),
            strips: stripsText(ghost.strips),
          })}
        </p>
      )}

      <h3 className="day-plan-heading">{t('dayRoom.plan_blocks')}</h3>
      <table className="day-room-table day-plan-blocks">
        <caption className="sr-only">{t('dayRoom.plan_blocks_caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('dayRoom.col_competition')}</th>
            <th scope="col">{t('dayRoom.plan_col_block')}</th>
            <th scope="col">{t('dayRoom.plan_col_strips')}</th>
            <th scope="col">{t('dayRoom.plan_col_estimated')}</th>
            <th scope="col">{t('dayRoom.plan_col_announced')}</th>
            <th scope="col">{t('dayRoom.plan_col_gap')}</th>
            <th scope="col">{t('dayRoom.plan_col_actions')}</th>
          </tr>
        </thead>
        <tbody>
          {sortedBlocks.map(b => (
            <tr key={b.id} className={selectedId === b.id ? 'day-plan-row--selected' : undefined}>
              <td>{titleOf.get(b.competitionId) ?? b.competitionId}</td>
              <td>
                {blockLabelOf(b)}
                {b.fixed && <span className="day-plan-tag">{t('dayRoom.plan_started')}</span>}
                {b.pinned && (
                  <span className="day-plan-tag day-plan-tag--pinned">
                    <Pin size={12} aria-hidden="true" />
                    {t('dayRoom.plan_pinned')}
                  </span>
                )}
              </td>
              <td>{stripsText(b.strips)}</td>
              <td>
                ≈ {hhmm(b.start)}–{hhmm(b.end)}
              </td>
              <td>
                {b.announcedStart && b.announcedEnd
                  ? `${hhmm(b.announcedStart)}–${hhmm(b.announcedEnd)}`
                  : timeline.publishedVersion
                    ? t('dayRoom.plan_block_unpublished')
                    : '—'}
              </td>
              <td>{gapText(b)}</td>
              <td className="day-plan-actions">
                {!b.fixed && (
                  <Button
                    size="sm"
                    disabled={busy}
                    aria-label={t('dayRoom.plan_move_block', {
                      title: titleOf.get(b.competitionId) ?? '',
                      block: blockLabelOf(b),
                    })}
                    onClick={() => select(b)}
                  >
                    {t('dayRoom.plan_move')}
                  </Button>
                )}
                {b.pinned && (
                  <Button
                    size="sm"
                    disabled={busy}
                    aria-label={t('dayRoom.plan_release_block', {
                      title: titleOf.get(b.competitionId) ?? '',
                      block: blockLabelOf(b),
                    })}
                    onClick={() => void release(b)}
                  >
                    {t('dayRoom.plan_release')}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {pinnedBlocks.length === 0 && !selected && (
        <p className="day-room-hint">{t('dayRoom.plan_move_hint')}</p>
      )}

      {selected && (
        <form className="day-plan-move" onSubmit={submitForm}>
          <fieldset>
            <legend>
              {t('dayRoom.plan_move_title', {
                title: titleOf.get(selected.competitionId) ?? '',
                block: blockLabelOf(selected),
              })}
            </legend>
            <label className="u-row">
              <span>{t('dayRoom.plan_move_strip')}</span>
              <input
                type="number"
                className="form-input day-plan-strip-input"
                min={1}
                max={Math.max(1, plan.stripCount - Math.max(1, selected.strips.length) + 1)}
                value={formStrip}
                onChange={e => setFormStrip(e.target.value)}
              />
            </label>
            <p className="day-room-hint">
              {t('dayRoom.plan_move_strips_hint', { n: Math.max(1, selected.strips.length) })}
            </p>
            <div className="u-row">
              <span>{t('dayRoom.plan_move_time')}</span>
              <TimeInput
                value={formTime}
                onChange={setFormTime}
                label={t('dayRoom.plan_move_time')}
              />
            </div>
            <div className="day-plan-move-actions">
              <Button type="submit" variant="primary" size="sm" disabled={busy}>
                {t('dayRoom.plan_move')}
              </Button>
              {selected.pinned && (
                <Button size="sm" disabled={busy} onClick={() => void release(selected)}>
                  {t('dayRoom.plan_release')}
                </Button>
              )}
              <Button size="sm" onClick={() => setSelectedId(null)}>
                {t('dayRoom.plan_move_close')}
              </Button>
            </div>
          </fieldset>
        </form>
      )}

      <details
        className="day-plan-history"
        onToggle={e => {
          if ((e.currentTarget as HTMLDetailsElement).open && versions === null)
            void loadVersions();
        }}
      >
        <summary>{t('dayRoom.plan_history')}</summary>
        {versions !== null && versions.length === 0 && (
          <p className="day-room-hint">{t('dayRoom.plan_history_empty')}</p>
        )}
        {versions !== null && versions.length > 0 && (
          <ul>
            {versions.map(v => (
              <li key={v.version}>
                {t('dayRoom.plan_history_item', {
                  n: v.version,
                  time: hhmm(v.publishedAt),
                  moves: v.moves.length,
                })}{' '}
                <Button size="sm" onClick={() => void viewVersion(v.version)}>
                  {t('dayRoom.plan_history_view')}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {viewed && (
          <ul
            className="day-plan-viewed"
            aria-label={t('dayRoom.plan_history_blocks', { n: viewed.version })}
          >
            {viewed.blocks.map(b => (
              <li key={b.id}>
                {t('dayRoom.plan_history_block', {
                  title: titleOf.get(b.competitionId) ?? b.competitionId,
                  block: blockName(b.kind, b.index),
                  from: hhmm(b.start),
                  to: hhmm(b.end),
                  strips: stripsText(b.strips),
                })}
              </li>
            ))}
          </ul>
        )}
      </details>

      {pendingMoves && (
        <Modal
          title={t('dayRoom.plan_moves_title')}
          onClose={() => setPendingMoves(null)}
          footer={
            <>
              <Button onClick={() => setPendingMoves(null)}>{t('actions.cancel')}</Button>
              <Button variant="primary" disabled={busy} onClick={() => void publish(true)}>
                {t('dayRoom.plan_moves_confirm')}
              </Button>
            </>
          }
        >
          <p>{t('dayRoom.plan_moves_intro', { n: pendingMoves.length })}</p>
          <ul className="day-plan-moves">
            {pendingMoves.map(m => (
              <li key={m.blockId}>
                {t(m.advanced ? 'dayRoom.plan_move_advanced' : 'dayRoom.plan_move_changed', {
                  title: titleOf.get(m.competitionId) ?? m.competitionId,
                  block: blockName(m.kind, m.index),
                  from: hhmm(m.before.start),
                  to: hhmm(m.after.start),
                  fromStrips: stripsText(m.before.strips),
                  toStrips: stripsText(m.after.strips),
                })}
              </li>
            ))}
          </ul>
        </Modal>
      )}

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
