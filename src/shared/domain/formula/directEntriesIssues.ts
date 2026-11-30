/**
 * BPM - Escrime - Contrôles des entrées directes et de l'effectif cible (docs/adr/0048 ;
 * ADR-0041 amendée le 2026-11-29 : S3, S4, S6). Plages valides, phase désignée antérieure, pas de
 * chevauchement, pas de phase après une scission ; effectif cible atteignable et compatible avec
 * la phase ; nombre d'entrants qui compte les entrées directes ; verrou des phases commencées.
 * Remarques situées, bloquantes. Domaine pur.
 * Licensed under GPL-3.0
 */

import type { AdvancementRule } from '../../types';
import {
  ENTRY_FROM_INITIAL,
  type DirectEntry,
  type FormulaPhaseV2,
  type FormulaV2,
} from './formulaV2';
import { entriesOf, targetOf } from './directEntries';
import { phaseKeys, remark, type FormulaProgress, type FormulaRemark } from './formulaRemarks';

/** `n` tireurs se répartissent-ils en poules de `min` à `max` ? */
const poolable = (n: number, min: number, max: number): boolean =>
  min >= 1 && max >= min && Math.ceil(n / max) <= Math.floor(n / min);

const isInt = (v: unknown, min: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min;

/** Forme d'une entrée directe : null si valide, sinon le défaut (sans préfixe) */
export function entryShapeIssue(e: unknown): string | null {
  const x = e as Partial<DirectEntry> | null;
  if (!x || typeof x !== 'object' || typeof x.from !== 'string' || !x.from)
    return 'entrée directe attendue { from, ranks: { from, to? } }';
  const r = x.ranks as { from?: unknown; to?: unknown } | undefined;
  if (!r || typeof r !== 'object' || !isInt(r.from, 1))
    return `plage « ranks.from » : entier ≥ 1 attendu (${x.from})`;
  if (r.to !== undefined && !isInt(r.to, r.from))
    return `plage « ranks.to » : entier ≥ ${r.from} attendu, ou absent (${x.from})`;
  // Départage à la borne de fin (docs/adr/0049) : entrée d'une phase bornée seulement
  if (x.ties !== undefined) {
    // 'all' (plage de taille fixe) et 'draw' (jamais figé : la plage est relue à chaque
    // tirage) refusés (ADR-0049 amendée le 2026-11-29)
    if (!['initial_ranking', 'barrage'].includes(x.ties as string))
      return `ex aequo à la borne : initial_ranking ou barrage attendu (${x.from})`;
    if (x.from === ENTRY_FROM_INITIAL || r.to === undefined)
      return `ex aequo à la borne : entrée d'une phase avec « ranks.to » seulement (${x.from})`;
  }
  return null;
}

/** Nombre de tireurs d'une plage ; null : jusqu'au dernier (effectif inconnu) */
const rangeSize = (e: DirectEntry, fencerCount?: number): number | null => {
  if (e.ranks.to !== undefined) return e.ranks.to - e.ranks.from + 1;
  if (e.from === ENTRY_FROM_INITIAL && fencerCount)
    return Math.max(0, fencerCount - e.ranks.from + 1);
  return null;
};

/** Entrées directes connues d'une phase (plages bornées) ; null : une plage ouverte */
export function knownDirectCount(
  p: FormulaPhaseV2 | undefined,
  fencerCount?: number
): number | null {
  let n = 0;
  for (const e of entriesOf(p)) {
    const size = rangeSize(e, fencerCount);
    if (size === null) return null;
    n += size;
  }
  return n;
}

/** Nombre fixé par une règle de qualification ; null : autre mode */
const fixedNumber = (rule?: AdvancementRule): number | null => {
  if (!rule || !['fixed_count', 'fixed_bracket', 'pool_heads'].includes(rule.mode)) return null;
  const n = Number(rule.count);
  return Number.isFinite(n) ? n : null;
};

/** Qualifiés que fournit la phase précédente : nombre fixé ou restants d'un tableau arrêté */
const providedBy = (prev: FormulaPhaseV2 | undefined): number | null => {
  if (prev?.kind === 'pool') return fixedNumber(prev.qualification);
  if (prev?.kind === 'tableau' && prev.stopAt) return prev.stopAt;
  return null;
};

const overlap = (a: DirectEntry, b: DirectEntry) =>
  a.from === b.from &&
  a.ranks.from <= (b.ranks.to ?? Infinity) &&
  b.ranks.from <= (a.ranks.to ?? Infinity);

/** S3, S4 : `n` entrants conviennent-ils à la phase ? */
function sizeIssues(
  n: number,
  p: FormulaPhaseV2,
  key: string,
  what: string,
  codes: { poolMin: string; poolable: string; tableauMin: string; stop: string }
): FormulaRemark[] {
  if (p.kind === 'pool') {
    if (n < p.sizeMin)
      return [
        remark(codes.poolMin, key, `${what} : ${n} pour des poules de ${p.sizeMin} au moins`),
      ];
    if (!poolable(n, p.sizeMin, p.sizeMax))
      return [
        remark(
          codes.poolable,
          key,
          `${what} : ${n} ne se répartissent pas en poules de ${p.sizeMin} à ${p.sizeMax}`
        ),
      ];
  }
  if (p.kind === 'tableau') {
    if (p.stopAt && n <= p.stopAt)
      return [
        remark(
          codes.stop,
          key,
          `${what} : ${n} pour un tableau arrêté à ${p.stopAt} (plus requis)`
        ),
      ];
    if (n < 2) return [remark(codes.tableauMin, key, `${what} : 2 au moins pour le tableau`)];
  }
  return [];
}

/**
 * Remarques des entrées directes et de l'effectif cible (ADR-0048) : forme et source des
 * entrées, chevauchement, effectif cible (règle « tous » avant lui, atteignable, compatible),
 * nombre d'entrants d'une phase à entrées directes (S3, S4). `fencerCount` : effectif connu.
 */
export function directEntryIssues(f: FormulaV2, fencerCount?: number): FormulaRemark[] {
  const keys = phaseKeys(f.phases);
  const out: FormulaRemark[] = [];
  const seen: Array<{ entry: DirectEntry; key: string }> = [];
  f.phases.forEach((p, i) => {
    const key = keys[i];
    const raw = (p as { entries?: unknown }).entries;
    if (raw !== undefined && !Array.isArray(raw)) {
      out.push(remark('invalid_entries', key, 'entrées directes : liste attendue'));
      return;
    }
    let valid = true;
    for (const e of (raw as unknown[] | undefined) ?? []) {
      const shape = entryShapeIssue(e);
      if (shape) {
        out.push(remark('invalid_entries', key, `entrées directes : ${shape}`));
        valid = false;
        continue;
      }
      const entry = e as DirectEntry;
      if (entry.from !== ENTRY_FROM_INITIAL) {
        const k = f.phases.findIndex(q => q.id === entry.from);
        const inBranch = f.phases.some(
          q => q.kind === 'split' && q.branches.some(b => b.phases.some(x => x.id === entry.from))
        );
        if (inBranch) {
          out.push(
            remark(
              'entries_after_split',
              key,
              'entrées directes : pas de phase qui suit une scission'
            )
          );
          valid = false;
          continue;
        }
        const source = f.phases[k];
        if (k < 0 || k >= i || (source.kind !== 'pool' && source.kind !== 'tableau')) {
          out.push(
            remark(
              'entries_source',
              key,
              `entrées directes : « ${entry.from} » n'est ni « initial » ni un tour de poules ou un tableau antérieur`
            )
          );
          valid = false;
          continue;
        }
      }
      const clash = seen.find(s => overlap(s.entry, entry));
      if (clash)
        out.push(
          remark(
            'entries_overlap',
            key,
            `entrées directes : plage de « ${entry.from} » déjà prise (${clash.key})`
          )
        );
      seen.push({ entry, key });
    }
    const target = (p as { target?: unknown }).target;
    if (target !== undefined && !isInt(target, 2)) {
      out.push(remark('invalid_target', key, 'effectif cible : entier ≥ 2 attendu'));
      return;
    }
    if (!valid) return;
    out.push(...entrantsIssues(f, i, key, fencerCount));
  });
  return out;
}

/** S3, S4 d'une phase à entrées directes ou à effectif cible */
function entrantsIssues(
  f: FormulaV2,
  i: number,
  key: string,
  fencerCount?: number
): FormulaRemark[] {
  const p = f.phases[i];
  const prev = f.phases[i - 1];
  const target = targetOf(p);
  const direct = knownDirectCount(p, fencerCount);
  const provided = providedBy(prev);
  if (target === undefined) {
    // Sans effectif cible : qualifiés de la règle plus entrées directes connues
    if (entriesOf(p).length === 0 || direct === null || provided === null) return [];
    return sizeIssues(provided + direct, p, key, 'entrants (qualifiés et entrées directes)', {
      poolMin: 'entrants_below_pool_min',
      poolable: 'entrants_not_poolable',
      tableauMin: 'entrants_below_tableau_min',
      stop: 'entrants_not_above_stop',
    });
  }
  if (!prev) return [remark('target_first_phase', key, 'effectif cible : une phase doit précéder')];
  if (prev.kind === 'quest' || (prev.kind === 'pool' && prev.qualification.mode !== 'all'))
    return [
      remark(
        'target_needs_all',
        key,
        'effectif cible : la qualification de la phase précédente doit être « tous »'
      ),
    ];
  if (direct !== null && direct > target)
    return [
      remark(
        'target_below_entries',
        key,
        `effectif cible ${target} : moins que les ${direct} entrées directes`
      ),
    ];
  if (direct !== null && provided !== null && direct + provided < target)
    return [
      remark(
        'target_unreachable',
        key,
        `effectif cible ${target} : ${direct} entrées directes et ${provided} qualifiés au plus`
      ),
    ];
  return sizeIssues(target, p, key, 'effectif cible', {
    poolMin: 'target_below_pool_min',
    poolable: 'target_not_poolable',
    tableauMin: 'target_below_tableau_min',
    stop: 'target_not_above_stop',
  });
}

/** Entrées et effectif cible comparables (ordre des entrées significatif) */
const entryKey = (p: FormulaPhaseV2 | undefined) =>
  JSON.stringify([
    entriesOf(p).map(e => [e.from, e.ranks.from, e.ranks.to ?? null]),
    targetOf(p) ?? null,
  ]);

/**
 * S6 (ADR-0048) : les entrées directes et l'effectif cible d'une phase commencée sont ceux de la
 * formule enregistrée `stored`
 */
export function lockedEntriesIssues(
  f: FormulaV2,
  progress: FormulaProgress,
  stored: FormulaV2
): FormulaRemark[] {
  const keys = phaseKeys(f.phases);
  const out: FormulaRemark[] = [];
  for (let i = 0; i < progress.phases.length; i++) {
    const was = stored.phases[i];
    const now = f.phases[i];
    if (!was || !now || was.kind !== now.kind) continue;
    if (entryKey(was) === entryKey(now)) continue;
    out.push(
      remark(
        'started_entries_changed',
        keys[i],
        'phase déjà commencée : ses entrées directes et son effectif cible ne changent plus'
      )
    );
  }
  return out;
}
