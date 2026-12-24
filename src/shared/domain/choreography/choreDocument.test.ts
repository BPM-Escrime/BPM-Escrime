/**
 * Document chorégraphie ↔ .chore (docs/adr/0027 § 1, 2, 5) : écriture au format de l'éditeur
 * viickel, champs BPM, aller-retour, schéma.
 */
import { describe, expect, it } from 'vitest';
import { ChoreographySchema } from '../../api/choreographySchema';
import {
  parseChoreFile,
  readChoreography,
  writeChoreFile,
  type Choreography,
  type ChoreographyMove,
} from './index';

const move = (fighterId: number, extra: Partial<ChoreographyMove> = {}): ChoreographyMove => ({
  fighterId,
  rightHand: { technique: 'Estoc', zone: 'Zone 2', target: 0 },
  leftHand: { technique: '', zone: '', target: 0 },
  footwork: 'Fente',
  force: '',
  comment: '',
  ...extra,
});

const doc = (extra: Partial<Choreography> = {}): Choreography => ({
  schemaVersion: 1,
  discipline: 'laserChoreography',
  title: 'Duel <de> l’aube & "fin"',
  plot: 'Deux sabreurs.\nMusique : thème.',
  club: 'ASL',
  duration: '03m:45s',
  opposition: '',
  ensemble: false,
  fighters: [
    { id: 1, lastName: 'Un', firstName: 'A', license: '123', captain: true },
    { id: 2, lastName: 'Deux', firstName: 'B', license: '', captain: false },
  ],
  assistants: [{ lastName: 'Trois', firstName: 'C', license: '', role: 'Figurant' }],
  sequences: [{ type: 'phrase', description: 'Salut', actions: [{ moves: [move(1), move(2)] }] }],
  ...extra,
});

/** Ordre des éléments de la spécification (chore.xsd) */
const tags = (xml: string, parent: string): string[] => {
  const block = xml.slice(xml.indexOf(`<${parent}>`), xml.indexOf(`</${parent}>`));
  return block
    .split('\n')
    .slice(1)
    .filter(l => l.length - l.trimStart().length === block.split('\n')[1].search('<'))
    .map(l => l.trim())
    .filter(l => !l.startsWith('</'))
    .map(l => l.slice(1).split('>')[0].replace('/', ''));
};

describe('writeChoreFile', () => {
  const xml = writeChoreFile(doc());

  it('sans champ BPM : éléments du profil d’écriture, dans l’ordre', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n')).toBe(true);
    expect(xml).not.toContain('Bpm');
    expect(tags(xml, 'ProjetChoregraphique')).toEqual([
      'Titre',
      'Intrigue',
      'Duree',
      'DureeOposition',
      'NomDuClub',
      'Categorie',
      'IsMouvementEnsemble',
      'ListeCombattants',
      'ListeAssistants',
      'ChoregraphieSections',
    ]);
    expect(tags(xml, 'Mouvement')).toEqual([
      'CombattantID',
      'MainDroite',
      'ZoneMainDroite',
      'CibleMainDroiteID',
      'MainGauche',
      'ZoneMainGauche',
      'CibleMainGaucheID',
      'Deplacement',
      'PouvoirForce',
      'Commentaire',
    ]);
  });

  it('catégorie dérivée, durée vide par défaut, balise vide, échappement', () => {
    expect(xml).toContain('<Categorie>Duel</Categorie>');
    expect(xml).toContain('<DureeOposition>00m:00s</DureeOposition>');
    expect(xml).toContain('<PouvoirForce/>');
    expect(xml).toContain('<Titre>Duel &lt;de&gt; l’aube &amp; "fin"</Titre>');
  });

  it('retire les caractères interdits en XML', () => {
    const out = writeChoreFile(doc({ title: 'a\u0000b\u000Bc\r\n' }));
    expect(out).toContain('<Titre>abc\n</Titre>');
  });

  it('relu par le lecteur d’import (ADR-0089)', () => {
    const p = parseChoreFile(xml);
    expect(p.category).toBe('duel');
    expect(p.phrases).toEqual([{ number: 1, actions: 1 }]);
    expect(p.declaredDurationMs).toBe(225_000);
  });
});

describe('aller-retour', () => {
  it('conserve le document, champs BPM compris', () => {
    const full = doc({
      discipline: 'laserTechnical',
      opposition: '02m:00s',
      sequences: [
        {
          type: 'cell',
          description: 'Forme 2',
          startMs: 0,
          endMs: 12_000,
          pauseMs: 5_000,
          actions: [
            {
              moves: [
                move(1, {
                  role: 'action',
                  level: 'advanced',
                  imposed: { form: '2', brick: '1', pass: '3' },
                }),
                move(2, { role: 'reaction' }),
              ],
            },
          ],
        },
        { type: 'salute', description: '', actions: [] },
      ],
    });
    expect(readChoreography(writeChoreFile(full))).toEqual(full);
    expect(ChoreographySchema.parse(full)).toEqual(full);
  });

  it('trie phrases et actions, ignore doublons et mouvements sans combattant', () => {
    const mv = (id: number, t: string) =>
      `<Mouvement><CombattantID>${id}</CombattantID><MainDroite>${t}</MainDroite></Mouvement>`;
    const action = (n: number, body: string) =>
      `<Action><NumeroAction>${n}</NumeroAction><Mouvements>${body}</Mouvements></Action>`;
    const phrase = (n: number, body: string) =>
      `<PhraseDArmes><Numero>${n}</Numero><DescriptionSection>P${n}</DescriptionSection><ListeActions>${body}</ListeActions></PhraseDArmes>`;
    const read = readChoreography(
      `<ProjetChoregraphique><ChoregraphieSections>${phrase(2, '')}${phrase(
        1,
        action(2, mv(1, 'b')) + action(1, mv(1, 'a') + mv(1, 'doublon') + mv(0, 'x'))
      )}</ChoregraphieSections></ProjetChoregraphique>`
    );
    expect(read.sequences.map(s => s.description)).toEqual(['P1', 'P2']);
    expect(read.sequences[0].actions.map(a => a.moves.map(m => m.rightHand.technique))).toEqual([
      ['a'],
      ['b'],
    ]);
    expect(read.discipline).toBe('laserChoreography');
  });

  it('refuse une autre racine', () => {
    expect(() => readChoreography('<Autre/>')).toThrow();
  });
});

describe('ChoreographySchema', () => {
  it('refuse deux combattants de même identifiant', () => {
    const d = doc();
    d.fighters[1].id = 1;
    expect(ChoreographySchema.safeParse(d).success).toBe(false);
  });
});
