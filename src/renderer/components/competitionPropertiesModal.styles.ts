/**
 * BPM - Escrime - Styles statiques de CompetitionPropertiesModal
 * Constantes au niveau module (références stables) pour les styles répétés.
 * Licensed under GPL-3.0
 */

import type { CSSProperties } from 'react';

export const HINT: CSSProperties = { color: '#6b7280', fontSize: '0.75rem' };
export const HINT_INDENT: CSSProperties = {
  color: '#6b7280',
  fontSize: '0.75rem',
  marginLeft: '1.5rem',
};

export const CHECK_LABEL_SM: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.5rem',
  cursor: 'pointer',
};

export const FIELD_LABEL: CSSProperties = {
  display: 'block',
  marginBottom: '0.4rem',
  fontSize: '0.875rem',
};

export const MR: CSSProperties = { marginRight: '0.5rem' };
export const SM: CSSProperties = { fontSize: '0.875rem' };
export const GRID2: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: '1rem',
};
