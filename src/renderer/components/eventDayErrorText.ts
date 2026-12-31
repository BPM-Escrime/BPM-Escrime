import { ApiError } from '../../shared/api/client';

/** Refus des journées traduits (clés `apiError.<code>`, ADR-0009) ; sinon le message du moteur */
export function eventDayErrorText(e: unknown, t: (key: string) => string): string {
  if (e instanceof ApiError && (e.code === 'invalid_date' || e.code.startsWith('day_split_')))
    return t(`apiError.${e.code}`);
  return e instanceof Error ? e.message : String(e);
}
