/**
 * BPM - Escrime - Export XML : une `SuiteDeTableaux` par tableau (docs/adr/0046)
 * Forme de l'export réel (Engarde, `CompetitionParEquipes` 3.3) : la suite principale
 * `SuiteTab_A` « Tableau principal », puis une suite par tableau de classement, titrée par ses
 * places (« Tableau pour la 5e place », « Match pour la 3e place »), une lettre par suite dans
 * l'ordre de création (chaque tableau suivi des siens, du plus grand tour au plus petit). Chaque
 * `<Tableau>` porte `ID` (lettre + taille), `Titre`, `Taille`, et `DestinationDesElimines` quand
 * ses perdants sont tirés. Individuel et équipes. Fonctions pures, sans HTML.
 * Licensed under GPL-3.0
 */
import { generateSeedingChart } from '../domain/tableau/tableSeeding';
import {
  bracketRoundSlots,
  type TeamBracketMatchState,
  type TeamBracketTable,
} from '../domain/teams/teamClassification';

/** Arbre des tableaux : tableaux du plus grand au plus petit, tableau de leurs perdants */
export interface XmlBracket<M> {
  firstPlace: number;
  tableaux: Array<{ size: number; matches: M[]; losers?: XmlBracket<M> }>;
}

export interface XmlTableau<M> {
  id: string;
  title: string;
  size: number;
  /** Suite des perdants tirés (`DestinationDesElimines`) */
  destination?: string;
  matches: M[];
}

export interface XmlSuite<M> {
  id: string;
  title: string;
  tableaux: XmlTableau<M>[];
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Lettre de la suite n (A… Z, puis AA, AB…) */
const letterOf = (n: number): string =>
  n < 26 ? LETTERS[n] : letterOf(Math.floor(n / 26) - 1) + LETTERS[n % 26];

const placeName = (p: number) => (p === 3 ? 'Troisième place' : `${p}e place`);

/** Suites dans l'ordre de création : chaque tableau suivi de ceux de ses perdants */
export function layoutSuites<M>(root: XmlBracket<M>): XmlSuite<M>[] {
  const suites: XmlSuite<M>[] = [];
  const visit = (node: XmlBracket<M>, isRoot: boolean): string => {
    const letter = letterOf(suites.length);
    const suite: XmlSuite<M> = { id: `SuiteTab_${letter}`, title: '', tableaux: [] };
    suites.push(suite);
    const top = node.tableaux[0]?.size ?? 2;
    const last = node.firstPlace + top - 1;
    suite.title = isRoot
      ? 'Tableau principal'
      : top > 2
        ? `Tableau pour la ${node.firstPlace}e place`
        : `Match pour la ${node.firstPlace}e place`;
    for (const t of node.tableaux) {
      const title = isRoot
        ? t.size === 2
          ? 'Finale'
          : t.size === 4
            ? 'Demi-finales'
            : `Tableau de ${t.size}`
        : t.size === 2
          ? placeName(node.firstPlace)
          : `Tableau ${node.firstPlace}-${last} de ${t.size}`;
      const tableau: XmlTableau<M> = {
        id: `${letter}${t.size}`,
        title,
        size: t.size,
        matches: t.matches,
      };
      suite.tableaux.push(tableau);
      if (t.losers) tableau.destination = visit(t.losers, false);
    }
    return suite.id;
  };
  visit(root, true);
  return suites;
}

/**
 * Lignes XML des suites ; `renderMatch` rend un match (numéro dans son tableau, dès 1). Titres
 * et identifiants construits ici (chiffres et lettres) : rien à échapper.
 */
export function suitesXml<M>(
  suites: XmlSuite<M>[],
  indent: string,
  renderMatch: (m: M, id: number, tableau: XmlTableau<M>) => string[]
): string[] {
  const out: string[] = [];
  for (const s of suites) {
    out.push(
      `${indent}<SuiteDeTableaux ID="${s.id}" Titre="${s.title}" NbDeTableaux="${s.tableaux.length}">`
    );
    for (const t of s.tableaux) {
      const dest = t.destination ? ` DestinationDesElimines="${t.destination}"` : '';
      out.push(`${indent} <Tableau ID="${t.id}" Titre="${t.title}" Taille="${t.size}"${dest}>`);
      let id = 0;
      for (const m of t.matches) {
        const lines = renderMatch(m, id + 1, t);
        if (lines.length === 0) continue;
        id++;
        out.push(...lines.map(l => `${indent}  ${l}`));
      }
      out.push(`${indent} </Tableau>`);
    }
    out.push(`${indent}</SuiteDeTableaux>`);
  }
  return out;
}

// ─── Individuel ─────────────────────────────────────────────────────────────

/** Match individuel : tour = taille du tableau (3 : petite finale) */
interface RoundMatch {
  round: number;
}

/** Tableau de classement individuel (« toutes les places ») */
export interface XmlConsolationBracket<M extends RoundMatch> {
  id: string;
  firstPlace: number;
  size: number;
  sourceRound: number;
  parentBracketId: string;
  matches: M[];
}

/**
 * Arbre de l'individuel (docs/adr/0046) : barrages en premier tableau de la suite principale
 * (taille double), petite finale en suite « Match pour la 3e place », tableaux de classement
 * et leurs petites finales
 */
export function individualBracket<M extends RoundMatch>(
  main: M[],
  brackets: XmlConsolationBracket<M>[] = []
): XmlBracket<M> {
  const rounds = new Set(main.filter(m => m.round !== 3).map(m => m.round));
  const full = [...rounds].filter(r => main.filter(m => m.round === r).length === r / 2);
  const size = full.length > 0 ? Math.max(...full) : Math.max(0, ...rounds);
  const build = (
    firstPlace: number,
    parentId: string,
    matches: M[],
    top: number,
    barrage: boolean
  ): XmlBracket<M> => {
    const child = (r: number) =>
      brackets.find(b => b.parentBracketId === parentId && b.sourceRound === r);
    const sub = (b: XmlConsolationBracket<M>) =>
      build(b.firstPlace, b.id, b.matches, b.size, false);
    const tableaux: XmlBracket<M>['tableaux'] = [];
    if (barrage && matches.some(m => m.round === top * 2)) {
      const b = child(top * 2);
      tableaux.push({
        size: top * 2,
        matches: matches.filter(m => m.round === top * 2),
        ...(b ? { losers: sub(b) } : {}),
      });
    }
    for (let r = top; r >= 2; r /= 2) {
      const third = matches.filter(m => m.round === 3);
      const b = r > 4 ? child(r) : undefined;
      const losers: XmlBracket<M> | undefined =
        r === 4 && third.length > 0
          ? { firstPlace: firstPlace + 2, tableaux: [{ size: 2, matches: third }] }
          : b
            ? sub(b)
            : undefined;
      tableaux.push({
        size: r,
        matches: matches.filter(m => m.round === r),
        ...(losers ? { losers } : {}),
      });
    }
    return { firstPlace, tableaux };
  };
  return build(1, 'main', main, size, true);
}

// ─── Équipes ────────────────────────────────────────────────────────────────

/** Case d'un tableau d'équipes à écrire : rencontre jouée ou exempt */
export type TeamXmlEntry<M> =
  | { kind: 'match'; match: M; placeA: number; placeB: number }
  | { kind: 'bye'; teamId: string; place: number };

/**
 * Arbre des équipes (docs/adr/0046) : tableau principal (exempts), petite finale (case t1-1) en
 * suite « Match pour la 3e place », tableaux de classement. Seules les rencontres terminées et
 * les exempts sont écrits. `Place` : emplacement de la case dans la table de placement du tour.
 */
export function teamBracket<M extends TeamBracketMatchState>(
  main: TeamBracketTable,
  classification: TeamBracketTable[],
  matches: ReadonlyMap<string, readonly M[]>
): XmlBracket<TeamXmlEntry<M>> {
  const build = (t: TeamBracketTable): XmlBracket<TeamXmlEntry<M>> => {
    const tableaux: XmlBracket<TeamXmlEntry<M>>['tableaux'] = [];
    const own = matches.get(t.id) ?? [];
    for (let k = t.size / 2; k >= 1; k /= 2) {
      const chart = generateSeedingChart(k * 2);
      const entries: TeamXmlEntry<M>[] = [];
      for (const s of bracketRoundSlots(t, matches, k)) {
        if (s.byeTeamId) {
          entries.push({
            kind: 'bye',
            teamId: s.byeTeamId,
            place: chart[s.position * 2 + (s.byeSide === 'B' ? 1 : 0)],
          });
          continue;
        }
        const m = own.find(x => x.round === k && x.position === s.position);
        if (!m || m.status !== 'finished') continue;
        entries.push({
          kind: 'match',
          match: m,
          placeA: chart[s.position * 2],
          placeB: chart[s.position * 2 + 1],
        });
      }
      let losers: XmlBracket<TeamXmlEntry<M>> | undefined;
      if (t.source === null && k === 2) {
        const third = own.find(x => x.round === 1 && x.position === 1);
        if (third)
          losers = {
            firstPlace: 3,
            tableaux: [
              {
                size: 2,
                matches:
                  third.status === 'finished'
                    ? [{ kind: 'match', match: third, placeA: 1, placeB: 2 }]
                    : [],
              },
            ],
          };
      } else if (k >= 2) {
        const child = classification.find(c => c.source?.tableId === t.id && c.source.round === k);
        if (child) losers = build(child);
      }
      tableaux.push({ size: k * 2, matches: entries, ...(losers ? { losers } : {}) });
    }
    return { firstPlace: t.firstPlace, tableaux };
  };
  return build(main);
}
