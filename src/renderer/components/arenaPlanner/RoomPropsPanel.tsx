/**
 * BPM - Escrime - Propriétés de la salle du planificateur d'arène (#2075) :
 * nom, dimensions, discipline, nombre / noms / rotation des arènes, disposition.
 * Carte repliable, résumé toujours visible.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { ArenaAlign, ArenaSpacing } from '@shared/domain/arena/arenaPlanner';
import type { ArenaDiscipline } from '@shared/domain/arena/arenaDisciplines';
import { ArenaNamesFields } from './ArenaNamesFields';
import { DisciplineField, disciplineKey } from './DisciplineField';
import type { RoomPlan } from './roomPlans';

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

type Updater<T> = T | ((prev: T) => T);

export interface RoomPropsPanelProps {
  plan: RoomPlan;
  /** Dimensions lues ; null si un champ est invalide */
  parsed: { w: number; l: number } | null;
  /** Nombre d'arènes retenu (après plafonnement au maximum possible) */
  arenaCount: number;
  /** Arènes effectivement posées sur le plan */
  centerCount: number;
  discipline: ArenaDiscipline;
  onField: <K extends keyof RoomPlan>(key: K) => (value: Updater<RoomPlan[K]>) => void;
  onArenaName: (index: number, name: string) => void;
  onRotateArena: (index: number) => void;
}

export const RoomPropsPanel: React.FC<RoomPropsPanelProps> = ({
  plan,
  parsed,
  arenaCount,
  centerCount,
  discipline,
  onField,
  onArenaName,
  onRotateArena,
}) => {
  const { t } = useTranslation();
  return (
    <details className="arena-planner-props" open>
      <summary className="arena-planner-props-summary">
        <span className="arena-planner-props-title">{t('arenaPlanner.props_title')}</span>
        <span className="arena-planner-props-chip">
          {parsed
            ? t('arenaPlanner.props_summary', {
                width: fmt(parsed.w),
                length: fmt(parsed.l),
                count: arenaCount,
              })
            : t('arenaPlanner.invalid')}
        </span>
      </summary>
      <div className="arena-planner-props-body">
        <div className="arena-planner-field">
          <label className="form-label" htmlFor="arena-room-name">
            {t('arenaPlanner.room_name')}
          </label>
          <input
            id="arena-room-name"
            className="form-input"
            type="text"
            value={plan.name}
            onChange={e => onField('name')(e.target.value)}
          />
        </div>
        <fieldset className="arena-planner-group">
          <legend>{t('arenaPlanner.group_dimensions')}</legend>
          <div className="arena-planner-row">
            <div className="arena-planner-field">
              <label className="form-label" htmlFor="arena-width">
                {t('arenaPlanner.width')}
              </label>
              <input
                id="arena-width"
                className="form-input"
                type="text"
                inputMode="decimal"
                value={plan.width}
                onChange={e => onField('width')(e.target.value)}
              />
            </div>
            <div className="arena-planner-field">
              <label className="form-label" htmlFor="arena-length">
                {t('arenaPlanner.length')}
              </label>
              <input
                id="arena-length"
                className="form-input"
                type="text"
                inputMode="decimal"
                value={plan.length}
                onChange={e => onField('length')(e.target.value)}
              />
            </div>
          </div>
          <p className="arena-planner-hint arena-planner-row-hint">
            {t('arenaPlanner.hint_width')}
          </p>
          <div className="arena-planner-field">
            <label className="form-label" htmlFor="arena-margin">
              {t('arenaPlanner.margin')}
            </label>
            <input
              id="arena-margin"
              className="form-input"
              type="text"
              inputMode="decimal"
              value={plan.margin}
              onChange={e => onField('margin')(e.target.value)}
            />
            <p className="arena-planner-hint">{t('arenaPlanner.hint_margin')}</p>
          </div>
        </fieldset>
        <fieldset className="arena-planner-group">
          <legend>{t('arenaPlanner.group_arenas')}</legend>
          <DisciplineField value={discipline} onChange={onField('discipline')} />
          <div className="arena-planner-field">
            <label className="form-label" htmlFor="arena-count">
              {t(disciplineKey('arenas', discipline))}
            </label>
            <input
              id="arena-count"
              className="form-input"
              type="text"
              inputMode="numeric"
              value={plan.arenas}
              onChange={e => onField('arenas')(e.target.value)}
            />
            <p className="arena-planner-hint">{t('arenaPlanner.hint_arenas')}</p>
          </div>
          <ArenaNamesFields
            count={centerCount}
            names={plan.arenaNames ?? []}
            onChange={onArenaName}
            rotations={plan.arenaRotations}
            onRotate={onRotateArena}
          />
          <div className="arena-planner-row">
            <div className="arena-planner-field">
              <label className="form-label" htmlFor="arena-spacing">
                {t('arenaPlanner.spacing')}
              </label>
              <select
                id="arena-spacing"
                className="form-input"
                value={plan.spacing}
                onChange={e => onField('spacing')(e.target.value as ArenaSpacing)}
              >
                <option value="packed">{t('arenaPlanner.spacing_packed')}</option>
                <option value="spread">{t('arenaPlanner.spacing_spread')}</option>
              </select>
            </div>
            <div className="arena-planner-field">
              <label className="form-label" htmlFor="arena-align">
                {t('arenaPlanner.align')}
              </label>
              <select
                id="arena-align"
                className="form-input"
                value={plan.align}
                onChange={e => onField('align')(e.target.value as ArenaAlign)}
              >
                <option value="left">{t('arenaPlanner.align_left')}</option>
                <option value="center">{t('arenaPlanner.align_center')}</option>
                <option value="right">{t('arenaPlanner.align_right')}</option>
              </select>
            </div>
          </div>
          <p className="arena-planner-hint arena-planner-row-hint">
            {t('arenaPlanner.hint_spacing')} {t('arenaPlanner.hint_align')}
          </p>
        </fieldset>
      </div>
    </details>
  );
};

export default RoomPropsPanel;
