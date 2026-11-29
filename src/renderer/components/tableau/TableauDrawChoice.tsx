/**
 * BPM - Escrime - Choix du tirage avant de valider le tableau (docs/adr/0045 amendée le
 * 2026-11-29) : « tirage par la machine » (champ « Graine » facultatif : vide, le moteur la tire)
 * ou « tirage manuel » saisi par le DT. En manuel, chaque paire est listée avec ses deux
 * emplacements : un clic désigne qui prend l'emplacement du haut ; pour un groupe (ou des ex
 * aequo, des non classés), le DT choisit l'emplacement de chacun. Les blocs viennent de l'aperçu
 * du moteur (`dryRun`, `draw.blocks`) ; le contrôle reste au moteur (`invalid_draw`).
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { isTableauDrawSeed } from '../../../shared/domain/tableau/tableauDraw';
import type { ManualDrawBlock } from '../../../shared/domain/tableau/tableauManualDraw';

/** Choix du DT : mode, graine saisie (texte du champ), saisie manuelle (qualifiés par emplacement) */
export interface TableauDrawChoiceValue {
  kind: 'machine' | 'manual';
  seed: string;
  manualOrder: string[] | null;
}

export const DEFAULT_DRAW_CHOICE: TableauDrawChoiceValue = {
  kind: 'machine',
  seed: '',
  manualOrder: null,
};

/** Tirage demandé au moteur : graine facultative, ou saisie manuelle */
export type TableauDrawRequest = { seed?: number } | { manualOrder: string[] };

/** Entrée de la commande ; null : graine invalide ou saisie manuelle pas encore chargée */
export function drawChoiceRequest(value: TableauDrawChoiceValue): TableauDrawRequest | null {
  if (value.kind === 'manual') return value.manualOrder ? { manualOrder: value.manualOrder } : null;
  const text = value.seed.trim();
  if (text === '') return {};
  const seed = Number(text);
  return /^\d+$/.test(text) && isTableauDrawSeed(seed) ? { seed } : null;
}

/** Saisie par défaut : placement strict de l'aperçu */
const defaultOrder = (blocks: readonly ManualDrawBlock[]): string[] => {
  const out: string[] = [];
  for (const b of blocks) b.emplacements.forEach((e, i) => (out[e - 1] = b.ids[i]));
  return out;
};

export interface TableauDrawChoiceProps {
  value: TableauDrawChoiceValue;
  onChange: (value: TableauDrawChoiceValue) => void;
  /** Aperçu du moteur (`dryRun`) : blocs de la saisie manuelle */
  preview: () => Promise<ManualDrawBlock[]>;
  nameOf: (id: string) => string;
}

export const TableauDrawChoice: React.FC<TableauDrawChoiceProps> = ({
  value,
  onChange,
  preview,
  nameOf,
}) => {
  const { t } = useTranslation();
  const [blocks, setBlocks] = useState<ManualDrawBlock[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (value.kind !== 'manual' || blocks) return;
    let alive = true;
    preview()
      .then(b => {
        if (!alive) return;
        setBlocks(b);
        onChange({ ...value, manualOrder: defaultOrder(b) });
      })
      .catch(e => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- aperçu chargé une fois, au passage en manuel ; value et onChange lus à ce moment
  }, [value.kind, blocks]);

  const order = value.manualOrder ?? [];
  /** Qualifié `id` à l'emplacement `to` ; l'occupant prend sa place (le bloc reste complet) */
  const place = (id: string, to: number) => {
    const next = [...order];
    const from = next.indexOf(id);
    if (from < 0 || from === to - 1) return;
    [next[from], next[to - 1]] = [next[to - 1], next[from]];
    onChange({ ...value, manualOrder: next });
  };
  const seedValid = value.kind !== 'machine' || drawChoiceRequest(value) !== null;
  const drawn = (blocks ?? []).filter(b => b.ids.length > 1);

  return (
    <fieldset className="tableau-draw-choice" data-testid="tableau-draw-choice">
      <legend>{t('tableauDraw.choice_title')}</legend>
      <label>
        <input
          type="radio"
          name="tableau-draw-kind"
          checked={value.kind === 'machine'}
          onChange={() => onChange({ ...value, kind: 'machine' })}
          data-testid="tableau-draw-kind-machine"
        />{' '}
        {t('tableauDraw.choice_machine')}
      </label>
      <label>
        <input
          type="radio"
          name="tableau-draw-kind"
          checked={value.kind === 'manual'}
          onChange={() => onChange({ ...value, kind: 'manual' })}
          data-testid="tableau-draw-kind-manual"
        />{' '}
        {t('tableauDraw.choice_manual')}
      </label>
      {value.kind === 'machine' && (
        <label className="tableau-draw-seed">
          {t('tableauDraw.seed')}{' '}
          <input
            type="text"
            inputMode="numeric"
            value={value.seed}
            onChange={e => onChange({ ...value, seed: e.target.value })}
            aria-invalid={!seedValid}
            data-testid="tableau-draw-seed-input"
          />
          <small>{seedValid ? t('tableauDraw.seed_hint') : t('tableauDraw.seed_invalid')}</small>
        </label>
      )}
      {value.kind === 'manual' && (
        <div className="tableau-draw-manual" data-testid="tableau-draw-manual">
          <p>{t('tableauDraw.manual_hint')}</p>
          {error && <p role="alert">{error}</p>}
          {blocks && drawn.length === 0 && <p>{t('tableauDraw.manual_nothing')}</p>}
          {drawn.map(b => (
            <div
              key={b.emplacements[0]}
              className="tableau-draw-block"
              data-testid={`tableau-draw-block-${b.emplacements[0]}`}
            >
              <span>{t('tableauDraw.emplacements', { list: b.emplacements.join(', ') })}</span>
              {b.ids.length === 2
                ? b.ids.map(id => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={order[b.emplacements[0] - 1] === id}
                      title={t('tableauDraw.manual_top')}
                      onClick={() => place(id, b.emplacements[0])}
                      data-testid={`tableau-draw-top-${id}`}
                    >
                      {nameOf(id)}
                    </button>
                  ))
                : b.ids.map(id => (
                    <label key={id}>
                      {nameOf(id)}{' '}
                      <select
                        value={order.indexOf(id) + 1}
                        onChange={e => place(id, Number(e.target.value))}
                        data-testid={`tableau-draw-slot-${id}`}
                      >
                        {b.emplacements.map(e => (
                          <option key={e} value={e}>
                            {e}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
};
