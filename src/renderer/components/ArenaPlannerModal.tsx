/**
 * BPM - Escrime - Planificateur de placement d'arène Sabre Laser (#2075)
 * Outil à côté du QR Wi-Fi et de la télécommande TV : dimensions de la salle,
 * arènes (grille automatique ou maximum trouvé par « Optimiser »), tables,
 * prises, accessoires, issues de secours et zones bloquées à placer à la souris,
 * texte libre sur chaque élément, zoom, plusieurs salles déplaçables à la
 * souris sur une vue d'ensemble, export PDF et PNG. La géométrie vient de
 * shared/domain/arena.
 * Licensed under GPL-3.0
 */

import React, { useMemo, useRef, useState } from 'react';
import { FileText, Image as ImageIcon, LayoutGrid, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import Modal from './common/Modal';
import { Button } from './common/Button';
import { logger, LogCategory } from '@shared/services/logger';
import {
  checkRoomItems,
  createEquipmentItem,
  createRoomItem,
  moveArenaWithPush,
  moveRoomItem,
  placeOnFreeSpot,
  resizeRoomItemAroundCenter,
  rotateRoomItem,
  resizeRoomItem,
  ROOM_EQUIPMENT,
  ROOM_ZONES,
  type RoomItem,
} from '@shared/domain/arena/arenaPlanner';
import { ArenaPlanCanvas, KIND_LABEL_KEY } from './arenaPlanner/ArenaPlanCanvas';
import { ArenaPlanHelp } from './arenaPlanner/ArenaPlanHelp';
import { AddItemMenus, KIND_OPTION_PREFIX } from './arenaPlanner/AddItemMenus';
import { withColor } from './arenaPlanner/ItemColorField';
import { ItemInspector } from './arenaPlanner/ItemInspector';
import { RoomPropsPanel } from './arenaPlanner/RoomPropsPanel';
import { disciplineKey } from './arenaPlanner/DisciplineField';
import {
  arenaFootprint,
  nextArenaRotation,
  snapArenaRotation,
} from '@shared/domain/arena/arenaDisciplines';
import { SitePlanCanvas, type SiteRoom } from './arenaPlanner/SitePlanCanvas';
import {
  computeRoomLayout,
  newRoomPlan,
  nextRoomPosition,
  parseNumber,
  roomDimsKey,
  type RoomPlan,
} from './arenaPlanner/roomPlans';
import {
  ArenaPlanLegendControls,
  buildLegendEntries,
  useLegendOptions,
} from './arenaPlanner/planLegend';
import { maxIdSuffix, useArenaPlanPersistence } from './arenaPlanner/useArenaPlanPersistence';
import { exportFileName } from '../../shared/utils/fileNames';

interface ArenaPlannerModalProps {
  onClose: () => void;
  /** Épreuve ouverte : plan chargé et enregistré sur elle (docs/adr/0025) */
  competitionId?: string | null;
}

type ItemKind = RoomItem['kind'];

type Updater<T> = T | ((prev: T) => T);

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

export const ArenaPlannerModal: React.FC<ArenaPlannerModalProps> = ({ onClose, competitionId }) => {
  const { t } = useTranslation();
  const [rooms, setRooms] = useState<RoomPlan[]>(() => [
    newRoomPlan('room-1', `${t('arenaPlanner.room_default')} 1`),
  ]);
  const [activeId, setActiveId] = useState('room-1');
  const roomCounter = useRef(1);
  const plan = rooms.find(r => r.id === activeId) ?? rooms[0];
  /** Modifie un champ de la salle active (valeur ou fonction de la valeur précédente). */
  const setField =
    <K extends keyof RoomPlan>(key: K) =>
    (value: Updater<RoomPlan[K]>) =>
      setRooms(prev =>
        prev.map(r =>
          r.id === plan.id
            ? {
                ...r,
                [key]:
                  typeof value === 'function'
                    ? (value as (p: RoomPlan[K]) => RoomPlan[K])(r[key])
                    : value,
              }
            : r
        )
      );
  const { items } = plan;
  const setArenas = setField('arenas');
  const setItems = setField('items');
  const setManual = setField('manual');
  const discipline = plan.discipline ?? 'laser';
  const fp = useMemo(() => arenaFootprint(discipline), [discipline]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [snap, setSnap] = useState(true);
  const [showDims, setShowDims] = useState(false);
  const legendOptions = useLegendOptions();
  /** Vue d'ensemble : toutes les salles, déplaçables à la souris */
  const [overview, setOverview] = useState(false);
  /** Les positions glissées ne valent que pour les dimensions et le nombre d'arènes qui les ont produites */
  const dimsKey = roomDimsKey(plan);
  const [exportError, setExportError] = useState('');
  const svgRef = useRef<SVGSVGElement>(null);
  const idCounter = useRef(0);

  useArenaPlanPersistence({
    competitionId,
    rooms,
    activeId,
    onLoad: saved => {
      setRooms(saved.rooms);
      const active = saved.rooms.find(r => r.id === saved.activeRoomId) ?? saved.rooms[0];
      setActiveId(active.id);
      setSelectedId(null);
      roomCounter.current = Math.max(
        saved.rooms.length,
        maxIdSuffix(
          saved.rooms.map(r => r.id),
          'room'
        )
      );
      idCounter.current = maxIdSuffix(
        saved.rooms.flatMap(r => r.items.map(i => i.id)),
        'item'
      );
    },
  });

  const layout = useMemo(() => computeRoomLayout(plan), [plan]);
  const parsed = layout?.parsed ?? null;
  const room = layout?.room ?? null;
  const maxLayout = layout?.maxLayout ?? null;
  const clamped = layout?.clamped ?? false;
  const centers = useMemo(() => layout?.centers ?? [], [layout]);

  /** Salles de la vue d'ensemble (calculées seulement quand elle est affichée). */
  const siteRooms = useMemo<SiteRoom[]>(() => {
    if (!overview) return [];
    return rooms.flatMap(r => {
      const l = r.id === plan.id ? layout : computeRoomLayout(r);
      if (!l) return [];
      return [
        {
          id: r.id,
          name: r.name || t('arenaPlanner.room_default'),
          x: r.x,
          y: r.y,
          widthM: l.room.widthM,
          lengthM: l.room.lengthM,
          centers: l.centers,
          items: r.items,
          discipline: r.discipline,
        },
      ];
    });
  }, [overview, rooms, plan.id, layout, t]);

  const moveRoom = (id: string, x: number, y: number) =>
    setRooms(prev => prev.map(r => (r.id === id ? { ...r, x, y } : r)));

  const openRoom = (id: string) => {
    selectRoom(id);
    setOverview(false);
  };

  const issues = useMemo(() => {
    if (!room) return [];
    return checkRoomItems(room, centers, items, fp);
  }, [room, centers, items, fp]);
  const conflictIds = useMemo(() => new Set(issues.map(i => i.itemId)), [issues]);
  const selectedItem = useMemo(
    () => items.find(i => i.id === selectedId) ?? null,
    [items, selectedId]
  );

  /** « Optimiser » règle le nombre d'arènes sur le maximum possible. */
  const optimize = () => {
    if (!maxLayout) return;
    setArenas(String(Math.max(1, maxLayout.count)));
  };

  const addItem = (kind: ItemKind) => {
    if (!room) return;
    idCounter.current += 1;
    const id = `item-${idCounter.current}`;
    const count = items.filter(i => i.kind === kind).length + 1;
    const label = `${t(KIND_LABEL_KEY[kind])} ${count}`;
    setItems(prev => [...prev, createRoomItem(kind, id, label, room)]);
    setSelectedId(id);
  };

  /** Nom d'une arène de la salle active, affiché sur le plan */
  const setArenaName = (index: number, name: string) =>
    setField('arenaNames')(prev => {
      const next = [...(prev ?? [])];
      next[index] = name;
      return Array.from(next, n => n ?? '');
    });

  /** Rotation d'une arène : lignes de mise en garde, arbitre et assesseurs tournent avec elle */
  const updateArenaRotation = (index: number, f: (current: number) => number) =>
    setField('arenaRotations')(prev => {
      const next = Array.from({ length: Math.max(prev?.length ?? 0, index + 1) }, (_, i) =>
        Number.isFinite(prev?.[i]) ? (prev?.[i] as number) : 0
      );
      next[index] = f(next[index]);
      return next;
    });
  /** Bouton ↻ ou touche R : un pas (quart de tour en Sabre Laser) */
  const rotateArena = (index: number) =>
    updateArenaRotation(index, cur => nextArenaRotation(cur, discipline));
  /** Poignée ronde du plan : rotation libre à la souris */
  const setArenaRotation = (index: number, deg: number, snapDeg?: number) =>
    updateArenaRotation(index, () => snapArenaRotation(deg, discipline, snapDeg));

  /** Menus « Équipement » / « Zone » : élément de base (table, zone bloquée…) ou du catalogue */
  const addFromMenu = (value: string, zone = false) => {
    if (value.startsWith(KIND_OPTION_PREFIX))
      return addItem(value.slice(KIND_OPTION_PREFIX.length) as ItemKind);
    const equipment = (zone ? ROOM_ZONES : ROOM_EQUIPMENT).find(e => e.id === value);
    if (!room || !equipment) return;
    idCounter.current += 1;
    const id = `item-${idCounter.current}`;
    const name = t(`arenaPlanner.${zone ? 'zone' : 'equipment'}_${equipment.id}`);
    const count = items.filter(i => i.label === name || i.label.startsWith(`${name} `)).length;
    const label = count ? `${name} ${count + 1}` : name;
    const item = placeOnFreeSpot(
      createEquipmentItem(equipment, id, label, room),
      items,
      room,
      centers,
      0.5,
      fp
    );
    setItems(prev => [...prev, item]);
    setSelectedId(id);
  };

  const resizeItem = (id: string, w: number, h: number) => {
    if (!room) return;
    setItems(prev => prev.map(i => (i.id === id ? resizeRoomItemAroundCenter(i, w, h, room) : i)));
  };

  const rotateItem = (id: string, deg: number) => {
    if (!room) return;
    setItems(prev => prev.map(i => (i.id === id ? rotateRoomItem(i, deg, room) : i)));
  };

  const rotateSelected = (raw: string) => {
    const value = parseNumber(raw);
    if (value === null || !selectedItem) return;
    rotateItem(selectedItem.id, value);
  };

  const addRoom = () => {
    roomCounter.current += 1;
    const id = `room-${roomCounter.current}`;
    setRooms(prev => {
      const pos = nextRoomPosition(prev);
      return [
        ...prev,
        newRoomPlan(id, `${t('arenaPlanner.room_default')} ${prev.length + 1}`, pos.x, pos.y),
      ];
    });
    setActiveId(id);
    setSelectedId(null);
  };

  const removeRoom = () => {
    if (rooms.length < 2) return;
    const index = rooms.findIndex(r => r.id === plan.id);
    const rest = rooms.filter(r => r.id !== plan.id);
    setRooms(rest);
    setActiveId(rest[Math.max(0, index - 1)].id);
    setSelectedId(null);
  };

  const selectRoom = (id: string) => {
    setActiveId(id);
    setSelectedId(null);
  };

  /** Texte affiché sur l'élément (table, zone…) ; retours à la ligne permis. */
  const editLabel = (value: string) => {
    if (!selectedItem) return;
    setItems(prev => prev.map(i => (i.id === selectedItem.id ? { ...i, label: value } : i)));
  };

  /** Couleur de l'élément sélectionné ; undefined = couleur par défaut */
  const setItemColor = (color?: string) =>
    selectedItem &&
    setItems(prev => prev.map(i => (i.id === selectedItem.id ? withColor(i, color) : i)));

  const removeItem = (id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
    setSelectedId(current => (current === id ? null : current));
  };

  /** Glisser une arène : les arènes voisines et les éléments qui touchent son cercle sont repoussés. */
  const moveArena = (index: number, x: number, y: number) => {
    if (!room || !parsed) return;
    const result = moveArenaWithPush(centers, index, { x, y }, room, parsed.m, items, fp);
    setManual({ key: dimsKey, centers: result.centers });
    setItems(result.items);
  };

  const moveItem = (id: string, x: number, y: number) => {
    if (!room) return;
    setItems(prev => prev.map(i => (i.id === id ? moveRoomItem(i, x, y, room) : i)));
  };

  /** Modification manuelle des champs de l'inspecteur. */
  const editSelected = (field: 'x' | 'y' | 'w' | 'h', raw: string) => {
    const value = parseNumber(raw);
    if (value === null || !room || !selectedItem) return;
    setItems(prev =>
      prev.map(i => {
        if (i.id !== selectedItem.id) return i;
        if (field === 'x') return moveRoomItem(i, value, i.y, room);
        if (field === 'y') return moveRoomItem(i, i.x, value, room);
        if (field === 'w') return resizeRoomItem(i, value, i.heightM, room);
        return resizeRoomItem(i, i.widthM, value, room);
      })
    );
  };

  /** Maximum possible et disposition retenue pour ce maximum. */
  const maxText = (): string => {
    if (!maxLayout) return '';
    return t('arenaPlanner.optimize_result', {
      count: maxLayout.count,
      lattice: t(
        maxLayout.lattice === 'hex' ? 'arenaPlanner.lattice_hex' : 'arenaPlanner.lattice_square'
      ),
    });
  };

  /** Légende de la vue affichée : salle active, ou toutes les salles en vue d'ensemble */
  const legendEntries = overview
    ? buildLegendEntries(
        siteRooms.flatMap(r => r.items),
        t,
        siteRooms.map(r => r.discipline ?? 'laser')
      )
    : buildLegendEntries(items, t, [discipline]);
  const legend = () => (legendOptions.inPdf ? legendEntries : null);

  const legendControls = <ArenaPlanLegendControls entries={legendEntries} {...legendOptions} />;

  /** Texte de l'export de la vue d'ensemble : une ligne par salle. */
  const siteExportText = () => ({
    title: `${t('arenaPlanner.title')} — ${t('arenaPlanner.overview')}`,
    summary: siteRooms.map(r =>
      t('arenaPlanner.overview_room_line', {
        name: r.name,
        width: fmt(r.widthM),
        length: fmt(r.lengthM),
        count: r.centers.length,
      })
    ),
    legendTitle: t('arenaPlanner.legend_title'),
    legend: legend(),
    itemsTitle: t('arenaPlanner.items_title'),
    items: siteRooms.flatMap(r =>
      r.items.map(i => `${r.name} — ${i.label.replace(/\n/g, ' ') || t(KIND_LABEL_KEY[i.kind])}`)
    ),
    note: t(disciplineKey('note', discipline)),
  });

  const exportText = () => {
    if (overview) return siteExportText();
    if (!parsed || !maxLayout || !room) return null;
    return {
      title: `${t('arenaPlanner.title')} — ${plan.name}`,
      summary: [
        t('arenaPlanner.summary_room', { width: fmt(parsed.w), length: fmt(parsed.l) }),
        t('arenaPlanner.summary_arenas_max', { count: centers.length, max: maxLayout.count }),
        maxText(),
      ],
      legendTitle: t('arenaPlanner.legend_title'),
      legend: legend(),
      itemsTitle: t('arenaPlanner.items_title'),
      items: items.map(i =>
        t('arenaPlanner.item_line', {
          label: i.label.replace(/\n/g, ' ') || t(KIND_LABEL_KEY[i.kind]),
          x: fmt(i.x),
          y: fmt(i.y),
          width: fmt(i.widthM),
          height: fmt(i.heightM),
        })
      ),
      note: t(disciplineKey('note', discipline)),
    };
  };

  const runExport = async (kind: 'pdf' | 'png') => {
    const text = exportText();
    if (!svgRef.current || !text) return;
    setExportError('');
    // Nom de fichier : salle active, assaini (#2635)
    const parts = overview ? ['plan-salles'] : ['plan-arenes', rooms.length > 1 ? plan.name : null];
    try {
      const exporter = await import('./arenaPlanner/arenaPlanExport');
      if (kind === 'pdf') {
        await exporter.exportArenaPlanPdf(svgRef.current, text, exportFileName(parts, 'pdf'));
      } else {
        await exporter.exportArenaPlanPng(svgRef.current, exportFileName(parts, 'png'));
      }
    } catch (error) {
      logger.error(LogCategory.BUSINESS, "Export du plan d'arène impossible", error as Error);
      setExportError(t('arenaPlanner.export_error'));
    }
  };

  const selectedAlerts = {
    exit: issues.some(i => i.type === 'exitNotOnWall'),
    blockedArena: issues.some(i => i.type === 'arenaBlocked'),
    blockedOverlap: issues.some(i => i.type === 'overlapsBlocked'),
  };

  const exportButtons = (
    <div className="arena-planner-export" role="group" aria-label={t('arenaPlanner.export_pdf')}>
      <Button
        type="button"
        size="sm"
        variant="primary"
        icon={<FileText size={14} aria-hidden="true" />}
        onClick={() => runExport('pdf')}
      >
        {t('arenaPlanner.export_pdf')}
      </Button>
      <Button
        type="button"
        size="sm"
        icon={<ImageIcon size={14} aria-hidden="true" />}
        onClick={() => runExport('png')}
      >
        {t('arenaPlanner.export_png')}
      </Button>
    </div>
  );

  return (
    <Modal
      title={t('arenaPlanner.title')}
      onClose={onClose}
      size="xl"
      scroll
      closeOnOverlay={false}
      className="arena-planner-modal"
      bodyClassName="arena-planner-body"
    >
      <div className="arena-planner-topbar">
        <div className="arena-planner-tabs" role="group" aria-label={t('arenaPlanner.rooms_title')}>
          {rooms.map(r => (
            <button
              key={r.id}
              type="button"
              className="arena-planner-tab"
              aria-pressed={!overview && r.id === plan.id}
              onClick={() => {
                selectRoom(r.id);
                setOverview(false);
              }}
            >
              {r.name || t('arenaPlanner.room_default')}
            </button>
          ))}
          <button
            type="button"
            className="arena-planner-tab arena-planner-tab-ghost"
            onClick={addRoom}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{t('arenaPlanner.add_room')}</span>
          </button>
          <button
            type="button"
            className="arena-planner-tab arena-planner-tab-ghost arena-planner-tab-danger"
            onClick={removeRoom}
            disabled={rooms.length < 2}
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>{t('arenaPlanner.remove_room')}</span>
          </button>
          <span className="arena-planner-tabs-spacer" />
          {exportButtons}
          <button
            type="button"
            className="arena-planner-tab arena-planner-tab-overview"
            aria-pressed={overview}
            onClick={() => {
              setOverview(v => !v);
              setSelectedId(null);
            }}
          >
            <LayoutGrid size={14} aria-hidden="true" />
            <span>{t('arenaPlanner.overview')}</span>
          </button>
        </div>
        <p className="arena-planner-lead">{t(disciplineKey('hint', discipline))}</p>
      </div>

      {!parsed || !maxLayout || !room ? (
        <p role="alert" className="arena-planner-alert">
          {t('arenaPlanner.invalid')}
        </p>
      ) : null}

      <div className="arena-planner-layout">
        <aside className="arena-planner-sidebar" aria-label={t('arenaPlanner.title')}>
          <Button
            type="button"
            variant="primary"
            className="arena-planner-optimize"
            icon={<Sparkles size={16} aria-hidden="true" />}
            onClick={optimize}
            disabled={!parsed}
            title={t('arenaPlanner.optimize_hint')}
          >
            {t('arenaPlanner.optimize')}
          </Button>

          <RoomPropsPanel
            plan={plan}
            parsed={parsed}
            arenaCount={layout?.arenaCount ?? 0}
            centerCount={centers.length}
            discipline={discipline}
            onField={setField}
            onArenaName={setArenaName}
            onRotateArena={rotateArena}
          />

          <section className="arena-planner-card">
            <label className="arena-planner-check">
              <input type="checkbox" checked={snap} onChange={e => setSnap(e.target.checked)} />
              {t('arenaPlanner.snap')}
            </label>
            <p className="arena-planner-hint">{t('arenaPlanner.snap_hint')}</p>
            {!overview && (
              <>
                <label className="arena-planner-check">
                  <input
                    type="checkbox"
                    checked={showDims}
                    onChange={e => setShowDims(e.target.checked)}
                  />
                  {t('arenaPlanner.dims_option')}
                </label>
                <p className="arena-planner-hint">{t('arenaPlanner.dims_hint')}</p>
              </>
            )}
          </section>

          <ArenaPlanHelp />
        </aside>

        <div className="arena-planner-main">
          {overview ? (
            <>
              <div className="arena-planner-toolbar">
                <p className="arena-planner-hint arena-planner-toolbar-hint">
                  {t('arenaPlanner.overview_hint')}
                </p>
              </div>
              {exportError && (
                <p role="alert" className="arena-planner-alert">
                  {exportError}
                </p>
              )}
              <div className="arena-planner-canvas">
                <SitePlanCanvas
                  rooms={siteRooms}
                  activeId={plan.id}
                  snap={snap}
                  svgRef={svgRef}
                  onSelect={selectRoom}
                  onMove={moveRoom}
                  onOpen={openRoom}
                />
              </div>
              <div className="arena-planner-dock">
                <div className="arena-planner-legend-row">{legendControls}</div>
              </div>
            </>
          ) : parsed && maxLayout && room ? (
            <>
              <div
                className="arena-planner-toolbar"
                role="toolbar"
                aria-label={t('arenaPlanner.tools_hint')}
              >
                <AddItemMenus disabled={!room} onPick={addFromMenu} />
                <Button
                  type="button"
                  size="sm"
                  icon={<Trash2 size={14} aria-hidden="true" />}
                  onClick={() => selectedId && removeItem(selectedId)}
                  disabled={!selectedId}
                >
                  {t('arenaPlanner.remove')}
                </Button>
                <span className="arena-planner-toolbar-spacer" />
                <p role="status" className="arena-planner-status">
                  {maxText()}
                </p>
              </div>

              {(clamped && maxLayout.count > 0) ||
              maxLayout.count === 0 ||
              conflictIds.size > 0 ||
              selectedAlerts.exit ||
              selectedAlerts.blockedArena ||
              selectedAlerts.blockedOverlap ||
              exportError ? (
                <div className="arena-planner-alerts">
                  {clamped && maxLayout.count > 0 ? (
                    <p role="alert" className="arena-planner-alert">
                      {t('arenaPlanner.too_many', { requested: parsed.n, max: maxLayout.count })}
                    </p>
                  ) : null}
                  {maxLayout.count === 0 ? (
                    <p role="alert" className="arena-planner-alert">
                      {t('arenaPlanner.nofit')}
                    </p>
                  ) : null}
                  {conflictIds.size > 0 && (
                    <p role="alert" className="arena-planner-alert">
                      {t('arenaPlanner.conflict')}
                    </p>
                  )}
                  {selectedAlerts.exit && (
                    <p role="alert" className="arena-planner-alert">
                      {t('arenaPlanner.exit_wall')}
                    </p>
                  )}
                  {selectedAlerts.blockedArena && (
                    <p role="alert" className="arena-planner-alert">
                      {t('arenaPlanner.blocked_arena')}
                    </p>
                  )}
                  {selectedAlerts.blockedOverlap && (
                    <p role="alert" className="arena-planner-alert">
                      {t('arenaPlanner.blocked_overlap')}
                    </p>
                  )}
                  {exportError && (
                    <p role="alert" className="arena-planner-alert">
                      {exportError}
                    </p>
                  )}
                </div>
              ) : null}

              <div className="arena-planner-canvas">
                <ArenaPlanCanvas
                  key={plan.id}
                  room={room}
                  discipline={discipline}
                  centers={centers}
                  arenaNames={plan.arenaNames}
                  arenaRotations={plan.arenaRotations}
                  items={items}
                  selectedId={selectedId}
                  conflictIds={conflictIds}
                  snap={snap}
                  showDims={showDims}
                  svgRef={svgRef}
                  onSelect={setSelectedId}
                  onMove={moveItem}
                  onMoveArena={moveArena}
                  onRotateArena={setArenaRotation}
                  onStepArena={rotateArena}
                  onResize={resizeItem}
                  onRotate={rotateItem}
                  onDelete={removeItem}
                />
              </div>

              <div className="arena-planner-dock">
                <ItemInspector
                  item={selectedItem}
                  onLabel={editLabel}
                  onColor={setItemColor}
                  onField={editSelected}
                  onRotate={rotateSelected}
                  onRotate90={() =>
                    selectedItem &&
                    rotateItem(selectedItem.id, (selectedItem.rotationDeg ?? 0) + 90)
                  }
                />
                <div className="arena-planner-legend-row">{legendControls}</div>
                <p className="arena-planner-hint arena-planner-hints">
                  {t('arenaPlanner.tools_hint')} · {t('arenaPlanner.drag_hint')} ·{' '}
                  {t('arenaPlanner.handles_hint')}
                </p>
                <p className="arena-planner-hint arena-planner-hints">
                  {t(disciplineKey('note', discipline))}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </Modal>
  );
};

export default ArenaPlannerModal;
