/**
 * Catalogue fédéral FFE épée 2025-2026 (docs/adr/0047, ticket #2356, lot A) : ids, arme, formule
 * sans remarque, sélection par `suggestTemplates`, valeurs attendues tirées du règlement sportif
 * épée du 11-09-2025 (articles cités).
 */
import { describe, expect, it } from 'vitest';
import { Category, Gender, Weapon, type FederalCompetitionInfo } from '../../../types';
import { simulateFormula } from '../../../utils/customRankingCalculator';
import { templateIssues, type FormulaTemplate } from '../formulaTemplate';
import { formulaV2Issues, simulationFormulaOf, type FormulaScope } from '../formulaV2Operations';
import { teamFormulaIssues } from '../../teams/teamMatchRule';
import type { FormulaV2, PoolRoundPhase, TableauPhase } from '../formulaV2';
import { suggestTemplates } from '../templateSelection';
import { providedTemplates } from './bpmTemplates';
import { FFE_2025_2026 } from './ffe-2025-2026';
import { FFE_EPEE_2025_2026 } from './ffe-2025-2026-epee';

const P = 'ffe-2025-2026/epee-';
const byId = (slug: string): FormulaTemplate => {
  const t = FFE_EPEE_2025_2026.find(x => x.id === `${P}${slug}`);
  if (!t) throw new Error(`modèle absent : ${slug}`);
  return t;
};
const formulaOf = (t: FormulaTemplate): FormulaV2 => {
  if (t.body.kind !== 'formula') throw new Error(`${t.id} : formule v2 attendue`);
  return t.body.formula;
};
const pools = (f: FormulaV2) => f.phases.filter((p): p is PoolRoundPhase => p.kind === 'pool');
const tabs = (f: FormulaV2) => f.phases.filter((p): p is TableauPhase => p.kind === 'tableau');
const scopeOf = (t: FormulaTemplate, count: number): FormulaScope =>
  t.applies?.team
    ? { weapon: Weapon.EPEE, isTeamEvent: true, teamCount: count }
    : { weapon: Weapon.EPEE, isTeamEvent: false, fencerCount: count };

/** Simulation phase par phase : [nature, entrants, poules ou tableau, matchs, qualifiés] */
function phasesOf(slug: string, count: number) {
  const sim = simulateFormula(count, simulationFormulaOf(formulaOf(byId(slug))), Weapon.EPEE);
  return {
    phases: sim.phases.map(p => [
      p.type,
      p.inputFencers,
      p.poolCount ?? p.bracketSize,
      p.matchCount,
      p.advancingFencers ?? null,
    ]),
    matches: sim.totalMatches,
    warnings: sim.warnings,
  };
}

const header = (o: Partial<FederalCompetitionInfo>): FederalCompetitionInfo => ({
  federation: 'FFE',
  weapon: 'E',
  ...o,
});

describe('FFE épée 2025-2026 : catalogue (RS épée, 11-09-2025)', () => {
  it('ids ffe-2025-2026/epee-<slug>, arme épée seule, source et saison du règlement', () => {
    expect(FFE_EPEE_2025_2026.length).toBeGreaterThan(0);
    for (const t of FFE_EPEE_2025_2026) {
      expect(t.id, t.id).toMatch(/^ffe-2025-2026\/epee-[a-z0-9-]+$/);
      expect(t.name, t.id).toMatch(/^FFE épée · /);
      expect(t.applies?.weapons, t.id).toEqual([Weapon.EPEE]);
      expect(t.applies?.domains, t.id).toEqual(['N']);
      expect(t.season, t.id).toBe('2025-2026');
      expect(t.reference, t.id).toContain('Règlement sportif épée 2025-2026 (11-09-2025)');
      expect(t.reference, t.id).toMatch(/\d/);
      expect(t.validation, t.id).toEqual({ status: 'to_validate' });
    }
    expect(new Set(FFE_EPEE_2025_2026.map(t => t.id)).size).toBe(FFE_EPEE_2025_2026.length);
  });

  it('catalogue : modèles épée dans providedTemplates(), modèles fleuret inchangés au fleuret', () => {
    const ids = providedTemplates().map(t => t.id);
    for (const t of FFE_EPEE_2025_2026) expect(ids).toContain(t.id);
    expect(FFE_2025_2026.every(t => t.applies?.weapons?.join() === Weapon.FOIL)).toBe(true);
    expect(FFE_2025_2026.every(t => t.id.startsWith('ffe-2025-2026/fleuret-'))).toBe(true);
  });

  it('chaque modèle : aucune remarque (formule v2, équipes), sur des effectifs donnés', () => {
    for (const t of FFE_EPEE_2025_2026) {
      expect(templateIssues(t), t.id).toEqual([]);
      for (const n of [8, 16, 24, 32, 40, 64, 80, 96, 100, 128, 150]) {
        expect(formulaV2Issues(formulaOf(t), scopeOf(t, n)), `${t.id} × ${n}`).toEqual([]);
        expect(teamFormulaIssues(formulaOf(t), scopeOf(t, n)), `${t.id} × ${n}`).toEqual([]);
      }
    }
  });

  it('un modèle par sexe seulement quand la formule diffère (RS 21.2/21.3, 19.1/19.2)', () => {
    expect(byId('ind-m17-m20-n2-hommes').applies?.genders).toEqual([Gender.MALE]);
    expect(byId('ind-m17-m20-n2-dames').applies?.genders).toEqual([Gender.FEMALE]);
    expect(byId('ind-nationale-dames-1-jour').applies?.genders).toEqual([Gender.FEMALE]);
    // même formule pour les deux sexes : un seul modèle (21.1, 25.1, 25.2, 25.3 et 25.4, 26.1, 26.2)
    for (const slug of [
      'ind-m17-m20-n1',
      'ind-seniors-n1',
      'ind-seniors-n2',
      'ind-seniors-n3',
      'eq-seniors-finale-n1-n2',
      'eq-seniors-n3',
    ])
      expect(byId(slug).applies?.genders, slug).toBeUndefined();
  });

  it('tirage : strict partout (le RS épée ne prévoit ni paires ni groupes)', () => {
    for (const t of FFE_EPEE_2025_2026)
      for (const p of tabs(formulaOf(t))) expect(p.draw, t.id).toBeUndefined();
  });
});

describe('FFE épée : nationale M17 / M20 hommes sur 1,5 jour (19.2)', () => {
  const t = byId('ind-nationale-m17-m20-hommes-1-5-jour');
  const f = formulaOf(t);

  it('applique à M17 et M20 hommes, au-delà de 96 inscrits', () => {
    expect(t.applies).toMatchObject({
      categories: [Category.U17, Category.U20],
      genders: [Gender.MALE],
      team: false,
      entries: { min: 97 },
    });
    expect(t.reference).toMatch(/19\.2/);
    // Abandon d'un tireur issu de la qualificative : réglé sur la nationale (docs/adr/0083)
    expect(t.reference).toMatch(/ADR-0083/);
    expect(t.reference).not.toMatch(/non géré/);
  });

  it('qualificative : poules à 7 ou 6, jusqu’à 20 % d’éliminés (80 % par défaut)', () => {
    expect(f.phases.map(p => p.kind)).toEqual(['pool', 'tableau', 'pool', 'tableau']);
    const [qualificative] = pools(f);
    expect(qualificative).toMatchObject({ id: 'qualificative', sizeMin: 6, sizeMax: 7 });
    expect(qualificative.qualification).toEqual({ mode: 'percentage', percentage: 80 });
  });

  it('qualificative : 32 directs (rangs 1 à 32, ex aequo par le classement initial), tableau qui qualifie 64', () => {
    const [, tableauQualificatif, nationale] = f.phases as [
      PoolRoundPhase,
      TableauPhase,
      PoolRoundPhase,
      TableauPhase,
    ];
    expect(tableauQualificatif).toMatchObject({ id: 'tableau-qualificatif', stopAt: 64 });
    expect(nationale.entries).toEqual([
      { from: 'qualificative', ranks: { from: 1, to: 32 }, ties: 'initial_ranking' },
    ]);
  });

  it('nationale : 96, poules à 6, 64 qualifiés, barrage en 5 touches, tableau sans repêchage', () => {
    const nationale = pools(f)[1];
    expect(nationale).toMatchObject({ id: 'nationale', sizeMin: 6, sizeMax: 6, target: 96 });
    expect(nationale.qualification).toEqual({ mode: 'fixed_count', count: 64, ties: 'barrage' });
    // Abandon pendant ce tour d'un tireur issu de la qualificative : dernier (docs/adr/0083)
    expect(nationale.abandonLast).toBe(true);
    expect(pools(f)[0].abandonLast).toBeUndefined();
    const final = tabs(f)[1];
    expect(final).toMatchObject({ id: 'tableau-national', thirdPlace: false, allPlaces: false });
    expect(final.stopAt).toBeUndefined();
    expect(final.entries).toBeUndefined();
  });

  it('simulation (150 inscrits) : 96 en 16 poules de 6, 64 au tableau de 64', () => {
    // 150 tireurs : 22 poules (438 matchs), 120 qualifiés (80 %) ; tableau de 88 (120 − 32) jusqu'à
    // 64 (24 matchs) ; nationale de 96 en 16 poules de 6 (240), 64 au tableau de 64 (63)
    const s = phasesOf('ind-nationale-m17-m20-hommes-1-5-jour', 150);
    expect(s.phases).toEqual([
      ['pool_round', 150, 22, 438, 120],
      ['direct_elimination', 88, 128, 24, 64],
      ['pool_round', 96, 16, 240, 64],
      ['direct_elimination', 64, 64, 63, null],
    ]);
    expect(s.matches).toBe(438 + 24 + 240 + 63);
    expect(s.warnings.some(w => w.includes('impossible'))).toBe(false);
  });
});

describe('FFE épée : épreuve nationale seniors hommes, qualificative et nationale (23.2, ADR-0082)', () => {
  const t = byId('ind-nationale-seniors-hommes');
  const f = formulaOf(t);
  const [qualificative, tableauQualificatif, nationale, tableauNational] = f.phases as [
    PoolRoundPhase,
    TableauPhase,
    PoolRoundPhase,
    TableauPhase,
  ];

  it('épée hommes senior seulement, à valider, article 23.2 et ADR-0082 cités', () => {
    expect(t.applies).toMatchObject({
      weapons: [Weapon.EPEE],
      categories: [Category.SENIOR],
      genders: [Gender.MALE],
      team: false,
    });
    expect(t.applies?.entries).toBeUndefined();
    expect(t.validation).toEqual({ status: 'to_validate' });
    expect(t.reference).toMatch(/23\.2/);
    expect(t.reference).toMatch(/ADR-0082/);
    // Cas non automatisé, dit dans la référence : 30 % dépassables pour un T256 ; abandon d'un
    // tireur issu de la qualificative réglé sur la nationale (docs/adr/0083)
    expect(t.reference).toMatch(/T256/);
    expect(t.reference).toMatch(/ADR-0083/);
    expect(t.reference).not.toMatch(/non géré/);
    expect(f.phases.find(p => p.id === 'nationale')).toMatchObject({
      kind: 'pool',
      abandonLast: true,
    });
  });

  it('sans remarque bloquante, sur des effectifs de 8 à 300', () => {
    expect(templateIssues(t)).toEqual([]);
    for (const n of [8, 32, 64, 96, 130, 200, 300])
      expect(formulaV2Issues(f, scopeOf(t, n)), `× ${n}`).toEqual([]);
  });

  it('qualificative : poules à 7 ou 6, 70 % qualifiés par défaut (jusqu’à 30 % d’éliminés)', () => {
    expect(f.phases.map(p => p.kind)).toEqual(['pool', 'tableau', 'pool', 'tableau']);
    expect(qualificative).toMatchObject({ id: 'qualificative', sizeMin: 6, sizeMax: 7 });
    expect(qualificative.qualification).toEqual({ mode: 'percentage', percentage: 70 });
    expect(qualificative.entries).toBeUndefined();
  });

  it('tableau de la qualificative arrêté à 64 : il qualifie 64 tireurs', () => {
    expect(tableauQualificatif).toMatchObject({ id: 'tableau-qualificatif', stopAt: 64 });
  });

  it('nationale : 96, poules à 6, 64 qualifiés avec barrage en 5 touches', () => {
    expect(nationale).toMatchObject({ id: 'nationale', sizeMin: 6, sizeMax: 6, target: 96 });
    expect(nationale.qualification).toEqual({ mode: 'fixed_count', count: 64, ties: 'barrage' });
  });

  it('nationale : top 64 FIE (≤ 1000, au plus 16), 16 premiers FFE (> 1000), puis X qui complète 96', () => {
    expect(nationale.entries).toEqual([
      { from: 'initial', serials: { to: 1000 }, count: 16 },
      { from: 'initial', serials: { from: 1001 }, count: 16 },
      { from: 'qualificative', ranks: { from: 1, fill: true }, ties: 'initial_ranking' },
    ]);
  });

  it('tableau national : sans repêchage, sans entrée ni arrêt', () => {
    expect(tableauNational).toMatchObject({
      id: 'tableau-national',
      thirdPlace: false,
      allPlaces: false,
    });
    expect(tableauNational.stopAt).toBeUndefined();
    expect(tableauNational.entries).toBeUndefined();
  });

  it('simulation (150 inscrits) : 96 en 16 poules de 6 dont 32 directs, 64 au tableau de 64', () => {
    // Numéros de série inconnus en simulation : 16 + 16 directs au plus, X = 96 − 32 − 64 = 0.
    // Qualificative : 118 tireurs (150 − 32 directs) en 17 poules (351 matchs), 83 qualifiés (70 %) ;
    // tableau qualificatif de 83 jusqu'à 64 (19 matchs) ; nationale de 96 (16 poules de 6, 240
    // matchs), 64 au tableau (63)
    const s = phasesOf('ind-nationale-seniors-hommes', 150);
    expect(s.phases[0]).toEqual(['pool_round', 118, 17, 351, 83]);
    expect(s.phases[1]).toEqual(['direct_elimination', 83, 128, 19, 64]);
    expect(s.phases[2]).toEqual(['pool_round', 96, 16, 240, 64]);
    expect(s.phases[3]).toEqual(['direct_elimination', 64, 64, 63, null]);
    expect(s.warnings.some(w => w.includes('impossible'))).toBe(false);
  });

  it('sélection : épée hommes senior, Championnat « FFE », domaine national', () => {
    const ranked = suggestTemplates(providedTemplates(), {
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
      isTeamEvent: false,
      gender: Gender.MALE,
      federal: header({ championship: 'FFE', domain: 'N' }),
    });
    // En tête sans titre : devant la Semaine de l'épée et les CdF seniors, de même socle
    expect(ranked[0].template.id).toBe(`${P}ind-nationale-seniors-hommes`);
    const semaine = suggestTemplates(providedTemplates(), {
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
      isTeamEvent: false,
      gender: Gender.MALE,
      title: 'Semaine de l’épée',
      federal: header({ championship: 'FFE', domain: 'N' }),
    });
    expect(semaine[0].template.id).toBe(`${P}ind-semaine-de-l-epee-hommes`);
  });

  it('jamais proposé aux dames seniors, aux M17 hommes, au fleuret ni par équipes', () => {
    const ids = (ctx: Parameters<typeof suggestTemplates>[1]) =>
      suggestTemplates(providedTemplates(), ctx).map(s => s.template.id);
    const federal = header({ championship: 'FFE', domain: 'N' });
    const seniorsMen = {
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
      isTeamEvent: false,
      gender: Gender.MALE,
      federal,
    };
    const target = `${P}ind-nationale-seniors-hommes`;
    expect(ids({ ...seniorsMen, gender: Gender.FEMALE })).not.toContain(target);
    expect(ids({ ...seniorsMen, category: Category.U17 })).not.toContain(target);
    expect(ids({ ...seniorsMen, isTeamEvent: true })).not.toContain(target);
    expect(
      ids({ ...seniorsMen, weapon: Weapon.FOIL, federal: header({ weapon: 'F', domain: 'N' }) })
    ).not.toContain(target);
  });
});

describe('FFE épée : nationale M17 / M20 hommes, 96 inscrits ou moins (19)', () => {
  it('formule non donnée par le règlement : pas de modèle (ADR-0047, source manquante)', () => {
    expect(FFE_EPEE_2025_2026.map(t => t.id)).not.toContain(
      'ffe-2025-2026/epee-ind-nationale-m17-m20-hommes-1-jour'
    );
    expect(
      FFE_EPEE_2025_2026.filter(
        t =>
          t.applies?.genders?.includes(Gender.MALE) &&
          t.applies?.categories?.includes(Category.U20) &&
          t.applies?.entries?.max !== undefined
      )
    ).toEqual([]);
  });
});

describe('FFE épée : épreuves sur 1 jour et championnats individuels', () => {
  it('dames (19.1, 23.1) et Semaine de l’épée hommes (18.3) : poules de 7 ou 6, 30 % d’éliminés (70 % par défaut)', () => {
    for (const slug of ['ind-nationale-dames-1-jour', 'ind-semaine-de-l-epee-hommes']) {
      const f = formulaOf(byId(slug));
      expect(pools(f)[0], slug).toMatchObject({ sizeMin: 6, sizeMax: 7 });
      expect(pools(f)[0].qualification, slug).toEqual({ mode: 'percentage', percentage: 70 });
      expect(tabs(f)[0], slug).toMatchObject({ thirdPlace: false, allPlaces: false });
    }
    expect(byId('ind-semaine-de-l-epee-hommes').applies?.championship).toMatch(/Semaine/);
  });

  it('CdF M17 / M20 N1 et N2 hommes (21.1, 21.2) : poules de 7 ou 6, sans éliminé', () => {
    for (const slug of ['ind-m17-m20-n1', 'ind-m17-m20-n2-hommes']) {
      const f = formulaOf(byId(slug));
      expect(pools(f)[0], slug).toMatchObject({ sizeMin: 6, sizeMax: 7 });
      expect(pools(f)[0].qualification, slug).toEqual({ mode: 'all' });
    }
    expect(byId('ind-m17-m20-n1').reference).toMatch(/21\.1/);
  });

  it('CdF M17 / M20 N2 dames (21.3) 20 %, N3 hommes (21.4) 25 % d’éliminés', () => {
    expect(pools(formulaOf(byId('ind-m17-m20-n2-dames')))[0].qualification).toEqual({
      mode: 'percentage',
      percentage: 80,
    });
    expect(pools(formulaOf(byId('ind-m17-m20-n3-hommes')))[0].qualification).toEqual({
      mode: 'percentage',
      percentage: 75,
    });
    // 84 tireurs (21.4) : 12 poules de 7 (252 matchs), 63 qualifiés, tableau de 64 (62 matchs)
    expect(phasesOf('ind-m17-m20-n3-hommes', 84)).toMatchObject({
      phases: [
        ['pool_round', 84, 12, 252, 63],
        ['direct_elimination', 63, 64, 62, null],
      ],
    });
  });

  it('seniors : N1 et N2 sans poule (25.1, 25.2), N3 à 20 % (25.3, 25.4)', () => {
    for (const slug of ['ind-seniors-n1', 'ind-seniors-n2']) {
      const f = formulaOf(byId(slug));
      expect(
        f.phases.map(p => p.kind),
        slug
      ).toEqual(['tableau']);
      expect(tabs(f)[0], slug).toMatchObject({ thirdPlace: false, allPlaces: false });
    }
    const n3 = formulaOf(byId('ind-seniors-n3'));
    expect(pools(n3)[0]).toMatchObject({ sizeMin: 6, sizeMax: 7 });
    expect(pools(n3)[0].qualification).toEqual({ mode: 'percentage', percentage: 80 });
    // 128 tireurs (25.4) : 80 % qualifiés, soit 103, donc tableau de 128
    expect(phasesOf('ind-seniors-n3', 128).phases[1][2]).toBe(128);
  });

  it('Challenge M13 (16.1, 16.2) et Fête des Jeunes M15 (17.1.3, 17.1.4) : poules de 7 ou 6, sans éliminé', () => {
    for (const slug of ['ind-challenge-m13', 'ind-fete-des-jeunes-m15']) {
      const f = formulaOf(byId(slug));
      expect(pools(f)[0], slug).toMatchObject({ sizeMin: 6, sizeMax: 7 });
      expect(pools(f)[0].qualification, slug).toEqual({ mode: 'all' });
    }
    expect(pools(formulaOf(byId('ind-challenge-m13')))[0].maxScore).toBe(4);
    expect(tabs(formulaOf(byId('ind-challenge-m13')))[0].maxScore).toBe(8);
  });
});

describe('FFE épée : poules, tableau et matchs par modèle individuel (RS épée, ADR-0047)', () => {
  /**
   * 84 inscrits : poules à 7 ou 6 → 12 poules de 7 (12 × 21 = 252 matchs). Le pourcentage
   * d'éliminés du règlement donne les qualifiés (arrondi : 84 × 70 % = 58,8 → 59), le tableau
   * est le plus petit tableau de 2^k places qui les contient, avec qualifiés − 1 matchs.
   */
  const POULES_84 = ['pool_round', 84, 12, 252] as const;
  const cases: [slug: string, article: string, qualifies: number, tableau: number][] = [
    // jusqu'à 30 % d'éliminés (70 %) : épreuve nationale dames (19.1, 23.1), Semaine de l'épée (18.3)
    ['ind-nationale-dames-1-jour', '19.1, 23.1 : 30 %', 59, 64],
    ['ind-semaine-de-l-epee-hommes', '18.3 : 30 %', 59, 64],
    // sans éliminé : CdF M17 / M20 N1 et N2 hommes (21.1, 21.2), Challenge M13, Fête des Jeunes M15
    ['ind-m17-m20-n1', '21.1 : sans éliminé', 84, 128],
    ['ind-m17-m20-n2-hommes', '21.2 : sans éliminé', 84, 128],
    ['ind-challenge-m13', '16.1 : sans éliminé', 84, 128],
    ['ind-fete-des-jeunes-m15', '17.1.3 : sans éliminé', 84, 128],
    // jusqu'à 20 % d'éliminées (80 %) : N2 dames M17 / M20 (21.3), seniors N3 (25.3, 25.4)
    ['ind-m17-m20-n2-dames', '21.3 : 20 %', 67, 128],
    ['ind-seniors-n3', '25.3, 25.4 : 20 %', 67, 128],
  ];

  it.each(cases)('%s (%s) : 84 inscrits', (slug, _article, qualifies, tableau) => {
    const s = phasesOf(slug, 84);
    expect(s.phases).toEqual([
      [...POULES_84, qualifies],
      ['direct_elimination', qualifies, tableau, qualifies - 1, null],
    ]);
    expect(s.matches).toBe(252 + qualifies - 1);
    expect(s.warnings.some(w => w.includes('impossible'))).toBe(false);
  });

  it('seniors N1 et N2 (25.1, 25.2) : tableau seul, 100 inscrits → tableau de 128, 99 matchs', () => {
    for (const slug of ['ind-seniors-n1', 'ind-seniors-n2']) {
      const s = phasesOf(slug, 100);
      expect(s.phases, slug).toEqual([['direct_elimination', 100, 128, 99, null]]);
      expect(s.matches, slug).toBe(99);
      expect(
        s.warnings.some(w => w.includes('impossible')),
        slug
      ).toBe(false);
    }
  });
});

describe('FFE épée : équipes (relais FIE, 3 titulaires, 1 remplaçant, 45 touches)', () => {
  it('tous les modèles par équipes : tableau seul en relais FIE', () => {
    const teams = FFE_EPEE_2025_2026.filter(t => t.applies?.team);
    expect(teams.map(t => t.id.replace(P, '')).sort()).toEqual([
      'eq-m17-m20-finale-n1-n2',
      'eq-m17-m20-n3',
      'eq-seniors-finale-n1-n2',
      'eq-seniors-n3',
    ]);
    for (const t of teams) {
      const f = formulaOf(t);
      expect(
        f.phases.map(p => p.kind),
        t.id
      ).toEqual(['tableau']);
      expect(f.general.teamMatch, t.id).toEqual({
        starters: 3,
        reserves: 1,
        relayStep: 5,
        relayOrder: 'fie',
      });
      expect(tabs(f)[0].maxScore, t.id).toBe(45);
    }
  });

  it('finale seniors N1 et N2 (26.1, 9.2.2) : toutes les places, classement national saisi', () => {
    const f = formulaOf(byId('eq-seniors-finale-n1-n2'));
    expect(tabs(f)[0]).toMatchObject({ thirdPlace: true, allPlaces: true });
    expect(tabs(f)[0].placesUpTo).toBeUndefined();
    expect(f.general.teamEntryRanking).toBe('entered');
    // 16 équipes (1 à 8 pour le titre, 9 à 16 pour le maintien) : tableau de 16, 15 rencontres,
    // 3e place et toutes les places : 9-16 (12 rencontres), 5-8 (4), soit 32
    expect(phasesOf('eq-seniors-finale-n1-n2', 16)).toMatchObject({
      phases: [['direct_elimination', 16, 16, 15 + 1 + 12 + 4, null]],
    });
  });

  it('N3 seniors (26.2, 9.2.1) : 3e place et classement de 5 à 8, numéros de série', () => {
    const f = formulaOf(byId('eq-seniors-n3'));
    expect(tabs(f)[0]).toMatchObject({ thirdPlace: true, allPlaces: true, placesUpTo: 8 });
    expect(f.general.teamEntryRanking).toBe('ffe');
    // 32 équipes : tableau de 32, 31 rencontres, 3e place, places 5-8 (4 rencontres)
    expect(phasesOf('eq-seniors-n3', 32)).toMatchObject({
      phases: [['direct_elimination', 32, 32, 31 + 1 + 4, null]],
    });
  });

  it('M17 / M20 : finale N1 et N2 de 8 équipes (21.5.1), N3 de 32 équipes avec 3e place (21.5.2)', () => {
    const finale = formulaOf(byId('eq-m17-m20-finale-n1-n2'));
    expect(tabs(finale)[0]).toMatchObject({ thirdPlace: true, allPlaces: true, placesUpTo: 8 });
    expect(finale.general.teamEntryRanking).toBe('ffe');
    // 8 équipes : 7 rencontres, 3e place, places 5-8 (4 rencontres)
    expect(phasesOf('eq-m17-m20-finale-n1-n2', 8)).toMatchObject({
      phases: [['direct_elimination', 8, 8, 7 + 1 + 4, null]],
    });
    const n3 = formulaOf(byId('eq-m17-m20-n3'));
    expect(tabs(n3)[0]).toMatchObject({ thirdPlace: true, allPlaces: false });
    expect(phasesOf('eq-m17-m20-n3', 32)).toMatchObject({
      phases: [['direct_elimination', 32, 32, 31 + 1, null]],
    });
  });
});

describe('FFE épée : sélection par suggestTemplates (docs/adr/0047)', () => {
  const all = providedTemplates();
  const first = (ctx: Parameters<typeof suggestTemplates>[1]) =>
    suggestTemplates(all, ctx)[0].template.id.replace(P, '');

  it('épée M17 hommes, Championnat « FFE », 120 inscrits : nationale sur 1,5 jour', () => {
    expect(
      first({
        weapon: Weapon.EPEE,
        category: Category.U17,
        isTeamEvent: false,
        gender: Gender.MALE,
        fencerCount: 120,
        federal: header({ championship: 'FFE', domain: 'N' }),
      })
    ).toBe('ind-nationale-m17-m20-hommes-1-5-jour');
  });

  it('épée M20 hommes, 90 inscrits : le modèle sur 1,5 jour est écarté, aucun modèle sur 1 jour', () => {
    const ranked = suggestTemplates(all, {
      weapon: Weapon.EPEE,
      category: Category.U20,
      isTeamEvent: false,
      gender: Gender.MALE,
      fencerCount: 90,
      federal: header({ championship: 'FFE', domain: 'N' }),
    });
    const ids = ranked.map(s => s.template.id);
    expect(ids).not.toContain(`${P}ind-nationale-m17-m20-hommes-1-5-jour`);
    expect(ids).not.toContain(`${P}ind-nationale-m17-m20-hommes-1-jour`);
  });

  it('épée M17 dames, Championnat « FFE » : nationale dames sur 1 jour, jamais le 1,5 jour', () => {
    const ranked = suggestTemplates(all, {
      weapon: Weapon.EPEE,
      category: Category.U17,
      isTeamEvent: false,
      gender: Gender.FEMALE,
      federal: header({ championship: 'FFE', domain: 'N' }),
    });
    expect(ranked[0].template.id).toBe(`${P}ind-nationale-dames-1-jour`);
    expect(ranked.map(s => s.template.id)).not.toContain(
      `${P}ind-nationale-m17-m20-hommes-1-5-jour`
    );
  });

  it('épée seniors N2 : championnat sans poule ; par équipes M17 N3 : tableau avec 3e place', () => {
    expect(
      first({
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
        isTeamEvent: false,
        gender: Gender.MALE,
        federal: header({ championship: 'N2', domain: 'N' }),
      })
    ).toBe('ind-seniors-n2');
    expect(
      first({
        weapon: Weapon.EPEE,
        category: Category.U17,
        isTeamEvent: true,
        federal: header({ championship: 'N3', domain: 'N' }),
      })
    ).toBe('eq-m17-m20-n3');
  });

  describe('motif de championnat « Semaine de l’épée » (18.1), cherché dans le titre', () => {
    const SEMAINE = `${P}ind-semaine-de-l-epee-hommes`;
    const ctxOf = (category: Category, title?: string, gender = Gender.MALE) => ({
      weapon: Weapon.EPEE,
      category,
      isTeamEvent: false,
      gender,
      title,
      federal: header({ championship: 'FFE', domain: 'N' }),
    });
    const semaine = (ranked: ReturnType<typeof suggestTemplates>) =>
      ranked.find(s => s.template.id === SEMAINE);

    it.each([
      ['senior', 'Semaine de l’épée seniors', Category.SENIOR],
      ['M20', 'Semaine de l’épée - M20 hommes', Category.U20],
      ['M17', 'Semaine de l’épée - M17 hommes', Category.U17],
    ])('épée hommes %s : le titre « %s » donne le modèle en tête', (_nom, title, category) => {
      const ranked = suggestTemplates(all, ctxOf(category, title));
      expect(ranked[0].template.id).toBe(SEMAINE);
      expect(ranked[0].reasons.map(r => r.criterion)).toContain('championship');
    });

    it('sans accent, casse différente, apostrophe droite : même modèle', () => {
      for (const title of [
        'SEMAINE DE L’ÉPÉE',
        'semaine de l’epee',
        "Semaine de l'epee - Dimanche M20",
        'Coupe : Semaine De L’Épée',
      ]) {
        expect(suggestTemplates(all, ctxOf(Category.U20, title))[0].template.id, title).toBe(
          SEMAINE
        );
      }
    });

    it('titre de l’en-tête fédéral (sans titre du contexte) : même sélection', () => {
      const ranked = suggestTemplates(all, {
        ...ctxOf(Category.SENIOR),
        federal: header({ championship: 'FFE', domain: 'N', title: 'Semaine de l’épée' }),
      });
      expect(ranked[0].template.id).toBe(SEMAINE);
    });

    it('sans ce titre : plus en tête pour les M17 / M20, sans critère de championnat pour les seniors', () => {
      for (const category of [Category.U17, Category.U20]) {
        for (const title of [undefined, 'Nationale épée M17 hommes', 'Semaine du fleuret']) {
          const ranked = suggestTemplates(all, ctxOf(category, title));
          expect(ranked[0].template.id, `${category} ${title}`).not.toBe(SEMAINE);
        }
      }
      const withTitle = semaine(suggestTemplates(all, ctxOf(Category.SENIOR, 'Semaine de l’épée')));
      const without = semaine(suggestTemplates(all, ctxOf(Category.SENIOR)));
      expect(withTitle?.reasons.map(r => r.criterion)).toContain('championship');
      expect(without?.reasons.map(r => r.criterion)).not.toContain('championship');
      expect(withTitle!.score - without!.score).toBeGreaterThanOrEqual(64);
    });

    it('épée dames : le modèle hommes n’est jamais proposé, même avec le titre', () => {
      for (const category of [Category.SENIOR, Category.U20, Category.U17])
        expect(
          semaine(suggestTemplates(all, ctxOf(category, 'Semaine de l’épée', Gender.FEMALE)))
        ).toBeUndefined();
    });
  });

  it('fleuret : aucun modèle épée proposé', () => {
    const ranked = suggestTemplates(all, {
      weapon: Weapon.FOIL,
      category: Category.U17,
      isTeamEvent: false,
      gender: Gender.MALE,
      federal: header({ championship: 'N1', domain: 'N', weapon: 'F' }),
    });
    expect(ranked.some(s => s.template.id.startsWith(P))).toBe(false);
  });
});
