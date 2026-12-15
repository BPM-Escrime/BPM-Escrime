/**
 * BPM - Escrime - Opérations qui mènent d'une formule v2 à une autre (écran →
 * updateCompetitionFormula ; écarts au modèle, docs/adr/0033). Formule à un tableau : structure
 * (tableau, Tour Quest, tours avant et après le tableau arrêté), puis réglages ; formule à
 * plusieurs tableaux (tableau qui suit un tableau arrêté, docs/adr/0048) : suite d'insertions.
 * Domaine pur.
 * Licensed under GPL-3.0
 */

import type { FormulaOperation } from './formulaOperations';
import {
  ENTRY_FROM_INITIAL,
  type DirectEntry,
  type FormulaPhaseV2,
  type FormulaV2,
  type PoolRoundPhase,
  type QuestPhase,
  type SplitPhase,
  type TableauPhase,
} from './formulaV2';
import { phaseKeys } from './formulaRemarks';
import {
  GENERAL_FIELDS,
  QUEST_FIELDS,
  SPLIT_FIELDS,
  friezeOfV2,
  newPool,
  removeV2,
} from './formulaV2Operations';

const isPool = (p: FormulaPhaseV2): p is PoolRoundPhase => p.kind === 'pool';
const isQuest = (p: FormulaPhaseV2): p is QuestPhase => p.kind === 'quest';
const isTableau = (p: FormulaPhaseV2): p is TableauPhase => p.kind === 'tableau';
const isSplit = (p: FormulaPhaseV2): p is SplitPhase => p.kind === 'split';

const POOL_DIFF = [
  'label',
  'sizeMin',
  'sizeMax',
  'maxScore',
  'timerSeconds',
  'scoring',
  'qualification',
  'seeding',
  'ranking',
  'boutOrder',
  'stripsPerPool',
  'distribution',
  'abandonLast',
  'entries',
  'target',
] as const;
const TABLEAU_DIFF = [
  'label',
  'maxScore',
  'timerSeconds',
  'thirdPlace',
  'allPlaces',
  'placesUpTo',
  'scoring',
  'stopAt',
  'draw',
  'drawHeads',
  'drawUpTo',
  'plate',
  'entries',
  'target',
] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function changed(from: object, to: object, keys: readonly string[]) {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const b = (to as Record<string, unknown>)[k];
    if (!same((from as Record<string, unknown>)[k], b)) out[k] = b ?? null;
  }
  return out;
}

/**
 * Entrées directes d'une opération (docs/adr/0048) : une source gardée garde son identifiant ;
 * une phase insérée par les mêmes opérations est désignée par sa clé de frise dans `to` (le
 * moteur lui donne un nouvel identifiant et relit la clé)
 */
function withEntryKeys(diff: Record<string, unknown>, to: FormulaV2, kept: ReadonlySet<string>) {
  if (!Array.isArray(diff.entries)) return diff;
  const keys = phaseKeys(to.phases);
  return {
    ...diff,
    entries: (diff.entries as DirectEntry[]).map(e => {
      if (e.from === ENTRY_FROM_INITIAL || kept.has(e.from)) return e;
      const at = to.phases.findIndex(q => q.id === e.from);
      return at >= 0 ? { ...e, from: keys[at] } : e;
    }),
  };
}

/** Réglages qui diffèrent d'une phase, en noms v2 (tableau inséré : tous ses réglages) */
function phaseDiff(before: FormulaPhaseV2 | undefined, p: FormulaPhaseV2) {
  if (isPool(p)) return changed(before ?? {}, p, POOL_DIFF);
  if (isTableau(p)) return changed(before ?? {}, p, TABLEAU_DIFF);
  if (isQuest(p))
    return changed(before && isQuest(before) ? before.config : {}, p.config, QUEST_FIELDS);
  if (isSplit(p))
    return before && isSplit(before)
      ? changed(before, p, SPLIT_FIELDS)
      : { criterion: p.criterion, branches: p.branches };
  return {};
}

/**
 * Opérations entre formules dont l'une a plusieurs tableaux (tableau qui suit un tableau arrêté,
 * ADR-0048) : phases retirées depuis la fin jusqu'au préfixe de même nature, réglages du
 * préfixe, puis phases de `to` insérées à la suite, chacune réglée aussitôt (l'arrêt d'un
 * tableau précède l'insertion du tableau qui le suit)
 */
function sequentialOperations(origin: FormulaV2, to: FormulaV2): FormulaOperation[] {
  const ops: FormulaOperation[] = [];
  let p = 0;
  while (
    p < origin.phases.length &&
    p < to.phases.length &&
    origin.phases[p].kind === to.phases[p].kind &&
    !isSplit(to.phases[p])
  )
    p++;
  let cur = origin;
  for (let k = origin.phases.length - 1; k >= Math.max(p, 1); k--) {
    const phase = friezeOfV2(cur)[k];
    ops.push({ op: 'removePhase', phase: phase.key });
    cur = removeV2(cur, phase);
  }
  const kept = new Set(cur.phases.map(x => x.id));
  const set = (k: number, before: FormulaPhaseV2 | undefined) => {
    const diff = withEntryKeys(phaseDiff(before, to.phases[k]), to, kept);
    if (Object.keys(diff).length)
      ops.push({ op: 'setPhase', phase: friezeOfV2(to)[k].key, settings: diff });
  };
  for (let k = 0; k < cur.phases.length; k++) set(k, cur.phases[k]);
  for (let k = cur.phases.length; k < to.phases.length; k++) {
    const brick = to.phases[k].kind;
    ops.push({ op: 'insertPhase', brick, at: k });
    // Tour inséré : il reprend le tour voisin, tous qualifiés ; tableau : tous ses réglages
    set(
      k,
      brick === 'pool' ? newPool({ ...to, phases: to.phases.slice(0, k) }, k, 'new') : undefined
    );
  }
  const general = changed(origin.general, to.general, GENERAL_FIELDS);
  if (Object.keys(general).length) ops.push({ op: 'setGeneral', settings: general });
  return ops;
}

/**
 * Liste d'opérations (noms v2, réglage par tour) qui mène la formule `from` à `to` : structure
 * d'abord (tableau, Tour Quest, nombre de tours), puis réglages de chaque phase et généraux.
 */
export function operationsBetweenV2(origin: FormulaV2, to: FormulaV2): FormulaOperation[] {
  const several = (f: FormulaV2) => f.phases.filter(isTableau).length > 1;
  if (several(origin) || several(to)) return sequentialOperations(origin, to);
  const ops: FormulaOperation[] = [];
  const quest = (f: FormulaV2) => f.phases.find(isQuest);
  const tableau = (f: FormulaV2) => f.phases.find(isTableau);
  // Scission (ADR-0039) : toujours en dernier. Retirée d'abord si elle disparaît ou si un
  // tableau ou un Tour Quest doit s'insérer (rien ne s'insère après elle), remise à la fin.
  const sFrom = origin.phases.find(isSplit);
  const sTo = to.phases.find(isSplit);
  const reinsert =
    !!sFrom &&
    (!sTo ||
      (!tableau(origin) && !!tableau(to)) ||
      (!quest(origin) && !!quest(to)) ||
      // Tableau arrêté qui devient complet : la scission ne peut plus le suivre
      (!!tableau(origin)?.stopAt && !tableau(to)?.stopAt));
  let from = origin;
  if (sFrom && reinsert) {
    ops.push({ op: 'removePhase', phase: 'split' });
    from = removeV2(origin, { kind: 'split', key: 'split' });
  }
  const splitKept = !!sFrom && !reinsert;
  // Phases gardées : leur identifiant vaut pour les entrées directes (ADR-0048)
  const keptIds = new Set(from.phases.map(x => x.id));
  // Tours avant / après le tableau (après : tableau arrêté, ADR-0037). Tableau retiré : tous
  // les tours de `from` comptent comme tours d'avant.
  const split = (f: FormulaV2, keepTableau: boolean) => {
    const at = keepTableau ? f.phases.findIndex(isTableau) : -1;
    const pre = (at >= 0 ? f.phases.slice(0, at) : f.phases).filter(isPool);
    const post = at >= 0 ? f.phases.slice(at + 1).filter(isPool) : [];
    return { pre, post };
  };
  const keep = !!tableau(from) && !!tableau(to);
  const src = split(from, keep);
  const dst = split(to, true);
  if (tableau(from) && !tableau(to)) ops.push({ op: 'removePhase', phase: 'tableau' });
  if (quest(from) && !quest(to)) ops.push({ op: 'removePhase', phase: 'quest' });
  // Retraits : tours d'après d'abord (indices les plus grands), puis tours d'avant
  for (let n = src.post.length; n > dst.post.length; n--)
    ops.push({ op: 'removePhase', phase: `pool-${src.pre.length + n - 1}` });
  for (let n = src.pre.length; n > dst.pre.length; n--)
    ops.push({ op: 'removePhase', phase: `pool-${n - 1}` });
  // Ajouts : tours d'avant (en tête de frise), Tour Quest, tableau, puis tours d'après
  for (let n = src.pre.length; n < dst.pre.length; n++)
    ops.push({ op: 'insertPhase', brick: 'pool', at: n });
  const want = dst.pre.length;
  if (!quest(from) && quest(to)) ops.push({ op: 'insertPhase', brick: 'quest', at: want });
  const tableauAt = want + (quest(to) ? 1 : 0);
  if (!tableau(from) && tableau(to))
    ops.push({ op: 'insertPhase', brick: 'tableau', at: tableauAt });
  // Réglages du tableau (dont l'arrêt à N) avant les tours d'après (grammaire, ADR-0037)
  const tTo = tableau(to);
  if (tTo) {
    // Arrêt retiré par le retrait du dernier tour d'après sans scission qui suit (removeV2)
    const tFrom = tableau(from);
    const unstopped = src.post.length > 0 && dst.post.length === 0 && !splitKept;
    const base = tFrom && unstopped ? { ...tFrom, stopAt: undefined } : tFrom;
    const diff = withEntryKeys(changed(base ?? {}, tTo, TABLEAU_DIFF), to, keptIds);
    if (Object.keys(diff).length) ops.push({ op: 'setPhase', phase: 'tableau', settings: diff });
  }
  const kept = Math.min(src.post.length, dst.post.length);
  for (let n = kept; n < dst.post.length; n++)
    ops.push({ op: 'insertPhase', brick: 'pool', at: tableauAt + 1 + n });
  const pairs: Array<[PoolRoundPhase | undefined, PoolRoundPhase]> = [
    ...dst.pre.map((p, r): [PoolRoundPhase | undefined, PoolRoundPhase] => [src.pre[r], p]),
    ...dst.post.map((p, r): [PoolRoundPhase | undefined, PoolRoundPhase] => [src.post[r], p]),
  ];
  pairs.forEach(([old, p], r) => {
    // Tour inséré : il reprend le tour voisin, tous qualifiés ; on règle tout ce qui diffère
    const before = old ?? newPool(from, src.pre.length, 'new');
    const diff = withEntryKeys(changed(before, p, POOL_DIFF), to, keptIds);
    if (Object.keys(diff).length) ops.push({ op: 'setPhase', phase: `pool-${r}`, settings: diff });
  });
  const qTo = quest(to);
  if (qTo) {
    const diff = changed(quest(from)?.config ?? {}, qTo.config, QUEST_FIELDS);
    if (Object.keys(diff).length) ops.push({ op: 'setPhase', phase: 'quest', settings: diff });
  }
  if (sTo) {
    const settings =
      sFrom && splitKept
        ? changed(sFrom, sTo, SPLIT_FIELDS)
        : { criterion: sTo.criterion, branches: sTo.branches };
    if (!splitKept) ops.push({ op: 'insertPhase', brick: 'split', at: friezeOfV2(to).length - 1 });
    if (Object.keys(settings).length) ops.push({ op: 'setPhase', phase: 'split', settings });
  }
  const general = changed(from.general, to.general, GENERAL_FIELDS);
  if (Object.keys(general).length) ops.push({ op: 'setGeneral', settings: general });
  return ops;
}
