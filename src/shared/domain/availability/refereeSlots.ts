/**
 * BPM - Escrime - Arbitres absents d'un créneau d'arbitrage (#2700, docs/adr/0068, RG-A04) : même
 * règle pour la commande d'affectation (moteur) et l'affectation de l'écran (RefereeManager).
 * Pur : heure et durées de référence fournies par l'appelant.
 * Licensed under GPL-3.0
 */
import type { DurationSources } from '../durations/matchDurations';
import { unitMs } from '../planning/unitDuration';
import { absentReferees, slotDurationMs, type WindowLike } from './availability';

/** Épreuve vue par le créneau : arme, sexe, catégorie, scores (durée de référence, #1965) */
export interface SlotCompetition {
  id: string;
  weapon: unknown;
  gender?: unknown;
  category?: unknown;
  poolMaxScore?: number;
  tableauMaxScore?: number;
}

/** Créneau d'arbitrage */
export interface RefereeSlot {
  matches: number;
  kind: 'pool' | 'tableau';
}

/**
 * Créneau d'une affectation automatique : la plus grande des poules à affecter (nombre de matchs
 * de chacune) ; sans poule, un match de tableau. Commande `assignReferees` et écran
 * (RefereeManager) : mêmes poules, même créneau, mêmes arbitres écartés.
 */
export function slotOfPools(poolMatchCounts: readonly number[]): RefereeSlot {
  const matches = Math.max(0, ...poolMatchCounts);
  return matches > 0 ? { matches, kind: 'pool' } : { matches: 1, kind: 'tableau' };
}

/**
 * Arbitres indisponibles sur [now, now + matchs × durée unitaire[ : pas encore arrivés, partis
 * avant la fin estimée, en pause pendant le créneau.
 */
export function absentForSlot(
  windowsByReferee: Readonly<Record<string, readonly WindowLike[]>>,
  comp: SlotCompetition,
  slot: RefereeSlot,
  now: number,
  durations?: DurationSources
): Set<string> {
  if (Object.keys(windowsByReferee).length === 0) return new Set();
  const unit = unitMs(
    {
      id: comp.id,
      weapon: String(comp.weapon ?? ''),
      gender: comp.gender != null ? String(comp.gender) : undefined,
      category: comp.category != null ? String(comp.category) : undefined,
      fencers: 0,
      scratchAt: now,
      poolMaxScore: comp.poolMaxScore,
      tableauMaxScore: comp.tableauMaxScore,
    },
    slot.kind,
    durations
  );
  return absentReferees(windowsByReferee, now, now + slotDurationMs(slot.matches, unit));
}

/** Cause d'un arbitre écarté d'un créneau : présence (ADR-0068) ou poule où il tire (ADR-0071 §4) */
export type AbsenceCause = 'presence' | 'fencing';

/**
 * Arbitres absents du créneau avec leur cause (docs/adr/0071 §4) : « fencing » seulement quand
 * aucune fenêtre de présence (arrivée, départ, pause, autre) ne l'écarte déjà ; sinon « presence ».
 */
export function absenceCausesForSlot(
  windowsByReferee: Readonly<Record<string, readonly (WindowLike & { reason?: string })[]>>,
  comp: SlotCompetition,
  slot: RefereeSlot,
  now: number,
  durations?: DurationSources
): Map<string, AbsenceCause> {
  const all = absentForSlot(windowsByReferee, comp, slot, now, durations);
  const presence = absentForSlot(
    Object.fromEntries(
      Object.entries(windowsByReferee).map(([id, ws]) => [
        id,
        ws.filter(w => w.reason !== 'fencing'),
      ])
    ),
    comp,
    slot,
    now,
    durations
  );
  return new Map([...all].map(id => [id, presence.has(id) ? 'presence' : 'fencing']));
}
