/**
 * Tests unitaires - Export des tireurs (TXT / FFF)
 * BPM - Escrime
 */

import { describe, it, expect } from 'vitest';
import {
  encodeFFFWin1252,
  exportFencersToFFF,
  exportFencersToTXT,
  exportFilteredResultsToFFF,
  exportResultsToFFF,
  exportTeamResultsToFFF,
  hasFFFResults,
} from './fencerExport';
import { Category, Competition, Fencer, FencerStatus, Gender, Weapon } from '../types';
import { decodeTextFile, parseFFEFile } from './fileParser';

const makeFencer = (over: Partial<Fencer> = {}): Fencer => ({
  id: '1',
  ref: 1,
  lastName: 'Dupont',
  firstName: 'Jean',
  gender: Gender.MALE,
  nationality: 'FRA',
  status: FencerStatus.CHECKED_IN,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const LIST_COMP = {
  id: 'c1',
  title: 'Coupe de Dourdan 2026',
  shortTitle: 'Dourdan 2026',
  organizer: "CERCLE D'ESCRIME DE DOURDAN",
  date: new Date('2026-06-07'),
  weapon: Weapon.SABRE,
  gender: Gender.MALE,
  category: Category.SENIOR,
  createdAt: new Date(),
  updatedAt: new Date(),
} as unknown as Competition;

describe('exportFencersToFFF', () => {
  it('commence par l’en-tête FFF;WIN;COMPETITION puis la ligne de compétition', () => {
    const lines = exportFencersToFFF(LIST_COMP, []).split('\r\n');
    expect(lines[0]).toBe("FFF;WIN;COMPETITION;CERCLE D'ESCRIME DE DOURDAN");
    expect(lines[1]).toBe('7/6/2026;sabre;M;senior;Coupe de Dourdan 2026;Dourdan 2026');
  });

  it('met le nom en majuscules et convertit le genre', () => {
    const out = exportFencersToFFF(LIST_COMP, [
      makeFencer({ lastName: 'Martin', gender: Gender.FEMALE }),
    ]);
    const line = out.split('\r\n')[2];
    expect(line.startsWith('MARTIN,Jean,')).toBe(true);
    expect(line).toContain(',F,FRA;;');
  });

  it('formate la date de naissance en D/M/AAAA comme la spécification', () => {
    const out = exportFencersToFFF(LIST_COMP, [makeFencer({ birthDate: new Date('1990-03-05') })]);
    expect(out.split('\r\n')[2]).toContain(',5/3/1990,');
  });

  it('numérote la position dans la liste pour chaque tireur', () => {
    const out = exportFencersToFFF(LIST_COMP, [
      makeFencer({ id: '1' }),
      makeFencer({ id: '2', lastName: 'Martin' }),
    ]);
    const lines = out.split('\r\n');
    expect(lines[2].endsWith(';1,')).toBe(true);
    expect(lines[3].endsWith(';2,')).toBe(true);
  });

  it('laisse la date vide si absente', () => {
    const out = exportFencersToFFF(LIST_COMP, [makeFencer({ birthDate: undefined })]);
    expect(out.split('\r\n')[2]).toContain('DUPONT,Jean,,M,FRA');
  });
});

describe('exportFencersToFFF — Windows-1252 (en-tête WIN)', () => {
  const accented = makeFencer({
    lastName: 'Hélène',
    firstName: 'Zoé',
    club: 'CLUB ÉTÉ',
    license: '123456',
  });

  it('encodé en octets cp1252 : é = 0xE9 (jamais la paire UTF-8 C3 A9)', () => {
    const bytes = encodeFFFWin1252(exportFencersToFFF(LIST_COMP, [accented]));
    expect(Array.from(bytes)).toContain(0xe9);
    expect(Array.from(bytes)).not.toContain(0xc3);
    // ISO-8859-1 (relecture de BellePoule pour `FFF;WIN;`) redonne les accents
    expect(new TextDecoder('iso-8859-1').decode(bytes)).toContain('HÉLÈNE,Zoé,');
  });

  it('aller-retour : l’import BPM relit les accents du fichier encodé', () => {
    const bytes = encodeFFFWin1252(exportFencersToFFF(LIST_COMP, [accented]));
    const [f] = parseFFEFile(decodeTextFile(bytes)).fencers;
    expect(f).toMatchObject({
      lastName: 'HÉLÈNE',
      firstName: 'Zoé',
      club: 'CLUB ÉTÉ',
      license: '123456',
    });
  });
});

describe('exportFencersToTXT', () => {
  it('inclut le titre souligné quand fourni', () => {
    const out = exportFencersToTXT([makeFencer()], 'Liste');
    const lines = out.split('\n');
    expect(lines[0]).toBe('Liste');
    expect(lines[1]).toBe('=====');
  });

  it('indique le nombre de tireurs', () => {
    const out = exportFencersToTXT([makeFencer(), makeFencer({ id: '2' })]);
    expect(out).toContain('Nombre de tireurs : 2');
  });

  it('gère la liste vide', () => {
    const out = exportFencersToTXT([]);
    expect(out).toContain('Nombre de tireurs : 0');
    expect(out).toContain('Aucun tireur.');
  });

  it('affiche le nom en majuscules et l’année de naissance', () => {
    const out = exportFencersToTXT([
      makeFencer({ lastName: 'Bernard', birthDate: new Date('2001-07-09') }),
    ]);
    expect(out).toContain('BERNARD');
    expect(out).toContain('2001');
  });

  it('affiche le classement préfixé de # ou un tiret', () => {
    const withRank = exportFencersToTXT([makeFencer({ ranking: 12 })]);
    expect(withRank).toContain('#12');
    const withoutRank = exportFencersToTXT([makeFencer({ ranking: undefined })]);
    expect(withoutRank).toContain(' - ');
  });

  it('clôt la liste par une ligne de fin', () => {
    const out = exportFencersToTXT([makeFencer()]);
    expect(out).toContain('--- Fin de la liste (1 tireurs) ---');
  });
});

describe('exportFencersToFFF — département (#1504)', () => {
  it('écrit le département après le classement', () => {
    const out = exportFencersToFFF(LIST_COMP, [
      makeFencer({ region: 'IDF', ranking: 3, department: '75' }),
    ]);
    expect(out.split('\r\n')[2]).toContain(';;,IDF,,3,,75;1,');
  });
});

describe('exportResultsToFFF (forme de l’export Engarde)', () => {
  const comp = {
    id: 'c1',
    title: 'Coupe de Dourdan 2026',
    shortTitle: 'Dourdan 2026',
    organizer: "CERCLE D'ESCRIME DE DOURDAN",
    date: new Date('2026-06-07'),
    weapon: Weapon.SABRE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as Competition;

  it('écrit l’en-tête FFF;WIN;competition;organisateur;individuel puis la ligne de compétition', () => {
    const out = exportResultsToFFF(comp, []);
    const lines = out.split('\r\n');
    expect(lines[0]).toBe("FFF;WIN;competition;CERCLE D'ESCRIME DE DOURDAN;individuel");
    expect(lines[1]).toBe('7/6/2026;sabre;M;senior;Coupe de Dourdan 2026;Dourdan 2026');
  });

  // Forme de l'export Engarde réel (fichier de résultats individuel anonymisé de l'extranet) :
  //   NOM,Prénom,naissance,sexe,nation,dossard;,,;licence,ligue,club,,;rang,
  it('écrit section 1 à 6 champs (dossard vide), FIE « ,, », national, rang sans statut', () => {
    const out = exportResultsToFFF(comp, [
      {
        rank: 1,
        fencer: makeFencer({
          lastName: 'Dupont',
          firstName: 'Jean',
          license: '123',
          region: 'CENTRE',
          club: 'CLUB TEST',
          birthDate: new Date('2010-06-04'),
        }),
        eliminatedAt: 'Finale',
      },
    ]);
    expect(out.split('\r\n')[2]).toBe('DUPONT,Jean,4/6/2010,M,FRA,;,,;123,CENTRE,CLUB TEST,,,;1,');
  });

  it('ne met aucun statut T / P en fin de ligne, tableau ou poules', () => {
    const out = exportResultsToFFF(comp, [
      { rank: 1, fencer: makeFencer({ lastName: 'Dupont' }), eliminatedAt: 'Finale' },
      { rank: 9, fencer: makeFencer({ lastName: 'Martin' }), eliminatedAt: 'Poules' },
    ]);
    const lines = out.split('\r\n');
    expect(lines[2].endsWith(';1,')).toBe(true);
    expect(lines[3].endsWith(';9,')).toBe(true);
    for (const line of lines.slice(2)) expect(line.split(';')).toHaveLength(4);
  });

  it('fins de ligne CRLF, comme les exports Engarde (liste, résultats, équipes)', () => {
    for (const out of [
      exportFencersToFFF(LIST_COMP, [makeFencer()]),
      exportResultsToFFF(comp, [{ rank: 1, fencer: makeFencer() }]),
    ]) {
      expect(out).toContain('\r\n');
      expect(out.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    }
  });

  it('section 2 (FIE) : « ,, » et non vide', () => {
    const line = exportResultsToFFF(comp, [{ rank: 1, fencer: makeFencer() }]).split('\r\n')[2];
    expect(line.split(';')[1]).toBe(',,');
  });

  it('épreuve mixte : sexe X (comme BellePoule)', () => {
    const mixed = { ...comp, gender: Gender.MIXED } as unknown as Competition;
    expect(exportResultsToFFF(mixed, []).split('\r\n')[1].split(';')[2]).toBe('X');
    expect(exportFencersToFFF(mixed, []).split('\r\n')[1].split(';')[2]).toBe('X');
  });

  it('catégorie de la ligne 2 : code FFE en minuscules (m17, senior, v2…)', () => {
    const cat = (category: Category) =>
      exportResultsToFFF({ ...comp, category } as unknown as Competition, [])
        .split('\r\n')[1]
        .split(';')[3];
    expect(cat(Category.U9)).toBe('m9');
    expect(cat(Category.U11)).toBe('m11');
    expect(cat(Category.U13)).toBe('m13');
    expect(cat(Category.U15)).toBe('m15');
    expect(cat(Category.U17)).toBe('m17');
    expect(cat(Category.U20)).toBe('m20');
    expect(cat(Category.SENIOR)).toBe('senior');
    expect(cat(Category.V1)).toBe('v1');
    expect(cat(Category.V2)).toBe('v2');
    expect(cat(Category.V3)).toBe('v3');
    expect(cat(Category.V4)).toBe('v4');
  });

  it('U15 et U17 ne sont plus confondues sous « cadet »', () => {
    const cat = (category: Category) =>
      exportResultsToFFF({ ...comp, category } as unknown as Competition, [])
        .split('\r\n')[1]
        .split(';')[3];
    expect(cat(Category.U15)).not.toBe(cat(Category.U17));
  });

  it('relu par l’import BPM : nom, naissance, licence, club conservés', () => {
    const out = exportResultsToFFF(comp, [
      {
        rank: 3,
        fencer: makeFencer({
          lastName: 'Dupont',
          firstName: 'Zoé',
          license: '123',
          region: 'CENTRE',
          club: 'CLUB TEST',
          birthDate: new Date('2010-06-04'),
        }),
      },
    ]);
    const [f] = parseFFEFile(decodeTextFile(encodeFFFWin1252(out))).fencers;
    expect(f).toMatchObject({
      lastName: 'DUPONT',
      firstName: 'Zoé',
      license: '123',
      region: 'CENTRE',
      club: 'CLUB TEST',
    });
  });

  it('trie par rang, met les rangs vides en dernier et omet les exclus', () => {
    const out = exportResultsToFFF(comp, [
      { rank: null, fencer: makeFencer({ lastName: 'Abandon' }) },
      { rank: 2, fencer: makeFencer({ lastName: 'Martin' }) },
      { rank: 1, fencer: makeFencer({ lastName: 'Dupont' }) },
      { rank: 3, fencer: makeFencer({ lastName: 'Exclu', status: FencerStatus.EXCLUDED }) },
    ]);
    const lines = out.split('\r\n');
    expect(lines.length).toBe(2 + 3);
    expect(lines[2].startsWith('DUPONT,')).toBe(true);
    expect(lines[3].startsWith('MARTIN,')).toBe(true);
    expect(lines[4].startsWith('ABANDON,')).toBe(true);
    expect(lines[4].endsWith(';,')).toBe(true);
  });
});

describe('exportFilteredResultsToFFF : FFF d’un classement filtré (docs/adr/0043, F4d, #2734)', () => {
  const mixed = {
    id: 'c1',
    title: 'Open mixte',
    organizer: 'CE DOURDAN',
    date: new Date('2026-06-07'),
    weapon: Weapon.EPEE,
    gender: Gender.MIXED,
    category: Category.SENIOR,
  } as unknown as Competition;
  const dame = makeFencer({ id: 'd', lastName: 'Martin', firstName: 'Léa', gender: Gender.FEMALE });

  it('en-tête au sexe et à la catégorie retenus ; lignes identiques au FFF complet hors rang', () => {
    const filtered = exportFilteredResultsToFFF(mixed, [{ rank: 1, fencer: dame }], {
      gender: Gender.FEMALE,
      category: Category.V1,
    }).split('\r\n');
    expect(filtered[1].split(';').slice(2, 4)).toEqual(['F', 'v1']);
    const full = exportResultsToFFF(mixed, [{ rank: 7, fencer: dame }]).split('\r\n');
    expect(full[1].split(';')[2]).toBe('X');
    expect(filtered[2].replace(/;1,$/, '')).toBe(full[2].replace(/;7,$/, ''));
  });

  it('niveau et HANDI : en-tête inchangé', () => {
    const out = exportFilteredResultsToFFF(mixed, [{ rank: 1, fencer: dame }], {
      level: 2,
      handicap: true,
    });
    expect(out.split('\r\n')[1]).toBe(exportResultsToFFF(mixed, []).split('\r\n')[1]);
  });

  it('classement exportable : au moins un tireur non exclu', () => {
    expect(hasFFFResults([{ fencer: dame }])).toBe(true);
    expect(hasFFFResults([{ fencer: { ...dame, status: FencerStatus.EXCLUDED } }])).toBe(false);
    expect(hasFFFResults([])).toBe(false);
  });
});

describe('exportTeamResultsToFFF (#1949)', () => {
  const comp = {
    ...LIST_COMP,
    title: 'Nationale exemple',
    shortTitle: 'FSENIOR-eq',
    organizer: '',
    weapon: Weapon.FOIL,
    isTeamEvent: true,
  } as unknown as Competition;
  const member = (lastName: string, license: string) =>
    makeFencer({
      lastName,
      firstName: 'Hugo',
      license,
      region: 'LOIRE-ATLANTIQUE',
      club: 'CLUB EXEMPLE',
      birthDate: new Date('2000-01-01'),
    });

  it('suit la forme Engarde : en-tête par_equipes, tireurs, puis ligne d’équipe sans tireur', () => {
    const out = exportTeamResultsToFFF(comp, [
      { rank: 2, name: 'AUTRE CLUB 1', club: 'AUTRE CLUB', fencers: [member('Martin', '900201')] },
      {
        rank: 1,
        name: 'CLUB EXEMPLE 1',
        club: 'CLUB EXEMPLE',
        fencers: [member('Durand', '012345'), member('Leroy', '900102')],
      },
    ]);
    const lines = out.split('\r\n');
    expect(lines[0]).toBe('FFF;WIN;competition;Nationale exemple;par_equipes');
    expect(lines[1]).toBe('7/6/2026;fleuret;M;senior;Nationale exemple;FSENIOR-eq');
    expect(lines[2]).toBe(
      'DURAND,Hugo,1/1/2000,M,FRA,,CLUB EXEMPLE 1;,,;012345,LOIRE-ATLANTIQUE,CLUB EXEMPLE,,,;1,'
    );
    expect(lines[3].startsWith('LEROY,Hugo,')).toBe(true);
    expect(lines[4]).toBe(',,,,FRA,,CLUB EXEMPLE 1;,,;,LOIRE-ATLANTIQUE,CLUB EXEMPLE,,;1,');
    expect(lines[5].startsWith('MARTIN,')).toBe(true);
    expect(lines[6]).toBe(',,,,FRA,,AUTRE CLUB 1;,,;,LOIRE-ATLANTIQUE,AUTRE CLUB,,;2,');
    expect(lines).toHaveLength(7);
  });
});

describe('encodeFFFWin1252', () => {
  it('encode les accents en cp1252 (é = 0xE9, € = 0x80)', () => {
    expect(Array.from(encodeFFFWin1252('é€'))).toEqual([0xe9, 0x80]);
  });

  it('remplace les caractères hors cp1252 par ?', () => {
    expect(Array.from(encodeFFFWin1252('中'))).toEqual([0x3f]);
  });
});

describe('tireur-binôme : listes et résultats FFF sans membres (docs/adr/0043, F4c)', () => {
  const binome = makeFencer({
    lastName: 'Les Mousquetaires',
    firstName: 'Duo',
    members: [
      { lastName: 'Athos', firstName: 'Olivier', gender: 'M', birthDate: '1990-04-12' },
      { lastName: 'Milady', firstName: 'Constance', gender: 'F', birthDate: '1985-11-03' },
    ],
  });
  const noMember = (out: string) => {
    for (const word of [
      'Athos',
      'ATHOS',
      'Olivier',
      'Milady',
      'MILADY',
      'Constance',
      '1990',
      '1985',
    ])
      expect(out).not.toContain(word);
  };

  it('liste FFF, liste TXT et résultats FFF : le nom d’équipe seul', () => {
    const list = exportFencersToFFF(LIST_COMP, [binome]);
    expect(list).toContain('LES MOUSQUETAIRES');
    noMember(list);
    const txt = exportFencersToTXT([binome]);
    expect(txt).toContain('LES MOUSQUETAIRES');
    noMember(txt);
    const results = exportResultsToFFF(LIST_COMP, [{ rank: 1, fencer: binome }]);
    expect(results).toContain('LES MOUSQUETAIRES');
    noMember(results);
  });
});
