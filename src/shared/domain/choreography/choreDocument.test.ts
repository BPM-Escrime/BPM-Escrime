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

describe('mouvement imposé', () => {
  it('marqué sans référence : conservé à l’aller-retour .chore', () => {
    const imposed = { form: '', brick: '', pass: '' };
    const source = doc({
      fighters: [],
      sequences: [
        { type: 'phrase', description: '', actions: [{ moves: [move(1, { imposed })] }] },
      ],
    });
    const back = readChoreography(writeChoreFile(source));
    expect(back.sequences[0].actions[0].moves[0].imposed).toEqual(imposed);
  });
});

describe('champs de scène (docs/adr/0123)', () => {
  const position = { xCm: -250, yCm: 100, facingDeg: 180 };
  const base = doc();
  const staged = doc({
    opposition: '01m:00s',
    stage: { widthCm: 800, depthCm: 600, audience: 'front' },
    fighters: [
      { ...base.fighters[0], start: position, weapons: { right: 'staffSaber', left: 'none' } },
      base.fighters[1],
    ],
    sequences: [
      { ...base.sequences[0], actions: [{ moves: [move(1, { position })], durationMs: 0 }] },
    ],
  });

  it('aller-retour .chore, balises Bpm', () => {
    const xml = writeChoreFile(staged);
    for (const tag of ['BpmScene', 'BpmDepart', 'BpmArmes', 'BpmDuree', 'BpmPosition'])
      expect(xml).toContain(`<${tag}>`);
    expect(readChoreography(xml)).toEqual(staged);
    expect(ChoreographySchema.parse(staged)).toEqual(staged);
  });

  it('valeur hors bornes ou inconnue : champ absent à la lecture, refusé à l’écriture', () => {
    const xml = writeChoreFile(staged)
      .replace('<Angle>180</Angle>', '<Angle>999</Angle>')
      .replace('<Public>front</Public>', '<Public>ciel</Public>')
      .replace('<Droite>staffSaber</Droite>', '<Droite>canon</Droite>');
    const read = readChoreography(xml);
    expect(read.stage).toBeUndefined();
    expect(read.fighters[0].start).toBeUndefined();
    expect(read.fighters[0].weapons).toBeUndefined();
    const bad = { ...staged, stage: { widthCm: 0, depthCm: 600, audience: 'front' } };
    expect(ChoreographySchema.safeParse(bad).success).toBe(false);
  });
});

describe('bornes et listes des champs de scène (docs/adr/0123)', () => {
  const stage = { widthCm: 1, depthCm: 10_000, audience: 'front' };
  const start = { xCm: -10_000, yCm: 10_000, facingDeg: 0 };
  const weapons = { right: 'none', left: 'none' };
  const valid = (s: object, p: object, w: object, durationMs: number): boolean => {
    const base = doc();
    return ChoreographySchema.safeParse({
      ...base,
      stage: s,
      fighters: [{ ...base.fighters[0], start: p, weapons: w }],
      sequences: [{ ...base.sequences[0], actions: [{ moves: [], durationMs }] }],
    }).success;
  };

  it('accepte les bornes, les quatre côtés et les sept armes', () => {
    expect(valid(stage, start, weapons, 0)).toBe(true);
    expect(valid(stage, { ...start, facingDeg: 359 }, weapons, 3_600_000)).toBe(true);
    for (const audience of ['front', 'back', 'left', 'right'])
      expect(valid({ ...stage, audience }, start, weapons, 0)).toBe(true);
    for (const w of ['none', 'saber', 'staffSaber', 'sword', 'dagger', 'staff', 'other'])
      expect(valid(stage, start, { right: w, left: w }, 0)).toBe(true);
  });

  it('refuse hors bornes et les nombres non entiers', () => {
    for (const s of [{ widthCm: 0 }, { depthCm: 10_001 }, { widthCm: 1.5 }])
      expect(valid({ ...stage, ...s }, start, weapons, 0)).toBe(false);
    for (const p of [{ xCm: 10_001 }, { yCm: 1.5 }, { facingDeg: -1 }, { facingDeg: 360 }])
      expect(valid(stage, { ...start, ...p }, weapons, 0)).toBe(false);
    for (const d of [-1, 1.5, 3_600_001]) expect(valid(stage, start, weapons, d)).toBe(false);
  });

  it('l’éditeur viickel ignore les nouvelles balises', () => {
    const base = doc();
    const at = { xCm: 0, yCm: 0, facingDeg: 90 };
    const xml = writeChoreFile(
      doc({
        stage: { widthCm: 800, depthCm: 600, audience: 'back' },
        fighters: [
          { ...base.fighters[0], start: at, weapons: { right: 'saber', left: 'none' } },
          base.fighters[1],
        ],
        sequences: [
          {
            ...base.sequences[0],
            actions: [{ moves: [move(1, { position: at })], durationMs: 5 }],
          },
        ],
      })
    );
    const plain = doc({
      sequences: [{ ...base.sequences[0], actions: [{ moves: [move(1)] }] }],
    });
    expect(parseChoreFile(xml)).toEqual(parseChoreFile(writeChoreFile(plain)));
  });

  it('offensive, position et hauteur : balises Bpm…, seules ajoutées au fichier', () => {
    const base = doc().sequences[0];
    const file = (extra: Parameters<typeof move>[1]) =>
      writeChoreFile(doc({ sequences: [{ ...base, actions: [{ moves: [move(1, extra)] }] }] }));
    const added = file({ attack: 'feint', line: 3, lineHeight: 'high' })
      .split('\n')
      .filter(line => !file({}).split('\n').includes(line))
      .map(line => line.trim());
    expect(added).toEqual([
      '<BpmOffensive>feint</BpmOffensive>',
      '<BpmLigne>3</BpmLigne>',
      '<BpmHauteur>high</BpmHauteur>',
    ]);
  });
});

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

  it.each(['artistic', 'laserTechnical', 'laserChoreography'] as const)(
    'discipline %s, types de séquence et niveaux',
    discipline => {
      const full = doc({
        discipline,
        opposition: '02m:00s',
        sequences: (['phrase', 'cell', 'connection', 'stage', 'salute'] as const).map(type => ({
          type,
          description: type,
          actions: [
            {
              moves: [move(1, { level: 'simple' }), move(2, { level: 'compound' })],
            },
          ],
        })),
      });
      expect(readChoreography(writeChoreFile(full))).toEqual(full);
    }
  );

  it('champs propres à BPM : balises Bpm…, sans effet sur un lecteur qui les ignore', () => {
    const plain = doc({ opposition: '02m:00s' });
    const rich = doc({
      discipline: 'artistic',
      opposition: '02m:00s',
      sequences: [
        {
          type: 'cell',
          description: 'Salut',
          startMs: 1,
          endMs: 2,
          pauseMs: 3,
          actions: [
            {
              moves: [
                move(1, {
                  role: 'action',
                  level: 'simple',
                  imposed: { form: '2', brick: '1', pass: '3' },
                }),
                move(2),
              ],
            },
          ],
        },
      ],
    });
    const xml = writeChoreFile(rich);
    for (const tag of ['Discipline', 'Type', 'Debut', 'Fin', 'Pause', 'Role', 'Niveau', 'Impose']) {
      expect(xml).toContain(`<Bpm${tag}>`);
    }
    expect(parseChoreFile(xml)).toEqual(parseChoreFile(writeChoreFile(plain)));

    // Aller-retour par l'éditeur : il ne réécrit pas les balises Bpm…
    let inImposed = false;
    const rewritten = xml
      .split('\n')
      .filter(line => {
        const l = line.trim();
        if (l === '<BpmImpose>') inImposed = true;
        const keep = !inImposed && !l.startsWith('<Bpm');
        if (l === '</BpmImpose>') inImposed = false;
        return keep;
      })
      .join('\n');
    expect(rewritten).not.toContain('Bpm');
    expect(readChoreography(rewritten)).toEqual(
      doc({
        opposition: '02m:00s',
        sequences: [
          { type: 'phrase', description: 'Salut', actions: [{ moves: [move(1), move(2)] }] },
        ],
      })
    );
  });

  it('lit un fichier V1 (.NET) : espaces de noms sur la racine, champs absents', () => {
    const v1 = `<?xml version="1.0" encoding="utf-8"?>
<ProjetChoregraphique xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <Titre>Ancien</Titre>
  <ListeAssistants><Assistant><Nom>X</Nom></Assistant></ListeAssistants>
  <ChoregraphieSections><PhraseDArmes><Numero>1</Numero><ListeActions><Action><NumeroAction>1</NumeroAction>
    <Mouvements><Mouvement><CombattantID>1</CombattantID><MainDroite>Estoc</MainDroite></Mouvement></Mouvements>
  </Action></ListeActions></PhraseDArmes></ChoregraphieSections>
</ProjetChoregraphique>`;
    const read = readChoreography(v1);
    expect(read.title).toBe('Ancien');
    expect(read.assistants[0].role).toBe('');
    expect(read.sequences[0].actions[0].moves[0]).toMatchObject({
      rightHand: { technique: 'Estoc', zone: '', target: 0 },
      leftHand: { technique: '', zone: '', target: 0 },
    });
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

describe('réplique', () => {
  it('conservée à l’aller-retour .chore, échappée, acceptée par le schéma', () => {
    const speech = 'À moi, <Comte> & "consorts" !';
    const source = doc({
      sequences: [{ type: 'stage', description: '', actions: [{ moves: [move(1, { speech })] }] }],
    });
    const back = readChoreography(writeChoreFile(source));
    expect(back.sequences[0].actions[0].moves[0].speech).toBe(speech);
    expect(ChoreographySchema.parse(source).sequences[0].actions[0].moves[0].speech).toBe(speech);
  });
});

describe('réplique : balise et borne', () => {
  const source = (speech: string): Choreography =>
    doc({
      sequences: [{ type: 'stage', description: '', actions: [{ moves: [move(1, { speech })] }] }],
    });

  it('écrite en BpmReplique ; 500 caractères au plus', () => {
    expect(writeChoreFile(source('Halte'))).toContain('<BpmReplique>Halte</BpmReplique>');
    expect(ChoreographySchema.safeParse(source('a'.repeat(500))).success).toBe(true);
    expect(ChoreographySchema.safeParse(source('a'.repeat(501))).success).toBe(false);
    const read = readChoreography(writeChoreFile(source('a'.repeat(501))));
    expect(read.sequences[0].actions[0].moves[0].speech).toHaveLength(500);
  });
});

describe('difficulté, programme et forme d’une séquence (docs/adr/0125 § 9)', () => {
  const noted = doc({
    discipline: 'artistic',
    opposition: '01m:00s',
    sequences: [
      { type: 'phrase', description: '', actions: [], difficulty: 'compound', program: 'free' },
      { type: 'cell', description: '', actions: [], form: 'F3' },
      { type: 'connection', description: '', actions: [] },
      { type: 'cell', description: '', actions: [], form: 'F1' },
    ],
  });

  it('aller-retour en balises Bpm, sans PartitionKata ni Discipline', () => {
    const xml = writeChoreFile(noted);
    expect(xml).toContain('<BpmDifficulte>compound</BpmDifficulte>');
    expect(xml).toContain('<BpmProgramme>free</BpmProgramme>');
    expect(xml).toContain('<BpmForme>F3</BpmForme>');
    expect(xml).not.toContain('PartitionKata');
    expect(xml).not.toContain('<Discipline>');
    expect(readChoreography(xml)).toEqual(noted);
    expect(ChoreographySchema.parse(noted)).toEqual(noted);
    expect(writeChoreFile(doc())).not.toMatch(/BpmDifficulte|BpmProgramme|BpmForme/);
  });

  it('valeur inconnue ignorée, forme lue et écrite sur une cellule seulement', () => {
    const xml = writeChoreFile(noted)
      .replace('>compound<', '>impossible<')
      .replace('>free<', '>libre<')
      .replace('>F3<', '>F9<')
      .replace('<BpmType>connection</BpmType>', '<BpmType>salute</BpmType><BpmForme>F2</BpmForme>');
    const { sequences } = readChoreography(xml);
    expect(sequences[0]).toEqual({ type: 'phrase', description: '', actions: [] });
    expect(sequences[1]).toEqual({ type: 'cell', description: '', actions: [] });
    expect(sequences[2]).toEqual({ type: 'salute', description: '', actions: [] });
    const form = { type: 'phrase' as const, description: '', actions: [], form: 'F2' as const };
    expect(writeChoreFile(doc({ sequences: [form] }))).not.toContain('BpmForme');
    for (const extra of [{ difficulty: 'complex' }, { program: 'single' }, { form: 'F7' }]) {
      const bad = { ...noted, sequences: [{ ...noted.sequences[1], ...extra }] };
      expect(ChoreographySchema.safeParse(bad).success).toBe(false);
    }
  });

  it('Categorie du fichier jamais relue', () => {
    const xml = writeChoreFile(noted).replace(
      /<Categorie>[^<]*<\/Categorie>/,
      '<Categorie>solo</Categorie>'
    );
    expect(parseChoreFile(xml).category).toBe('duel');
  });
});
