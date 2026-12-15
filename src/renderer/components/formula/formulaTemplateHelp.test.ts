/**
 * Aide des modèles de formule (#1948) : déroulé lu sur la formule du modèle (poules,
 * qualification, tableau préliminaire, entrées directes, tirage par paires, équipes) et public
 * visé, en français (fr.json).
 */
import { describe, expect, it } from 'vitest';
import fr from '../../locales/fr.json';
import { providedTemplates } from '../../../shared/domain/formula/presets/bpmTemplates';
import { Weapon } from '../../../shared/types';
import type { FormulaV2, PoolRoundPhase } from '../../../shared/domain/formula/formulaV2';
import { formulaHelpSteps, templateAppliesLines, templateFormula } from './formulaTemplateHelp';

const tr = (key: string, p?: Record<string, string | number>) => {
  const raw = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], fr);
  if (typeof raw !== 'string') return key;
  return raw.replace(/\{\{(\w+)\}\}/g, (_, v) => String(p?.[v] ?? ''));
};
const all = providedTemplates();
const byId = (id: string) => {
  const t = all.find(x => x.id === id);
  if (!t) throw new Error(id);
  return t;
};

describe('formulaHelpSteps : un modèle en clair', () => {
  it('FIE mixte A : poules, préliminaire jusqu’à 32, tableau de 64 en trois blocs, paires jusqu’à 16', () => {
    const t = byId('fie-2026-2027/ind-mixte-a-seniors');
    const steps = formulaHelpSteps(templateFormula(t, Weapon.EPEE), tr);
    expect(steps.map(s => s.title)).toEqual([
      'Tour de poules 1',
      'Tableau 1',
      'Tableau 2',
      'Classement final',
    ]);
    expect(steps[0].details).toContain('70 % des tireurs passent à la phase suivante.');
    expect(steps[1].details[0]).toBe(
      'Tableau préliminaire en 15 touches, arrêté quand il reste 32 tireurs.'
    );
    expect(steps[2].details).toEqual(
      expect.arrayContaining([
        'Élimination directe en 15 touches jusqu’à la finale.'.replace('’', "'"),
        "Entrée directe : places 1 à 16 de l'ordre d'entrée de l'épreuve.",
        'Entrée directe : places 1 à 16 du classement : Tour de poules 1.',
        "Tirage au sort par paires (1-2, 3-4…), jusqu'au rang 16, au rang au-delà",
      ])
    );
    expect(templateAppliesLines(t, tr)).toEqual(
      expect.arrayContaining(['Individuel', expect.stringMatching(/^Championnat : /)])
    );
  });

  it('modèle bpm (brouillon) : lu sous l’arme de l’épreuve, finit par le classement final', () => {
    const t = byId('bpm/E/SEN/ind/standard');
    const steps = formulaHelpSteps(templateFormula(t, Weapon.EPEE), tr);
    expect(steps[0].title).toBe('Tour de poules 1');
    expect(steps[0].details[0]).toMatch(/^Poules de \d+ à \d+ tireurs, matchs en 5 touches\.$/);
    expect(steps[steps.length - 1].title).toBe('Classement final');
  });

  it('chaque modèle fourni se lit sans clé manquante', () => {
    for (const t of all) {
      const text = formulaHelpSteps(templateFormula(t), tr)
        .flatMap(s => [s.title, ...s.details])
        .concat(templateAppliesLines(t, tr))
        .join('\n');
      expect(text, t.id).not.toMatch(/formulaCatalog\.|\{\{/);
    }
  });

  it('23.2 : numéros de série avec « au plus », complément de l’effectif, effectif réuni (ADR-0082)', () => {
    const t = byId('ffe-2025-2026/epee-ind-nationale-seniors-hommes');
    const steps = formulaHelpSteps(templateFormula(t, Weapon.EPEE), tr);
    const nationale = steps.find(s => s.title === 'Tour de poules 2')!;
    expect(nationale.details).toEqual(
      expect.arrayContaining([
        "Entrée directe : au plus 16 tireurs aux numéros de série 1 à 1000 de l'ordre d'entrée de l'épreuve.",
        "Entrée directe : au plus 16 tireurs aux numéros de série 1001 à dernier de l'ordre d'entrée de l'épreuve.",
        "Entrée directe : à partir de la place 1 du classement : Tour de poules 1, autant qu'il en faut pour atteindre l'effectif cible.",
        'Effectif réuni : 96.',
      ])
    );
    // Plus de plage de places pour ces entrées
    expect(nationale.details.join('\n')).not.toMatch(/places \d+ à \d+/);
  });

  it('numéros de série sans « au plus » ni borne : tout l’intervalle', () => {
    const t = byId('ffe-2025-2026/epee-ind-nationale-seniors-hommes');
    const f = structuredClone(templateFormula(t, Weapon.EPEE)) as FormulaV2;
    (f.phases[2] as PoolRoundPhase).entries = [
      { from: 'initial', serials: { from: 10, to: 20 } },
      { from: 'initial', serials: {} },
    ];
    const lines = formulaHelpSteps(f, tr).find(s => s.title === 'Tour de poules 2')!.details;
    expect(lines).toEqual(
      expect.arrayContaining([
        "Entrée directe : numéros de série 10 à 20 de l'ordre d'entrée de l'épreuve.",
        "Entrée directe : numéros de série 1 à dernier de l'ordre d'entrée de l'épreuve.",
      ])
    );
  });

  it('équipes : règle de rencontre et rang des équipes', () => {
    const t = all.find(
      x =>
        x.applies?.team &&
        x.body.kind === 'formula' &&
        x.body.formula.general.teamEntryRanking === 'ffe'
    );
    expect(t).toBeDefined();
    const steps = formulaHelpSteps(templateFormula(t!), tr);
    const final = steps[steps.length - 1];
    expect(final.details.join(' ')).toMatch(/titulaires/);
    expect(final.details).toContain(
      'Rang des équipes : règle FFE, total des numéros de série des trois meilleurs.'
    );
  });
});
