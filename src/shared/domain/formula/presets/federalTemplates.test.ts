/**
 * Catalogue fédéral (docs/adr/0047, « Test de chaque modèle fourni ») : chaque modèle fourni
 * sans remarque bloquante (formulaV2Issues, teamFormulaIssues) ; pour chaque modèle fédéral,
 * poules, tableau et matchs sur des effectifs donnés (simulation existante), valeurs attendues
 * tirées de l'article cité. Les matchs comptent la petite finale et les tableaux de classement
 * (« toutes les places », borne placesUpTo) que le modèle fait tirer (tableauMatchCount). Fichiers par source et saison, saison du document, référence,
 * statut « à valider ».
 */
import { describe, expect, it } from 'vitest';
import { Category, Gender, Weapon } from '../../../types';
import { simulateFormula } from '../../../utils/customRankingCalculator';
import {
  formulaDeviations,
  templateIssues,
  templateToSettings,
  type FormulaTemplate,
} from '../formulaTemplate';
import { formulaV2Issues, simulationFormulaOf, type FormulaScope } from '../formulaV2Operations';
import { teamFormulaIssues } from '../../teams/teamMatchRule';
import {
  customFormulaOf,
  type FormulaV2,
  type PoolRoundPhase,
  type TableauPhase,
} from '../formulaV2';
import { FEDERAL_TEMPLATES, providedTemplates } from './bpmTemplates';
import { FIE_2026_2027 } from './fie-2026-2027';
import { FFE_2025_2026 } from './ffe-2025-2026';
import { ASL_2026_2027 } from './asl-2026-2027';

const byId = (id: string): FormulaTemplate => {
  const t = providedTemplates().find(x => x.id === id);
  if (!t) throw new Error(`modèle absent : ${id}`);
  return t;
};
const formulaOfTemplate = (t: FormulaTemplate): FormulaV2 => {
  if (t.body.kind !== 'formula') throw new Error(`${t.id} : formule v2 attendue`);
  return t.body.formula;
};
const scopeOf = (t: FormulaTemplate, count?: number): FormulaScope => {
  const team = t.applies?.team === true;
  return {
    weapon: t.applies!.weapons![0],
    isTeamEvent: team,
    ...(count !== undefined ? (team ? { teamCount: count } : { fencerCount: count }) : {}),
  };
};
const pool = (f: FormulaV2) => f.phases.find((p): p is PoolRoundPhase => p.kind === 'pool');
const tab = (f: FormulaV2) => f.phases.find((p): p is TableauPhase => p.kind === 'tableau')!;

/** Simulation : poules (nombre), tableau (taille), matchs (total) */
function simulate(id: string, count: number) {
  const t = byId(id);
  const sim = simulateFormula(
    count,
    simulationFormulaOf(formulaOfTemplate(t)),
    t.applies!.weapons![0]
  );
  const pools = sim.phases.find(p => p.type === 'pool_round');
  const de = sim.phases.find(p => p.type === 'direct_elimination');
  return {
    pools: pools?.poolCount ?? 0,
    sizes: pools?.poolSizes ?? [],
    bracket: de?.bracketSize,
    matches: sim.totalMatches,
  };
}

describe('catalogue fédéral : fichiers, saison, référence, statut (docs/adr/0047)', () => {
  it('un fichier par règlement et saison, assemblé avec « bpm » dans providedTemplates()', () => {
    const ids = providedTemplates().map(t => t.id);
    for (const t of FEDERAL_TEMPLATES) expect(ids).toContain(t.id);
    expect(FIE_2026_2027.every(t => t.id.startsWith('fie-2026-2027/'))).toBe(true);
    expect(FFE_2025_2026.every(t => t.id.startsWith('ffe-2025-2026/'))).toBe(true);
    expect(ASL_2026_2027.every(t => t.id.startsWith('asl-2026-2027/'))).toBe(true);
  });

  it('saison du document fourni, référence, corps en formule v2, né « à valider »', () => {
    const seasons = { fie: '2026-2027', ffe: '2025-2026', asl: '2026-2027' };
    for (const t of FEDERAL_TEMPLATES) {
      const source = t.id.slice(0, 3) as keyof typeof seasons;
      expect(t.season, t.id).toBe(seasons[source]);
      expect(t.reference, t.id).toMatch(/\d/);
      expect(t.body.kind, t.id).toBe('formula');
      expect(t.validation, t.id).toEqual({ status: 'to_validate' });
    }
  });

  it('tirage « groups » : aucun modèle fédéral (fie, ffe, asl) ne l’emploie (docs/adr/0045)', () => {
    const sources = new Set(FEDERAL_TEMPLATES.map(t => t.id.split('-')[0]));
    expect([...sources].sort()).toEqual(['asl', 'ffe', 'fie']);
    const tableaux = FEDERAL_TEMPLATES.flatMap(t =>
      formulaOfTemplate(t)
        .phases.filter((p): p is TableauPhase => p.kind === 'tableau')
        .map(p => ({ id: t.id, draw: p.draw }))
    );
    expect(tableaux.length).toBeGreaterThan(0);
    expect(tableaux.filter(p => p.draw === 'groups')).toEqual([]);
  });

  it('modèles « bpm » : ni validation ni saison (aucun règlement revendiqué)', () => {
    for (const t of providedTemplates().filter(x => x.id.startsWith('bpm/'))) {
      expect(t.validation, t.id).toBeUndefined();
      expect(t.season, t.id).toBeUndefined();
    }
  });

  it('critères : arme, catégories, type, domaine ; FFE_2025_2026 au fleuret seulement (l’épée : federalTemplatesEpee.test.ts) ; ASL individuel', () => {
    for (const t of FEDERAL_TEMPLATES) {
      expect(t.applies?.weapons?.length, t.id).toBeGreaterThan(0);
      expect(t.applies?.categories?.length, t.id).toBeGreaterThan(0);
      expect(typeof t.applies?.team, t.id).toBe('boolean');
      expect(t.applies?.domains?.length, t.id).toBeGreaterThan(0);
      // Tous I ou N : une épreuve régionale ou départementale reçoit le standard (docs/adr/0047, amendée le 2026-12-11)
      for (const d of t.applies?.domains ?? []) expect(['I', 'N'], t.id).toContain(d);
    }
    expect(FFE_2025_2026.every(t => t.applies?.weapons?.join() === Weapon.FOIL)).toBe(true);
    expect(ASL_2026_2027.every(t => t.applies?.team === false)).toBe(true);
    expect(ASL_2026_2027.every(t => t.applies?.weapons?.join() === Weapon.LASER)).toBe(true);
  });

  it('un modèle par sexe quand la formule d’un championnat diffère (RS fleuret 21.2/21.3, 24.2/24.3, 25.1/25.2)', () => {
    expect(byId('ffe-2025-2026/fleuret-ind-m17-m20-n2-hommes').applies?.genders).toEqual([
      Gender.MALE,
    ]);
    expect(byId('ffe-2025-2026/fleuret-ind-m17-m20-n2-dames').applies?.genders).toEqual([
      Gender.FEMALE,
    ]);
    expect(byId('ffe-2025-2026/fleuret-eq-seniors-n2-dames').applies?.genders).toEqual([
      Gender.FEMALE,
    ]);
    expect(byId('ffe-2025-2026/fleuret-ind-m17-m20-n1').applies?.genders).toBeUndefined();
  });
});

describe('chaque modèle fourni : aucune remarque bloquante (docs/adr/0047)', () => {
  it('templateIssues (formulaV2Issues, teamFormulaIssues compris) : aucune', () => {
    for (const t of providedTemplates()) expect(templateIssues(t), t.id).toEqual([]);
  });

  const COUNTS = [8, 16, 24, 32, 40, 64, 100, 128];
  it.each(FEDERAL_TEMPLATES.map(t => [t.id, t] as const))(
    '%s : formulaV2Issues et teamFormulaIssues sur des effectifs donnés',
    (_id, t) => {
      const f = formulaOfTemplate(t);
      for (const n of COUNTS) {
        expect(formulaV2Issues(f, scopeOf(t, n)), `${t.id} × ${n}`).toEqual([]);
        expect(teamFormulaIssues(f, scopeOf(t, n)), `${t.id} × ${n}`).toEqual([]);
      }
    }
  );

  it('appliqué à une épreuve : formule écrite, état Standard', () => {
    for (const t of FEDERAL_TEMPLATES) {
      const weapon = t.applies!.weapons![0];
      const category = t.applies!.categories![0];
      const settings = templateToSettings(t, weapon, undefined);
      expect(settings.formula, t.id).toEqual(formulaOfTemplate(t));
      expect(settings.formulaOrigin, t.id).toEqual({ templateId: t.id, season: t.season });
      const state = formulaDeviations({ weapon, category, settings }, providedTemplates());
      expect(state.state, t.id).toBe('standard');
    }
  });
});

describe('simulation : places tirées du modèle (docs/adr/0046)', () => {
  it('simulationFormulaOf porte « toutes les places » et placesUpTo ; customFormulaOf non', () => {
    const f = formulaOfTemplate(byId('fie-2026-2027/eq-veterans'));
    const de = (c: ReturnType<typeof customFormulaOf>) =>
      c.phases.find(p => p.type === 'direct_elimination')!.config as unknown as Record<
        string,
        unknown
      >;
    expect(de(simulationFormulaOf(f))).toMatchObject({
      thirdPlaceMatch: true,
      allPlaces: true,
      placesUpTo: 16,
    });
    expect(de(customFormulaOf(f))).not.toHaveProperty('allPlaces');
    expect(de(customFormulaOf(f))).not.toHaveProperty('placesUpTo');
    // Sans « toutes les places » : configuration inchangée
    const n3 = formulaOfTemplate(byId('ffe-2025-2026/fleuret-eq-m17-m20-n3'));
    expect(simulationFormulaOf(n3)).toEqual(customFormulaOf(n3));
  });
});

describe('FIE 2026-2027 : formules et simulation (Règlement d’organisation, août 2026)', () => {
  it('mixte B (o.67, o.72, o.89-o.94) : poules de 7 et 6, éliminés réglés par le DT, tableau sans 3e place', () => {
    for (const id of [
      'fie-2026-2027/ind-mixte-b-mondiaux-cdm-jeunes',
      'fie-2026-2027/ind-mixte-b-zone',
    ]) {
      const f = formulaOfTemplate(byId(id));
      expect(pool(f)).toMatchObject({ sizeMin: 6, sizeMax: 7 });
      expect(pool(f)!.qualification).toEqual({ mode: 'percentage', percentage: 80 });
      expect(tab(f)).toMatchObject({ thirdPlace: false, allPlaces: false });
      expect(tab(f).draw).toBeUndefined();
    }
    // 100 tireurs : 10 poules de 7 et 5 de 6 (o.67.1), 285 matchs ; 80 qualifiés, tableau de
    // 128 intégral (o.93.1), 79 matchs
    const s = simulate('fie-2026-2027/ind-mixte-b-mondiaux-cdm-jeunes', 100);
    expect(s).toMatchObject({ pools: 15, bracket: 128, matches: 285 + 79 });
    expect(s.sizes.filter(n => n === 7)).toHaveLength(10);
    // 42 tireurs : 6 poules de 7 (divisible par 7, o.67.1), 34 qualifiés, tableau de 64
    expect(simulate('fie-2026-2027/ind-mixte-b-zone', 42)).toMatchObject({
      pools: 6,
      bracket: 64,
      matches: 6 * 21 + 33,
    });
  });

  it('vétérans individuel (o.118) : aucun éliminé, poule unique sous 10 concurrents', () => {
    const f = formulaOfTemplate(byId('fie-2026-2027/ind-veterans'));
    expect(pool(f)!.qualification).toEqual({ mode: 'all' });
    // 30 tireurs : 5 poules de 6 (75 matchs), tous au tableau de 32 (29 matchs) — o.118.7
    expect(simulate('fie-2026-2027/ind-veterans', 30)).toMatchObject({
      pools: 5,
      bracket: 32,
      matches: 75 + 29,
    });
    // 9 tireurs : poule unique (o.118.4), 36 matchs, tableau de 16 (8 matchs)
    expect(simulate('fie-2026-2027/ind-veterans', 9)).toMatchObject({
      pools: 1,
      bracket: 16,
      matches: 36 + 8,
    });
  });

  it('équipes, Championnats du monde (o.97-o.99) : tableau seul, 3 + 1, ordre FIE, strict, places jusqu’à 16', () => {
    const f = formulaOfTemplate(byId('fie-2026-2027/eq-championnats-du-monde'));
    expect(pool(f)).toBeUndefined();
    expect(f.general.teamMatch).toEqual({
      starters: 3,
      reserves: 1,
      relayStep: 5,
      relayOrder: 'fie',
    });
    expect(f.general.teamEntryRanking).toBe('entered');
    expect(tab(f)).toMatchObject({ allPlaces: true, placesUpTo: 16 });
    expect(tab(f).draw).toBeUndefined();
    // 16 équipes : tableau de 16 (annexe B), 15 rencontres, 3e place et toutes les places
    // jusqu'à la 16e (o.98.3) : places 9-16 (12 rencontres) et 5-8 (4), soit 32
    expect(simulate('fie-2026-2027/eq-championnats-du-monde', 16)).toMatchObject({
      pools: 0,
      bracket: 16,
      matches: 15 + 1 + 12 + 4,
    });
    // 24 équipes : tableau incomplet de 32 (o.98.1), 23 rencontres ; 3e place, places 9-16 (12)
    // et 5-8 (4) ; places 17-24 non tirées (o.98.3)
    expect(simulate('fie-2026-2027/eq-championnats-du-monde', 24)).toMatchObject({
      bracket: 32,
      matches: 23 + 1 + 12 + 4,
    });
  });

  it('équipes, Coupe du monde (o.100, o.102.1) : 4 têtes placées puis tirage par paires', () => {
    const f = formulaOfTemplate(byId('fie-2026-2027/eq-coupe-du-monde'));
    expect(tab(f)).toMatchObject({ draw: 'pairs', drawHeads: 4, allPlaces: true, placesUpTo: 16 });
    expect(f.general.teamEntryRanking).toBe('entered');
    // 20 équipes : tableau de 32, 19 rencontres ; règles des Championnats du monde (o.100) :
    // 3e place, places 9-16 (12) et 5-8 (4), places 17-20 non tirées (o.98.3)
    expect(simulate('fie-2026-2027/eq-coupe-du-monde', 20)).toMatchObject({
      bracket: 32,
      matches: 19 + 1 + 12 + 4,
    });
  });

  it('équipes vétérans (o.119.2) : 3 + 2, relais à 45 touches, 3e place, places jusqu’à 16, rang saisi', () => {
    const f = formulaOfTemplate(byId('fie-2026-2027/eq-veterans'));
    expect(f.general.teamMatch).toMatchObject({ starters: 3, reserves: 2, relayStep: 5 });
    expect(f.general.teamMatch!.relayStep * 9).toBe(45);
    expect(tab(f)).toMatchObject({ thirdPlace: true, allPlaces: true, placesUpTo: 16 });
    expect(f.general.teamEntryRanking).toBe('entered');
    // 12 équipes : tableau de 16 (4 exempts, 4 rencontres au premier tour), 11 rencontres ;
    // 3e place, tableau B (places 9-12 : 4 perdants, 4 rencontres) et C (5-8 : 4), o.119.2
    expect(simulate('fie-2026-2027/eq-veterans', 12)).toMatchObject({
      bracket: 16,
      matches: 11 + 1 + 4 + 4,
    });
  });
});

describe('FFE fleuret 2025-2026 : formules et simulation (RS fleuret, 01-09-2025)', () => {
  it('nationale sur 1 jour (18.3, 19.1.2, 19.2.2, 23.1) : 7 ou 6, jusqu’à 30 % d’éliminés', () => {
    const f = formulaOfTemplate(byId('ffe-2025-2026/fleuret-ind-nationale-1-jour'));
    expect(pool(f)).toMatchObject({ sizeMin: 6, sizeMax: 7 });
    expect(pool(f)!.qualification).toEqual({ mode: 'percentage', percentage: 70 });
    // 120 tireurs : 12 poules de 7 et 6 de 6 (342 matchs), 84 qualifiés, tableau de 128 (83)
    expect(simulate('ffe-2025-2026/fleuret-ind-nationale-1-jour', 120)).toMatchObject({
      pools: 18,
      bracket: 128,
      matches: 342 + 83,
    });
  });

  it('CdF M17 / M20 N1 et N2 hommes (21.1-21.2) : poules de 6 ou 5, sans éliminé', () => {
    for (const id of [
      'ffe-2025-2026/fleuret-ind-m17-m20-n1',
      'ffe-2025-2026/fleuret-ind-m17-m20-n2-hommes',
    ]) {
      const f = formulaOfTemplate(byId(id));
      expect(pool(f)).toMatchObject({ sizeMin: 5, sizeMax: 6, qualification: { mode: 'all' } });
    }
    // 36 tireurs (32 + 4 wild cards) : 6 poules de 6 (90 matchs), tableau de 64 (35)
    expect(simulate('ffe-2025-2026/fleuret-ind-m17-m20-n1', 36)).toMatchObject({
      pools: 6,
      bracket: 64,
      matches: 90 + 35,
    });
    // N2 hommes (21.2) : 32 tireurs et jusqu'à 4 wild cards. 36 : 6 poules de 6 (90), tous au
    // tableau de 64 sans repêchage (35)
    expect(simulate('ffe-2025-2026/fleuret-ind-m17-m20-n2-hommes', 36)).toMatchObject({
      pools: 6,
      bracket: 64,
      matches: 90 + 35,
    });
    // 33 (une wild card) : 3 poules de 6 et 3 de 5 (45 + 30), tableau de 64 (32)
    const n2 = simulate('ffe-2025-2026/fleuret-ind-m17-m20-n2-hommes', 33);
    expect(n2).toMatchObject({ pools: 6, bracket: 64, matches: 45 + 30 + 32 });
    expect([...n2.sizes].sort()).toEqual([5, 5, 5, 6, 6, 6]);
  });

  it('CdF M17 / M20 N2 dames et N3 hommes (21.3-21.4) : 7 ou 6, jusqu’à 20 % d’éliminés', () => {
    const f = formulaOfTemplate(byId('ffe-2025-2026/fleuret-ind-m17-m20-n2-dames'));
    expect(pool(f)!.qualification).toEqual({ mode: 'percentage', percentage: 80 });
    // 64 tireuses : 4 poules de 7 et 6 de 6 (174 matchs), 51 qualifiées, tableau de 64 (50)
    expect(simulate('ffe-2025-2026/fleuret-ind-m17-m20-n2-dames', 64)).toMatchObject({
      pools: 10,
      bracket: 64,
      matches: 174 + 50,
    });
    // 84 tireurs : 12 poules de 7 (252 matchs), 67 qualifiés, tableau de 128 (66)
    expect(simulate('ffe-2025-2026/fleuret-ind-m17-m20-n3-hommes', 84)).toMatchObject({
      pools: 12,
      bracket: 128,
      matches: 252 + 66,
    });
  });

  it('CdF seniors N1 et N2 hommes (24.1-24.2) : tableau sans poule', () => {
    for (const id of [
      'ffe-2025-2026/fleuret-ind-seniors-n1',
      'ffe-2025-2026/fleuret-ind-seniors-n2-hommes',
    ]) {
      expect(pool(formulaOfTemplate(byId(id)))).toBeUndefined();
    }
    expect(simulate('ffe-2025-2026/fleuret-ind-seniors-n1', 36)).toMatchObject({
      pools: 0,
      bracket: 64,
      matches: 35,
    });
    // N2 hommes (24.2) : 32 tireurs et jusqu'à 4 wild cards, tableau sans repêchage.
    // 36 : tableau de 64, 35 matchs ; 32 (aucune wild card) : tableau de 32, 31 matchs
    expect(simulate('ffe-2025-2026/fleuret-ind-seniors-n2-hommes', 36)).toMatchObject({
      pools: 0,
      bracket: 64,
      matches: 35,
    });
    expect(simulate('ffe-2025-2026/fleuret-ind-seniors-n2-hommes', 32)).toMatchObject({
      pools: 0,
      bracket: 32,
      matches: 31,
    });
  });

  it('CdF seniors N2 dames (24.3) sans éliminée, N3 hommes (24.4) jusqu’à 20 %', () => {
    // 84 tireuses : 12 poules de 7 (252), toutes au tableau de 128 (83)
    expect(simulate('ffe-2025-2026/fleuret-ind-seniors-n2-dames', 84)).toMatchObject({
      pools: 12,
      bracket: 128,
      matches: 252 + 83,
    });
    // 128 tireurs : 14 poules de 7 et 5 de 6 (369), 102 qualifiés, tableau de 128 (101)
    expect(simulate('ffe-2025-2026/fleuret-ind-seniors-n3-hommes', 128)).toMatchObject({
      pools: 19,
      bracket: 128,
      matches: 369 + 101,
    });
  });

  it('Challenge M13 (16.1-16.2) et Fête des Jeunes M15 (17.1.3-17.1.4) : 7 ou 6, sans éliminé', () => {
    const m13 = formulaOfTemplate(byId('ffe-2025-2026/fleuret-ind-challenge-m13'));
    expect(pool(m13)).toMatchObject({ maxScore: 4, qualification: { mode: 'all' } });
    expect(tab(m13).maxScore).toBe(8);
    // 112 tireuses : 16 poules de 7 (336), toutes au tableau de 128 (111)
    expect(simulate('ffe-2025-2026/fleuret-ind-challenge-m13', 112)).toMatchObject({
      pools: 16,
      bracket: 128,
      matches: 336 + 111,
    });
    // 70 tireurs : 10 poules de 7 (210), tableau de 128 (69)
    expect(simulate('ffe-2025-2026/fleuret-ind-fete-des-jeunes-m15', 70)).toMatchObject({
      pools: 10,
      bracket: 128,
      matches: 210 + 69,
    });
  });

  it('équipes seniors N1 et N2 hommes (25.1, 9.2.2) : sans poule, paires, toutes les places, rang saisi', () => {
    for (const id of [
      'ffe-2025-2026/fleuret-eq-seniors-n1',
      'ffe-2025-2026/fleuret-eq-seniors-n2-hommes',
    ]) {
      const f = formulaOfTemplate(byId(id));
      expect(pool(f)).toBeUndefined();
      expect(tab(f)).toMatchObject({ draw: 'pairs', allPlaces: true });
      expect(tab(f).placesUpTo).toBeUndefined();
      expect(f.general.teamEntryRanking).toBe('entered');
      expect(f.general.teamMatch).toMatchObject({ starters: 3, relayOrder: 'fie' });
    }
    // 16 équipes (25.1, effectifs N1 et N2 hommes) : tableau de 16, toutes les places tirées :
    // principal 15, 3e place 1, places 9-16 (12), places 5-8 (4), soit 32 (16 × 4 / 2)
    for (const id of [
      'ffe-2025-2026/fleuret-eq-seniors-n1',
      'ffe-2025-2026/fleuret-eq-seniors-n2-hommes',
    ])
      expect(simulate(id, 16), id).toMatchObject({
        pools: 0,
        bracket: 16,
        matches: 15 + 1 + 12 + 4,
      });
  });

  it('équipes seniors N2 dames et N3 hommes (25.2-25.3) : 3e place et places 5 à 8, numéros de série', () => {
    for (const id of [
      'ffe-2025-2026/fleuret-eq-seniors-n2-dames',
      'ffe-2025-2026/fleuret-eq-seniors-n3-hommes',
    ]) {
      const f = formulaOfTemplate(byId(id));
      expect(tab(f)).toMatchObject({ thirdPlace: true, allPlaces: true, placesUpTo: 8 });
      expect(f.general.teamEntryRanking).toBe('ffe');
    }
    // 32 équipes (25.3) : tableau de 32, 31 rencontres, 3e place, tableau de classement de 5 à 8
    // (4 rencontres : demi-finales, places 5-6 et 7-8)
    expect(simulate('ffe-2025-2026/fleuret-eq-seniors-n3-hommes', 32)).toMatchObject({
      bracket: 32,
      matches: 31 + 1 + 4,
    });
    // N2 dames (25.2, open) : 12 équipes, tableau de 16 (4 exempts, 4 rencontres au premier
    // tour), 11 rencontres, 3e place, classement de 5 à 8 (4) ; places 9-12 non tirées
    expect(simulate('ffe-2025-2026/fleuret-eq-seniors-n2-dames', 12)).toMatchObject({
      pools: 0,
      bracket: 16,
      matches: 11 + 1 + 4,
    });
  });

  it('équipes M17 / M20 : ½ finale (20), finale N1/N2 (21.5.1), N3 (21.5.2-21.5.3)', () => {
    const demi = formulaOfTemplate(byId('ffe-2025-2026/fleuret-eq-m17-m20-demi-finale'));
    expect(tab(demi)).toMatchObject({ allPlaces: true, placesUpTo: 16 });
    const finale = formulaOfTemplate(byId('ffe-2025-2026/fleuret-eq-m17-m20-finale-n1-n2'));
    expect(tab(finale)).toMatchObject({ thirdPlace: true, allPlaces: true, placesUpTo: 8 });
    const n3 = formulaOfTemplate(byId('ffe-2025-2026/fleuret-eq-m17-m20-n3'));
    expect(tab(n3)).toMatchObject({ thirdPlace: true, allPlaces: false });
    for (const f of [demi, finale, n3]) expect(f.general.teamEntryRanking).toBe('ffe');
    // Finale : les 8 premières de la ½ finale (21.5.1), tableau de 8, 7 rencontres, 3e place ;
    // perdants des quarts : ½ finales de N2 (places 5 à 8, 4 rencontres)
    expect(simulate('ffe-2025-2026/fleuret-eq-m17-m20-finale-n1-n2', 8)).toMatchObject({
      bracket: 8,
      matches: 7 + 1 + 4,
    });
    // N3 hommes : jusqu'à 32 équipes (21.5.3), tableau de 32, 31 rencontres, 3e place
    expect(simulate('ffe-2025-2026/fleuret-eq-m17-m20-n3', 32)).toMatchObject({
      bracket: 32,
      matches: 31 + 1,
    });
    // ½ finale (20, open, 2 équipes par club au plus) : toutes les places à partir du T16.
    // 24 équipes : tableau de 32, 23 rencontres, 3e place, places 9-16 (12) et 5-8 (4) ;
    // perdants du T32 (places 17-24) non tirés
    expect(simulate('ffe-2025-2026/fleuret-eq-m17-m20-demi-finale', 24)).toMatchObject({
      pools: 0,
      bracket: 32,
      matches: 23 + 1 + 12 + 4,
    });
    // 16 équipes : tableau de 16, toutes les places (32)
    expect(simulate('ffe-2025-2026/fleuret-eq-m17-m20-demi-finale', 16)).toMatchObject({
      bracket: 16,
      matches: 15 + 1 + 12 + 4,
    });
  });
});

describe('ASL 2026-2027 : formule « ASL Compétition » (livret 2, IX à XI)', () => {
  it('15 points, 3 minutes, poules de 8 au plus, tableau avec 3e place', () => {
    for (const t of ASL_2026_2027) {
      const f = formulaOfTemplate(t);
      expect(pool(f), t.id).toMatchObject({ sizeMax: 8, maxScore: 15, timerSeconds: 180 });
      expect(tab(f), t.id).toMatchObject({ maxScore: 15, timerSeconds: 180, thirdPlace: true });
      expect(t.applies?.genders, t.id).toBeUndefined();
    }
  });

  it('épreuve nationale (X.2) : 64 combattants, 8 poules de 8, 64 qualifiés, tableau de 64', () => {
    expect(simulate('asl-2026-2027/ind-epreuve-nationale', 64)).toMatchObject({
      pools: 8,
      bracket: 64,
      // 63 matchs du tableau de 64 et match pour la 3e place (IX.2.3-IX.2.4, IX.5)
      matches: 8 * 28 + 63 + 1,
    });
  });

  it('épreuve internationale (X.3) : open, 64 qualifiés', () => {
    // 90 combattants : 6 poules de 8 et 6 de 7 (294 matchs), 64 qualifiés, tableau de 64 (63)
    // et 3e place (IX.2.3-IX.2.4, IX.5)
    expect(simulate('asl-2026-2027/ind-epreuve-internationale', 90)).toMatchObject({
      pools: 12,
      bracket: 64,
      matches: 294 + 63 + 1,
    });
  });

  it('CFSL senior (X.4) et M17 (XI.2) : 40 combattants, 5 poules de 8, tableau de 64', () => {
    const cfsl = formulaOfTemplate(byId('asl-2026-2027/ind-cfsl-senior'));
    expect(pool(cfsl)!.qualification).toEqual({ mode: 'fixed_count', count: 40 });
    for (const id of ['asl-2026-2027/ind-cfsl-senior', 'asl-2026-2027/ind-cfsl-m17'])
      // Tableau de 64 à 40 : 39 matchs (24 exempts) et 3e place (IX.2.3-IX.2.4, IX.5)
      expect(simulate(id, 40)).toMatchObject({ pools: 5, bracket: 64, matches: 5 * 28 + 39 + 1 });
  });
});

describe('catégories absentes (#2371) : aucun modèle M23 ni vétérans FFE', () => {
  it('FFE : aucune catégorie vétérans', () => {
    const vets = [Category.V1, Category.V2, Category.V3, Category.V4];
    for (const t of FFE_2025_2026)
      expect(
        t.applies?.categories?.some(c => vets.includes(c)),
        t.id
      ).toBe(false);
  });
});

/** Simulation phase par phase : [nature, entrants, poules, taille du tableau, matchs, qualifiés] */
function phasesOf(id: string, count: number) {
  const t = byId(id);
  const sim = simulateFormula(
    count,
    simulationFormulaOf(formulaOfTemplate(t)),
    t.applies!.weapons![0]
  );
  return {
    phases: sim.phases.map(p => [
      p.type,
      p.inputFencers,
      p.poolCount ?? p.bracketSize,
      p.matchCount,
      p.advancingFencers ?? null,
    ]),
    matches: sim.totalMatches,
  };
}

describe('entrées directes et tableau préliminaire (docs/adr/0048)', () => {
  it('FIE, mixte A (o.83-o.88) : exemptés, préliminaire jusqu’à 32, tableau de 64 en trois blocs', () => {
    const t = byId('fie-2026-2027/ind-mixte-a-seniors');
    expect(t.applies).toMatchObject({ categories: [Category.SENIOR], team: false });
    expect(t.reference).toMatch(/o\.83-o\.88/);
    // Barrage de la 16e place des poules (o.86.2, docs/adr/0049)
    expect(t.reference).toMatch(/ADR-0049/);
    const f = formulaOfTemplate(t);
    expect(f.phases.map(p => p.kind)).toEqual(['pool', 'tableau', 'tableau']);
    expect(pool(f)).toMatchObject({ sizeMin: 6, sizeMax: 7 });
    expect(pool(f)!.qualification).toEqual({ mode: 'percentage', percentage: 70 });
    const [, prelim, main] = f.phases as [PoolRoundPhase, TableauPhase, TableauPhase];
    expect(prelim).toMatchObject({ stopAt: 32 });
    expect(prelim.draw).toBeUndefined();
    expect(main).toMatchObject({ draw: 'pairs', drawUpTo: 16, thirdPlace: false });
    expect(main.entries).toEqual([
      { from: 'initial', ranks: { from: 1, to: 16 } },
      { from: pool(f)!.id, ranks: { from: 1, to: 16 }, ties: 'barrage' },
    ]);
    // 100 tireurs : 84 en poules (12 de 7, 252 matchs), 59 qualifiés (70 %) ; préliminaire de
    // 43 (59 − 16) jusqu'à 32 : 11 matchs ; tableau de 64 (16 + 16 + 32) : 63 matchs
    expect(phasesOf(t.id, 100)).toEqual({
      phases: [
        ['pool_round', 84, 12, 252, 59],
        ['direct_elimination', 43, 64, 11, 32],
        ['direct_elimination', 64, 64, 63, null],
      ],
      matches: 252 + 11 + 63,
    });
    // 150 tireurs : 134 en poules (14 de 7, 6 de 6), 94 qualifiés ; préliminaire de 78 dans un
    // tableau de 128 jusqu'à 32 : 46 matchs
    expect(phasesOf(t.id, 150)).toEqual({
      phases: [
        ['pool_round', 134, 20, 14 * 21 + 6 * 15, 94],
        ['direct_elimination', 78, 128, 46, 32],
        ['direct_elimination', 64, 64, 63, null],
      ],
      matches: 384 + 46 + 63,
    });
  });

  it('FFE, nationale M17 dames sur 1,5 jour (RS fleuret 19.1.1) : 17 directes et 32 du tableau en 49', () => {
    const t = byId('ffe-2025-2026/fleuret-ind-nationale-m17-dames-1-5-jour');
    expect(t.applies).toMatchObject({ categories: [Category.U17], genders: [Gender.FEMALE] });
    expect(t.reference).toMatch(/19\.1\.1/);
    expect(t.reference).toMatch(/ADR-0040/);
    const f = formulaOfTemplate(t);
    expect(f.phases.map(p => p.kind)).toEqual(['pool', 'tableau', 'pool', 'tableau']);
    expect(f.phases[1]).toMatchObject({ stopAt: 32 });
    expect(f.phases[2]).toMatchObject({
      sizeMin: 7,
      sizeMax: 7,
      target: 49,
      entries: [{ from: f.phases[0].id, ranks: { from: 1, to: 17 } }],
      qualification: { mode: 'fixed_count', count: 42 },
    });
    // 19.1.1 ne prévoit pas l'abandon classé dernier (docs/adr/0083)
    expect((f.phases[2] as { abandonLast?: boolean }).abandonLast).toBeUndefined();
    // 80 tireuses : 12 poules (228 matchs), 56 qualifiées ; tableau de 39 (56 − 17) jusqu'à
    // 32 (7 matchs) ; nationale de 49 en 7 poules de 7 (147), 42 au tableau de 64 (41)
    expect(phasesOf(t.id, 80)).toEqual({
      phases: [
        ['pool_round', 80, 12, 228, 56],
        ['direct_elimination', 39, 64, 7, 32],
        ['pool_round', 49, 7, 147, 42],
        ['direct_elimination', 42, 64, 41, null],
      ],
      matches: 228 + 7 + 147 + 41,
    });
  });

  it('FFE, nationale M17 / M20 hommes sur 1,5 jour (RS fleuret 19.2.1) : 34 directs et 64 du tableau en 98', () => {
    const t = byId('ffe-2025-2026/fleuret-ind-nationale-m17-m20-hommes-1-5-jour');
    expect(t.applies).toMatchObject({
      categories: [Category.U17, Category.U20],
      genders: [Gender.MALE],
    });
    expect(t.reference).toMatch(/19\.2\.1/);
    // Abandon d'un tireur issu de la qualificative classé dernier de la nationale (docs/adr/0083)
    expect(t.reference).toMatch(/ADR-0083/);
    expect(t.reference).not.toMatch(/non géré/);
    const f = formulaOfTemplate(t);
    expect(f.phases[1]).toMatchObject({ stopAt: 64 });
    expect(f.phases[2]).toMatchObject({
      abandonLast: true,
      target: 98,
      entries: [{ from: f.phases[0].id, ranks: { from: 1, to: 34 } }],
      qualification: { mode: 'fixed_count', count: 88 },
    });
    // 150 tireurs : 22 poules (438 matchs), 105 qualifiés ; tableau de 71 (105 − 34) jusqu'à 64
    // (7 matchs) ; nationale de 98 en 14 poules de 7 (294), 88 au tableau de 128 (87)
    expect(phasesOf(t.id, 150)).toEqual({
      phases: [
        ['pool_round', 150, 22, 438, 105],
        ['direct_elimination', 71, 128, 7, 64],
        ['pool_round', 98, 14, 294, 88],
        ['direct_elimination', 88, 128, 87, null],
      ],
      matches: 438 + 7 + 294 + 87,
    });
  });

  it('effectif sous le modèle (#2677) : entrées directes bornées aux présents, tableau sans tireur sauté, tour 2 impossible signalé', () => {
    const id = 'ffe-2025-2026/fleuret-ind-nationale-m17-m20-hommes-1-5-jour';
    const t = byId(id);
    const sim = simulateFormula(32, simulationFormulaOf(formulaOfTemplate(t)), 'F');
    // 32 tireurs : 5 poules (87 matchs) ; les rangs 1 à 34 rejoignent la nationale, aucun
    // éliminé ; tableau qualificatif sans tireur ; nationale de 32 (et non 34), poules approchées
    // 7-7-6-6-6 ; tableau de 32
    expect(phasesOf(id, 32)).toEqual({
      phases: [
        ['pool_round', 32, 5, 87, 32],
        ['direct_elimination', 0, undefined, 0, null],
        ['pool_round', 32, 5, 87, 32],
        ['direct_elimination', 32, 32, 31, null],
      ],
      matches: 87 + 87 + 31,
    });
    expect(sim.phases[1].skipped).toBe(true);
    expect(sim.warnings).toContain(
      'Tour 2 : 32 tireurs ne se répartissent pas en poules de 7 à 7 — tour impossible à tirer (poules approchées)'
    );
    // Aucun avertissement d'exempts pour le tableau sauté
    expect(sim.warnings.some(w => w.startsWith('DE : '))).toBe(false);
  });

  it('effectif sous le modèle (#2677) : entrées du rang d’entrée bornées à l’effectif (FIE mixte A, 20 tireurs)', () => {
    // 16 exemptés (rangs 1 à 16), 4 en poule unique (1er tour) ; les 4 rejoignent le tableau
    // principal (rangs 1 à 16 des poules) ; préliminaire sauté ; tableau de 32 pour 20
    expect(phasesOf('fie-2026-2027/ind-mixte-a-seniors', 20)).toEqual({
      phases: [
        ['pool_round', 4, 1, 6, 4],
        ['direct_elimination', 0, undefined, 0, null],
        ['direct_elimination', 20, 32, 19, null],
      ],
      matches: 6 + 19,
    });
  });

  it('effectif du modèle : pas d’avertissement de tour impossible (nationale de 98 en 14 poules de 7)', () => {
    const t = byId('ffe-2025-2026/fleuret-ind-nationale-m17-m20-hommes-1-5-jour');
    const sim = simulateFormula(150, simulationFormulaOf(formulaOfTemplate(t)), 'F');
    expect(sim.warnings.some(w => w.includes('impossible'))).toBe(false);
  });
});
