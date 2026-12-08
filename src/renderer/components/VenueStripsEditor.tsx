/**
 * BPM - Escrime - Pistes d'une salle : libellé et appareil de piste (#1880, docs/adr/0023)
 * Cyrano (IPv4, port, version) ou OPP2 (identifiant MQTT), mode. Déclaré une fois sur la salle,
 * repris par toutes les épreuves et journées qui s'y tiennent. Champs : StripDeviceFields.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { HINT } from './settingsModal.styles';
import type { VenueStrip } from '../../shared/types/appSettings';
import { stripToEdit, type StripEdit } from './venueStripsEdit';
import StripDeviceFields, { StripDeviceFieldsHeader } from './StripDeviceFields';

interface Props {
  /** Pistes de la salle redimensionnées (numéros 1…n) */
  strips: VenueStrip[];
  edits: Record<number, StripEdit>;
  onChange: (number: number, edit: StripEdit) => void;
}

const VenueStripsEditor: React.FC<Props> = ({ strips, edits, onChange }) => {
  const { t } = useTranslation();
  return (
    <details className="venue-strips-editor" open>
      <summary>{t('venues.strips_title')}</summary>
      <p style={HINT}>{t('venues.strips_hint')}</p>
      <div className="venue-strips-grid">
        <StripDeviceFieldsHeader />
        {strips.map(strip => (
          <StripDeviceFields
            key={strip.number}
            number={strip.number}
            edit={edits[strip.number] ?? stripToEdit(strip)}
            onChange={edit => onChange(strip.number, edit)}
          />
        ))}
      </div>
    </details>
  );
};

export default VenueStripsEditor;
