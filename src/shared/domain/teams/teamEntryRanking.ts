/**
 * BPM - Escrime - Rang d'entrée effectif d'une équipe (ADR-0044) : `ranking` saisi ou importé ;
 * à défaut, un rang calculé selon la règle de la formule (`general.teamEntryRanking`, ADR-0044
 * amendée le 2026-11-28) ; puis le nom.
 * - `'bpm'` (absent : règle de G0) : somme des classements des titulaires, tous classés ;
 * - `'ffe'` (RS FFE 9.2.1) : le `ranking` du tireur est son numéro de série FFE, pris tel quel
 *   (attribut `Classement` de l'extranet : 1000 + rang national, ou 936 à 999 pour le top 64
 *   FIE / CEE saisi à la main) ; non classé : plus grand numéro des engagés + 1 ; l'équipe
 *   totalise ses trois meilleurs numéros, remplaçants compris ; plus petit total devant ;
 *   égalité : meilleur numéro, puis tirage au sort ;
 * - `'entered'` (FIE o.98.2, o.102.1) : pas de rang calculé ; sans rang saisi, non classée.
 * Les équipes au rang saisi passent devant celles au rang calculé, chacune dans l'ordre de son
 * rang ; puis les équipes sans rang, au nom. Les deux échelles ne se mélangent pas. Sert au
 * serpentin des poules d'équipes, au placement du tableau sans poule et au carton noir P.
 * Domaine pur : hasard injecté.
 * Licensed under GPL-3.0
 */
import type { TeamRow } from './team.types';
import { titulars } from './relay';
import type { TableauDrawEntry } from '../tableau/tableauDraw';
import { entryRankValue } from '../fencers/entryRank';

/** Classement d'un tireur (rang national…) ; absent ou ≤ 0 : non classé */
export type FencerRankingOf = (fencerId: string) => number | null | undefined;

/** Règle du rang calculé d'une équipe (formule, `general.teamEntryRanking`) ; absente : bpm */
export type TeamEntryRankingRule = 'bpm' | 'ffe' | 'entered';

/** Règles, dans l'ordre de l'éditeur */
export const TEAM_ENTRY_RANKING_RULES: readonly TeamEntryRankingRule[] = [
  'bpm',
  'ffe',
  'entered',
] as const;

/** Règle lue (formule) : valeur inconnue ou absente → bpm (règle de G0, rejeu identique) */
export function teamEntryRankingRuleOf(value: unknown): TeamEntryRankingRule {
  return TEAM_ENTRY_RANKING_RULES.includes(value as TeamEntryRankingRule)
    ? (value as TeamEntryRankingRule)
    : 'bpm';
}

/** RS FFE 9.2.1 : nombre de numéros totalisés par équipe (remplaçants compris) */
export const FFE_COUNTED_FENCERS = 3;
/** Clé d'un rang FFE : total d'abord, meilleur numéro ensuite (deux nombres, une clé) */
const FFE_KEY_SCALE = 1_000_000;

const ranked = (n: number | null | undefined): n is number => entryRankValue(n) !== null;

type EntryTeam = Pick<TeamRow, 'id' | 'ranking' | 'fencers'>;

/** Somme des classements des `starters` titulaires, tous classés (règle bpm) ; null sinon */
function bpmKey(team: EntryTeam, starters: number, fencerRanking: FencerRankingOf) {
  const ids = titulars(team as TeamRow, starters);
  if (ids.length < starters || ids.length === 0) return null;
  const ranks = ids.map(fencerRanking);
  return ranks.every(ranked) ? ranks.reduce((s, r) => s + r, 0) : null;
}

/**
 * Numéros de série FFE (RS 9.2.1) : le `ranking` du tireur, tel quel (numéro de série de
 * l'extranet ; un top 64 FIE ou CEE se saisit à la main entre 936 et 999, pas de champ de rang
 * FIE) ; non classé, le plus grand numéro des tireurs engagés + 1 (1 si aucun n'est classé :
 * tous égaux).
 */
function ffeNumbers(teams: readonly EntryTeam[], fencerRanking: FencerRankingOf) {
  const numberOf = new Map<string, number>();
  for (const t of teams)
    for (const f of t.fencers) {
      const r = fencerRanking(f.fencerId);
      if (ranked(r)) numberOf.set(f.fencerId, r);
    }
  const unranked = Math.max(0, ...numberOf.values()) + 1;
  return { numberOf: (fencerId: string) => numberOf.get(fencerId) ?? unranked, unranked };
}

/**
 * Rang FFE d'une équipe : total de ses trois meilleurs numéros (remplaçants compris ; un tireur
 * manquant compte comme non classé), puis son meilleur numéro, en une clé ; null : aucun tireur
 */
function ffeKey(team: EntryTeam, numberOf: (fencerId: string) => number, unranked: number) {
  if (team.fencers.length === 0) return null;
  const numbers = team.fencers.map(f => numberOf(f.fencerId)).sort((a, b) => a - b);
  const best = numbers.slice(0, FFE_COUNTED_FENCERS);
  while (best.length < FFE_COUNTED_FENCERS) best.push(unranked);
  return best.reduce((s, n) => s + n, 0) * FFE_KEY_SCALE + best[0];
}

/**
 * Clés d'entrée des équipes : `tier` 0, rang saisi ; 1, rang calculé selon la règle ; 2, sans
 * rang. Deux équipes de même `tier` et même `key` sont ex aequo.
 */
export function teamEntryKeys(
  teams: readonly EntryTeam[],
  starters: number,
  fencerRanking: FencerRankingOf,
  rule: TeamEntryRankingRule = 'bpm'
): Map<string, { tier: number; key: number | null }> {
  const ffe = rule === 'ffe' ? ffeNumbers(teams, fencerRanking) : null;
  return new Map(
    teams.map(team => {
      if (ranked(team.ranking)) return [team.id, { tier: 0, key: team.ranking }];
      const key =
        rule === 'entered'
          ? null
          : ffe
            ? ffeKey(team, ffe.numberOf, ffe.unranked)
            : bpmKey(team, starters, fencerRanking);
      return [team.id, key === null ? { tier: 2, key: null } : { tier: 1, key }];
    })
  );
}

/**
 * Rang effectif d'une équipe selon la règle bpm : `ranking` saisi, sinon somme des classements
 * de ses `starters` titulaires s'ils sont tous classés ; null : non classée (rangée au nom)
 */
export function teamEntryKey(
  team: Pick<TeamRow, 'ranking' | 'fencers'>,
  starters: number,
  fencerRanking: FencerRankingOf
): number | null {
  if (ranked(team.ranking)) return team.ranking;
  return bpmKey({ id: '', ...team }, starters, fencerRanking);
}

/** Mélange de Fisher-Yates, sur une copie, hasard injecté */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Options du rang d'entrée : règle de la formule ; hasard des ex aequo FFE */
export interface TeamEntryRankingOptions {
  rule?: TeamEntryRankingRule;
  /**
   * Hasard injecté : ex aequo de la règle FFE (même total, même meilleur numéro) tirés au sort.
   * Absent (lecture, affichage) : au nom.
   */
  random?: () => number;
}

/**
 * Équipes dans l'ordre d'entrée (1re = la meilleure) : d'abord les équipes au rang saisi, par
 * rang croissant ; puis celles au rang calculé (règle de la formule), par clé croissante ; puis
 * les équipes sans rang. Les deux échelles ne se comparent jamais ; égalité : le nom, ou le
 * tirage au sort pour la règle FFE quand le hasard est fourni.
 */
export function teamEntryRanking<T extends Pick<TeamRow, 'id' | 'name' | 'ranking' | 'fencers'>>(
  teams: readonly T[],
  starters: number,
  fencerRanking: FencerRankingOf,
  options: TeamEntryRankingOptions = {}
): T[] {
  const keys = teamEntryKeys(teams, starters, fencerRanking, options.rule);
  const keyed = teams.map(team => ({ team, ...keys.get(team.id)! }));
  const sorted = keyed.sort(
    (a, b) =>
      a.tier - b.tier ||
      (a.key ?? 0) - (b.key ?? 0) ||
      a.team.name.localeCompare(b.team.name, 'fr') ||
      a.team.id.localeCompare(b.team.id)
  );
  if (options.rule !== 'ffe' || !options.random) return sorted.map(x => x.team);
  // RS FFE 9.2.1 : à total et meilleur numéro égaux, tirage au sort
  const out: T[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i + 1;
    while (j < sorted.length && sorted[i].tier === 1 && sameKey(sorted[i], sorted[j])) j++;
    const group = sorted.slice(i, j).map(x => x.team);
    out.push(...(group.length > 1 ? shuffled(group, options.random) : group));
    i = j;
  }
  return out;
}

const sameKey = (
  a: { tier: number; key: number | null },
  b: { tier: number; key: number | null }
) => a.tier === b.tier && a.key === b.key;

/** Rang d'entrée (dès 1) de chaque équipe, dans l'ordre de `teamEntryRanking` */
export function teamEntryRanks(teams: readonly Pick<TeamRow, 'id'>[]): Map<string, number> {
  return new Map(teams.map((t, i) => [t.id, i + 1]));
}

/**
 * Qualifiés d'un tableau d'équipes à tirer (docs/adr/0045), dans l'ordre donné : rang effectif et
 * échelle (rang saisi, puis rang calculé selon la règle) ; null : équipe sans rang. Au tableau
 * sans poule, les équipes à rang effectif égal (FFE : même total et même meilleur numéro) et
 * les équipes sans rang sont tirées au sort avec la graine du tableau, au lieu de suivre le nom
 * (ADR-0044 amendée le 2026-11-28).
 */
export function teamDrawEntries(
  teams: readonly Pick<TeamRow, 'id' | 'ranking' | 'fencers'>[],
  starters: number,
  fencerRanking: FencerRankingOf,
  rule: TeamEntryRankingRule = 'bpm'
): TableauDrawEntry[] {
  const keys = teamEntryKeys(teams, starters, fencerRanking, rule);
  return teams.map(team => {
    const { tier, key } = keys.get(team.id)!;
    return { id: team.id, entryRank: key, tier };
  });
}
