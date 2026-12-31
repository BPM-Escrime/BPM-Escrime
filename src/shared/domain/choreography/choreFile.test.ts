/**
 * Lecteur .chore (docs/adr/0089) : formats de durée, catégorie de l'éditeur, lecture tolérante,
 * XML mal formé, DTD refusée, limites.
 */
import { describe, expect, it } from 'vitest';
import {
  ChoreFormatError,
  choreCategoryOf,
  parseChoreDuration,
  parseChoreFile,
  parseXmlTree,
  readChoreography,
} from './index';

const fighter = (id: number, lic = '', extra = '') =>
  `<Combattant><ID>${id}</ID><Nom>N${id}</Nom><Prenom>P${id}</Prenom><NumeroLicence>${lic}</NumeroLicence><Capitaine>${id === 1 ? 'true' : 'false'}</Capitaine>${extra}</Combattant>`;
const file = (body: string, head = '') =>
  `<?xml version="1.0" encoding="utf-8"?>${head}<ProjetChoregraphique>${body}</ProjetChoregraphique>`;
const action = (n: number) => `<Action><NumeroAction>${n}</NumeroAction><Mouvements/></Action>`;

describe('durées déclarées', () => {
  it.each([
    ['03m:45s', 225_000],
    ['3m45s', 225_000],
    ['03:45', 225_000],
    ['250s', 250_000],
    ['250', 250_000],
    ['2m', 120_000],
    [' 01m:05s ', 65_000],
  ])('%s', (raw, ms) => expect(parseChoreDuration(raw)).toBe(ms));

  it.each(['', '00m:00s', 'abc', '1h30', '1m2s3', '-5s', '99999999s'])(
    '« %s » : non déclarée',
    raw => expect(parseChoreDuration(raw)).toBeNull()
  );
});

describe('catégorie de l’éditeur', () => {
  it('dérivée du nombre de combattants et de IsMouvementEnsemble', () => {
    expect(choreCategoryOf(0, false)).toBe('none');
    expect(choreCategoryOf(1, false)).toBe('kata');
    expect(choreCategoryOf(2, true)).toBe('duel');
    expect(choreCategoryOf(3, false)).toBe('battle');
    expect(choreCategoryOf(5, true)).toBe('ensemble');
  });
});

describe('parseChoreFile', () => {
  const full = file(
    `<Titre>Le duel &amp; l’honneur</Titre><Intrigue>Musique : X</Intrigue><Duree>03m:00s</Duree>` +
      `<DureeOposition>01m:50s</DureeOposition><NomDuClub>ASL</NomDuClub><IsMouvementEnsemble>oui</IsMouvementEnsemble>` +
      `<ListeCombattants>${fighter(1, 'L1')}${fighter(2)}${fighter(3, 'L3')}</ListeCombattants>` +
      `<ChoregraphieSections>` +
      `<PhraseDArmes><Numero>2</Numero><ListeActions>${action(1)}</ListeActions></PhraseDArmes>` +
      `<PhraseDArmes><Numero>1</Numero><ListeActions>${action(1)}${action(2)}</ListeActions></PhraseDArmes>` +
      `</ChoregraphieSections>`
  );

  it('lit titre, durées, combattants et phrases triées par numéro', () => {
    const p = parseChoreFile(full);
    expect(p.title).toBe('Le duel & l’honneur');
    expect(p.declaredDurationMs).toBe(180_000);
    expect(p.declaredOppositionMs).toBe(110_000);
    expect(p.category).toBe('ensemble');
    expect(p.fighters.map(f => [f.id, f.license, f.captain])).toEqual([
      [1, 'L1', true],
      [2, '', false],
      [3, 'L3', false],
    ]);
    expect(p.phrases).toEqual([
      { number: 1, actions: 2 },
      { number: 2, actions: 1 },
    ]);
  });

  it('tolérant : champs absents, inconnus et entier invalide', () => {
    const p = parseChoreFile(
      file(
        `<Inconnu>x</Inconnu><ListeCombattants><Combattant><ID>abc</ID></Combattant></ListeCombattants>`
      )
    );
    expect(p.title).toBe('');
    expect(p.declaredDurationMs).toBeNull();
    expect(p.fighters[0].id).toBe(0);
    expect(p.category).toBe('kata');
    expect(p.phrases).toEqual([]);
  });

  it('BOM, CDATA, commentaires, références numériques', () => {
    const p = parseChoreFile(
      '\ufeff' +
        file(`<!-- c --><Titre><![CDATA[A <b> B]]></Titre><NomDuClub>&#233;&#x41;</NomDuClub>`)
    );
    expect(p.title).toBe('A <b> B');
    expect(p.club).toBe('éA');
  });

  it('refuse : mauvaise racine, XML mal formé, DTD, texte hors racine', () => {
    const reason = (src: string) => {
      try {
        parseChoreFile(src);
      } catch (e) {
        return (e as ChoreFormatError).reason;
      }
      return null;
    };
    expect(reason('<Autre/>')).toBe('not_chore');
    expect(reason('<ProjetChoregraphique><Titre>x</ProjetChoregraphique>')).toBe('malformed');
    expect(reason('<ProjetChoregraphique>')).toBe('malformed');
    expect(reason('')).toBe('malformed');
    expect(reason('texte<ProjetChoregraphique/>')).toBe('malformed');
    expect(reason('<ProjetChoregraphique/><A/>')).toBe('malformed');
    expect(
      reason(
        '<!DOCTYPE x [<!ENTITY a "b">]><ProjetChoregraphique><Titre>&a;</Titre></ProjetChoregraphique>'
      )
    ).toBe('malformed');
  });

  it.each(['true', '1', 'yes', 'oui', 'TRUE'])('IsMouvementEnsemble « %s » : vrai', v => {
    const f = [fighter(1), fighter(2), fighter(3)].join('');
    const p = parseChoreFile(
      file(
        `<IsMouvementEnsemble>${v}</IsMouvementEnsemble><ListeCombattants>${f}</ListeCombattants>`
      )
    );
    expect(p.category).toBe('ensemble');
  });

  it.each(['false', '0', 'non', ''])('IsMouvementEnsemble « %s » : faux', v => {
    const f = [fighter(1), fighter(2), fighter(3)].join('');
    const p = parseChoreFile(
      file(
        `<IsMouvementEnsemble>${v}</IsMouvementEnsemble><ListeCombattants>${f}</ListeCombattants>`
      )
    );
    expect(p.category).toBe('battle');
  });

  it('une entité inconnue reste telle quelle (aucune expansion)', () => {
    expect(parseChoreFile(file('<Titre>&a;</Titre>')).title).toBe('&a;');
  });

  it('limite du nombre d’éléments', () => {
    expect(() => parseXmlTree('<a>' + '<b/>'.repeat(200_001) + '</a>')).toThrow(ChoreFormatError);
  });

  it('limites : profondeur et taille', () => {
    const deep = '<a>'.repeat(40) + '</a>'.repeat(40);
    expect(() => parseXmlTree(deep)).toThrow(ChoreFormatError);
    expect(() => parseXmlTree('<a>' + 'x'.repeat(4 * 1024 * 1024) + '</a>')).toThrow(
      ChoreFormatError
    );
  });
});

describe('parseChoreFile : projection du lecteur unique (docs/adr/0125 § 8)', () => {
  const phrase = (numero: string | null, actions: number, body = '') =>
    `<PhraseDArmes>${numero === null ? '' : `<Numero>${numero}</Numero>`}<ListeActions>` +
    `${Array.from({ length: actions }, (_, i) => action(actions - i)).join('')}${body}</ListeActions></PhraseDArmes>`;

  it('garde Numero : trous, doublons dans l’ordre du fichier, absent ou invalide = 0', () => {
    const p = parseChoreFile(
      file(
        `<ChoregraphieSections>${phrase('7', 1)}${phrase('3', 2)}${phrase(null, 3)}` +
          `${phrase('3', 4)}${phrase('abc', 0)}${phrase('-2', 1)}<Autre/></ChoregraphieSections>`
      )
    );
    expect(p.phrases).toEqual([
      { number: -2, actions: 1 },
      { number: 0, actions: 3 },
      { number: 0, actions: 0 },
      { number: 3, actions: 2 },
      { number: 3, actions: 4 },
      { number: 7, actions: 1 },
    ]);
  });

  it('compte les seules Action, mouvements en double ou sans combattant compris', () => {
    const moves =
      '<Action><Mouvements><Mouvement><CombattantID>0</CombattantID><BpmRole>x</BpmRole></Mouvement></Mouvements></Action>';
    const p = parseChoreFile(
      file(`<ChoregraphieSections>${phrase('1', 1, `${moves}<Autre/>`)}</ChoregraphieSections>`)
    );
    expect(p.phrases).toEqual([{ number: 1, actions: 2 }]);
  });

  it('combattants : ordre et doublons conservés, champs du projet seuls, assistants ignorés', () => {
    const extra =
      '<BpmDepart><X>1</X><Y>2</Y><Angle>3</Angle></BpmDepart><BpmApparence><Lumineuse>1</Lumineuse></BpmApparence>';
    const p = parseChoreFile(
      file(
        `<ListeCombattants>${fighter(2, ' L ', extra)}<Autre/>${fighter(2)}<Combattant/></ListeCombattants>` +
          `<ListeAssistants><Assistant><Nom>A</Nom><Role>arbitre</Role></Assistant></ListeAssistants>`
      )
    );
    const base = { id: 2, lastName: 'N2', firstName: 'P2', captain: false };
    expect(p.fighters).toStrictEqual([
      { ...base, license: 'L' },
      { ...base, license: '' },
      { id: 0, lastName: '', firstName: '', license: '', captain: false },
    ]);
    expect(p.category).toBe('battle');
  });

  it('valeurs absentes : projet vide', () => {
    expect(parseChoreFile('<ProjetChoregraphique/>')).toStrictEqual({
      title: '',
      club: '',
      intrigue: '',
      declaredDurationMs: null,
      declaredOppositionMs: null,
      ensemble: false,
      category: 'none',
      fighters: [],
      phrases: [],
    });
  });

  it.each([
    ['<Autre/>', 'not_chore'],
    ['<ProjetChoregraphique>', 'malformed'],
    ['<!DOCTYPE x><ProjetChoregraphique/>', 'malformed'],
    ['<ProjetChoregraphique>' + '<a>'.repeat(40), 'too_large'],
    ['<ProjetChoregraphique>' + '<b/>'.repeat(200_001) + '</ProjetChoregraphique>', 'too_large'],
    ['x'.repeat(4 * 1024 * 1024 + 1), 'too_large'],
  ])('mêmes refus que le lecteur de la bibliothèque (cas %#)', (src, reason) => {
    for (const read of [parseChoreFile, readChoreography]) {
      expect(() => read(src)).toThrow(expect.objectContaining({ reason }));
      expect(() => read(src)).toThrow(ChoreFormatError);
    }
  });
});
