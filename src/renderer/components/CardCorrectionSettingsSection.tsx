/**
 * BPM - Escrime - Paramètres → Arbitrage : correction d'un carton par l'arbitre
 * (réglage du poste `cardCorrection`, docs/adr/0104 § 8), toutes armes et saisies distantes.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { StationToggle } from './LaserSettingsSection';

export const CardCorrectionSettingsSection: React.FC = () => (
  <StationToggle
    settingKey="cardCorrection"
    defaultOn
    titleKey="settings.card_correction_title"
    hintKey="settings.card_correction_hint"
    enableKey="settings.card_correction_enable"
  />
);

export default CardCorrectionSettingsSection;
