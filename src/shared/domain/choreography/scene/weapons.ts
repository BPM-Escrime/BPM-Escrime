/**
 * BPM - Escrime - Dessin de chaque arme (docs/adr/0123 § « Apparence ») : le même en perspective,
 * en vue de dessus et sur les vignettes. Cotes en centimètres. Pur.
 * Licensed under GPL-3.0
 */
import type { WeaponKind } from '../choreography.types';
import { vec, type Vec3 } from './geometry';

export interface WeaponStyle {
  /** Épaisseur de la lame */
  width: number;
  /** Rayon de la garde, 0 : aucune */
  guard: number;
  /** Demi-longueur des quillons, 0 : aucun */
  quillon: number;
}

export const WEAPON_STYLES: Readonly<Record<WeaponKind, WeaponStyle>> = {
  none: { width: 0, guard: 0, quillon: 0 },
  saber: { width: 2.2, guard: 6, quillon: 0 },
  staffSaber: { width: 2.2, guard: 0, quillon: 0 },
  sword: { width: 2.2, guard: 5, quillon: 10 },
  dagger: { width: 3.4, guard: 3, quillon: 5 },
  staff: { width: 4.5, guard: 0, quillon: 0 },
  other: { width: 3, guard: 4, quillon: 0 },
};

/** Bouts des quillons : perpendiculaires à la lame et à la verticale */
export function quillons(base: Vec3, tip: Vec3, halfCm: number): [Vec3, Vec3] {
  const x = tip.x - base.x;
  const y = tip.y - base.y;
  const flat = Math.hypot(x, y);
  const side = flat > 1 ? vec(-y / flat, x / flat, 0) : vec(1, 0, 0);
  const out = (k: number) => vec(base.x + side.x * k, base.y + side.y * k, base.z);
  return [out(-halfCm), out(halfCm)];
}
