/**
 * Niveau de l'épreuve et modèle d'un autre niveau déclassé (docs/adr/0047, amendée le
 * 2026-12-11, #2677). En-tête du constat : rejeu des Challenges des Titans 2026 (`.cotcot` de
 * BellePoule, `Niveau="L"`, `Championnat="FFE"`, sans `Domaine`), sans les tireurs.
 */
import { describe, expect, it } from 'vitest';
import { parseCompetitionHeader } from '../../utils/fileParser/competitionHeader';
import { competitionLevel, levelFromTitle } from './competitionLevel';
import { providedTemplates } from './presets/bpmTemplates';
import { domainContrary, suggestTemplates, type SuggestionContext } from './templateSelection';
import type { FormulaTemplate } from './formulaTemplate';
import { Category, Weapon } from '../../types';

const TITANS_S01 = `<?xml version="1.0" encoding="UTF-8"?>
<CompetitionIndividuelle Championnat="FFE" Categorie="M17" Niveau="L" Arme="F" Sexe="M" Annee="2025/2026" TitreLong="Epreuve Régional(e) 3 CHALLENGE NANTES NEC M17 ER3 -TITANS-" TitreCourt="S01"></CompetitionIndividuelle>`;

const all = providedTemplates();
/** Dernier indice qui vérifie le prédicat ; -1 : aucun */
const lastIndex = <T>(list: readonly T[], ok: (x: T) => boolean) =>
  list.reduce((last, x, i) => (ok(x) ? i : last), -1);
const contextOf = (xml: string): SuggestionContext => {
  const h = parseCompetitionHeader(xml);
  if (!h) throw new Error('en-tête illisible');
  return {
    weapon: h.fields.weapon!,
    category: h.fields.category,
    isTeamEvent: h.fields.isTeamEvent,
    gender: h.fields.gender,
    federal: h.federal,
  };
};

describe('competitionLevel : Domaine, puis Niveau, puis titre', () => {
  it('Domaine seul, prioritaire sur Niveau et titre', () => {
    expect(competitionLevel({ domain: 'n', level: 'L', title: 'Epreuve Régional(e)' })).toEqual([
      'N',
    ]);
    expect(competitionLevel({ domain: 'C' })).toEqual(['C']);
  });

  it('chaque code GREG de Niveau', () => {
    const level = (code: string) => competitionLevel({ level: code });
    expect(level('IE')).toEqual(['I']);
    expect(level('A')).toEqual(['I']);
    expect(level('F')).toEqual(['N']);
    expect(level('CN')).toEqual(['N']);
    expect(level('Z')).toEqual(['R']);
    expect(level('L')).toEqual(['L']);
    expect(level('X')).toBeUndefined();
  });

  it('Niveau prioritaire sur le titre', () => {
    expect(competitionLevel({ level: 'CN', title: 'Epreuve Régional(e) 3' })).toEqual(['N']);
  });

  it('Domaine inconnu ou Niveau="X" : le titre est lu', () => {
    expect(competitionLevel({ domain: '?', level: 'X', title: 'Epreuve National(e) 3 ' })).toEqual([
      'N',
    ]);
  });

  it('motifs du titre, sans casse ni accents, mot entier', () => {
    expect(levelFromTitle('Epreuve Régional(e) 3 CHALLENGE NANTES NEC M17 ER3 -TITANS-')).toEqual([
      'R',
      'L',
      'C',
    ]);
    expect(levelFromTitle('Epreuve National(e) 3 ')).toEqual(['N']);
    expect(levelFromTitle('Circuit national cadets')).toEqual(['N']);
    expect(levelFromTitle('Championnats de France M20')).toEqual(['N']);
    expect(levelFromTitle('Coupe du monde de Paris')).toEqual(['I']);
    expect(levelFromTitle('Championnats du monde juniors')).toEqual(['I']);
    expect(levelFromTitle('Championnat du monde vétérans')).toEqual(['I']);
    expect(levelFromTitle("Championnat d'Europe U23")).toEqual(['I']);
    expect(levelFromTitle('Tournoi international de Nantes')).toEqual(['I']);
    expect(levelFromTitle('Interdépartemental 44-85')).toEqual(['R', 'L', 'C']);
    expect(levelFromTitle('Départemental(e) M13')).toEqual(['R', 'L', 'C']);
    expect(levelFromTitle('Coupe de ligue')).toEqual(['R', 'L', 'C']);
    expect(levelFromTitle('Finale CID')).toEqual(['R', 'L', 'C']);
    expect(levelFromTitle('ER2 Saint-Herblain')).toEqual(['R', 'L', 'C']);
    // Mot entier : « international » n'est pas « national », « ERA » n'est pas « ER » suivi d'un chiffre
    expect(levelFromTitle('Internationaux')).toBeUndefined();
    expect(levelFromTitle('Challenge ERA')).toBeUndefined();
  });

  it('premier groupe trouvé : international, puis national, puis régional', () => {
    expect(levelFromTitle('Épreuve internationale, sélection nationale')).toEqual(['I']);
    expect(levelFromTitle('Championnat de France, phase régionale')).toEqual(['N']);
  });

  it('titre du contexte, puis TitreLong ; aucun indice : niveau inconnu', () => {
    expect(competitionLevel({ title: 'Epreuve National(e) 3' }, 'ER3 Nantes')).toEqual([
      'R',
      'L',
      'C',
    ]);
    expect(competitionLevel({ title: 'Epreuve National(e) 3' }, 'Tournoi du club')).toEqual(['N']);
    expect(competitionLevel({ title: 'Tournoi du club' })).toBeUndefined();
    expect(competitionLevel(null, 'Tournoi du club')).toBeUndefined();
    expect(competitionLevel(undefined)).toBeUndefined();
  });

  it('parseCompetitionHeader lit Niveau dans federal.level', () => {
    expect(parseCompetitionHeader(TITANS_S01)?.federal.level).toBe('L');
  });
});

describe('suggestTemplates : modèle d’un autre niveau déclassé', () => {
  it('constat des Titans (Niveau="L", Championnat="FFE") : standard en tête, FFE et FIE gardés après', () => {
    const ctx = contextOf(TITANS_S01);
    const list = suggestTemplates(all, ctx);
    expect(list[0].template.source).toBe('provided');
    expect(list[0].template.code).toBe('standard');
    const ids = list.map(s => s.template.id);
    const ffe = ids.findIndex(id => id.startsWith('ffe-'));
    expect(ffe).toBeGreaterThan(0);
    const fie = ids.findIndex(id => id.startsWith('fie-'));
    expect(fie).toBeGreaterThan(0);
    // Les modèles fédéraux (domaine I ou N) restent proposés, tous après les modèles sans domaine
    const firstContrary = list.findIndex(s => domainContrary(s.template, ['R', 'L', 'C']));
    expect(firstContrary).toBeGreaterThan(0);
    expect(list.slice(firstContrary).every(s => domainContrary(s.template, ['R', 'L', 'C']))).toBe(
      true
    );
    // Aucun point de domaine : aucun modèle n'est régional
    expect(list.some(s => s.reasons.some(r => r.criterion === 'domain'))).toBe(false);
  });

  it('épreuve N : les modèles FIE passent après les modèles non contraires', () => {
    const ctx: SuggestionContext = {
      weapon: Weapon.FOIL,
      category: Category.SENIOR,
      isTeamEvent: false,
      federal: { domain: 'N', championship: 'FFE' },
    };
    const list = suggestTemplates(all, ctx);
    const fie = list.map((s, i) => (s.template.id.startsWith('fie-') ? i : -1)).filter(i => i >= 0);
    expect(fie.length).toBeGreaterThan(0);
    const lastNotContrary = lastIndex(list, s => !domainContrary(s.template, ['N']));
    expect(Math.min(...fie)).toBeGreaterThan(lastNotContrary);
  });

  it('modèle déclassé : gardé avec son score et ses raisons', () => {
    const titans = contextOf(TITANS_S01);
    const unknown = contextOf(
      TITANS_S01.replace(' Niveau="L"', '').replace(/TitreLong="[^"]*"/, '')
    );
    const before = new Map(suggestTemplates(all, unknown).map(s => [s.template.id, s]));
    const demoted = suggestTemplates(all, titans).filter(s =>
      domainContrary(s.template, ['R', 'L', 'C'])
    );
    expect(demoted.length).toBeGreaterThan(0);
    expect(demoted.some(s => s.score > 0 && s.reasons.length > 0)).toBe(true);
    for (const s of demoted) {
      expect(s.score).toBe(before.get(s.template.id)?.score);
      expect(s.reasons).toEqual(before.get(s.template.id)?.reasons);
    }
  });

  it('épreuve I : les modèles FFE (N) passent après les modèles non contraires', () => {
    const ctx: SuggestionContext = {
      weapon: Weapon.FOIL,
      category: Category.U17,
      isTeamEvent: false,
      gender: 'M' as SuggestionContext['gender'],
      federal: { domain: 'I' },
    };
    const list = suggestTemplates(all, ctx);
    const ffe = list.map((s, i) => (s.template.id.startsWith('ffe-') ? i : -1)).filter(i => i >= 0);
    expect(ffe.length).toBeGreaterThan(0);
    const lastNotContrary = lastIndex(list, s => !domainContrary(s.template, ['I']));
    expect(Math.min(...ffe)).toBeGreaterThan(lastNotContrary);
    expect(list[0].template.id.startsWith('ffe-')).toBe(false);
  });

  it('épreuve N avec un modèle FFE : celui-ci garde la tête et le point de domaine', () => {
    const ctx: SuggestionContext = {
      weapon: Weapon.FOIL,
      category: Category.U17,
      isTeamEvent: false,
      gender: 'M' as SuggestionContext['gender'],
      federal: { domain: 'N', championship: 'FFE' },
    };
    const [best] = suggestTemplates(all, ctx);
    expect(best.template.id.startsWith('ffe-')).toBe(true);
    expect(best.reasons).toContainEqual({ criterion: 'domain', value: 'N' });
  });

  it('niveau inconnu : classement inchangé (aucun modèle déclassé)', () => {
    const ctx = contextOf(TITANS_S01.replace(' Niveau="L"', '').replace(/TitreLong="[^"]*"/, ''));
    const withoutLevel = suggestTemplates(all, ctx).map(s => s.template.id);
    // Même classement que sans le critère de domaine contraire : la nationale FFE reste en tête
    expect(withoutLevel[0]).toMatch(/^ffe-2025-2026\/fleuret-/);
  });

  it('modèles personnels : déclassés dans leur groupe, toujours après les fournis', () => {
    const personal = (id: string, domains?: string[]): FormulaTemplate => ({
      ...all.find(t => t.code === 'standard' && t.applies?.weapons?.includes(Weapon.FOIL))!,
      id,
      code: id,
      source: 'personal',
      applies: { weapons: [Weapon.FOIL], ...(domains ? { domains } : {}) },
    });
    const ctx = contextOf(TITANS_S01);
    const list = suggestTemplates([...all, personal('perso-n', ['N']), personal('perso')], ctx);
    const ids = list.map(s => s.template.id);
    expect(ids.indexOf('perso')).toBeLessThan(ids.indexOf('perso-n'));
    const lastProvided = lastIndex(list, s => s.template.source === 'provided');
    expect(ids.indexOf('perso')).toBeGreaterThan(lastProvided);
  });
});
