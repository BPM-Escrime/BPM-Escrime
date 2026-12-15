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
  plateStarted,
  syncPlate,
  takesFirstRoundLosers,
  type PlateSettings,
  type PlateTableau,
} from '../../../shared/domain/tableau/plate';
import type { ConsolationBracket, TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { CommandError, type CommandContext } from './context';
import { bracketMatchView } from './sessionView';
import type { MatchListItem } from './sport';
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

/**
 * Consolante au tirage du tableau : celle des éliminés des poules est construite tout de suite ;
 * celle des perdants du premier tour attend la fin de ce tour (settleBracket)
 */
export function drawnPlate(
  ctx: CommandContext,
  comp: Competition,
  session: Record<string, unknown>,
  group: string | null,
  matches: TableauMatch[]
): PlateTableau | null {
  const input = plateInput(ctx, comp, session, { group, atRoot: !group, plate: null });
  return syncPlate(null, input.settings, matches, input.eliminated(matches), input.group);
}

/** Tableau principal, tableau de classement (« toutes les places ») ou consolante du match */
export function locateBracketMatch(
  main: TableauMatch[],
  brackets: ConsolationBracket[],
  matchId: string,
  plate: PlateTableau | null
): { list: TableauMatch[]; bracket: ConsolationBracket | null; inPlate: boolean } {
  if (main.some(m => m.id === matchId)) return { list: main, bracket: null, inPlate: false };
  const bracket = brackets.find(b => b.matches.some(m => m.id === matchId));
  if (bracket) return { list: bracket.matches, bracket, inPlate: false };
  return { list: plate!.matches, bracket: null, inPlate: true };
}

/** Matchs de la consolante pour listMatches : comme ceux du tableau, `bracket` « Consolante » */
export function plateMatchItems(
  slots: ReadonlyArray<{ plate: PlateTableau | null }>
): MatchListItem[] {
  return slots
    .flatMap(s => s.plate?.matches ?? [])
    .filter(m => !m.isBye)
    .map(m => {
      const v = bracketMatchView(m);
      return {
        matchId: m.id,
        kind: 'bracket',
        poolNumber: null,
        round: m.round,
        fencerA: v.fencerA,
        fencerB: v.fencerB,
        scoreA: v.scoreA,
        scoreB: v.scoreB,
        state: v.state,
        strip: v.strip,
        bracket: 'Consolante',
      };
    });
}

/**
 * Correction d'un match du premier tour du tableau principal : refusée une fois la consolante
 * des perdants commencée, ses entrants sont figés ; avant, elle suit la correction
 * (docs/adr/0078). Pour corriger : effacer d'abord les scores joués de la consolante.
 */
export function assertPlateEntrantsOpen(input: PlateInput, firstRoundMainMatch: boolean): void {
  if (
    firstRoundMainMatch &&
    plateStarted(input.current) &&
    input.settings &&
    takesFirstRoundLosers(input.settings)
  )
    throw new CommandError(
      'next_match_played',
      'Consolante commencée : effacer d’abord ses scores pour corriger le premier tour'
    );
}
