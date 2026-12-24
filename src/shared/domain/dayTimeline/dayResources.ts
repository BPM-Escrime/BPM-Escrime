/**
 * BPM - Escrime - Vue « Ressources » de l'onglet Salle (#2474, docs/adr/0111) : état des arbitres
 * et des pistes d'une journée à un instant, arbitres proposés pour une rencontre sans principal.
 * Règles pures : le moteur lit les faits, heure fournie par l'appelant.
 * Licensed under GPL-3.0
 */
import type { Weapon } from '../../types';
import type {
  DayReferee,
  DayRefereeAssignment,
  DayResourceRefereeState,
  DayResources,
  DayResourceTarget,
  DayStripStatus,
  DayUnavailability,
} from '../../types/eventDay';
import { isAvailable } from '../availability/availability';
import { poolFencing, type RefereeFencing } from './dayPeople';
import { shortName } from '../fencers/personIdentity';

/** Rencontre d'une piste sans arbitre principal */
export type UnrefereedBout = Pick<DayResourceTarget, 'poolNumber' | 'matchId' | 'splitStrip'>;

export interface DayResourceFacts {
  now: number;
  referees: ReadonlyArray<DayReferee>;
  assignments: ReadonlyArray<DayRefereeAssignment>;
  windows: ReadonlyArray<DayUnavailability>;
  /** Créneaux de tireur des arbitres de la journée (docs/adr/0071 §4) */
  fencing: ReadonlyArray<RefereeFencing>;
  /** Matchs terminés où un arbitre du groupe était principal */
  refereed: ReadonlyArray<{ dayRefereeId: string; end: number | null }>;
  strips: ReadonlyArray<DayStripStatus>;
  /** Rencontre sans principal, par numéro de piste */
  unrefereed: ReadonlyMap<number, UnrefereedBout>;
  weapons: Readonly<Record<string, Weapon>>;
  /** Épreuve → arbitre du groupe → fiche d'arbitre de l'épreuve */
  links: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** Priorité : occupé, absent, en pause, tireur, libre (docs/adr/0111 §2) */
function refereeState(facts: DayResourceFacts, id: string, busy: boolean): DayResourceRefereeState {
  if (busy) return 'busy';
  const current = facts.windows.filter(
    w =>
      w.resource === 'referee' && w.dayRefereeId === id && !isAvailable([w], facts.now, facts.now)
  );
  if (current.some(w => w.reason !== 'break')) return 'absent';
  if (current.length > 0) return 'break';
  // Créneaux de poule seuls : le tableau reste une alerte (docs/adr/0071 §4)
  const fences = poolFencing(facts.fencing).some(
    f => f.refereeId === id && f.start <= facts.now && facts.now < f.end
  );
  return fences ? 'fencing' : 'free';
}

export function dayResourcesOf(facts: DayResourceFacts): DayResources {
  const referees = facts.referees.map(r => {
    const assignments = facts.assignments.filter(a => a.dayRefereeId === r.id);
    const done = facts.refereed.filter(m => m.dayRefereeId === r.id);
    const ends = done.map(m => m.end).filter((t): t is number => t !== null);
    return {
      id: r.id,
      name: shortName(r),
      ...(r.club ? { club: r.club } : {}),
      weapons: [...r.weapons],
      state: refereeState(facts, r.id, assignments.length > 0),
      assignments: assignments.map(a => ({
        competitionId: a.competitionId,
        competitionTitle: a.competitionTitle,
        kind: a.kind,
        number: a.number,
        strip: a.strip,
      })),
      matchesRefereed: done.length,
      lastMatchEnd: ends.length > 0 ? new Date(Math.max(...ends)).toISOString() : null,
    };
  });

  const strips = facts.strips.map(s => {
    const closed = facts.windows.some(
      w => w.resource === 'strip' && w.strip === s.strip && !isAvailable([w], facts.now, facts.now)
    );
    const bout = facts.unrefereed.get(s.strip);
    let target: DayResourceTarget | null = null;
    if (bout && s.competitionId) {
      const competitionId = s.competitionId;
      const weapon = facts.weapons[competitionId];
      const linked = facts.links[competitionId] ?? {};
      target = {
        ...bout,
        competitionId,
        candidates: facts.referees.flatMap((r, i) =>
          referees[i].state === 'free' &&
          linked[r.id] &&
          weapon &&
          (r.weapons.length === 0 || r.weapons.includes(weapon))
            ? [{ refereeId: linked[r.id], name: referees[i].name }]
            : []
        ),
      };
    }
    return {
      strip: s.strip,
      // Une rencontre en cours se voit même sur une piste déclarée hors service
      state: !s.free ? ('busy' as const) : closed ? ('out_of_service' as const) : ('free' as const),
      competitionId: s.competitionId,
      competitionTitle: s.competitionTitle,
      kind: s.kind,
      number: s.number,
      target,
    };
  });

  return { referees, strips };
}
