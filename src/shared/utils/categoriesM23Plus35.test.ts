/**
 * Catégories d'épreuve M23 et +35 (docs/adr/0050, #2371) : représentation, correspondances
 * FFE, libellés, scores par défaut, durées, catégorie du tireur inchangée.
 */
import { describe, expect, it } from 'vitest';
import { Category, Gender, Weapon, type Competition } from '../types';
import {
  FENCER_CATEGORIES,
  categoryFromBirthDate,
  categoryShortLabel,
  normalizeFencerCategory,
} from '../domain/fencers/fencerCategory';
import { AGE_CATEGORIES } from '../domain/fencers/ageCategory';
import {
  guessFieldsFromFileName,
  mapFederalCategory,
  parseCompetitionHeader,
} from './fileParser/competitionHeader';
import { exportResultsXMLFFE } from './multiFormatExport';
import { categoryLabel } from './categoryLabel';
import { getDefaultMaxScores } from '../domain/formula/defaultMaxScores';
import { exportResultsToFFF } from './fencerExport';
import { buildGregFields } from './gregPublication';
import { referenceDuration, type DurationKey } from '../domain/durations/matchDurations';
import { rankingFilterValues } from '../domain/ranking/rankingFilters';
import { providedTemplates } from '../domain/formula/presets/bpmTemplates';
import fr from '../../renderer/locales/fr.json';
import en from '../../renderer/locales/en.json';
import br from '../../renderer/locales/br.json';
import ca from '../../renderer/locales/ca.json';
import de from '../../renderer/locales/de.json';
import es from '../../renderer/locales/es.json';
import it_ from '../../renderer/locales/it.json';
import pt from '../../renderer/locales/pt.json';
import ru from '../../renderer/locales/ru.json';
import zhHK from '../../renderer/locales/zh-HK.json';

const competition = (category: Category): Competition =>
  ({
    id: 'comp-1',
    title: 'Championnat de France',
    date: new Date('2026-06-20'),
    weapon: Weapon.FOIL,
    gender: Gender.FEMALE,
    category,
    color: '#3B82F6',
    fencers: [],
    referees: [],
    phases: [],
    currentPhaseIndex: 0,
    isTeamEvent: false,
    settings: {},
    createdAt: new Date(),
    updatedAt: new Date(),
  }) as unknown as Competition;

describe('catégories M23 et +35 (docs/adr/0050)', () => {
  it('représentation : U23 et V35, valeurs existantes inchangées, ordre d’affichage', () => {
    expect(Category.U23).toBe('U23');
    expect(Category.V35).toBe('V35');
    // Une base ou un .bpm existants se relisent à l'identique : aucun code ne change
    expect(Object.values(Category)).toEqual([
      'U9',
      'U11',
      'U13',
      'U15',
      'U17',
      'U20',
      'U23',
      'SEN',
      'V35',
      'V1',
      'V2',
      'V3',
      'V4',
    ]);
  });

  it('catégorie d’épreuve seulement : le tireur garde une tranche d’âge', () => {
    expect(FENCER_CATEGORIES).not.toContain('U23');
    expect(FENCER_CATEGORIES).not.toContain('V35');
    expect(AGE_CATEGORIES).not.toContain('U23');
    expect(AGE_CATEGORIES).not.toContain('V35');
    expect(normalizeFencerCategory('M23')).toBeUndefined();
    expect(normalizeFencerCategory('+35')).toBeUndefined();
    // Calcul d'après la date de naissance (saison 2026-2027) : jamais M23 ni +35
    const dec2026 = new Date('2026-12-06');
    expect(categoryFromBirthDate(new Date('2005-03-01'), dec2026)).toBe(Category.SENIOR);
    expect(categoryFromBirthDate(new Date('1990-03-01'), dec2026)).toBe(Category.SENIOR);
  });

  it('en-tête fédéral « Categorie » et nom de fichier : M23 / U23, +35 / V35', () => {
    expect(mapFederalCategory('M23')).toBe(Category.U23);
    expect(mapFederalCategory('u23')).toBe(Category.U23);
    expect(mapFederalCategory('+35')).toBe(Category.V35);
    expect(mapFederalCategory(' + 35 ')).toBe(Category.V35);
    expect(mapFederalCategory('V35')).toBe(Category.V35);
    // Codes existants inchangés
    expect(mapFederalCategory('M20')).toBe(Category.U20);
    expect(mapFederalCategory('V1')).toBe(Category.V1);
    expect(guessFieldsFromFileName('EngardeFDM23.FFF').category).toBe(Category.U23);
    expect(guessFieldsFromFileName('EngardeFD+35.FFF').category).toBe(Category.V35);
    const h = parseCompetitionHeader(
      '<BaseCompetitionIndividuelle Type="I" Categorie="+35" Sexe="F" Arme="F" Date="20.06.2026">'
    )!;
    expect(h.fields.category).toBe(Category.V35);
    expect(h.notices).toEqual([]);
  });

  it('aller-retour export XML → import : M23 et +35 relus à l’identique', () => {
    for (const [category, code] of [
      [Category.U23, 'M23'],
      [Category.V35, '+35'],
    ] as const) {
      const xml = exportResultsXMLFFE(competition(category), [], []);
      expect(xml).toContain(`Categorie="${code}"`);
      expect(parseCompetitionHeader(xml)!.fields.category).toBe(category);
    }
  });

  it('libellés : court (PDF, liste des tireurs) et traduit, dans les 10 langues', () => {
    expect(categoryShortLabel(Category.U23)).toBe('M23');
    expect(categoryShortLabel(Category.V35)).toBe('+35');
    const t = (k: string) => (fr as Record<string, any>).categories[k.split('.')[1]] ?? k;
    expect(categoryLabel('U23', t)).toBe('M23');
    expect(categoryLabel('V35', t)).toBe('+35');
    for (const locale of [fr, en, br, ca, de, es, it_, pt, ru, zhHK]) {
      const c = (locale as Record<string, any>).categories;
      expect(c.U23).toBeTruthy();
      expect(c.V35).toBe('+35');
    }
  });

  it('scores par défaut : M23 comme les seniors, +35 comme les vétérans', () => {
    expect(getDefaultMaxScores(Weapon.FOIL, Category.U23)).toEqual({ pool: 5, table: 15 });
    expect(getDefaultMaxScores(Weapon.FOIL, Category.V35)).toEqual({ pool: 5, table: 10 });
  });

  it('export FFF : M23 → m23, +35 → veteran', () => {
    const line = (category: Category) =>
      exportResultsToFFF(competition(category), []).split('\r\n')[1];
    expect(line(Category.U23).split(';')[3]).toBe('m23');
    expect(line(Category.V35).split(';')[3]).toBe('veteran');
  });

  it('publication GREG : M23 et +35 non publiables, refus explicite', () => {
    const greg = (category: Category) => () =>
      buildGregFields({
        title: 'CdF',
        date: new Date(2027, 5, 20),
        location: 'Salle',
        weapon: Weapon.FOIL,
        gender: Gender.FEMALE,
        category,
        isTeamEvent: false,
        status: 'in_progress',
      });
    expect(greg(Category.U23)).toThrow(/Catégorie non publiable/);
    expect(greg(Category.V35)).toThrow(/Catégorie non publiable/);
    expect(greg(Category.SENIOR)).not.toThrow();
  });

  it('durées de match : clé au code, repli sur la clé sans catégorie', () => {
    const foilPool: DurationKey = { weapon: 'F', phase: 'pool', maxScore: 5, gender: 'F' };
    const MIN = 60_000;
    const history = [{ key: foilPool, medianMs: 4 * MIN, samples: 50 }];
    expect(referenceDuration({ ...foilPool, category: 'U23' }, { history }).medianMs).toBe(4 * MIN);
    const own = [{ key: { ...foilPool, category: 'V35' }, medianMs: 6 * MIN }];
    expect(
      referenceDuration({ ...foilPool, category: 'V35' }, { history, settings: own }).medianMs
    ).toBe(6 * MIN);
  });

  it('filtre du classement : M23 entre M20 et Senior, +35 avant V1', () => {
    const subjects = ['V1', 'V35', 'SEN', 'U23', 'U20'].map(category => ({ category }));
    expect(rankingFilterValues(subjects, 'category')).toEqual(['U20', 'U23', 'SEN', 'V35', 'V1']);
  });

  it('modèles « bpm » : déclinaisons U23 et V35 ajoutées, existants inchangés', () => {
    const ids = providedTemplates().map(t => t.id);
    expect(ids).toContain('bpm/F/U23/ind/standard');
    expect(ids).toContain('bpm/F/V35/ind/standard');
    expect(ids).toContain('bpm/F/SEN/ind/standard');
  });
});
