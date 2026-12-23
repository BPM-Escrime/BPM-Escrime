/**
 * BPM - Escrime - Mannequin des zones du corps touchées (Mode Club, docs/adr/0055).
 * Zones saisies (bras, jambe, main, manche du sabre, tête, tronc) ; avant-bras, cuisse et pied
 * (retirés de la saisie, ADR-0058) seulement si l'historique en contient. Intensité
 * proportionnelle au nombre de touches. `variant` : « given » (touches portées, rouge) ou « received » (reçues, bleu).
 * Licensed under GPL-3.0
 */

import React from 'react';
import { translateStatic } from '../../contexts/TranslationContext';
import { BODY_ZONE_CODES, BODY_ZONE_LEGACY_CODES } from '../../../shared/domain/club/bodyZones';
import type { BodyZoneCode, BodyZoneCounts } from '../../../shared/types/club';

export type BodyFigureVariant = 'given' | 'received';

interface Props {
  counts: BodyZoneCounts;
  label?: string;
  variant?: BodyFigureVariant;
  /** Arme olympique : pas de manche du sabre, sauf si l'historique en contient (#2522) */
  olympic?: boolean;
}

/** Formes du mannequin (viewBox 100 × 155), une ou deux par zone (gauche / droite) */
const SHAPES: ReadonlyArray<{
  zone: BodyZoneCode;
  tag: 'circle' | 'rect' | 'ellipse';
  attrs: Record<string, number>;
}> = [
  { zone: 'T', tag: 'circle', attrs: { cx: 50, cy: 14, r: 11 } },
  { zone: 'R', tag: 'rect', attrs: { x: 35, y: 28, width: 30, height: 44, rx: 8 } },
  { zone: 'B', tag: 'rect', attrs: { x: 19, y: 30, width: 12, height: 28, rx: 6 } },
  { zone: 'B', tag: 'rect', attrs: { x: 69, y: 30, width: 12, height: 28, rx: 6 } },
  { zone: 'A', tag: 'rect', attrs: { x: 17, y: 60, width: 11, height: 26, rx: 5 } },
  { zone: 'A', tag: 'rect', attrs: { x: 72, y: 60, width: 11, height: 26, rx: 5 } },
  { zone: 'M', tag: 'ellipse', attrs: { cx: 22.5, cy: 92, rx: 6, ry: 7 } },
  { zone: 'M', tag: 'ellipse', attrs: { cx: 77.5, cy: 92, rx: 6, ry: 7 } },
  { zone: 'C', tag: 'rect', attrs: { x: 35, y: 74, width: 14, height: 34, rx: 6 } },
  { zone: 'C', tag: 'rect', attrs: { x: 51, y: 74, width: 14, height: 34, rx: 6 } },
  { zone: 'J', tag: 'rect', attrs: { x: 36, y: 110, width: 12, height: 32, rx: 5 } },
  { zone: 'J', tag: 'rect', attrs: { x: 52, y: 110, width: 12, height: 32, rx: 5 } },
  { zone: 'P', tag: 'rect', attrs: { x: 33, y: 144, width: 16, height: 8, rx: 3 } },
  { zone: 'P', tag: 'rect', attrs: { x: 51, y: 144, width: 16, height: 8, rx: 3 } },
  { zone: 'H', tag: 'rect', attrs: { x: 84, y: 86, width: 10, height: 5, rx: 2 } },
];

/** Zones montrées : toutes, sauf une zone retirée de la saisie jamais touchée */
export function shownBodyZones(counts: BodyZoneCounts, olympic = false): BodyZoneCode[] {
  return BODY_ZONE_CODES.filter(
    z => counts[z] > 0 || !(BODY_ZONE_LEGACY_CODES.includes(z) || (olympic && z === 'H'))
  );
}

const BASE_FILL = '#e5e7eb';
const RGB: Record<BodyFigureVariant, string> = { given: '220,38,38', received: '37,99,235' };

/** Couleur d'une zone : gris si aucune touche, sinon teinte proportionnelle au maximum */
export function bodyZoneFill(count: number, max: number, variant: BodyFigureVariant): string {
  if (count <= 0 || max <= 0) return BASE_FILL;
  const alpha = 0.2 + 0.8 * (count / max);
  return `rgba(${RGB[variant]},${alpha.toFixed(2)})`;
}

/** Zone la plus touchée (égalité : première dans l'ordre du mannequin), null si aucune */
export function mostTouchedZone(counts: BodyZoneCounts): BodyZoneCode | null {
  let best: BodyZoneCode | null = null;
  for (const z of BODY_ZONE_CODES) {
    if (counts[z] > 0 && (best === null || counts[z] > counts[best])) best = z;
  }
  return best;
}

export const BodyZoneFigure: React.FC<Props> = ({ counts, label, variant = 'given', olympic }) => {
  const max = Math.max(0, ...BODY_ZONE_CODES.map(z => counts[z]));
  const total = BODY_ZONE_CODES.reduce((n, z) => n + counts[z], 0);
  const most = mostTouchedZone(counts);
  const shown = shownBodyZones(counts, olympic);

  return (
    <div className={`touch-zones touch-zones--${variant}`}>
      {label && <div className="touch-zones__label">{label}</div>}
      <svg
        viewBox="0 0 100 155"
        width="100"
        height="155"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`${label ? label + ' — ' : ''}${shown.map(z => `${z}=${counts[z]}`).join(' ')}`}
      >
        {SHAPES.filter(sh => shown.includes(sh.zone)).map((sh, i) =>
          React.createElement(sh.tag, {
            key: i,
            ...sh.attrs,
            fill: bodyZoneFill(counts[sh.zone], max, variant),
            stroke: '#9ca3af',
            strokeWidth: 0.5,
          })
        )}
      </svg>

      <div className="touch-zones__legend">
        {shown.map(z => (
          <div key={z} className="zone-legend">
            <div className="zone-legend__count">{counts[z]}</div>
            <div className="zone-legend__name">{translateStatic(`bodyZone.${z}`)}</div>
          </div>
        ))}
      </div>
      {total > 0 && most && (
        <div className="touch-zones__total">
          {translateStatic('clubStats.body_zone_most', {
            zone: translateStatic(`bodyZone.${most}`),
            count: counts[most],
          })}
        </div>
      )}
    </div>
  );
};
