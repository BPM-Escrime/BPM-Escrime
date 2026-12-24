/**
 * BPM - Escrime - Échange document chorégraphie ↔ .chore (docs/adr/0027 § 5). Pur : texte ↔ objet.
 * Écriture au format de l'Éditeur Chorégraphique ASL-FFE de viickel (GPL-3.0),
 * spécification Manuel/Format_fichier/Documentation_Format_Chore.md. Les champs propres à BPM
 * vont dans des balises `Bpm…`, écrites seulement s'ils diffèrent du défaut : l'éditeur les ignore.
 * Licensed under GPL-3.0
 */
import {
  choreCategoryOf,
  ChoreFormatError,
  parseXmlTree,
  readBool,
  readInt,
  type ChoreCategory,
  type XmlElement,
} from './choreFile';
import {
  CHOREOGRAPHY_DISCIPLINES,
  CHOREOGRAPHY_SCHEMA_VERSION,
  MOVE_ROLES,
  SEQUENCE_TYPES,
  TECHNIQUE_LEVELS,
  type Choreography,
  type ChoreographyAction,
  type ChoreographyDiscipline,
  type ChoreographyMove,
  type ChoreographySequence,
} from './choreography.types';

/** Valeur de `Categorie` écrite par l'éditeur (dérivée, jamais relue) */
const CATEGORY_LABELS: Readonly<Record<ChoreCategory, string>> = {
  none: 'Non définie (Ajoutez des combattants)',
  kata: 'Kata',
  duel: 'Duel',
  battle: 'Bataille',
  ensemble: 'Ensemble',
};

/** Discipline d'un fichier sans `BpmDiscipline` : l'éditeur est celui de l'ASL-FFE */
const DEFAULT_DISCIPLINE: ChoreographyDiscipline = 'laserChoreography';

const child = (el: XmlElement, name: string): XmlElement | undefined =>
  el.children.find(c => c.name === name);
const textOf = (el: XmlElement, name: string): string => (child(el, name)?.text ?? '').trim();
const listOf = (el: XmlElement, list: string, item: string): XmlElement[] =>
  (child(el, list)?.children ?? []).filter(c => c.name === item);

function oneOf<T extends string>(values: readonly T[], raw: string): T | undefined {
  return values.find(v => v === raw);
}

/** Tri stable par le numéro porté par chaque élément */
const sortedBy = (elements: XmlElement[], tag: string): XmlElement[] =>
  [...elements].sort((a, b) => readInt(textOf(a, tag)) - readInt(textOf(b, tag)));

function readMove(el: XmlElement): ChoreographyMove {
  const move: ChoreographyMove = {
    fighterId: readInt(textOf(el, 'CombattantID')),
    rightHand: {
      technique: textOf(el, 'MainDroite'),
      zone: textOf(el, 'ZoneMainDroite'),
      target: Math.max(0, readInt(textOf(el, 'CibleMainDroiteID'))),
    },
    leftHand: {
      technique: textOf(el, 'MainGauche'),
      zone: textOf(el, 'ZoneMainGauche'),
      target: Math.max(0, readInt(textOf(el, 'CibleMainGaucheID'))),
    },
    footwork: textOf(el, 'Deplacement'),
    force: textOf(el, 'PouvoirForce'),
    comment: textOf(el, 'Commentaire'),
  };
  const role = oneOf(MOVE_ROLES, textOf(el, 'BpmRole'));
  if (role) move.role = role;
  const level = oneOf(TECHNIQUE_LEVELS, textOf(el, 'BpmNiveau'));
  if (level) move.level = level;
  const imposed = child(el, 'BpmImpose');
  if (imposed) {
    move.imposed = {
      form: textOf(imposed, 'Forme'),
      brick: textOf(imposed, 'Brique'),
      pass: textOf(imposed, 'Passe'),
    };
  }
  return move;
}

/** Au plus un mouvement par combattant : le premier, comme l'éditeur */
function readAction(el: XmlElement): ChoreographyAction {
  const seen = new Set<number>();
  const moves: ChoreographyMove[] = [];
  for (const m of listOf(el, 'Mouvements', 'Mouvement').map(readMove)) {
    if (m.fighterId < 1 || seen.has(m.fighterId)) continue;
    seen.add(m.fighterId);
    moves.push(m);
  }
  return { moves };
}

function readSequence(el: XmlElement): ChoreographySequence {
  const sequence: ChoreographySequence = {
    type: oneOf(SEQUENCE_TYPES, textOf(el, 'BpmType')) ?? 'phrase',
    description: textOf(el, 'DescriptionSection'),
    actions: sortedBy(listOf(el, 'ListeActions', 'Action'), 'NumeroAction').map(readAction),
  };
  const time = (tag: string): number | undefined => {
    const raw = textOf(el, tag);
    return raw === '' ? undefined : Math.max(0, readInt(raw));
  };
  const startMs = time('BpmDebut');
  const endMs = time('BpmFin');
  const pauseMs = time('BpmPause');
  if (startMs !== undefined) sequence.startMs = startMs;
  if (endMs !== undefined) sequence.endMs = endMs;
  if (pauseMs !== undefined) sequence.pauseMs = pauseMs;
  return sequence;
}

/** Texte .chore → document. Mêmes tolérances et mêmes refus que `parseChoreFile`. */
export function readChoreography(source: string): Choreography {
  const root = parseXmlTree(source);
  if (root.name !== 'ProjetChoregraphique') throw new ChoreFormatError('not_chore');
  return {
    schemaVersion: CHOREOGRAPHY_SCHEMA_VERSION,
    discipline:
      oneOf(CHOREOGRAPHY_DISCIPLINES, textOf(root, 'BpmDiscipline')) ?? DEFAULT_DISCIPLINE,
    title: textOf(root, 'Titre'),
    plot: textOf(root, 'Intrigue'),
    club: textOf(root, 'NomDuClub'),
    duration: textOf(root, 'Duree'),
    opposition: textOf(root, 'DureeOposition'),
    ensemble: readBool(textOf(root, 'IsMouvementEnsemble')),
    fighters: listOf(root, 'ListeCombattants', 'Combattant').map(c => ({
      id: readInt(textOf(c, 'ID')),
      lastName: textOf(c, 'Nom'),
      firstName: textOf(c, 'Prenom'),
      license: textOf(c, 'NumeroLicence'),
      captain: readBool(textOf(c, 'Capitaine')),
    })),
    assistants: listOf(root, 'ListeAssistants', 'Assistant').map(a => ({
      lastName: textOf(a, 'Nom'),
      firstName: textOf(a, 'Prenom'),
      license: textOf(a, 'NumeroLicence'),
      role: textOf(a, 'Role'),
    })),
    sequences: sortedBy(listOf(root, 'ChoregraphieSections', 'PhraseDArmes'), 'Numero').map(
      readSequence
    ),
  };
}

/** Arbre à écrire : texte (échappé à la sortie) ou liste d'enfants */
type Node = readonly [name: string, content: string | readonly Node[]];

/** Caractère admis par XML 1.0 */
function isXmlChar(code: number): boolean {
  return (
    code === 0x9 ||
    code === 0xa ||
    (code >= 0x20 && code <= 0xd7ff) ||
    (code >= 0xe000 && code <= 0xfffd) ||
    code >= 0x10000
  );
}

/** Échappe le texte, retire les caractères interdits (dont `\r`) */
function escapeXml(text: string): string {
  let out = '';
  for (const c of text) {
    if (c === '&') out += '&amp;';
    else if (c === '<') out += '&lt;';
    else if (c === '>') out += '&gt;';
    else if (isXmlChar(c.codePointAt(0) as number)) out += c;
  }
  return out;
}

function render([name, content]: Node, indent: string): string {
  if (content.length === 0) return `${indent}<${name}/>\n`;
  if (typeof content === 'string') return `${indent}<${name}>${escapeXml(content)}</${name}>\n`;
  const inner = content.map(n => render(n, `${indent}  `)).join('');
  return `${indent}<${name}>\n${inner}${indent}</${name}>\n`;
}

const optional = (name: string, value: string | number | undefined): Node[] =>
  value === undefined ? [] : [[name, String(value)]];

function moveNode(m: ChoreographyMove): Node {
  return [
    'Mouvement',
    [
      ['CombattantID', String(m.fighterId)],
      ['MainDroite', m.rightHand.technique],
      ['ZoneMainDroite', m.rightHand.zone],
      ['CibleMainDroiteID', String(m.rightHand.target)],
      ['MainGauche', m.leftHand.technique],
      ['ZoneMainGauche', m.leftHand.zone],
      ['CibleMainGaucheID', String(m.leftHand.target)],
      ['Deplacement', m.footwork],
      ['PouvoirForce', m.force],
      ['Commentaire', m.comment],
      ...optional('BpmRole', m.role),
      ...optional('BpmNiveau', m.level),
      ...(m.imposed
        ? [
            [
              'BpmImpose',
              [
                ['Forme', m.imposed.form],
                ['Brique', m.imposed.brick],
                ['Passe', m.imposed.pass],
              ],
            ] as Node,
          ]
        : []),
    ],
  ];
}

function sequenceNode(s: ChoreographySequence, index: number): Node {
  return [
    'PhraseDArmes',
    [
      ['Numero', String(index + 1)],
      ['DescriptionSection', s.description],
      [
        'ListeActions',
        s.actions.map((a, i): Node => [
          'Action',
          [
            ['NumeroAction', String(i + 1)],
            ['Mouvements', a.moves.map(moveNode)],
          ],
        ]),
      ],
      ...optional('BpmType', s.type === 'phrase' ? undefined : s.type),
      ...optional('BpmDebut', s.startMs),
      ...optional('BpmFin', s.endMs),
      ...optional('BpmPause', s.pauseMs),
    ],
  ];
}

/** Document → texte .chore (UTF-8), ordre des éléments de la spécification */
export function writeChoreFile(doc: Choreography): string {
  const root: Node = [
    'ProjetChoregraphique',
    [
      ['Titre', doc.title],
      ['Intrigue', doc.plot],
      ['Duree', doc.duration || '00m:00s'],
      ['DureeOposition', doc.opposition || '00m:00s'],
      ['NomDuClub', doc.club],
      ['Categorie', CATEGORY_LABELS[choreCategoryOf(doc.fighters.length, doc.ensemble)]],
      ['IsMouvementEnsemble', String(doc.ensemble)],
      [
        'ListeCombattants',
        doc.fighters.map((f): Node => [
          'Combattant',
          [
            ['ID', String(f.id)],
            ['Nom', f.lastName],
            ['Prenom', f.firstName],
            ['NumeroLicence', f.license],
            ['Capitaine', String(f.captain)],
          ],
        ]),
      ],
      [
        'ListeAssistants',
        doc.assistants.map((a): Node => [
          'Assistant',
          [
            ['Nom', a.lastName],
            ['Prenom', a.firstName],
            ['NumeroLicence', a.license],
            ['Role', a.role],
          ],
        ]),
      ],
      ['ChoregraphieSections', doc.sequences.map(sequenceNode)],
      ...optional(
        'BpmDiscipline',
        doc.discipline === DEFAULT_DISCIPLINE ? undefined : doc.discipline
      ),
    ],
  ];
  return `<?xml version="1.0" encoding="utf-8"?>\n${render(root, '')}`;
}
