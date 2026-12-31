/**
 * BPM - Escrime - Valeurs numériques d'un règlement artistique éditables à l'écran
 * (docs/adr/0125 § 1) : chemin dans le document, libellé et unité d'affichage.
 * Licensed under GPL-3.0
 */
import type { RulesProfile } from '../../shared/domain/artistic/rules';

export type RulesGroup =
  'categories' | 'units' | 'components' | 'jury' | 'combination' | 'sanctions';

export interface RulesField {
  group: RulesGroup;
  path: (string | number)[];
  /** Libellés du document (catégorie, critère…), jamais traduits */
  item: string;
  /** Clé `rulesProfiles.field_<name>` */
  name: string;
  value: number | null;
  /** Valeur affichée = valeur du document / unit (1000 : secondes ; 0.01 : pour cent) */
  unit: number;
  /** Vide : « aucune borne » */
  nullable: boolean;
}

export function rulesFields(p: RulesProfile): RulesField[] {
  const fields: RulesField[] = [];
  const add = (
    group: RulesGroup,
    path: (string | number)[],
    item: string,
    name: string,
    value: number | null,
    { unit = 1, nullable = false } = {}
  ) => fields.push({ group, path, item, name, value, unit, nullable });
  const optional = { nullable: true };

  p.categories.forEach((c, i) => {
    const at = ['categories', i];
    add('categories', [...at, 'minFighters'], c.label, 'minFighters', c.minFighters);
    add('categories', [...at, 'maxFighters'], c.label, 'maxFighters', c.maxFighters);
    c.timings.forEach((timing, j) => {
      const item = timing.program === 'single' ? c.label : `${c.label} (${timing.program})`;
      for (const key of ['minMs', 'maxMs', 'slotMs'] as const)
        add('categories', [...at, 'timings', j, key], item, key, timing[key], {
          unit: 1000,
          nullable: true,
        });
    });
    const o = c.opposition;
    if (!o) return;
    const opp = [...at, 'opposition'];
    add('categories', [...opp, 'ratio'], c.label, 'ratio', o.ratio, { unit: 0.01 });
    add('categories', [...opp, 'minFighters'], c.label, 'oppositionFighters', o.minFighters);
    add('categories', [...opp, 'breathingMs'], c.label, 'breathingMs', o.breathingMs, {
      unit: 1000,
    });
  });

  const units = p.units;
  if (units.kind === 'fixedCells') {
    units.cells.forEach((c, i) => {
      add('units', ['units', 'cells', i, 'passCount'], c.label, 'passCount', c.passCount);
      add('units', ['units', 'cells', i, 'points'], c.label, 'points', c.points);
    });
  } else {
    add('units', ['units', 'minPhrases'], '', 'minPhrases', units.minPhrases, optional);
    add('units', ['units', 'maxPhrases'], '', 'maxPhrases', units.maxPhrases, optional);
    units.classes.forEach((c, i) =>
      add('units', ['units', 'classes', i, 'coefficient'], c.label, 'coefficient', c.coefficient)
    );
  }

  p.components.forEach((c, i) => {
    const at = ['components', i];
    add('components', [...at, 'weight'], c.label, 'weight', c.weight);
    if (c.kind === 'subtractive') {
      add(
        'components',
        [...at, 'maxRepeatsPerPass'],
        c.label,
        'maxRepeats',
        c.maxRepeatsPerPass,
        optional
      );
      c.deductions.forEach((d, j) =>
        add(
          'components',
          [...at, 'deductions', j, 'points'],
          `${c.label} · ${d.label}`,
          'points',
          d.points
        )
      );
    } else {
      c.criteria.forEach((x, j) =>
        add('components', [...at, 'criteria', j, 'max'], `${c.label} · ${x.label}`, 'max', x.max)
      );
    }
  });

  for (const level of ['regional', 'national'] as const) {
    const size = p.jury[level];
    if (!size) continue;
    add('jury', ['jury', level, 'min'], '', `${level}Min`, size.min);
    add('jury', ['jury', level, 'max'], '', `${level}Max`, size.max);
  }
  add(
    'jury',
    ['jury', 'minJudgesForExtremes'],
    '',
    'minJudgesForExtremes',
    p.jury.minJudgesForExtremes
  );

  const k = p.combination;
  add(
    'combination',
    ['combination', 'combinedScaleMax'],
    '',
    'combinedScaleMax',
    k.combinedScaleMax
  );
  add('combination', ['combination', 'finalDivisor'], '', 'finalDivisor', k.finalDivisor, optional);
  add('combination', ['combination', 'displayDecimals'], '', 'displayDecimals', k.displayDecimals);

  for (const family of ['fixedPenalties', 'bonuses'] as const)
    p[family].forEach((x, i) => {
      add('sanctions', [family, i, 'points'], x.label, 'points', x.points);
      add('sanctions', [family, i, 'maxCount'], x.label, 'maxCount', x.maxCount, optional);
    });
  p.formulaPenalties.forEach((f, i) => {
    add('sanctions', ['formulaPenalties', i, 'pointsPerStep'], f.label, 'points', f.pointsPerStep);
    const opposition = f.measure === 'missingOpposition';
    add(
      'sanctions',
      ['formulaPenalties', i, 'step'],
      f.label,
      opposition ? 'stepRatio' : 'stepMs',
      f.step,
      { unit: opposition ? 0.01 : 1000 }
    );
  });
  p.cards.forEach((card, i) => {
    if (card.effect.kind === 'points')
      add('sanctions', ['cards', i, 'effect', 'points'], card.label, 'points', card.effect.points);
  });
  return fields;
}

/** Valeur du document telle qu'affichée (sans bruit d'arrondi) */
export const displayValue = (f: RulesField): string =>
  f.value === null ? '' : String(Number((f.value / f.unit).toFixed(6)));

/** Copie du document avec les saisies ; null : une saisie n'est pas un nombre */
export function applyDrafts(
  profile: RulesProfile,
  drafts: Record<string, string>
): RulesProfile | null {
  const copy = structuredClone(profile);
  for (const f of rulesFields(profile)) {
    const text = drafts[f.path.join('.')]?.trim().replace(',', '.');
    if (text === undefined) continue;
    const value = text === '' ? null : Number((Number(text) * f.unit).toFixed(6));
    if (value === null ? !f.nullable : !Number.isFinite(value)) return null;
    let node = copy as unknown as Record<string | number, unknown>;
    for (const key of f.path.slice(0, -1)) node = node[key] as Record<string | number, unknown>;
    node[f.path[f.path.length - 1]] = value;
  }
  return copy;
}
