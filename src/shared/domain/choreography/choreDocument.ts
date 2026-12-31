/**
 * BPM - Escrime - Échange document chorégraphie ↔ .chore (docs/adr/0027 § 5). Pur : texte ↔ objet.
 * Écriture au format de l'Éditeur Chorégraphique ASL-FFE de viickel (GPL-3.0),
 * spécification Manuel/Format_fichier/Documentation_Format_Chore.md. Les champs propres à BPM
 * vont dans des balises `Bpm…`, écrites seulement s'ils diffèrent du défaut : l'éditeur les ignore.
 * Licensed under GPL-3.0
 */
import {
  GESTURE_KINDS,
  GESTURE_LIMITS,
  MARK_HEIGHTS,
  MARK_REACHES,
  MARK_SIDES,
  STEP_ADVANCES,
  STEP_LEVELS,
  STEP_SIDES,
  STEP_STANCES,
  STEP_TURNS,
  type FootworkStep,
  MAX_GESTURE_KEYS,
  MAX_GESTURES,
  TORSO_CROUCHES,
  TORSO_LEANS,
  TORSO_TWISTS,
  type DocumentGesture,
  type GestureKey,
  type NamedMark,
} from './gestures';
import {
  choreCategoryOf,
  ChoreFormatError,
  parseXmlTree,
  readBool,
  readInt,
  type ChoreCategory,
  type XmlElement,
} from './choreXml';
import {
  ATTACK_KINDS,
  AUDIENCE_SIDES,
  LINE_HEIGHTS,
  MAX_LINE,
  CHOREOGRAPHY_DISCIPLINES,
  CHOREOGRAPHY_SCHEMA_VERSION,
  KATA_FORMS,
  MOVE_ROLES,
  SEQUENCE_PROGRAMS,
  SEQUENCE_TYPES,
  STAGE_LIMITS,
  HEX_COLOR,
  type FighterLook,
  TECHNIQUE_LEVELS,
  WEAPON_KINDS,
  type Choreography,
  type ChoreographyAction,
  type ChoreographyDecor,
  type ChoreographyDiscipline,
  type ChoreographyMove,
  type ChoreographyPosition,
  type ChoreographySequence,
  type ChoreographyStage,
  type FighterWeapons,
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
// Gestes réglés (docs/adr/0123) : balises BpmGestures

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

/** Entier écrit et dans les bornes, sinon champ absent (lecture tolérante) */
function boundedInt(el: XmlElement, tag: string, min: number, max: number): number | undefined {
  const raw = textOf(el, tag);
  if (!/^[+-]?\d+$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= min && n <= max ? n : undefined;
}

function readPosition(el: XmlElement | undefined): ChoreographyPosition | undefined {
  if (!el) return undefined;
  const limit = STAGE_LIMITS.coordinateCm;
  const xCm = boundedInt(el, 'X', -limit, limit);
  const yCm = boundedInt(el, 'Y', -limit, limit);
  const facingDeg = boundedInt(el, 'Angle', 0, 359);
  return xCm === undefined || yCm === undefined || facingDeg === undefined
    ? undefined
    : { xCm, yCm, facingDeg };
}

function readWeapons(el: XmlElement | undefined): FighterWeapons | undefined {
  if (!el) return undefined;
  const right = oneOf(WEAPON_KINDS, textOf(el, 'Droite'));
  const left = oneOf(WEAPON_KINDS, textOf(el, 'Gauche'));
  return right && left ? { right, left } : undefined;
}

function readStage(el: XmlElement | undefined): ChoreographyStage | undefined {
  if (!el) return undefined;
  const widthCm = boundedInt(el, 'Largeur', 1, STAGE_LIMITS.sizeCm);
  const depthCm = boundedInt(el, 'Profondeur', 1, STAGE_LIMITS.sizeCm);
  const audience = oneOf(AUDIENCE_SIDES, textOf(el, 'Public'));
  if (!widthCm || !depthCm || !audience) return undefined;
  const mood = child(el, 'BpmAmbiance');
  const backdrop = readColor(mood, 'Fond');
  const floor = readColor(mood, 'Sol');
  return { widthCm, depthCm, audience, ...(backdrop && { backdrop }), ...(floor && { floor }) };
}

const readColor = (el: XmlElement | undefined, tag: string): string | undefined => {
  const value = el ? textOf(el, tag) : '';
  return HEX_COLOR.test(value) ? value : undefined;
};

/** Balises d'apparence → champs du document ; une valeur invalide est ignorée */
const LOOK_TAGS = [
  ['suit', 'Tenue'],
  ['mask', 'Masque'],
  ['bladeRight', 'LameDroite'],
  ['bladeLeft', 'LameGauche'],
] as const;

function readLook(el: XmlElement | undefined): FighterLook | undefined {
  if (!el) return undefined;
  const look: FighterLook = {};
  for (const [key, tag] of LOOK_TAGS) {
    const color = readColor(el, tag);
    if (color) look[key] = color;
  }
  if (readBool(textOf(el, 'Lumineuse'))) look.glow = true;
  return Object.keys(look).length ? look : undefined;
}

const lookNode = (look: FighterLook | undefined): Node[] => {
  const content: Node[] = LOOK_TAGS.flatMap(([key, tag]) => optional(tag, look?.[key]));
  if (look?.glow) content.push(['Lumineuse', 'true']);
  return content.length ? [['BpmApparence', content]] : [];
};

/** Élément de décor ; incomplet ou hors bornes : ignoré */
function readDecor(el: XmlElement): ChoreographyDecor[] {
  const limit = STAGE_LIMITS.coordinateCm;
  const xCm = boundedInt(el, 'X', -limit, limit);
  const yCm = boundedInt(el, 'Y', -limit, limit);
  const widthCm = boundedInt(el, 'Largeur', 1, STAGE_LIMITS.sizeCm);
  const depthCm = boundedInt(el, 'Profondeur', 1, STAGE_LIMITS.sizeCm);
  if (xCm === undefined || yCm === undefined || !widthCm || !depthCm) return [];
  const label = textOf(el, 'Libelle').slice(0, STAGE_LIMITS.decorChars);
  return [{ label, xCm, yCm, widthCm, depthCm }];
}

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
  const speech = textOf(el, 'BpmReplique').slice(0, STAGE_LIMITS.speechChars);
  if (speech) move.speech = speech;
  const role = oneOf(MOVE_ROLES, textOf(el, 'BpmRole'));
  if (role) move.role = role;
  const attack = oneOf(ATTACK_KINDS, textOf(el, 'BpmOffensive'));
  if (attack) move.attack = attack;
  const line = boundedInt(el, 'BpmLigne', 1, MAX_LINE);
  if (line !== undefined) move.line = line;
  const lineHeight = oneOf(LINE_HEIGHTS, textOf(el, 'BpmHauteur'));
  if (lineHeight) move.lineHeight = lineHeight;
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
  const position = readPosition(child(el, 'BpmPosition'));
  if (position) move.position = position;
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
  const durationMs = boundedInt(el, 'BpmDuree', 0, STAGE_LIMITS.durationMs);
  return durationMs === undefined ? { moves } : { moves, durationMs };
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
  const difficulty = oneOf(TECHNIQUE_LEVELS, textOf(el, 'BpmDifficulte'));
  if (difficulty) sequence.difficulty = difficulty;
  const program = oneOf(SEQUENCE_PROGRAMS, textOf(el, 'BpmProgramme'));
  if (program) sequence.program = program;
  const form = oneOf(KATA_FORMS, textOf(el, 'BpmForme'));
  if (form && sequence.type === 'cell') sequence.form = form;
  return sequence;
}

const readMark = (el: XmlElement | undefined): NamedMark | undefined => {
  if (!el) return undefined;
  const height = oneOf(MARK_HEIGHTS, textOf(el, 'Hauteur'));
  const side = oneOf(MARK_SIDES, textOf(el, 'Cote'));
  const reach = oneOf(MARK_REACHES, textOf(el, 'Distance'));
  return height && side && reach ? { height, side, reach } : undefined;
};

/** Temps placés ; un temps incomplet ou hors d'ordre est ignoré */
function readKeys(el: XmlElement): GestureKey[] {
  const keys: GestureKey[] = [];
  for (const node of listOf(el, 'BpmTemps', 'Temps')) {
    const at = boundedInt(node, 'Moment', 1, 99);
    const hand = readMark(child(node, 'Main'));
    const point = child(node, 'Pointe');
    const tip = point && textOf(point, 'Zone') === 'visee' ? 'target' : readMark(point);
    if (tip === 'target' && keys.some(k => k.tip === 'target')) continue;
    if (at === undefined || !hand || !tip || at <= (keys[keys.length - 1]?.at ?? 0)) continue;
    const lean = oneOf(TORSO_LEANS, textOf(node, 'Inclinaison'));
    const crouch = oneOf(TORSO_CROUCHES, textOf(node, 'Flexion'));
    const twist = oneOf(TORSO_TWISTS, textOf(node, 'Rotation'));
    keys.push({
      at,
      hand,
      tip,
      ...(lean && { lean }),
      ...(crouch && { crouch }),
      ...(twist && { twist }),
    });
  }
  return keys.slice(0, MAX_GESTURE_KEYS);
}

/** Temps de déplacement ; un temps incomplet ou hors d'ordre est ignoré */
function readSteps(el: XmlElement): FootworkStep[] {
  const steps: FootworkStep[] = [];
  for (const node of listOf(el, 'BpmAppuis', 'Appui')) {
    const at = boundedInt(node, 'Moment', 1, 100);
    const advance = oneOf(STEP_ADVANCES, textOf(node, 'Avance'));
    const side = oneOf(STEP_SIDES, textOf(node, 'Cote'));
    const turn = oneOf(STEP_TURNS, textOf(node, 'Rotation'));
    const level = oneOf(STEP_LEVELS, textOf(node, 'Niveau'));
    const stance = oneOf(STEP_STANCES, textOf(node, 'Pieds'));
    if (at === undefined || at <= (steps[steps.length - 1]?.at ?? 0)) continue;
    if (advance && side && turn && level && stance)
      steps.push({ at, advance, side, turn, level, stance });
  }
  return steps.slice(0, MAX_GESTURE_KEYS);
}

const stepNode = (s: FootworkStep): Node => [
  'Appui',
  [
    ['Moment', String(s.at)],
    ['Avance', s.advance],
    ['Cote', s.side],
    ['Rotation', s.turn],
    ['Niveau', s.level],
    ['Pieds', s.stance],
  ],
];

const markNodes = (m: NamedMark): Node[] => [
  ['Hauteur', m.height],
  ['Cote', m.side],
  ['Distance', m.reach],
];

const keyNode = (k: GestureKey): Node => [
  'Temps',
  [
    ['Moment', String(k.at)],
    ['Main', markNodes(k.hand)],
    ['Pointe', k.tip === 'target' ? [['Zone', 'visee']] : markNodes(k.tip)],
    ...optional('Inclinaison', k.lean),
    ...optional('Flexion', k.crouch),
    ...optional('Rotation', k.twist),
  ],
];

/** Geste réglé ; incomplet ou hors bornes : ignoré */
function readGesture(el: XmlElement): DocumentGesture[] {
  const kind = oneOf(GESTURE_KINDS, textOf(el, 'Type'));
  const label = textOf(el, 'Libelle');
  const base = textOf(el, 'Base');
  const height = boundedInt(el, 'Hauteur', -GESTURE_LIMITS.heightCm, GESTURE_LIMITS.heightCm);
  const amplitude = Number(textOf(el, 'Amplitude'));
  if (!kind || !label || !base || height === undefined) return [];
  if (!(amplitude >= GESTURE_LIMITS.minAmplitude && amplitude <= GESTURE_LIMITS.maxAmplitude))
    return [];
  const sign = (tag: string): 1 | -1 => (textOf(el, tag) === '-1' ? -1 : 1);
  const keys = readKeys(el);
  const steps = readSteps(el);
  return [
    {
      kind,
      label,
      gesture: {
        base,
        height,
        side: sign('Cote'),
        sense: sign('Sens'),
        amplitude,
        ...(keys.length && { keys }),
        ...(steps.length && { steps }),
      },
    },
  ];
}

/**
 * Document et `Numero` de chaque séquence, dans le même ordre : le document ne le garde pas
 * (renuméroté à l'écriture), l'import d'épreuve le rend (docs/adr/0125 § 8).
 */
export function readNumberedChoreography(source: string): {
  choreography: Choreography;
  sequenceNumbers: number[];
} {
  const root = parseXmlTree(source);
  if (root.name !== 'ProjetChoregraphique') throw new ChoreFormatError('not_chore');
  const sections = sortedBy(listOf(root, 'ChoregraphieSections', 'PhraseDArmes'), 'Numero');
  const doc: Choreography = {
    schemaVersion: CHOREOGRAPHY_SCHEMA_VERSION,
    discipline:
      oneOf(CHOREOGRAPHY_DISCIPLINES, textOf(root, 'BpmDiscipline')) ?? DEFAULT_DISCIPLINE,
    title: textOf(root, 'Titre'),
    plot: textOf(root, 'Intrigue'),
    club: textOf(root, 'NomDuClub'),
    duration: textOf(root, 'Duree'),
    opposition: textOf(root, 'DureeOposition'),
    ensemble: readBool(textOf(root, 'IsMouvementEnsemble')),
    fighters: listOf(root, 'ListeCombattants', 'Combattant').map(c => {
      const start = readPosition(child(c, 'BpmDepart'));
      const weapons = readWeapons(child(c, 'BpmArmes'));
      const look = readLook(child(c, 'BpmApparence'));
      return {
        id: readInt(textOf(c, 'ID')),
        lastName: textOf(c, 'Nom'),
        firstName: textOf(c, 'Prenom'),
        license: textOf(c, 'NumeroLicence'),
        captain: readBool(textOf(c, 'Capitaine')),
        ...(start && { start }),
        ...(weapons && { weapons }),
        ...(look && { look }),
      };
    }),
    assistants: listOf(root, 'ListeAssistants', 'Assistant').map(a => {
      const position = readPosition(child(a, 'BpmDepart'));
      return {
        lastName: textOf(a, 'Nom'),
        firstName: textOf(a, 'Prenom'),
        license: textOf(a, 'NumeroLicence'),
        role: textOf(a, 'Role'),
        ...(position && { position }),
      };
    }),
    sequences: sections.map(readSequence),
  };
  const stage = readStage(child(root, 'BpmScene'));
  if (stage) doc.stage = stage;
  const decor = listOf(root, 'BpmDecors', 'Decor')
    .flatMap(readDecor)
    .slice(0, STAGE_LIMITS.decorItems);
  if (decor.length) doc.decor = decor;
  const gestures = listOf(root, 'BpmGestures', 'Geste').slice(0, MAX_GESTURES).flatMap(readGesture);
  if (gestures.length) doc.gestures = gestures;
  return { choreography: doc, sequenceNumbers: sections.map(s => readInt(textOf(s, 'Numero'))) };
}

/** Texte .chore → document. Mêmes tolérances et mêmes refus que `parseChoreFile`. */
export function readChoreography(source: string): Choreography {
  return readNumberedChoreography(source).choreography;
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

const positionNode = (name: string, p: ChoreographyPosition | undefined): Node[] =>
  p
    ? [
        [
          name,
          [
            ['X', String(p.xCm)],
            ['Y', String(p.yCm)],
            ['Angle', String(p.facingDeg)],
          ],
        ],
      ]
    : [];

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
      ...optional('BpmReplique', m.speech),
      ...optional('BpmRole', m.role),
      ...optional('BpmOffensive', m.attack),
      ...optional('BpmLigne', m.line),
      ...optional('BpmHauteur', m.lineHeight),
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
      ...positionNode('BpmPosition', m.position),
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
            ...optional('BpmDuree', a.durationMs),
          ],
        ]),
      ],
      ...optional('BpmType', s.type === 'phrase' ? undefined : s.type),
      ...optional('BpmDebut', s.startMs),
      ...optional('BpmFin', s.endMs),
      ...optional('BpmPause', s.pauseMs),
      ...optional('BpmDifficulte', s.difficulty),
      ...optional('BpmProgramme', s.program),
      ...optional('BpmForme', s.type === 'cell' ? s.form : undefined),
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
            ...positionNode('BpmDepart', f.start),
            ...(f.weapons
              ? [
                  [
                    'BpmArmes',
                    [
                      ['Droite', f.weapons.right],
                      ['Gauche', f.weapons.left],
                    ],
                  ] as Node,
                ]
              : []),
            ...lookNode(f.look),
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
            ...positionNode('BpmDepart', a.position),
          ],
        ]),
      ],
      ['ChoregraphieSections', doc.sequences.map(sequenceNode)],
      ...optional(
        'BpmDiscipline',
        doc.discipline === DEFAULT_DISCIPLINE ? undefined : doc.discipline
      ),
      ...(doc.gestures?.length
        ? [
            [
              'BpmGestures',
              doc.gestures.map((g): Node => [
                'Geste',
                [
                  ['Type', g.kind],
                  ['Libelle', g.label],
                  ['Base', g.gesture.base],
                  ['Hauteur', String(g.gesture.height)],
                  ['Cote', String(g.gesture.side)],
                  ['Sens', String(g.gesture.sense)],
                  ['Amplitude', String(g.gesture.amplitude)],
                  ...(g.gesture.steps
                    ? [['BpmAppuis', g.gesture.steps.map(stepNode)] as Node]
                    : []),
                  ...(g.gesture.keys ? [['BpmTemps', g.gesture.keys.map(keyNode)] as Node] : []),
                ],
              ]),
            ] as Node,
          ]
        : []),
      ...(doc.decor?.length
        ? [
            [
              'BpmDecors',
              doc.decor.map((d): Node => [
                'Decor',
                [
                  ['Libelle', d.label],
                  ['X', String(d.xCm)],
                  ['Y', String(d.yCm)],
                  ['Largeur', String(d.widthCm)],
                  ['Profondeur', String(d.depthCm)],
                ],
              ]),
            ] as Node,
          ]
        : []),
      ...(doc.stage
        ? [
            [
              'BpmScene',
              [
                ['Largeur', String(doc.stage.widthCm)],
                ['Profondeur', String(doc.stage.depthCm)],
                ['Public', doc.stage.audience],
                ...(doc.stage.backdrop || doc.stage.floor
                  ? [
                      [
                        'BpmAmbiance',
                        [
                          ...optional('Fond', doc.stage.backdrop),
                          ...optional('Sol', doc.stage.floor),
                        ],
                      ] as Node,
                    ]
                  : []),
              ],
            ] as Node,
          ]
        : []),
    ],
  ];
  return `<?xml version="1.0" encoding="utf-8"?>\n${render(root, '')}`;
}
