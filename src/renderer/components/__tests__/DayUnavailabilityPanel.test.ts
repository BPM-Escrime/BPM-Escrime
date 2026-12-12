/**
 * Texte de présence d'un arbitre de la journée (#2700, docs/adr/0068 §1) : arrivée, départ,
 * pauses, en heure locale ; affiché par la gestion des arbitres et la préparation des poules.
 */
import { describe, it, expect } from 'vitest';
import { presenceText } from '../DayUnavailabilityPanel';
import { frT } from '../../testUtils/i18nMock';
import type { DayUnavailability } from '../../../shared/types/eventDay';

const at = (h: number, m = 0) => new Date(2026, 11, 12, h, m).toISOString();
const w = (
  reason: DayUnavailability['reason'],
  start: string | null,
  end: string | null
): DayUnavailability => ({
  id: reason,
  eventDayId: 'd1',
  resource: 'referee',
  dayRefereeId: 'dr1',
  strip: null,
  start,
  end,
  reason,
  createdAt: '',
  updatedAt: '',
});

describe('presenceText', () => {
  it('sans fenêtre : rien', () => {
    expect(presenceText([], frT)).toBeNull();
  });

  it('arrivée, départ et pause, dans cet ordre', () => {
    expect(
      presenceText(
        [
          w('break', at(12, 30), at(13, 15)),
          w('departure', at(17), null),
          w('arrival', null, at(9)),
        ],
        frT
      )
    ).toBe('Arrive à 09:00 · Part à 17:00 · Indisponible 12:30–13:15');
  });

  it('départ seul', () => {
    expect(presenceText([w('departure', at(16, 45), null)], frT)).toBe('Part à 16:45');
  });

  it('arbitre qui tire : fenêtre d’indisponibilité, échauffement compris, et motif (docs/adr/0071 §4)', () => {
    expect(presenceText([w('fencing', at(10, 40), at(12))], frT)).toBe(
      'Indisponible 10:40–12:00 (tire)'
    );
  });
});
