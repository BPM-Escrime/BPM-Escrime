/**
 * BPM - Escrime - Note d'un critère au doigt (docs/adr/0127 § 10) : un bouton par note possible du
 * profil (0 au maximum, au pas du règlement, 1 sans pas). Un second appui retire la note. Aucune
 * règle de calcul ici.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Button } from '../common/Button';

interface Props {
  name: string;
  max: number;
  step?: number;
  value: number | null;
  busy: boolean;
  onPick: (value: number | null) => void;
  /** Saisie libre placée après les boutons */
  children?: React.ReactNode;
}

const CriteriaMarks: React.FC<Props> = ({ name, max, step, value, busy, onPick, children }) => (
  <div className="artistic-criterion" role="group" aria-label={name}>
    <span className="artistic-field-label" aria-hidden="true">
      {name}
    </span>
    <div className="artistic-marks">
      {Array.from({ length: Math.floor(max / (step ?? 1)) + 1 }, (_, i) => i * (step ?? 1)).map(
        v => (
          <Button
            key={v}
            className="artistic-mark"
            variant={value === v ? 'primary' : 'secondary'}
            aria-pressed={value === v}
            disabled={busy}
            onClick={() => onPick(value === v ? null : v)}
          >
            {v}
          </Button>
        )
      )}
      {children}
    </div>
  </div>
);

export default CriteriaMarks;
