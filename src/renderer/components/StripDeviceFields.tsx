/**
 * BPM - Escrime - Champs d'une piste de salle (#2570, docs/adr/0023) : libellé, protocole,
 * Cyrano (IPv4, port, version) ou OPP2 (identifiant MQTT), mode. Grille à colonnes fixes
 * (en-tête : StripDeviceFieldsHeader), partagée par le formulaire de la salle
 * (VenueStripsEditor) et la modification d'une ligne du pilotage (VenueStripControlPanel).
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../hooks/useTranslation';
import {
  CYRANO_VERSIONS,
  MAX_OPP2_ID,
  MAX_STRIP_LABEL,
  STRIP_MODES,
  STRIP_PROTOCOLS,
  isIpv4,
  isValidPort,
  type StripEdit,
  type StripMode,
  type StripProtocol,
} from './venueStripsEdit';
import type { CyranoVersion } from '../../shared/types/stripDevice';

/** En-têtes de colonnes, alignés sur StripDeviceFields */
export const StripDeviceFieldsHeader: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="venue-strip-row venue-strip-head" aria-hidden="true">
      <span className="venue-strip-number">{t('venues.col_strip')}</span>
      <span>{t('venues.col_label')}</span>
      <span>{t('venues.col_protocol')}</span>
      <span>{t('venues.col_address')}</span>
      <span>{t('venues.col_port')}</span>
      <span>{t('venues.col_version')}</span>
      <span>{t('venues.col_mode')}</span>
    </div>
  );
};

interface Props {
  number: number;
  edit: StripEdit;
  onChange: (edit: StripEdit) => void;
}

const StripDeviceFields: React.FC<Props> = ({ number: n, edit, onChange }) => {
  const { t } = useTranslation();
  const ipInvalid = edit.ip.trim() !== '' && !isIpv4(edit.ip);
  const set = (patch: Partial<StripEdit>) => onChange({ ...edit, ...patch });
  return (
    <div className="venue-strip-row" role="group" aria-label={t('venues.strip_row', { number: n })}>
      <span className="venue-strip-number">{n}</span>
      <input
        type="text"
        className="form-input"
        value={edit.label}
        maxLength={MAX_STRIP_LABEL}
        placeholder={t('venues.strip_label_placeholder', { number: n })}
        aria-label={t('venues.strip_label', { number: n })}
        onChange={e => set({ label: e.target.value })}
      />
      <select
        className="form-select"
        value={edit.protocol}
        aria-label={t('venues.strip_protocol', { number: n })}
        onChange={e => set({ protocol: e.target.value as StripProtocol })}
      >
        {STRIP_PROTOCOLS.map(p => (
          <option key={p} value={p}>
            {t(`venues.protocol_${p}`)}
          </option>
        ))}
      </select>
      {edit.protocol === 'cyrano' && (
        <>
          <input
            type="text"
            inputMode="decimal"
            className="form-input"
            value={edit.ip}
            placeholder={t('venues.strip_ip_placeholder')}
            aria-label={t('venues.strip_ip', { number: n })}
            aria-invalid={ipInvalid}
            onChange={e => set({ ip: e.target.value })}
          />
          <input
            type="text"
            inputMode="numeric"
            className="form-input"
            value={edit.port}
            placeholder={t('venues.strip_port_placeholder')}
            aria-label={t('venues.strip_port', { number: n })}
            aria-invalid={!isValidPort(edit.port)}
            onChange={e => set({ port: e.target.value })}
          />
          <select
            className="form-select"
            value={edit.version}
            aria-label={t('venues.strip_version', { number: n })}
            onChange={e => set({ version: e.target.value as CyranoVersion })}
          >
            {CYRANO_VERSIONS.map(v => (
              <option key={v} value={v}>
                {v === 'auto' ? t('rsm.cyrano_auto') : v}
              </option>
            ))}
          </select>
        </>
      )}
      {edit.protocol === 'opp2' && (
        // Identifiant OPP2 : colonnes adresse, port et version
        <input
          type="text"
          className="form-input venue-strip-span3"
          value={edit.opp2Id}
          maxLength={MAX_OPP2_ID}
          placeholder={t('venues.strip_opp2_placeholder', { number: n })}
          aria-label={t('venues.strip_opp2_id', { number: n })}
          onChange={e => set({ opp2Id: e.target.value })}
        />
      )}
      {edit.protocol === 'none' ? (
        <span className="venue-strip-span4" />
      ) : (
        <select
          className="form-select"
          value={edit.mode}
          aria-label={t('venues.strip_mode', { number: n })}
          onChange={e => set({ mode: e.target.value as StripMode })}
        >
          {STRIP_MODES.map(m => (
            <option key={m} value={m}>
              {t(`rsm.cyrano_mode_${m}`)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};

export default StripDeviceFields;
