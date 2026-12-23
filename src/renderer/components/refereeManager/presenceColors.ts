/**
 * BPM - Escrime - Couleurs de présence des arbitres
 * Licensed under GPL-3.0
 */

import type { RefereePresence } from '../../../shared/utils/refereeStats';

export const PRESENCE_COLORS: Record<RefereePresence, string> = {
  not_checked_in: '#9ca3af',
  checked_in: '#166534',
  busy: '#b45309',
  free: '#166534',
};
