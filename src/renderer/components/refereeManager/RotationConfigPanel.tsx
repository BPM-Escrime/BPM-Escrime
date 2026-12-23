/**
 * BPM - Escrime - Réglages d'affectation des arbitres
 * Licensed under GPL-3.0
 */

import React from 'react';
import { SMALL_INPUT, FLEX_GAP } from '../refereeManager.styles';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  config: RefereeManagerState['config'];
  setConfig: RefereeManagerState['setConfig'];
  neutrality: RefereeManagerState['neutrality'];
  setNeutrality: RefereeManagerState['setNeutrality'];
  saveRefereeing: RefereeManagerState['saveRefereeing'];
}

export const RotationConfigPanel: React.FC<Props> = ({
  config,
  setConfig,
  neutrality,
  setNeutrality,
  saveRefereeing,
}) => {
  const { t } = useTranslation();
  return (
    <div className="is-4485f4">
      <h3 className="is-a90b40">{t('refereeManager.rotation_config')}</h3>
      <div className="is-1c64c7">
        <label style={FLEX_GAP}>
          <input
            type="checkbox"
            checked={config.avoidSameClub}
            onChange={e => {
              setConfig({ ...config, avoidSameClub: e.target.checked });
              saveRefereeing({ neutrality: { club: e.target.checked } });
            }}
          />
          {t('refereeManager.avoid_club')}
        </label>
        <label style={FLEX_GAP}>
          <input
            type="checkbox"
            checked={neutrality.nationality}
            onChange={e => {
              setNeutrality({ ...neutrality, nationality: e.target.checked });
              saveRefereeing({ neutrality: { nationality: e.target.checked } });
            }}
          />
          {t('refereeManager.neutral_nationality')}
        </label>
        <label style={FLEX_GAP}>
          <input
            type="checkbox"
            checked={neutrality.region}
            onChange={e => {
              setNeutrality({ ...neutrality, region: e.target.checked });
              saveRefereeing({ neutrality: { region: e.target.checked } });
            }}
          />
          {t('refereeManager.neutral_region')}
        </label>
        <label style={FLEX_GAP}>
          <input
            type="checkbox"
            checked={config.balanceAssignment}
            onChange={e => {
              setConfig({ ...config, balanceAssignment: e.target.checked });
              saveRefereeing({ balance: e.target.checked });
            }}
          />
          {t('refereeManager.balance')}
        </label>
        <label style={{ ...FLEX_GAP, whiteSpace: 'nowrap' }}>
          {t('refereeManager.max_consecutive')}
          <input
            type="number"
            value={config.maxConsecutiveMatches}
            onChange={e => {
              const n = parseInt(e.target.value) || 3;
              setConfig({ ...config, maxConsecutiveMatches: n });
              saveRefereeing({ maxConsecutiveMatches: Math.min(20, Math.max(1, n)) });
            }}
            style={{ ...SMALL_INPUT, width: '48px', marginLeft: 0, flexShrink: 0 }}
            min="1"
            max="10"
          />
        </label>
        <label style={{ ...FLEX_GAP, whiteSpace: 'nowrap' }}>
          {t('refereeManager.min_rest')}
          <input
            type="number"
            value={config.minRestTimeMinutes}
            onChange={e => {
              const n = parseInt(e.target.value) || 15;
              setConfig({ ...config, minRestTimeMinutes: n });
              saveRefereeing({ minRestTimeMinutes: Math.min(240, Math.max(0, n)) });
            }}
            style={{ ...SMALL_INPUT, width: '48px', marginLeft: 0, flexShrink: 0 }}
            min="0"
            max="60"
          />
        </label>
      </div>
    </div>
  );
};
