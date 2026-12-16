/**
 * BPM - Escrime - Refus d'une affectation d'arbitre, traduits (docs/adr/0009, 0084 §6)
 * Codes du catalogue connus : texte de la langue (clés `apiError.<code>`) ; sinon le message du moteur.
 * Licensed under GPL-3.0
 */

/** Refus connus traduits (clés statiques) */
const KEYS = {
  referee_already_assigned: 'apiError.referee_already_assigned',
} as const;

/** Critères de neutralité d'un conflit signalé, traduits (clés statiques) */
export const REASON_KEYS = {
  club: 'refereeManager.reason_club',
  nationality: 'refereeManager.reason_nationality',
  region: 'refereeManager.reason_region',
} as const;

export function refereeErrorMessage(e: unknown, t: (key: string) => string): string {
  const code = (e as { code?: string } | null)?.code;
  if (typeof code === 'string' && code in KEYS) return t(KEYS[code as keyof typeof KEYS]);
  return (e as Error | null)?.message ?? String(code ?? 'internal');
}
