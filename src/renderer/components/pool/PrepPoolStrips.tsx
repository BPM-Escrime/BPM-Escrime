/**
 * BPM - Escrime - Pistes des poules dans la préparation (#1501, #2714) : piste de chaque poule,
 * poule dédoublée (nombre de pistes, première piste, docs/adr/0074 §1), pistes en double
 * signalées, pistes envoyées au lancement.
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { Pool } from '../../../shared/types';
import {
  consecutiveStrips,
  maxStripsForPool,
  preparedPoolStrips,
  stripsLabel,
} from '../../../shared/domain/pools/splitPool';
import { stripNumbers } from '../../../shared/domain/planning/stripRange';
import { resizePoolReferees } from './refereePicks';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepStripsOptions {
  pools: Pool[];
  setPools: (pools: Pool[]) => void;
  /** Poules lancées : rien d'anticipé à l'écran, le nombre de pistes ne change plus (ADR-0066) */
  frozen: boolean;
  stripsPerPool: number;
  stripStart: number;
  arenaCount: number;
  onStripChange?: (poolId: string, strip: number | undefined) => void;
}

/** Pistes des poules de la préparation, choix et lancement (docs/adr/0074 §1) */
export function usePrepStrips(o: PrepStripsOptions) {
  const { pools, setPools, frozen, stripStart } = o;
  // Poules dédoublées : pistes choisies, ou celles de la formule
  const prepared = preparedPoolStrips(pools, o.stripsPerPool, stripStart);
  const own = (i: number) => prepared[i] ?? (pools[i]?.strip != null ? [pools[i].strip!] : []);
  const patchPool = (index: number, patch: Partial<Pool>) =>
    setPools(pools.map((p, i) => (i === index ? { ...p, ...patch } : p)));

  const changeStrip = (index: number, strip: number | undefined) => {
    const pool = pools[index];
    const split = prepared[index];
    // Poule dédoublée : même nombre de pistes, consécutives à partir de la piste choisie
    const patch: Partial<Pool> = split
      ? strip === undefined
        ? { strip: undefined, strips: undefined }
        : { strip, strips: consecutiveStrips(strip, split.length) }
      : { strip };
    // Vue figée : la piste vient de l'état relu après la commande, pas d'affichage anticipé
    if (!frozen) patchPool(index, patch);
    if (pool) o.onStripChange?.(pool.id, strip);
  };

  /** Nombre de pistes d'une poule (préparation seulement ; après le lancement : « Repréparer ») */
  const changeCount = (index: number, count: number) => {
    const pool = pools[index];
    if (!pool || frozen) return;
    let first = prepared[index]?.[0] ?? pool.strip ?? undefined;
    if (count > 1 && !first) {
      // Premières pistes libres
      const taken = new Set(pools.flatMap((_, i) => (i === index ? [] : own(i))));
      first = stripStart;
      while (consecutiveStrips(first, count).some(n => taken.has(n))) first++;
    }
    const patch: Partial<Pool> =
      count > 1
        ? { strip: first, strips: consecutiveStrips(first!, count) }
        : { strip: first, strips: first ? [first] : [] };
    // Arbitres : sur chaque piste son P puis ses A (docs/adr/0074 §5, 0084 §1) ; à une piste,
    // tous gardés dans l'ordre, à plusieurs les pistes en trop sont retirées
    const before = prepared[index]?.length ?? 1;
    if (pool.referees?.length && before !== count)
      Object.assign(patch, resizePoolReferees(pool, before, count));
    patchPool(index, patch);
  };

  // Pistes attribuées à plusieurs poules → signalées en rouge
  const seen = new Set<number>();
  const duplicates = new Set<number>();
  pools.forEach((_, i) => own(i).forEach(n => (seen.has(n) ? duplicates.add(n) : seen.add(n))));

  /** Poules envoyées au lancement : pistes d'une poule dédoublée (composition `strips`) */
  const launched = (): Pool[] =>
    pools.map((p, i) => {
      const split = prepared[i];
      if (split) return { ...p, strip: split[0], strips: split };
      if (p.strips === undefined) return p;
      const { strips: _marker, ...rest } = p;
      void _marker;
      return rest;
    });

  return {
    prepared,
    changeStrip,
    changeCount,
    duplicated: (i: number) => own(i).some(n => duplicates.has(n)),
    options: stripNumbers(stripStart, Math.max(o.arenaCount, ...pools.map(p => p.strip ?? 0))),
    launched,
  };
}

interface PrepPoolStripsProps {
  pool: Pool;
  index: number;
  expertMode: boolean;
  /** Piste modifiable (préparation, ou poules lancées tant qu'aucun tableau) */
  editable: boolean;
  frozen: boolean;
  strips: ReturnType<typeof usePrepStrips>;
}

/** Pistes d'une carte de poule : libellé, ou nombre de pistes et première piste (mode expert) */
export const PrepPoolStrips: React.FC<PrepPoolStripsProps> = ({
  pool,
  index,
  expertMode,
  editable,
  frozen,
  strips,
}) => {
  const { t } = useTranslation();
  const split = strips.prepared[index];
  const label = split ? t('pools.prep_strips', { list: stripsLabel(split) }) : null;
  if (!expertMode)
    return label ? (
      <span className="pool-prep-strips" title={t('pools.prep_strips_title')}>
        {label}
      </span>
    ) : null;
  const duplicated = strips.duplicated(index);
  return (
    <>
      <label className="is-2c9d44">
        {t('pools.prep_strip_count')}
        <select
          value={split?.length ?? 1}
          disabled={frozen}
          onChange={e => strips.changeCount(index, parseInt(e.target.value, 10))}
          title={t('pools.prep_strips_title')}
          className="pool-prep-strip-count-select"
        >
          {consecutiveStrips(1, maxStripsForPool(pool.fencers.length)).map(n => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="is-2c9d44">
        {label ?? t('pools.prep_strip')}
        <select
          value={split?.[0] ?? pool.strip ?? ''}
          disabled={!editable}
          onChange={e => {
            const val = e.target.value;
            strips.changeStrip(index, val === '' ? undefined : parseInt(val, 10));
          }}
          title={duplicated ? t('pools.prep_strip_duplicate') : t('pools.prep_strip_title')}
          className={`pool-prep-strip-select${duplicated ? ' duplicate' : ''}`}
        >
          <option value="">–</option>
          {strips.options.map(n => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
    </>
  );
};
