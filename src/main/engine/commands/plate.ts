/**
 * BPM - Escrime - Consolante côté moteur (docs/adr/0078) : réglage du tableau joué, entrants
 * lus dans l'état (dernier tour de poules, classement général, tireurs retirés). Le moteur seul
 * la crée (ADR-0078 amendée le 2026-12-14) ; règles : shared/domain/tableau/plate.
 * Licensed under GPL-3.0
 */
import type { Competition, Fencer, Pool, PoolRanking } from '../../../shared/types';
import { tableauPlateOf } from '../../../shared/domain/formula/formulaV2';
import { filterSplitGroup } from '../../../shared/domain/ranking/splitGroups';
import { isWithdrawn } from '../../../shared/domain/fencers/fencerStatus';
import {
  poolEliminated,
  type PlateSettings,
  type PlateTableau,
} from '../../../shared/domain/tableau/plate';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import type { CommandContext } from './context';
import { closedStagesOf } from './directEntries';
import { splitCriteria, type TableauSlot } from './groupTableaux';

/** Ce que settleBracket lit pour tenir la consolante d'un tableau */
export interface PlateInput {
  /** Réglage du tableau joué ; undefined : pas de consolante */
  settings: PlateSettings | undefined;
  /** Consolante déjà construite */
  current: PlateTableau | null;
  /** Éliminés des poules absents du tableau `main`, dans l'ordre du classement général */
  eliminated: (main: TableauMatch[]) => Fencer[];
  /** Groupe d'un tableau séparé (identifiants préfixés), null sinon (docs/adr/0024) */
  group: string | null;
}

const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Entrées de la consolante du tableau `slot` */
export function plateInput(
  ctx: CommandContext,
  comp: Competition,
  session: Record<string, unknown>,
  slot: Pick<TableauSlot, 'group' | 'atRoot'> & { plate?: PlateTableau | null }
): PlateInput {
  const settings = tableauPlateOf(comp.settings, closedStagesOf(session));
  const group = slot.group && !slot.atRoot ? slot.group : null;
  let cache: { withdrawn: Set<string> } | null = null;
  const withdrawn = () =>
    (cache ??= {
      withdrawn: new Set(
        ctx.db
          .getFencersByCompetition(comp.id)
          .filter(f => isWithdrawn(f))
          .map(f => f.id)
      ),
    }).withdrawn;
  return {
    settings,
    current: slot.plate ?? null,
    group,
    eliminated: main => {
      if (!settings || settings.entrants === 'firstRound') return [];
      const overall = filterSplitGroup(
        list<PoolRanking>(session.overallRanking),
        splitCriteria(comp),
        slot.group,
        undefined
      );
      const lastRound = new Set(
        list<Pool>(session.pools).flatMap(p => list<Fencer>(p.fencers).map(f => f.id))
      );
      return poolEliminated(overall, lastRound, main, id => withdrawn().has(id));
    },
  };
}
