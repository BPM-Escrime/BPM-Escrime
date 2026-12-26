/**
 * Message d'un refus du Mode Club à l'écran (#2383, docs/adr/0009) : `license_duplicate` traduit,
 * les autres gardent le message du moteur.
 * Licensed under GPL-3.0
 */
import { ApiError } from '../../../shared/api/client';

export function clubErrorText(e: unknown, t: (key: string) => string): string {
  if (e instanceof ApiError && e.code === 'license_duplicate') return t(`apiError.${e.code}`);
  return e instanceof Error ? e.message : String(e);
}
