/**
 * BPM - Escrime - Contrat : escrime artistique (épique #2302, docs/adr/0088, 0087).
 * État rejoué depuis le journal, calcul par shared/domain/artistic ; aucune table.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { TIE_REASONS } from '../domain/artistic/artistic.types';
import {
  ARTISTIC_PROGRAMS,
  PASSAGE_STATUSES,
  PERFORMANCE_STATUSES,
} from '../domain/artistic/artisticState';
import { VOTE_CHOICES } from '../domain/artistic/incidents';
import {
  CommandId,
  CompetitionId,
  DryRun,
  ExpectedRevision,
  GROUPE_COMPETITION,
  GROUPE_SAISIE,
  Id,
  Revision,
  command,
  query,
} from './contractDef';
import {
  DeclaredChoreographyInput,
  DeclaredChoreographySchema,
} from './declaredChoreographySchema';
import { KataCellSchema } from './kataCellSchema';

const Status = z.enum(PERFORMANCE_STATUSES);
const PassageStatus = z.enum(PASSAGE_STATUSES);
const Program = z.enum(ARTISTIC_PROGRAMS);
const Choice = z.enum(VOTE_CHOICES);
const Mark = z.number().min(0).max(100).nullable();
const Category = z.enum(['duel', 'battle', 'ensemble']);
const ComponentMax = z.object({ n1: z.number(), n2: z.number() });
const Write = { dryRun: DryRun, expectedRevision: ExpectedRevision, commandId: CommandId };
const WriteOut = z.object({ dryRun: z.boolean(), revision: Revision });

const ScoreFormula = z.enum([
  'classical_two_programs',
  'laser_nfj_2n1_n2',
  'laser_elements_art20',
  'weighted_sum',
  'kata_two_runs',
]);
const MarkScale = { max: z.number(), step: z.number().optional() };

const Choices = z.array(z.object({ points: z.number(), label: z.string().optional() }));
const ChoiceCriteria = z.array(
  z.object({
    id: z.string(),
    label: z.string().optional(),
    max: z.number(),
    choices: Choices,
  })
);

const CardColor = z.enum(['yellow', 'red', 'black']);

/** Motif de carton du barème */
const PenaltyReasonSchema = z.object({
  code: z.string(),
  color: CardColor,
  /** null : élimination, ou montant fixé à la décision (« other ») */
  points: z.number().nullable(),
  eliminates: z.boolean(),
  /** Libellé d'un règlement personnalisé ; absent : libellé traduit */
  label: z.string().optional(),
});

const ProfileSchema = z.object({
  id: z.string(),
  version: z.string(),
  discipline: z.enum(['classical', 'laser_choreography', 'laser_artistic', 'laser_kata']),
  scoreFormulaId: ScoreFormula,
  label: z.string(),
  source: z.string(),
  allowsN3: z.boolean(),
  programs: z.array(Program),
  artisticCriteria: z.array(z.string()),
  /** Barème de la saisie : coefficient par difficulté, note maximale d'une phrase et d'un critère */
  difficultyCoefficients: z.object({
    simple: z.number(),
    complex: z.number(),
    advanced: z.number(),
  }),
  phraseMax: z.number(),
  artisticCriterionMax: z.number(),
  criterionStep: z.number().optional(),
  technicalMax: z.number().optional(),
  unconfirmed: z.array(z.string()),
  /** Motifs de carton qu'un juge peut signaler (ADR-0127 § 10) */
  reasons: z.array(PenaltyReasonSchema),
  /** Règlement générique (ADR-0125) : barème des phrases par programme et de chaque critère */
  phraseMarks: z.object({ technique: z.object(MarkScale), free: z.object(MarkScale) }).optional(),
  /** Règlement à grille de phrase (chorégraphie) : critères de chaque phrase et notes possibles */
  phraseCriteria: ChoiceCriteria.optional(),
  /** Kata : cellules, fautes du passage 1, critères et connexion du passage 2 */
  kata: z
    .object({
      cells: z.array(
        z.object({
          id: z.string(),
          label: z.string().optional(),
          passCount: z.number().int(),
          points: z.number(),
        })
      ),
      deductions: z.array(
        z.object({ id: z.string(), label: z.string().optional(), points: z.number() })
      ),
      maxRepeatsPerPass: z.number().int().nullable(),
      criteria: ChoiceCriteria,
      /** null : le règlement ne note pas les connexions */
      connection: z.object({ choices: Choices, notAssessed: z.boolean() }).nullable(),
    })
    .optional(),
  /** Catégories du règlement ; absent : duel, bataille, ensemble ; vide : aucune (Kata) */
  categories: z
    .array(
      z.object({
        id: Category,
        label: z.string().optional(),
        /** Bornes d'effectif du règlement : repères d'avertissement, jamais un refus */
        minFighters: z.number().int().optional(),
        maxFighters: z.number().int().optional(),
      })
    )
    .optional(),
  /** Maximum de N1 et de N2 dans la note combinée (somme pondérée) */
  componentMax: ComponentMax.optional(),
  criteria: z
    .array(z.object({ id: z.string(), label: z.string().optional(), ...MarkScale }))
    .optional(),
  /** Règlement personnalisé seulement : libellés propres et révision figée dans l'épreuve */
  difficultyLabels: z
    .object({ simple: z.string(), complex: z.string(), advanced: z.string() })
    .optional(),
  revision: z.number().int().optional(),
});

const Format = z.enum(['solo_short', 'solo_long', 'duo', 'group']);
const ElementShape = {
  type: z.enum(['isolated_move', 'partial_block', 'full_cell', 'enriched_cell', 'chained_cells']),
  cells: z.array(z.number().int().min(1).max(6)).max(6),
  baseValue: z.number().min(0).max(5),
};
export const ArtisticElement = z.object({ elementId: Id, ...ElementShape });
const TimeKind = z.enum([
  'performance_start',
  'performance_end',
  'opposition_start',
  'opposition_stop',
]);

const TimekeeperSheetSchema = z.object({
  timekeeperId: z.string(),
  state: z.enum(['idle', 'running', 'ended']),
  startedAt: z.number().nullable(),
  endedAt: z.number().nullable(),
  inOpposition: z.boolean(),
  /** Temps saisis à la main, sans relevé */
  manual: z.boolean(),
  /** Durée de performance ; provisoire tant que le chronomètre court */
  durationMs: z.number().nullable(),
  oppositionMs: z.number(),
  oppositionRatio: z.number().nullable(),
  violations: z.array(
    z.object({
      kind: z.enum(['duration_short', 'duration_long', 'opposition_low']),
      deviationMs: z.number().optional(),
      missingRatio: z.number().optional(),
    })
  ),
  /** Propositions de pénalité : jamais déduites avant décision (decideArtisticPenalty) */
  proposals: z.array(
    z.object({
      decisionId: z.string(),
      points: z.number(),
      violation: z.enum(['duration_short', 'duration_long', 'opposition_low']),
      /** Règlement générique : écart (ms, ou part de la durée) dont le moteur tire le montant */
      measure: z.number().optional(),
    })
  ),
});

const PhraseSchema = z.object({
  phraseId: Id,
  difficulty: z.enum(['simple', 'complex', 'advanced']),
  mark: Mark,
  /** Note par critère (règlement à grille de phrase) : « mark » en est alors la somme calculée */
  marks: z.record(z.string().max(100), Mark).optional(),
  /** Phrase non jouée, zéro explicite décidé par le juge */
  missing: z.boolean().optional(),
});

const JudgeScoreSchema = z.object({
  judgeId: z.string(),
  status: z.enum(['complete', 'incomplete']),
  missing: z.array(z.string()),
  n1: z.number().nullable(),
  n2: z.number().nullable(),
  total: z.number().nullable(),
});

const ProgramScoreSchema = z.object({
  judges: z.array(JudgeScoreSchema),
  dropped: z.array(z.string()),
  score: z.number().nullable(),
  meanTechnical: z.number().nullable(),
});

const PerformanceStateSchema = z.object({
  performanceId: z.string(),
  title: z.string(),
  order: z.number().int(),
  fencerIds: z.array(z.string()),
  status: Status,
  category: Category.nullable(),
  /** Éléments techniques annoncés (ADR-0124) ; vide pour les autres formules */
  elements: z.array(ArtisticElement),
  format: Format.nullable(),
  /** Déclaration encore permise (règle du moteur) : l'écran ne la recode pas */
  canDeclareElements: z.boolean(),
  /** Valeurs déclarées, par un .chore ou à la main ; null : aucune */
  declared: DeclaredChoreographySchema.nullable(),
  /** Étape suivante permise (règle du moteur) ; null : aucune */
  nextStatus: Status.nullable(),
  /** Conduite par passage : l’état de la prestation en est déduit (ADR-0127 § 6) */
  byPassage: z.boolean(),
  /** Vote ouvert où le juge qui lit n’a pas voté : son programme ; null sinon (ADR-0097 § 7) */
  awaitedProgram: Program.nullable(),
  /** Règlement à deux programmes : un passage par programme ; vide : un seul programme */
  passages: z.array(
    z.object({
      program: Program,
      /** Numéro dans l’ordre du programme ; « rank » départage deux numéros égaux */
      order: z.number().int(),
      rank: z.number().int(),
      /** « planned » : pas encore appelé */
      status: Status,
      nextStatus: PassageStatus.nullable(),
    })
  ),
  ballots: z.array(
    z.object({
      program: Program,
      judgeId: z.string(),
      ballotVersion: z.number().int(),
      /** Clôturé par le juge (cette version) */
      closed: z.boolean(),
    })
  ),
  penalties: z.array(
    z.object({ id: z.string(), points: z.number(), eliminated: z.boolean().optional() })
  ),
  score: z
    .object({
      status: z.enum(['complete', 'incomplete', 'eliminated']),
      provisional: z.boolean(),
      judges: z.array(JudgeScoreSchema),
      dropped: z.array(z.string()),
      meanTotal: z.number().nullable(),
      meanN1: z.number().nullable(),
      meanN2: z.number().nullable(),
      penalty: z.number(),
      final: z.number().nullable(),
    })
    .nullable(),
  technique: ProgramScoreSchema.optional(),
  free: ProgramScoreSchema.optional(),
  /** Kata : passage 1 (technique, N1) et passage 2 (engagement, N2) */
  run1: ProgramScoreSchema.optional(),
  run2: ProgramScoreSchema.optional(),
});

const ReportRowSchema = z.object({
  rank: z.number().nullable(),
  performanceId: z.string(),
  /** Portée « order », deux programmes : passage de la ligne (numéro et état) */
  program: Program.optional(),
  order: z.number(),
  title: z.string(),
  fencerIds: z.array(z.string()),
  participants: z.array(z.string()),
  status: z.string(),
  scoreStatus: z.enum(['complete', 'incomplete', 'eliminated', 'none']),
  provisional: z.boolean(),
  meanN1: z.number().nullable(),
  meanN2: z.number().nullable(),
  meanTotal: z.number().nullable(),
  penalties: z.array(
    z.object({
      id: z.string(),
      points: z.number(),
      eliminated: z.boolean(),
      /** Pénalité de durée ou d'opposition d'un règlement générique */
      reason: z.string().optional(),
      color: z.enum(['yellow', 'red', 'black']).optional(),
    })
  ),
  /** null : portée « order » */
  penaltyTotal: z.number().nullable(),
  final: z.number().nullable(),
  tieReason: z.string().nullable(),
  juryRequired: z.boolean(),
  programs: z.array(
    z.object({
      program: Program,
      score: z.number().nullable(),
      dropped: z.array(z.string()),
      judges: z.array(
        z.object({
          judgeId: z.string(),
          status: z.enum(['complete', 'incomplete']),
          n1: z.number().nullable(),
          n2: z.number().nullable(),
          total: z.number().nullable(),
          /** Bulletin du juge (feuille « ballot ») */
          ballot: z.object({
            phrases: z.array(PhraseSchema),
            criteria: z.record(z.string(), Mark),
            cells: z.array(KataCellSchema).optional(),
          }),
        })
      ),
    })
  ),
  incidents: z.array(
    z.object({
      incidentId: z.string(),
      program: Program,
      phraseId: z.string().nullable(),
      reason: z.string(),
      color: z.string(),
      elapsedMs: z.number().nullable(),
      reporters: z.number(),
      outcome: z.enum(['accepted', 'rejected']),
      points: z.number(),
      eliminated: z.boolean(),
    })
  ),
});

/** « order » : ordre de passage, propre au rapport (ADR-0092 § 1) ; jamais un fichier de résultats */
const ReportScope = z.enum(['validated', 'published', 'order']);

export const ARTISTIC_RESULTS_FORMATS = [
  'csv',
  'csv_detail',
  'xlsx',
  'xlsx_detail',
  'json',
] as const;

export const artisticOperations = {
  getArtisticReport: query({
    description:
      'Rapport artistique typé pour les feuilles imprimées et PDF (ordre de passage, classement, note détaillée et bulletin de chaque juge, décisions de cartons) : lignes classées de la portée « validated » (défaut) ou « published », participants nommés, incidents tranchés seulement. Portée « order » : toutes les prestations non sorties, dans l’ordre de passage, sans note, rang, pénalité ni incident ; à deux programmes, une ligne par passage (« program »), le premier programme puis le second. Calcul du domaine, jamais de l’écran.',
    input: z.strictObject({
      competitionId: CompetitionId,
      scope: ReportScope.optional(),
    }),
    output: z.object({
      competitionTitle: z.string(),
      profileId: z.string().nullable(),
      /** Règlement générique : nom, révision et libellés de motifs s'il est personnalisé (ADR-0092) */
      rules: z
        .object({
          name: z.string(),
          revision: z.number().int().nullable(),
          reasonLabels: z.record(z.string(), z.string()),
          componentMax: ComponentMax.optional(),
        })
        .nullable(),
      scope: ReportScope,
      provisional: z.boolean(),
      rows: z.array(ReportRowSchema),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_report', title: 'Rapport artistique' },
  }),
  getArtisticResultsFile: query({
    description:
      'Fichier de résultats artistiques (classement ou détail par juge, en CSV ou en classeur XLSX ; JSON) : nom proposé et contenu base64. Portée « validated » (validées et publiées, défaut) ou « published » (publiées seulement, reclassées entre elles). Pénalités = décisions appliquées ; classement distinct par épreuve ; aucun XML sportif.',
    input: z.strictObject({
      competitionId: CompetitionId,
      format: z.enum(ARTISTIC_RESULTS_FORMATS),
      scope: z.enum(['validated', 'published']).optional(),
    }),
    output: z.object({ fileName: z.string(), content: z.string() }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_results_file', title: 'Fichier de résultats artistiques' },
  }),
  listArtisticProfiles: query({
    description:
      'Profils de notation artistique disponibles (profils publiés et officiels génériques notables, jamais la bibliothèque du poste) : formule, programmes, critères, N3 permis, motifs de carton (« reasons »), règles non confirmées (résultat provisoire).',
    input: z.object({}),
    output: z.array(ProfileSchema),
    permissions: ['competition:read'],
    mcp: { name: 'list_artistic_profiles', title: 'Profils de notation artistique' },
  }),
  getArtisticState: query({
    description:
      'État artistique de l’épreuve rejoué du journal : profil, jury, prestations (états, bulletins reçus, pénalités décidées), notes explicables par juge (N1, N2, total), note finale et classement. Calcul du domaine, jamais de l’écran.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.object({
      profile: z
        .object({
          profileId: z.string(),
          n3Enabled: z.boolean().optional(),
          dropExtremes: z.boolean().optional(),
          /** Barème d'un règlement générique : l'épreuve n'a pas besoin de la bibliothèque */
          definition: ProfileSchema.optional(),
        })
        .nullable(),
      jury: z
        .object({
          judgeIds: z.array(z.string()),
          presidentId: z.string().nullable(),
          /** Compte du poste lié à chaque juge (identifiants seulement, ADR-0097) */
          accounts: z.array(z.object({ judgeId: z.string(), accountId: z.string() })),
          /** Arbitre tenant la place d'un juge (identifiants) ; vide pour un appelant du réseau (ADR-0127 § 8) */
          referees: z.array(z.object({ judgeId: z.string(), refereeId: z.string() })),
        })
        .nullable(),
      performances: z.array(PerformanceStateSchema),
      ranking: z.array(
        z.object({
          id: z.string(),
          rank: z.number().int(),
          final: z.number(),
          tieReason: z.enum(TIE_REASONS).optional(),
          juryRequired: z.boolean(),
        })
      ),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_state', title: 'État artistique de l’épreuve' },
  }),
  listArtisticJudgeAccounts: query({
    description:
      'Comptes du poste qu’on peut lier à un juge du jury : identifiant et nom de connexion des comptes qui voient cette épreuve (ni rôle, ni mot de passe). Poste sans comptes : liste vide. Sert à composer le jury avec « accounts » (ADR-0097).',
    input: z.object({ competitionId: CompetitionId }),
    output: z.array(z.object({ accountId: z.string(), login: z.string() })),
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'list_artistic_judge_accounts', title: 'Comptes liables à un juge artistique' },
  }),
  setArtisticProfile: command({
    description:
      'Pose le profil de notation de l’épreuve artistique (figé dès la première prestation) : profil de listArtisticProfiles, ou règlement personnalisé du poste, alors copié en entier dans l’épreuve avec sa révision (le modifier ensuite dans la bibliothèque ne change pas l’épreuve). Règlement que l’application ne sait pas noter de bout en bout (copie qui dépasse la saisie) : artistic_rules_unsupported. N3 refusé si le profil ne le permet pas ; « dropExtremes » retire la meilleure et la plus mauvaise note du jury (résultat provisoire tant que la règle n’est pas confirmée).',
    input: z.object({
      competitionId: CompetitionId,
      profileId: z.string().trim().min(1).max(100),
      n3Enabled: z.boolean().optional(),
      dropExtremes: z.boolean().optional(),
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'set_artistic_profile', title: 'Poser le profil de notation artistique' },
  }),
  registerArtisticPerformance: command({
    description:
      'Inscrit une prestation (titre, numéro de passage attribué à la suite si absent, participants par identifiant). Profil posé requis. État initial « planned ».',
    input: z.object({
      competitionId: CompetitionId,
      title: z.string().trim().min(1).max(200),
      order: z
        .number()
        .int()
        .min(1)
        .max(10000)
        .optional()
        .describe('Absent : à la suite des prestations inscrites'),
      fencerIds: z.array(Id).max(50),
      category: Category.optional().describe(
        'Laser : duel, bataille ou ensemble ; absent : aucun contrôle de chronométrage ; refusée pour un Kata'
      ),
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      performanceId: z.string().nullable(),
      revision: Revision,
    }),
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'register_artistic_performance', title: 'Inscrire une prestation artistique' },
  }),
  declareArtisticElements: command({
    description:
      'Déclare, avant la prestation, les éléments techniques annoncés (profil sabre laser artistique /20 seulement) : type, cellules 1 à 6, valeur de base (mouvement isolé 0,5 ; bloc partiel 1 à 1,5 ; cellule complète 2 ; enrichie 2,5 ; enchaînement 2 à 3). Remplace la déclaration ; identifiants e1, e2… attribués dans l’ordre. Figée dès que la prestation commence ou au premier bulletin. La note technique est plafonnée à 5.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      elements: z.array(z.object(ElementShape)).max(20),
      format: Format.optional(),
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'declare_artistic_elements', title: 'Déclarer les éléments techniques' },
  }),
  declareArtisticChoreography: command({
    description:
      'Déclare à la main la chorégraphie d’une prestation : durées (ms), nombre de phrases et de combattants, difficulté et programme par phrase, ordre des formes et connexions d’un Kata. Remplace en entier les valeurs déclarées ; « fencerIds » remplace les participants (tireurs de l’épreuve), absent : inchangés. Mêmes effets que les valeurs d’un .chore (importArtisticChoreography) : affichées, hors calcul, sauf une connexion de Kata qui ouvre sa note. Refusé dès que la prestation commence, sort, ou au premier bulletin (artistic_elements_locked).',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      declared: DeclaredChoreographyInput,
      fencerIds: z.array(Id).max(50).optional().describe('Absent : participants inchangés'),
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'declare_artistic_choreography', title: 'Déclarer une chorégraphie artistique' },
  }),
  composeArtisticJury: command({
    description:
      'Compose le jury (identifiants des juges, président facultatif qui peut aussi être juge). Remplace la composition précédente. « accounts » lie un juge à un compte du poste (un compte par juge, un juge par compte) : un compte du réseau n’écrit alors que le bulletin du juge qui lui est lié et ne voit que sa propre note (ADR-0097) ; sans lien, seul le poste local saisit pour ce juge. « referees » nomme un juge : arbitre inscrit à l’épreuve, par identifiant (un arbitre par juge, un juge par arbitre ; ADR-0127 § 8) ; un président absent de « judgeIds » ne note pas.',
    input: z.object({
      competitionId: CompetitionId,
      judgeIds: z.array(Id).min(1).max(20),
      presidentId: Id.nullable().optional(),
      accounts: z
        .array(z.object({ judgeId: Id, accountId: Id }))
        .max(20)
        .optional()
        .describe('Liens juge → compte du poste ; absent : aucun lien'),
      referees: z
        .array(z.object({ judgeId: Id, refereeId: Id }))
        .max(20)
        .optional()
        .describe('Juge → arbitre inscrit à l’épreuve (listReferees) ; absent : juge sans nom'),
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'compose_artistic_jury', title: 'Composer le jury artistique' },
  }),
  submitArtisticBallot: command({
    description:
      'Enregistre le bulletin d’un juge pour une prestation et un programme (single : laser ; technique, free : classique ; run1, run2 : Kata). Remplace le bulletin précédent (version incrémentée). Une note à null reste un brouillon, jamais un zéro. Règlement à grille de phrase (phraseCriteria du profil) : une note par critère dans « marks » ; « mark » est calculée par le moteur, la valeur reçue est ignorée. Kata (kata du profil) : « cells » seul, une entrée par cellule ; run1 : « passes » (null : pas notée ; missed : manquée ; faults : nombre par faute, vide : sans faute) ; run2 : « marks » par critère et « connection » si la chorégraphie importée déclare une connexion après la cellule (points, « not_assessed » ou null). Cellule, faute ou critère inconnus du règlement : écartés.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      program: Program,
      judgeId: Id,
      phrases: z.array(PhraseSchema).max(500),
      criteria: z.record(z.string(), Mark).default({}),
      cells: z.array(KataCellSchema).max(20).optional(),
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      ballotVersion: z.number().int(),
      revision: Revision,
    }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'submit_artistic_ballot', title: 'Enregistrer un bulletin artistique' },
  }),
  importArtisticChoreography: command({
    description:
      'Inscrit une prestation depuis un fichier .chore (Éditeur Chorégraphique ASL-FFE, XML) : titre, catégorie déduite du nombre de combattants, durées et nombre de phrases déclarés, difficulté et programme de chaque phrase s’ils sont écrits, ordre des formes et connexions d’un Kata, tireurs retrouvés par numéro de licence parmi ceux de l’épreuve (aucun nom, club ni licence conservé, jamais deviné). Profil posé requis. Fichier illisible : invalid_file. Les valeurs déclarées n’entrent dans aucun calcul : elles sont seulement affichées à côté des relevés des chronométreurs et de la saisie des juges ; exception : une connexion déclarée d’un Kata ouvre sa note, si le règlement note les connexions. Kata : inscrit sans catégorie ; kata_not_scored si le règlement de l’épreuve n’est pas un Kata ; forms_unusable si ses cellules ne donnent pas chaque forme une seule fois (ordre du règlement, aucune connexion). Plusieurs fichiers : un appel par fichier. Avec « performanceId », le fichier remplace les valeurs déclarées de cette prestation et ses participants par les tireurs retrouvés (aucun retrouvé : inchangés) ; son titre, sa catégorie et son numéro restent ; refusé dès que la prestation commence, sort, ou au premier bulletin (artistic_elements_locked).',
    input: z.object({
      competitionId: CompetitionId,
      content: z
        .string()
        .min(1)
        .max(Math.ceil((4 * 1024 * 1024) / 3) * 4 + 4)
        .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'base64 attendu')
        .describe('Contenu du fichier .chore en base64'),
      title: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .optional()
        .describe('Absent : titre du fichier ; refusé avec « performanceId » (invalid_input)'),
      performanceId: Id.optional().describe(
        'Prestation à mettre à jour avant qu’elle commence ; absent : nouvelle prestation'
      ),
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      performanceId: z.string().nullable(),
      title: z.string(),
      category: Category.nullable(),
      declared: DeclaredChoreographySchema,
      matchedFighters: z.number().int(),
      unmatchedFighters: z.number().int(),
      warnings: z.array(
        z.enum([
          'title_missing',
          'category_unknown',
          'kata_not_scored',
          'forms_unusable',
          'duration_missing',
          'fighters_unmatched',
          'fighters_truncated',
        ])
      ),
      revision: Revision,
    }),
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'import_artistic_choreography', title: 'Importer une chorégraphie .chore' },
  }),
  markArtisticTime: command({
    description:
      'Relève un temps pour une prestation laser, sur l’horloge du moteur : début ou fin de performance (ding), début ou fin d’une action d’opposition (combattants engagés pour une bataille). Un relevé par chronométreur, plusieurs chronométreurs possibles, relevés conservés sans écrasement. Refusé hors séquence (début deux fois, fin avant début…), sans catégorie de prestation, ou si le profil n’a pas de chronométrage.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      timekeeperId: Id,
      kind: TimeKind,
      fighters: z.number().int().min(1).max(20).optional(),
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      at: z.number().nullable(),
      revision: Revision,
    }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'mark_artistic_time', title: 'Relever un temps de prestation artistique' },
  }),
  voidArtisticTimeMarks: command({
    description:
      'Corrige le chronométrage d’un chronométreur : « last » annule son dernier relevé (ou sa saisie à la main), « all » remet son chronométrage à zéro. Rien n’est supprimé du journal. Refusé s’il n’a aucun relevé actif ou si la prestation est validée, publiée ou sortie. Une pénalité déjà décidée n’est pas modifiée.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      timekeeperId: Id,
      scope: z.enum(['last', 'all']),
      ...Write,
    }),
    output: z.object({ dryRun: z.boolean(), revision: Revision }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'void_artistic_time_marks', title: 'Annuler des relevés de temps artistiques' },
  }),
  setArtisticTime: command({
    description:
      'Saisit à la main la durée de performance et le temps d’opposition (ms) lus sur un chronomètre : retenus tels quels, sans respiration ajoutée. Refusé si le chronométreur a des relevés actifs (remise à zéro d’abord) ou si l’opposition dépasse la durée.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      timekeeperId: Id,
      durationMs: z.number().int().min(0).max(3_600_000),
      oppositionMs: z.number().int().min(0).max(3_600_000),
      ...Write,
    }),
    output: z.object({ dryRun: z.boolean(), revision: Revision }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'set_artistic_time', title: 'Saisir les temps d’une prestation artistique' },
  }),
  getArtisticTiming: query({
    description:
      'Chronométrage d’une prestation laser, par chronométreur : durée de performance, temps d’opposition (respiration du règlement comprise), contrôles du règlement de l’épreuve (durée, part d’opposition) et propositions de pénalité, avec l’heure du moteur pour afficher un chrono qui survit à un rafraîchissement. Une proposition n’est pas une décision : aucun point n’est déduit.',
    input: z.object({ competitionId: CompetitionId, performanceId: Id }),
    output: z.object({
      serverNow: z.number(),
      category: Category.nullable(),
      limits: z
        .object({
          /** null : aucune borne dans le règlement */
          minMs: z.number().nullable(),
          maxMs: z.number().nullable(),
          oppositionRatio: z.number().nullable(),
          minFighters: z.number(),
        })
        .nullable(),
      timekeepers: z.array(TimekeeperSheetSchema),
      /** Écart entre les relevés terminés, pour que le DT tranche */
      divergence: z.object({ durationMs: z.number(), oppositionMs: z.number() }).nullable(),
      provisional: z.boolean(),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_timing', title: 'Chronométrage d’une prestation artistique' },
  }),
  closeArtisticBallot: command({
    description:
      'Clôture le bulletin d’un juge : il le déclare terminé et le transmet. Refusé si le bulletin est inconnu ou incomplet (une phrase ou un critère non noté). Une correction ultérieure (nouvelle version) rouvre le bulletin, qui doit être clôturé de nouveau ; le bulletin reste corrigeable jusqu’à la validation de la prestation. Même version déjà clôturée : sans effet.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      program: Program,
      judgeId: Id,
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      ballotVersion: z.number().int(),
      revision: Revision,
    }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'close_artistic_ballot', title: 'Clôturer un bulletin artistique' },
  }),
  getArtisticBallot: query({
    description:
      'Bulletin courant d’un juge pour une prestation et un programme : phrases (difficulté, note, annotation « manquante ») et critères artistiques, ou cellules d’un Kata, avec sa version. Vide (version 0) tant que rien n’est envoyé. Une note à null n’est pas encore saisie. Rend aussi les cartons que ce juge a signalés dans ce programme et n’a pas retirés (« reports »), et les votes ouverts sur la prestation avec sa seule voix (« votes ») ; jamais rien d’un autre juge.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      program: Program,
      judgeId: Id,
    }),
    output: z.object({
      ballotVersion: z.number().int(),
      closed: z.boolean(),
      phrases: z.array(PhraseSchema),
      criteria: z.record(z.string(), Mark),
      /** Kata seulement */
      cells: z.array(KataCellSchema).optional(),
      /** Cartons signalés par ce juge dans ce programme, non retirés (ADR-0127 § 10) */
      reports: z.array(
        z.object({
          reportId: z.string(),
          phraseId: z.string().nullable(),
          elapsedMs: z.number().nullable(),
          color: CardColor,
          reason: z.string(),
        })
      ),
      /** Votes ouverts de la prestation, tous programmes ; voix de ce juge seule (ADR-0127 § 11) */
      votes: z.array(
        z.object({
          incidentId: z.string(),
          program: Program,
          phraseId: z.string().nullable(),
          reason: z.string(),
          choice: Choice.nullable(),
        })
      ),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_ballot', title: 'Bulletin d’un juge artistique' },
  }),
  configureArtisticJuryAccess: command({
    description:
      'Ouvre ou ferme l’espace « Jury » de la saisie distante de l’épreuve artistique et tire les codes d’accès des juges : un code par juge du jury, et un pour le président s’il ne note pas, rendu une seule fois (le serveur n’en garde que l’empreinte, en mémoire, jamais au journal). « regenerate » remplace tous les codes. Fermer, recomposer le jury, régénérer ou arrêter le serveur invalide codes et sessions (ADR-0098).',
    input: z.object({
      competitionId: CompetitionId,
      enabled: z.boolean().optional(),
      regenerate: z.boolean().optional(),
      dryRun: DryRun,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      enabled: z.boolean(),
      /** Codes tirés par cet appel : vide si aucun n'a été tiré */
      codes: z.array(z.object({ judgeId: z.string(), code: z.string() })),
    }),
    permissions: [GROUPE_COMPETITION],
    mcp: {
      name: 'configure_artistic_jury_access',
      title: 'Accès des juges par code (saisie distante)',
    },
  }),
  getArtisticJuryAccessStatus: query({
    description:
      'État de l’espace « Jury » de la saisie distante : serveur démarré, espace ouvert, juges dont le code est actif (« judgeIds ») et jurés connectés (« connectedJudgeIds », sockets ouverts à l’instant de la lecture, ADR-0127 § 8) ; président qui ne note pas compris. Aucun code.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.object({
      running: z.boolean(),
      enabled: z.boolean(),
      judgeIds: z.array(z.string()),
      connectedJudgeIds: z.array(z.string()),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_jury_access_status', title: 'État de l’accès des juges par code' },
  }),
  getArtisticSeat: query({
    description:
      'Place de l’appelant dans le jury d’une épreuve artistique : poste local (« station »), Direction technique (« directorate »), compte lié à un juge (« judge ») ou compte sans lien (« none »). Rend le juge lié (absent pour le poste local) et si ce juge préside. Sert à ouvrir la vue du juge sur tablette (ADR-0097 § 7) ; aucune note.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.object({
      kind: z.enum(['station', 'directorate', 'judge', 'none']),
      judgeId: z.string().nullable(),
      president: z.boolean(),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_seat', title: 'Place dans le jury artistique' },
  }),
  reportArtisticPenalty: command({
    description:
      'Signale une faute (carton) vue par un juge du jury : programme, phrase concernée, ou cellule d’un Kata (absente : incident hors phrase), temps de prestation, couleur, motif du tableau du profil (« other » : montant fixé à la décision), auteur. Un signalement n’est jamais une pénalité : 0 déduit tant qu’aucune décision acceptée (decideArtisticIncident). Les signalements du même programme, de la même phrase et du même motif forment un incident ; la proximité de temps seule n’agrège pas. Refusé sur une prestation validée, publiée ou sortie.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      program: Program,
      phraseId: Id.nullable().optional(),
      elapsedMs: z.number().int().min(0).max(86_400_000).optional(),
      color: z.enum(['yellow', 'red', 'black']),
      reason: z.string().trim().min(1).max(60),
      authorId: Id.describe('Juge du jury qui signale'),
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      reportId: z.string().nullable(),
      incidentId: z.string(),
      revision: Revision,
    }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'report_artistic_penalty', title: 'Signaler une pénalité artistique' },
  }),
  correctArtisticPenaltyReport: command({
    description:
      'Rectifie ou retire son propre signalement (phrase, temps, couleur, motif, retrait). Le signalement reste dans le journal ; un changement de couleur ne crée pas un second incident ni une seconde pénalité. Refusé pour un autre auteur et sur une prestation validée, publiée ou sortie.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      reportId: Id,
      authorId: Id,
      phraseId: Id.nullable().optional(),
      elapsedMs: z.number().int().min(0).max(86_400_000).nullable().optional(),
      color: z.enum(['yellow', 'red', 'black']).optional(),
      reason: z.string().trim().min(1).max(60).optional(),
      withdrawn: z.boolean().optional(),
      ...Write,
    }),
    output: z.object({ dryRun: z.boolean(), incidentId: z.string(), revision: Revision }),
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'correct_artistic_penalty_report', title: 'Rectifier un signalement artistique' },
  }),
  decideArtisticIncident: command({
    description:
      'Décide d’un incident (autorité : DT / président). Accepté : seuil de juges atteint requis (classique : au moins 50 % du jury ; laser : majorité ; juges qui ont signalé ou voté pour), montant du tableau du profil, sinon « points » obligatoire ; la pénalité entre alors dans le calcul. Rejeté : aucune déduction, vote annulé. La décision clôt le vote ; un juge connecté donne sa voix avant d’accepter. Une nouvelle décision sur le même incident remplace la précédente (jamais deux pénalités). Refusé sur une prestation validée, publiée ou sortie.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      incidentId: z.string().trim().min(1).max(300),
      accepted: z.boolean(),
      points: z.number().min(0).max(100).optional(),
      eliminated: z.boolean().optional(),
      authorityId: Id,
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      outcome: z.enum(['accepted', 'rejected']),
      points: z.number(),
      eliminated: z.boolean(),
      revision: Revision,
    }),
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'decide_artistic_incident', title: 'Décider d’un incident artistique' },
  }),
  reopenArtisticPerformance: command({
    description:
      'Rouvre une prestation validée (retour à « deliberating ») sur motif justifié : erreur d’un juge, erreur de saisie, réclamation ou autre. Refusé si la prestation n’est pas validée (publiée : refusé). La clôture de la délibération est le passage à « validated ».',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      reasonCode: z.enum(['judge_error', 'entry_error', 'protest', 'other']),
      authorityId: Id,
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'reopen_artistic_performance', title: 'Rouvrir une prestation artistique' },
  }),
  openArtisticVote: command({
    description:
      'Ouvre un vote des juges sur un incident (programme, phrase ou cellule, motif du tableau du profil) : Direction technique, ou président du jury connecté par code. L’incident existe alors même sans signalement. Refusé sur un incident accepté (le rejeter d’abord). Rouvrir un vote efface les voix ; la décision (decideArtisticIncident) le clôt. Un vote n’est jamais une pénalité.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      program: Program,
      phraseId: Id.nullable().optional(),
      reason: z.string().trim().min(1).max(60),
      ...Write,
    }),
    output: WriteOut.extend({ incidentId: z.string() }),
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'open_artistic_vote', title: 'Ouvrir un vote du jury artistique' },
  }),
  castArtisticVote: command({
    description:
      'Voix d’un juge du jury sur un incident soumis au vote : pour, contre ou abstention. La dernière voix remplace la précédente et prime sur le signalement du juge ; seuls comptent au seuil les juges qui ont signalé ou voté pour. Refusé sans vote ouvert ou après la décision. Un juge ne vote que pour lui-même.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      incidentId: z.string().trim().min(1).max(300),
      judgeId: Id,
      choice: Choice,
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_SAISIE],
    mcp: { name: 'cast_artistic_vote', title: 'Voter sur un incident artistique' },
  }),
  decideArtisticTie: command({
    description:
      'Enregistre l’ordre voulu par le jury entre des prestations ex aequo, du premier au dernier. « performanceIds » est exactement un groupe que la cascade du règlement laisse à égalité (« juryRequired » de getArtisticState, ou groupe déjà tranché à corriger), toutes validées, aucune publiée ; sinon artistic_tie_invalid. Une décision remplace toute décision qui partage une prestation. Une note corrigée ou un nouvel ex aequo la rend sans effet.',
    input: z.object({
      competitionId: CompetitionId,
      performanceIds: z.array(Id).max(1000),
      authorityId: Id,
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'decide_artistic_tie', title: 'Départager des prestations ex aequo' },
  }),
  setArtisticRunningOrder: command({
    description:
      'Pose l’ordre de passage. « performanceIds » nomme chaque prestation « planned », une fois et elle seule, dans l’ordre voulu ; sinon artistic_order_invalid. Ces prestations se partagent les numéros qu’elles occupaient : une prestation appelée garde le sien. Avec « program » (règlement à deux programmes) : ordre de ce programme seul, prestations dont ce passage n’est pas appelé ; sans : l’ordre vaut pour les deux.',
    input: z.object({
      competitionId: CompetitionId,
      performanceIds: z.array(Id).max(1000),
      program: Program.optional(),
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'set_artistic_running_order', title: 'Poser l’ordre de passage artistique' },
  }),
  drawArtisticRunningOrder: command({
    description:
      'Tire au sort l’ordre de passage des prestations « planned » : tirage fait par le moteur, ordre obtenu gardé au journal. Une prestation appelée garde son numéro. Aucune prestation « planned » : artistic_order_invalid. Avec « program » (règlement à deux programmes) : ordre de ce programme seul, prestations dont ce passage n’est pas appelé.',
    input: z.object({ competitionId: CompetitionId, program: Program.optional(), ...Write }),
    output: WriteOut.extend({
      performanceIds: z.array(Id).nullable().describe('Ordre tiré ; null en essai (dryRun)'),
    }),
    permissions: [GROUPE_COMPETITION],
    mcp: {
      name: 'draw_artistic_running_order',
      title: 'Tirer au sort l’ordre de passage artistique',
    },
  }),
  getArtisticDeliberation: query({
    description:
      'Fenêtre de délibération d’une prestation : par juge, état des bulletins et notes (NFJ, N1, N2), incidents regroupés (sources distinctes, vote et son décompte, rendu au président et à la Direction, après leur propre voix s’ils sont juges, seuil, sanction proposée, décision) et compteurs séparés : signalements, pénalités validées, note finale. Avec « viewerJudgeId » : un juge qui n’a pas clôturé tous ses bulletins ne voit pas les notes de ses pairs (indépendance du président-juge) ; sans : vue du DT. Président qui ne note pas, entré par code : notes des seuls juges qui ont clôturé tous leurs bulletins.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      viewerJudgeId: Id.optional(),
    }),
    output: z.object({
      performanceId: z.string(),
      status: Status,
      formula: ScoreFormula,
      juryCount: z.number().int(),
      threshold: z.number().int(),
      viewerRestricted: z.boolean(),
      open: z.boolean(),
      canReopen: z.boolean(),
      reasons: z.array(PenaltyReasonSchema),
      judges: z.array(
        z.object({
          judgeId: z.string(),
          isPresident: z.boolean(),
          ballots: z.array(
            z.object({
              program: Program,
              closed: z.boolean(),
              ballotVersion: z.number().int(),
            })
          ),
          scores: z
            .array(
              z.object({
                program: Program,
                score: JudgeScoreSchema,
              })
            )
            .nullable(),
        })
      ),
      incidents: z.array(
        z.object({
          incidentId: z.string(),
          program: Program,
          phraseId: z.string().nullable(),
          reason: z.string(),
          color: z.enum(['yellow', 'red', 'black']),
          elapsedMs: z.number().nullable(),
          status: z.enum(['proposed', 'accepted', 'rejected']),
          authors: z.array(z.string()),
          reports: z.number().int(),
          /** Juges comptés au seuil (signalement ou voix pour) ; null : décompte masqué */
          supporters: z.number().int().nullable(),
          /** Vote de l’incident ; décompte au président et à la Direction seuls, après leur voix s’ils sont juges (ADR-0127 § 11) */
          vote: z
            .object({
              open: z.boolean(),
              tally: z.record(Choice, z.number().int()).nullable(),
            })
            .nullable(),
          thresholdMet: z.boolean(),
          proposed: z.object({ points: z.number(), eliminated: z.boolean() }).nullable(),
          ruling: z
            .object({
              outcome: z.enum(['accepted', 'rejected']),
              points: z.number(),
              eliminated: z.boolean(),
              authorityId: z.string(),
            })
            .nullable(),
        })
      ),
      counters: z.object({
        reported: z.number().int(),
        validatedPoints: z.number(),
        eliminated: z.boolean(),
        final: z.number().nullable(),
        provisional: z.boolean(),
      }),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_artistic_deliberation', title: 'Délibération d’une prestation artistique' },
  }),
  decideArtisticPenalty: command({
    description:
      'Enregistre une pénalité décidée par le jury (points, ou élimination). Seules les décisions modifient la note finale ; un signalement n’en est pas une. Même « decisionId » : remplace la décision. Règlement générique à pénalités de durée ou d’opposition : « decisionId » d’une proposition de getArtisticTiming et « timekeeperId » obligatoire ; le moteur fixe le montant d’après le relevé, « points » reçu n’est pas lu, sauf 0 qui annule.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      decisionId: Id.optional(),
      timekeeperId: Id.optional().describe(
        'Chronométreur dont l’écart est retenu (règlement générique)'
      ),
      points: z.number().min(0).max(100),
      eliminated: z.boolean().optional(),
      ...Write,
    }),
    output: z.object({
      dryRun: z.boolean(),
      decisionId: z.string().nullable(),
      revision: Revision,
    }),
    permissions: [GROUPE_COMPETITION],
    mcp: { name: 'decide_artistic_penalty', title: 'Décider une pénalité artistique' },
  }),
  changeArtisticPerformanceStatus: command({
    description:
      'Change l’état d’une prestation : planned, called, ready, running (interrupted puis reprise), finished, deliberating, validated, published ; withdrawn, excluded, cancelled depuis tout état non publié. Une étape à la fois. Dès qu’un passage est appelé (changeArtisticPassageStatus), les états de called à finished en sont déduits et refusés ici.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      status: Status,
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: {
      name: 'change_artistic_performance_status',
      title: 'Changer l’état d’une prestation artistique',
    },
  }),
  changeArtisticPassageStatus: command({
    description:
      'Change l’état d’un passage, règlement à deux programmes (classique : technique, free ; Kata : run1, run2) : called, running (interrupted puis reprise), finished. Un passage à la fois par prestation ; l’état de la prestation s’en déduit dès le premier : called, puis running, finished quand les deux sont finis. Refusé (artistic_status_refused) si la prestation a déjà été appelée par changeArtisticPerformanceStatus. Programme absent du règlement, ou règlement à un seul programme : artistic_program_invalid.',
    input: z.object({
      competitionId: CompetitionId,
      performanceId: Id,
      program: Program,
      status: PassageStatus,
      ...Write,
    }),
    output: WriteOut,
    permissions: [GROUPE_COMPETITION],
    mcp: {
      name: 'change_artistic_passage_status',
      title: 'Changer l’état d’un passage artistique',
    },
  }),
};
