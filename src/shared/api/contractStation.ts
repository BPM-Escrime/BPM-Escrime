/**
 * BPM - Escrime - Opérations du poste (#1981 lot 2, docs/adr/0022)
 * Réglages du poste et salles, thèmes d'écrans, journée multi-épreuves (arbitres partagés,
 * pistes en temps réel), RGPD (droits des personnes, conservation) et agent MCP.
 * Ce ne sont pas des faits de l'épreuve : aucun journal. Droit `station:admin`, jamais servi
 * sur le réseau (WS_READ_PERMISSIONS) et pas d'outil MCP : l'agent a ses outils d'administration
 * propres, qui n'exposent ni jeton ni réglage du serveur MCP (docs/adr/0022).
 * Sorties typées par les interfaces de shared/types (z.custom, sans contrôle à l'exécution).
 * Dossiers (docs/adr/0030) : choisis par `PlatformServices.desktop.pickDirectory` (dialogue
 * natif, sans écriture), puis enregistrés par setBackupDir, setCompetitionBackupDir et
 * addAgentFolder ; un agent ne peut pas élargir lui-même ses dossiers.
 * Hors contrat, car ils portent un chemin de fichier (ADR-0021) : privacy.exportPerson,
 * exportEncryptedBpm, openEncryptedBpm, cancelEncryptedBpm. Proxy réseau : pas d'identifiants dans l'adresse (refusés par le poste).
 * Licensed under GPL-3.0
 */
import type { DaySplit } from '../domain/dayTimeline/competitionDays';
import { z } from 'zod';
import { command, CompetitionId, Id, query, subscription } from './contractDef';
import { StripDeviceSchema } from './contractDevices';
import { publicationOperations } from './contractPublication';
import { Category, Weapon } from '../types';
import type { EventDayRefereesResult } from '../types/eventDay';
import {
  MAX_LOGO_CHARS,
  MAX_LOGO_LIBRARY,
  MAX_LOGO_NAME,
  MAX_VENUE_STRIPS,
} from '../types/appSettings';
import type { AppSettings, LogoLibraryEntry, Venue } from '../types/appSettings';
import type { AgentFolders } from '../types/settingsApi';
import type { DurationRow } from '../domain/durations/matchDurations';
import {
  MAX_TEMPLATE_NAME,
  templateIssues,
  type FormulaTemplate,
  type FormulaTemplateApplies,
  type FormulaTemplateBody,
} from '../domain/formula/formulaTemplate';
import type { TemplateReason } from '../domain/formula/templateSelection';
import { FederalSchema } from './competitionSchema';
import type { CustomTheme } from '../types/remote';
import type {
  DayTimeline,
  MatchSchedule,
  DayReferee,
  DayRefereeAssignment,
  DayStripBoard,
  DayStripStatus,
  DaySyncResult,
  DayUnavailability,
  AnnouncedSchedule,
  DayPlanMove,
  DayPlanPin,
  DayPlanVersionInfo,
  EventDay,
  EventDayOverview,
  PublishedDayPlan,
} from '../types/eventDay';
import type {
  PersonalDataExport,
  PrivacyPerson,
  PrivacySettings,
  RetentionCandidates,
  RetentionPurgeResult,
} from '../types/privacy';
import type { McpLogEntry, McpStatus } from '../types/mcp';
import type { BackupDirDTO, ProxySettingsDTO } from '../types/systemSettings';
import {
  PLACE_QUERY_MAX,
  PLACE_QUERY_MIN,
  type PlaceSuggestion,
} from '../domain/places/placeSearch';

const Short = z.string().max(200);

/** Modèle de formule à enregistrer (docs/adr/0033) : contenu jugé par le domaine */
const FormulaTemplateBodySchema = z.custom<FormulaTemplateBody>(
  body => templateIssues({ id: 'x', name: 'x', body }).length === 0,
  'Formule du modèle invalide'
);
const Nothing = z.void();
/** Dossier du poste choisi par desktop.pickDirectory (docs/adr/0030) ; vérifié par le poste */
const DirPath = z.string().min(1).max(1024).describe('Chemin absolu d’un dossier du poste');
/** Dossier propre d'une épreuve sur ce poste ; null : dossier du poste */
const CompetitionBackupDirSchema = z.object({ dir: z.string().nullable() });

// ─── Identifiants ────────────────────────────────────────────────────────────

const VenueId = Id.describe('Identifiant de la salle (listVenues)');
const ThemeId = Id.describe('Identifiant du thème d’écran (listScreenThemes)');
const DayId = Id.describe('Identifiant de la journée (listEventDays)');
const DayRefereeId = Id.describe('Identifiant de l’arbitre de la journée (listEventDayReferees)');
/** Instant ISO 8601 avec fuseau (2026-12-12T12:00:00+01:00) */
const IsoInstant = z
  .string()
  .max(40)
  .refine(
    v =>
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(v) &&
      Number.isFinite(Date.parse(v)),
    'Instant ISO 8601 avec fuseau attendu (AAAA-MM-JJTHH:MM±HH:MM ou Z)'
  )
  // Une seule forme en base : UTC (toISOString)
  .transform(v => new Date(v).toISOString())
  .describe('Instant ISO 8601 (AAAA-MM-JJTHH:MM, avec fuseau)');

// ─── Réglages du poste et salles ─────────────────────────────────────────────

/** Paramètres du poste modifiables ; `agentFolders` passe par addAgentFolder et removeAgentFolder */
const SettingsPatchSchema = z
  .strictObject({
    language: z.string().max(10),
    theme: z.string().max(64),
    logo: z.string().max(MAX_LOGO_CHARS).nullable(),
    remoteHttps: z.boolean(),
    remoteInterface: z.string().max(45),
    inkSaving: z.boolean(),
    printPendingMatchesOnly: z.boolean(),
    salveAnimation: z.boolean(),
    clubBirthdayCake: z.boolean(),
    laserCounterAttack: z.boolean(),
    laserSalve: z.boolean(),
    laserCounterAttackCompetition: z.boolean(),
    laserSalveCompetition: z.boolean(),
    cardCorrection: z.boolean(),
    formulaPreview: z.boolean(),
    formulaExpert: z.boolean(),
    developerMode: z.boolean(),
    dayBlockedAlert: z.boolean(),
    dayBlockedMinutes: z.number().int().min(1).max(120),
    dayRestMinutes: z.number().int().min(0).max(60),
    dayLateMinutes: z.number().int().min(1).max(120),
  })
  .partial();

/** Paramètre lisible : ceux du poste, plus le nombre de pistes résolu (épreuve → journée → salle) */
const ResolvableKeySchema = z.enum([
  'language',
  'theme',
  'logo',
  'remoteHttps',
  'remoteInterface',
  'agentFolders',
  'inkSaving',
  'printPendingMatchesOnly',
  'salveAnimation',
  'clubBirthdayCake',
  'laserCounterAttack',
  'laserSalve',
  'laserCounterAttackCompetition',
  'laserSalveCompetition',
  'cardCorrection',
  'formulaPreview',
  'formulaExpert',
  'developerMode',
  'dayBlockedAlert',
  'dayBlockedMinutes',
  'dayRestMinutes',
  'dayLateMinutes',
  'stripCount',
]);

const VenueStripSchema = z.object({
  number: z.number().int().min(1).max(MAX_VENUE_STRIPS),
  label: Short.optional(),
  /** Appareil de la piste (docs/adr/0023) ; absent : gardé, null : retiré */
  deviceConfig: StripDeviceSchema.nullable().optional(),
});

const VenueInputSchema = z.object({
  /** Absent : création */
  id: VenueId.optional(),
  name: Short,
  /** Nombre de pistes (numérotées 1…n) si `strips` est absent */
  stripCount: z.number().int().min(0).max(MAX_VENUE_STRIPS).optional(),
  strips: z.array(VenueStripSchema).max(MAX_VENUE_STRIPS).optional(),
  isDefault: z.boolean().optional(),
});

/** Logo de la bibliothèque du poste ; le logo actif reste le paramètre `logo` */
const LogoEntrySchema = z.strictObject({
  id: z.string().min(1).max(200),
  name: z.string().max(MAX_LOGO_NAME),
  data: z
    .string()
    .max(MAX_LOGO_CHARS)
    .refine(v => v.startsWith('data:image/'), 'data URL d’image attendue'),
});

/** Proxy réseau du poste : serveur et exclusions normalisés par le poste (sans identifiants) */
const ProxySettingsSchema = z.strictObject({
  mode: z.enum(['system', 'direct', 'manual']),
  server: z.string().max(300).optional(),
  bypass: z.string().max(2000).optional(),
});

/** Valeurs de localStorage (clé historique → texte, null : effacée) */
const LegacyValuesSchema = z.record(z.string().max(100), z.string().max(MAX_LOGO_CHARS).nullable());

// ─── Durées de match (#1965) ─────────────────────────────────────────────────

const DurationKeySchema = z.strictObject({
  weapon: z.enum(['E', 'F', 'S', 'L', 'C']),
  gender: z.string().max(32).optional(),
  category: z.string().max(32).optional(),
  phase: z.enum(['pool', 'tableau', 'team_relay']),
  maxScore: z.number().int().min(1).max(100),
});

const MatchDurationsView = z.object({
  changeoverMs: z.number(),
  /** Épreuves comptées dans l'historique du poste */
  competitions: z.number().int(),
  rows: z.custom<DurationRow[]>(),
});

// ─── Thèmes d'écrans ─────────────────────────────────────────────────────────

const isTheme = (v: unknown): v is CustomTheme => {
  if (!v || typeof v !== 'object') return false;
  const t = v as Partial<Record<keyof CustomTheme, unknown>>;
  return (
    typeof t.id === 'string' &&
    t.id.length > 0 &&
    t.id.length <= 200 &&
    typeof t.name === 'string' &&
    t.name.length <= 500 &&
    !!t.variables &&
    typeof t.variables === 'object' &&
    JSON.stringify(v).length <= 10_000_000
  );
};
/** Horaire annoncé d'une épreuve (docs/adr/0079 §3) : identifiants, pistes et instants ISO */
const AnnouncedTime = z.string().nullable();
const AnnouncedScheduleSchema = z.object({
  competitionId: z.string(),
  version: z.number().int(),
  publishedAt: z.string(),
  blocks: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['pool', 'tableau']),
      index: z.number().int(),
      strips: z.array(z.number().int()),
      start: z.string(),
      end: z.string(),
    })
  ),
  event: z
    .object({
      start: AnnouncedTime,
      poolsEnd: AnnouncedTime,
      tableauStart: AnnouncedTime,
      finalAt: AnnouncedTime,
      end: AnnouncedTime,
    })
    .nullable(),
}) satisfies z.ZodType<AnnouncedSchedule>;

export const ThemeSchema = z.custom<CustomTheme>(isTheme, 'Thème d’écran invalide');

// ─── Journée multi-épreuves ──────────────────────────────────────────────────

const DayFields = {
  name: Short.trim().min(1),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe('AAAA-MM-JJ'),
  stripCount: z.number().int().min(0).max(999).optional(),
};

const DayRefereeFields = {
  firstName: Short.optional(),
  lastName: Short.optional(),
  club: Short.optional(),
  license: Short.optional(),
  category: Short.optional(),
  /** Armes d'arbitrage ; vide : toutes armes */
  weapons: z.array(z.enum(Weapon)).max(10).optional(),
};

/** Réservation d'une piste : champs absents = valeur par défaut (tout autorisé) */
const StripRuleSchema = z.object({
  competitions: z.array(Id).max(500).nullable().optional(),
  pools: z.boolean().optional(),
  tableau: z.boolean().optional(),
  tableauMax: z.number().int().min(2).nullable().optional(),
});

// ─── RGPD ────────────────────────────────────────────────────────────────────

/** Fiches visées : tireurs et membres du club (les identifiants sont revalidés en base) */
const PersonRefFields = {
  fencerIds: z.array(Id).max(1000).optional(),
  memberIds: z.array(Id).max(1000).optional(),
};

const PrivacyPatchSchema = z
  .strictObject({
    nameMasking: z.enum(['full', 'initial', 'initials']),
    competitionRetentionMonths: z.number().int().min(0).max(600),
    memberRetentionMonths: z.number().int().min(0).max(600),
    retentionAction: z.enum(['anonymize', 'delete']),
    autoPurge: z.boolean(),
  })
  .partial();

// ─── Agent MCP ───────────────────────────────────────────────────────────────

const McpPatchSchema = z
  .strictObject({
    enabled: z.boolean(),
    allowWrite: z.boolean(),
    port: z.number().int().min(0).max(65_535),
  })
  .partial();

/** État de l'assistant de premier démarrage (docs/adr/0099) */
const FirstSetupSchema = z.object({
  done: z.boolean(),
  allowedSubnet: z.string().nullable(),
  proposed: z.array(z.string()),
});

export const stationOperations = {
  // ── Réglages du poste ──
  getStationSettings: query({
    description:
      'Paramètres du poste enregistrés : langue, thème, logo, serveur distant, économie d’encre.',
    input: z.object({}),
    output: z.custom<AppSettings>(),
    permissions: ['station:admin'],
  }),
  updateStationSettings: command({
    description:
      'Modifie des paramètres du poste (tout ou rien) ; renvoie les paramètres effectifs. Valeur refusée : station_refused.',
    input: SettingsPatchSchema,
    output: z.custom<AppSettings>(),
    permissions: ['station:admin'],
  }),
  getResolvedSetting: query({
    description:
      'Valeur effective d’un paramètre pour une épreuve ou une journée (stripCount : journée, sinon salle, sinon salle par défaut).',
    input: z.object({
      key: ResolvableKeySchema,
      competitionId: CompetitionId.optional(),
      eventDayId: DayId.optional(),
    }),
    output: z.unknown(),
    permissions: ['station:admin'],
  }),
  importLegacySettings: command({
    description:
      'Reprend les réglages de localStorage (clés historiques) : « missing » seulement les clés absentes de la base, « write » écriture courante. Renvoie les clés écrites.',
    input: z.object({ values: LegacyValuesSchema, mode: z.enum(['missing', 'write']) }),
    output: z.array(z.string()),
    permissions: ['station:admin'],
  }),
  getServerDiskUsage: query({
    description:
      'Espace disque du dossier de données du poste : total, libre, utilisé, pourcentage et avertissement à 80 % (ADR-0095 § 10). Null : mesure indisponible.',
    input: z.object({}),
    output: z
      .object({
        totalBytes: z.number(),
        freeBytes: z.number(),
        usedBytes: z.number(),
        usedPercent: z.number(),
        warning: z.boolean(),
      })
      .nullable(),
    permissions: ['station:admin'],
  }),
  getServerUpdate: query({
    description:
      'Mise à jour du serveur Raspberry Pi : version installée et prise en charge ; avec `check`, interroge le dépôt des versions et donne la version stable plus récente avec un paquet arm64 vérifiable (canal stable seulement, jamais dev). Sans `check` ou hors image, aucune requête réseau (`supported` faux hors image) (ADR-0095 § 5 et 7).',
    input: z.object({ check: z.boolean().optional() }),
    output: z.object({
      supported: z.boolean(),
      channel: z.literal('stable'),
      current: z.object({ version: z.string(), build: z.number() }),
      available: z
        .object({ version: z.string().nullable(), build: z.number(), fileName: z.string() })
        .nullable(),
      pending: z.boolean(),
    }),
    permissions: ['station:admin'],
  }),
  installServerUpdate: command({
    description:
      "Prépare la mise à jour du serveur Raspberry Pi : télécharge le paquet stable arm64, vérifie URL de confiance et SHA-256, fait la sauvegarde, puis le dépose pour l'assistant root du paquet qui l'installe et revient en arrière si le service ne répond pas en 120 s. N'installe rien lui-même (ADR-0095 § 5 et 6).",
    input: z.object({}),
    output: z.object({ version: z.string().nullable(), build: z.number() }),
    permissions: ['station:admin'],
  }),
  listServerBackups: query({
    description:
      "Copies de la base du serveur Raspberry Pi restaurables par la console : celles d'avant mise à jour (`update`), d'avant restauration (`restore`) et créées à la demande (`manual`), les plus récentes d'abord. Image seulement (ADR-0106 § 1, ADR-0107 § 4).",
    input: z.object({}),
    output: z.array(
      z.object({
        name: z.string(),
        kind: z.enum(['update', 'restore', 'manual']),
        date: z.string(),
        size: z.number(),
      })
    ),
    permissions: ['station:admin'],
  }),
  createServerBackup: command({
    description:
      "Crée une copie datée de la base du serveur dans `a-la-demande/` du dossier de sauvegarde (les 10 plus récentes gardées) ; retourne son nom. Sans refus si le serveur est utilisé ; refus `backup_no_space` si l'espace libre du dossier de sauvegarde est inférieur à trois fois la base, ou pendant une restauration (`restore_busy`). Image seulement, droit `station:admin`, pas d'outil MCP (ADR-0107).",
    input: z.object({}),
    output: z.object({ name: z.string() }),
    permissions: ['station:admin'],
  }),
  restoreServerBackup: command({
    description:
      "Restaure une copie de la liste (par son nom, jamais un chemin) : tout le contenu de la base sauf les réglages du poste, qui gardent leurs valeurs en cours. Copie de sécurité d'abord, refus si une épreuve est ouverte ou servie, un serveur distant actif ou une autre session connectée ; le serveur redémarre ensuite. Image seulement (ADR-0106).",
    input: z.object({ name: z.string().min(1).max(200) }),
    output: z.object({}),
    permissions: ['station:admin'],
  }),
  getFirstSetup: query({
    description:
      "État de l'assistant de premier démarrage du serveur : terminé ou non, plage autorisée retenue (null : repli sur les interfaces privées), plages proposées (ADR-0099). Servie au seul administrateur en --server.",
    input: z.object({}),
    output: FirstSetupSchema,
    permissions: ['station:admin'],
  }),
  completeFirstSetup: command({
    description:
      "Termine l'assistant de premier démarrage : écrit la plage autorisée si elle est donnée (CIDR privé de /8 à /32 contenant l'adresse du navigateur, appliquée sans redémarrage) et marque l'assistant terminé. N'écrit ni rôle ni mot de passe (ADR-0099).",
    input: z.object({ allowedSubnet: z.string().max(18).optional() }),
    output: FirstSetupSchema,
    permissions: ['station:admin'],
  }),
  // ── Dossiers du poste (#2134, docs/adr/0030) : chemin choisi par desktop.pickDirectory ──
  getBackupDir: query({
    description:
      'Dossier des sauvegardes automatiques et de « Enregistrer » ; isDefault : pas de réglage, <Documents>/BPM - Escrime.',
    input: z.object({}),
    output: z.custom<BackupDirDTO>(),
    permissions: ['station:admin'],
  }),
  setBackupDir: command({
    description:
      'Fixe le dossier de sauvegarde du poste : chemin absolu d’un dossier existant et inscriptible (dir_not_found sinon) ; renvoie le dossier effectif.',
    input: z.object({ path: DirPath }),
    output: z.custom<BackupDirDTO>(),
    permissions: ['station:admin'],
  }),
  resetBackupDir: command({
    description:
      'Revient au dossier de sauvegarde par défaut ; renvoie le dossier effectif. Dossiers propres des épreuves gardés.',
    input: z.object({}),
    output: z.custom<BackupDirDTO>(),
    permissions: ['station:admin'],
  }),
  getCompetitionBackupDir: query({
    description:
      'Dossier propre d’une épreuve sur ce poste (sauvegarde automatique, « Enregistrer sous ») ; null : dossier du poste.',
    input: z.object({ competitionId: CompetitionId }),
    output: CompetitionBackupDirSchema,
    permissions: ['station:admin'],
  }),
  setCompetitionBackupDir: command({
    description:
      'Fixe le dossier propre d’une épreuve sur ce poste : chemin absolu d’un dossier existant et inscriptible (dir_not_found sinon).',
    input: z.object({ competitionId: CompetitionId, path: DirPath }),
    output: CompetitionBackupDirSchema,
    permissions: ['station:admin'],
  }),
  resetCompetitionBackupDir: command({
    description: 'Retire le dossier propre d’une épreuve : retour au dossier du poste.',
    input: z.object({ competitionId: CompetitionId }),
    output: CompetitionBackupDirSchema,
    permissions: ['station:admin'],
  }),
  listAgentFolders: query({
    description:
      'Dossiers où l’agent lit des fichiers d’import et écrit des exports ; vide : les dossiers par défaut.',
    input: z.object({}),
    output: z.custom<AgentFolders>(),
    permissions: ['station:admin'],
  }),
  addAgentFolder: command({
    description:
      'Ajoute un dossier à la liste de l’agent : chemin absolu d’un dossier existant (dir_not_found sinon) ; sans effet s’il y est déjà.',
    input: z.object({ path: DirPath }),
    output: z.custom<AgentFolders>(),
    permissions: ['station:admin'],
  }),
  removeAgentFolder: command({
    description: 'Retire un dossier de la liste de l’agent.',
    input: z.object({ folder: z.string().max(1024) }),
    output: z.custom<AgentFolders>(),
    permissions: ['station:admin'],
  }),
  // ── Bibliothèque de logos (<userData>/logos.json) ; logo actif : paramètre `logo` ──
  getLogoLibrary: query({
    description:
      'Logos enregistrés sur le poste (nom et data URL) ; le logo actif est le paramètre logo de getStationSettings.',
    input: z.object({}),
    output: z.custom<LogoLibraryEntry[]>(),
    permissions: ['station:admin'],
  }),
  updateLogoLibrary: command({
    description: `Remplace la bibliothèque de logos du poste (${MAX_LOGO_LIBRARY} au plus, doublons d’id ignorés) ; renvoie la bibliothèque enregistrée.`,
    input: z.object({ logos: z.array(LogoEntrySchema).max(MAX_LOGO_LIBRARY) }),
    output: z.custom<LogoLibraryEntry[]>(),
    permissions: ['station:admin'],
  }),
  // ── Proxy réseau du poste : session Electron (mises à jour, webhooks, recherche de lieu) ──
  getProxySettings: query({
    description:
      'Proxy réseau du poste : system (celui du système), direct (aucun) ou manual (serveur et exclusions).',
    input: z.object({}),
    output: z.custom<ProxySettingsDTO>(),
    permissions: ['station:admin'],
  }),
  updateProxySettings: command({
    description:
      'Applique et enregistre le proxy réseau du poste (connexions ouvertes coupées) ; renvoie le réglage normalisé. Serveur invalide (hôte:port, schéma http, https, socks4 ou socks5, sans identifiants) : station_refused.',
    input: ProxySettingsSchema,
    output: z.custom<ProxySettingsDTO>(),
    permissions: ['station:admin'],
  }),
  testProxy: command({
    description:
      'Essaie le proxy réseau du poste sur GitHub : route résolue (« DIRECT », « PROXY hôte:port »…) et réussite de la requête.',
    input: z.object({}),
    output: z.object({ ok: z.boolean(), resolved: z.string() }),
    permissions: ['station:admin'],
  }),
  // ── Mise à jour automatique au démarrage (Windows, docs/adr/0077) : <userData>/updater-settings.json ──
  getUpdateAutoOnStart: query({
    description:
      'Mise à jour automatique au démarrage : enabled (réglage actif) et supported (Windows seulement ; ailleurs le réglage reste sans effet).',
    input: z.object({}),
    output: z.object({ enabled: z.boolean(), supported: z.boolean() }),
    permissions: ['station:admin'],
  }),
  setUpdateAutoOnStart: command({
    description:
      'Active ou désactive la mise à jour automatique au démarrage : une mise à jour trouvée au contrôle de démarrage se télécharge et s’installe sans fenêtre (jamais aux contrôles périodiques). Hors Windows : station_refused.',
    input: z.object({ enabled: z.boolean() }),
    output: z.object({ enabled: z.boolean() }),
    permissions: ['station:admin'],
  }),
  onStationSettingsChanged: subscription({
    description:
      'Paramètres du poste modifiés hors de l’écran (agent) : langue et thème sont à relire (getStationSettings).',
    input: z.object({}),
    output: z.object({}),
    permissions: ['station:admin'],
  }),

  // ── Salles ──
  listVenues: query({
    description: 'Salles déclarées, avec leurs pistes.',
    input: z.object({}),
    output: z.custom<Venue[]>(),
    permissions: ['station:admin'],
  }),
  saveVenue: command({
    description:
      'Crée une salle (sans id) ou remplace une salle et ses pistes ; la première salle devient celle par défaut.',
    input: VenueInputSchema,
    output: z.custom<Venue>(),
    permissions: ['station:admin'],
  }),
  deleteVenue: command({
    description: 'Supprime une salle ; les journées et séances qui l’utilisaient n’en ont plus.',
    input: z.object({ venueId: VenueId }),
    output: Nothing,
    permissions: ['station:admin'],
  }),
  setDefaultVenue: command({
    description: 'Désigne la salle par défaut.',
    input: z.object({ venueId: VenueId }),
    output: Nothing,
    permissions: ['station:admin'],
  }),

  // ── Durées de match (#1965) : référence réglage du DT > historique (≥ 30 matchs) > défaut ──
  getMatchDurations: query({
    description:
      'Durées de match de référence du poste par arme, phase, score, sexe et catégorie : référence effective, historique mesuré, réglage du DT, changement de piste.',
    input: z.object({}),
    output: MatchDurationsView,
    permissions: ['station:admin'],
    mcp: { name: 'get_match_durations', title: 'Durées de match de référence' },
  }),
  updateMatchDurationSettings: command({
    description:
      'Règle le changement de piste et/ou la durée de référence d’une clé (medianMs null : réglage retiré, retour à l’historique ou au défaut).',
    input: z.object({
      changeoverMs: z.number().int().min(0).max(3_600_000).optional(),
      override: z
        .object({
          key: DurationKeySchema,
          medianMs: z.number().int().min(30_000).max(14_400_000).nullable(),
        })
        .optional(),
    }),
    output: MatchDurationsView,
    permissions: ['station:admin'],
  }),
  recordMatchDurationHistory: command({
    description:
      'Ajoute à l’historique du poste les durées mesurées d’une épreuve (médiane, 80ᵉ centile, nombre de matchs par clé, sans donnée personnelle) ; remplace son apport précédent. Fait aussi à la fin du tableau.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.object({ samples: z.number().int(), keys: z.number().int() }),
    permissions: ['station:admin'],
  }),
  resetMatchDurationHistory: command({
    description:
      'Efface l’historique des durées de match du poste ; les réglages du DT sont gardés.',
    input: z.object({}),
    output: MatchDurationsView,
    permissions: ['station:admin'],
  }),

  // ── Modèles de formule (docs/adr/0033) : fournis en lecture seule, personnels du poste ──
  listFormulaTemplates: query({
    description:
      'Modèles de formule : fournis par l’application (lecture seule ; modèles fédéraux FIE, FFE, ASL par saison, « validation » : à valider ou validé) puis personnels du poste. Filtres facultatifs : arme, catégorie, épreuve par équipes, texte. « federal » (facultatif) : en-tête fédéral de l’épreuve (championnat, domaine, sexe) ; « title » (facultatif) : titre de l’épreuve, où le motif de championnat est aussi cherché. Arme donnée : modèles compatibles classés du mieux au moins bien adapté, chacun avec « score » et « reasons » (critères satisfaits : championnat, domaine, sexe, effectif, type, catégorie, arme, validé, saison) ; sans en-tête fédéral, le standard en tête. « standardId » : modèle standard du contexte (arme donnée ; sans catégorie, celui de la catégorie Senior).',
    input: z.object({
      weapon: z.enum(Weapon).optional(),
      category: z.enum(Category).optional(),
      isTeamEvent: z.boolean().optional(),
      text: z.string().max(100).optional(),
      federal: FederalSchema.optional().describe(
        'En-tête fédéral de l’épreuve (import XML de l’extranet) : sert au classement des modèles'
      ),
      title: z
        .string()
        .max(200)
        .optional()
        .describe(
          'Titre de l’épreuve (TitreLong) : le motif de championnat d’un modèle y est cherché après le champ « Championnat », qui vaut « FFE » dans les fichiers de l’extranet ; absent : titre de l’en-tête fédéral'
        ),
    }),
    output: z.object({
      templates: z.custom<Array<FormulaTemplate & { score: number; reasons: TemplateReason[] }>>(),
      standardId: z.string().nullable(),
    }),
    permissions: ['station:admin'],
    mcp: { name: 'list_formula_templates', title: 'Lister les modèles de formule' },
  }),
  saveFormulaTemplate: command({
    description:
      'Crée ou remplace un modèle de formule personnel du poste. Un modèle fourni ne se modifie pas : on enregistre une copie (« origin »). Refus : station_refused.',
    input: z.object({
      id: z.string().min(1).max(200).optional(),
      name: z.string().trim().min(1).max(MAX_TEMPLATE_NAME),
      applies: z
        .custom<FormulaTemplateApplies>(v => typeof v === 'object' && v !== null)
        .optional(),
      origin: z
        .strictObject({
          templateId: z.string().min(1).max(200),
          season: z.string().max(40).optional(),
        })
        .optional(),
      body: FormulaTemplateBodySchema,
    }),
    output: z.object({ template: z.custom<FormulaTemplate>() }),
    permissions: ['station:admin'],
  }),
  deleteFormulaTemplate: command({
    description: 'Supprime un modèle de formule personnel. Modèle fourni : station_refused.',
    input: z.object({ id: z.string().min(1).max(200) }),
    output: Nothing,
    permissions: ['station:admin'],
  }),

  // ── Recherche de lieu (docs/adr/0026) ──
  listPlaceSuggestions: query({
    description:
      'Lieux et adresses trouvés sur Internet pour le texte tapé (Photon / OpenStreetMap, puis Géoplateforme de l’IGN), depuis le poste. unavailable : aucun service joignable.',
    input: z.object({
      query: z.string().min(PLACE_QUERY_MIN).max(PLACE_QUERY_MAX),
      language: z.string().max(10).default('fr'),
    }),
    output: z.object({
      suggestions: z.custom<PlaceSuggestion[]>(),
      unavailable: z.boolean(),
    }),
    permissions: ['station:admin'],
  }),

  // ── Thèmes d'écrans ──
  listScreenThemes: query({
    description: 'Thèmes d’écrans enregistrés (arène, kiosque, public, arbitre, poule).',
    input: z.object({}),
    output: z.custom<CustomTheme[]>(),
    permissions: ['station:admin'],
  }),
  saveScreenTheme: command({
    description: 'Enregistre un thème d’écran : remplace celui de même id, sinon l’ajoute.',
    input: z.object({ theme: ThemeSchema }),
    output: Nothing,
    permissions: ['station:admin'],
  }),
  deleteScreenTheme: command({
    description: 'Supprime un thème d’écran.',
    input: z.object({ themeId: ThemeId }),
    output: Nothing,
    permissions: ['station:admin'],
  }),

  // ── Journée multi-épreuves ──
  listEventDays: query({
    description: 'Journées multi-épreuves, avec leurs épreuves rattachées.',
    input: z.object({}),
    output: z.custom<EventDay[]>(),
    permissions: ['station:admin'],
  }),
  createEventDay: command({
    description:
      'Crée une journée (nom, date, nombre de pistes ; sans pistes, celles de la salle ou de la salle par défaut).',
    input: z.object({ ...DayFields, venueId: VenueId.nullable().optional() }),
    output: z.custom<EventDay>(),
    mcp: { name: 'create_event_day', title: 'Créer une journée' },
    permissions: ['station:admin'],
  }),
  updateEventDayDetails: command({
    description:
      'Modifie le nom, la date ou le nombre de pistes d’une journée ; null si elle n’existe pas.',
    input: z.object({ dayId: DayId, details: z.object(DayFields).partial() }),
    output: z.custom<EventDay | null>(),
    mcp: { name: 'update_event_day_details', title: 'Modifier une journée' },
    permissions: ['station:admin'],
  }),
  deleteEventDay: command({
    description:
      'Supprime une journée : ses épreuves sont détachées, son groupe d’arbitres est effacé.',
    input: z.object({ dayId: DayId }),
    output: Nothing,
    permissions: ['station:admin'],
  }),
  assignCompetitionToDay: command({
    description:
      'Rattache une épreuve à une journée (dayId null : la détache). Rattachement : arbitres de l’épreuve importés dans la journée puis reportés dans chaque épreuve.',
    input: z.object({ competitionId: CompetitionId, dayId: DayId.nullable() }),
    output: z.custom<DaySyncResult>(),
    mcp: {
      name: 'assign_competition_to_day',
      title: 'Rattacher une épreuve à une journée',
      destructive: true,
    },
    permissions: ['station:admin'],
  }),
  getCompetitionDaySplits: query({
    description:
      'Journées suivantes d’une épreuve répartie (docs/adr/0119) : journée, premier tour joué, heure de reprise. Vide : épreuve sur une seule journée.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.custom<DaySplit[]>(),
    permissions: ['station:admin'],
  }),
  setCompetitionDaySplits: command({
    description:
      'Répartit une épreuve sur plusieurs journées, coupée avant un tour de tableau : « splits » liste les journées suivantes (fromRound « T16 » : ce tour et les suivants s’y jouent). La première journée reste celle de l’épreuve ; liste vide : annule la répartition.',
    input: z.object({
      competitionId: CompetitionId,
      splits: z
        .array(
          z.object({
            eventDayId: DayId,
            fromRound: z.string().regex(/^T\d{1,3}$/),
            scratchAt: z
              .string()
              .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
              .nullable()
              .default(null),
          })
        )
        .max(8),
    }),
    output: z.custom<DaySplit[]>(),
    permissions: ['station:admin'],
  }),
  getEventDayOverview: query({
    description: 'Statut commun des arbitres de la journée (libre, occupé) et conflits.',
    input: z.object({ dayId: DayId }),
    output: z.custom<EventDayOverview>(),
    permissions: ['station:admin'],
  }),
  listEventDayReferees: query({
    description: 'Arbitres du groupe de la journée, avec leurs armes d’arbitrage.',
    input: z.object({ dayId: DayId }),
    output: z.custom<DayReferee[]>(),
    mcp: { name: 'list_event_day_referees', title: 'Arbitres d’une journée', omit: ['license'] },
    permissions: ['station:admin'],
  }),
  registerEventDayReferee: command({
    description: 'Ajoute un arbitre au groupe de la journée.',
    input: z.object({ dayId: DayId, details: z.object(DayRefereeFields) }),
    output: z.custom<DayReferee>(),
    mcp: {
      name: 'register_event_day_referee',
      title: 'Ajouter un arbitre à la journée',
      omit: ['license'],
    },
    permissions: ['station:admin'],
  }),
  updateEventDayRefereeDetails: command({
    description: 'Modifie un arbitre du groupe de la journée.',
    input: z.object({ refereeId: DayRefereeId, details: z.object(DayRefereeFields) }),
    output: Nothing,
    mcp: { name: 'update_event_day_referee_details', title: 'Modifier un arbitre de la journée' },
    permissions: ['station:admin'],
  }),
  removeEventDayReferee: command({
    description: 'Retire un arbitre du groupe de la journée.',
    input: z.object({ refereeId: DayRefereeId }),
    output: Nothing,
    permissions: ['station:admin'],
  }),
  setDayRefereeCheckIn: command({
    description:
      'Pointage unique d’un arbitre de la journée, recopié dans ses épreuves (docs/adr/0112) ; null : chaque épreuve pointe à part. Distinct des heures d’arrivée et de départ (setDayRefereePresence).',
    input: z.object({ dayRefereeId: DayRefereeId, present: z.boolean().nullable() }),
    output: z.object({ competitionIds: z.array(z.string()) }),
    mcp: { name: 'set_day_referee_check_in', title: 'Pointer un arbitre de la journée' },
    permissions: ['station:admin'],
  }),
  setDayRefereeCompetitions: command({
    description:
      'Épreuves de la journée d’un arbitre (null : toutes). Refusé si une affectation est en cours dans une épreuve retirée ; une fiche avec historique y est gardée non pointée.',
    input: z.object({
      dayRefereeId: DayRefereeId,
      competitionIds: z.array(CompetitionId).max(100).nullable(),
    }),
    output: z.object({ competitionIds: z.array(z.string()).nullable() }),
    mcp: {
      name: 'set_day_referee_competitions',
      title: 'Choisir les épreuves d’un arbitre',
      destructive: true,
    },
    permissions: ['station:admin'],
  }),
  assignEventDayReferees: command({
    description:
      'Affecte en une seule résolution les arbitres des poules des épreuves cochées d’une journée (neutralité de chaque épreuve ; un arbitre n’est jamais sur deux épreuves). dryRun : aperçu.',
    input: z.object({
      dayId: DayId,
      competitionIds: z.array(CompetitionId).min(1).max(100),
      replace: z.boolean().optional(),
      lockedMatchIds: z.array(Id).max(5000).optional(),
      dryRun: z.boolean(),
    }),
    output: z.custom<EventDayRefereesResult>(),
    mcp: {
      name: 'assign_event_day_referees',
      title: 'Affecter les arbitres de la journée',
      destructive: true,
    },
    permissions: ['station:admin'],
  }),
  syncEventDayReferees: command({
    description:
      'Importe les arbitres des épreuves dans la journée puis reporte le groupe dans chaque épreuve selon son arme.',
    input: z.object({ dayId: DayId }),
    output: z.custom<DaySyncResult>(),
    mcp: {
      name: 'sync_event_day_referees',
      title: 'Synchroniser les arbitres de la journée',
      destructive: true,
    },
    permissions: ['station:admin'],
  }),
  listBusyElsewhere: query({
    description:
      'Arbitres de l’épreuve occupés dans une autre épreuve de la même journée, par identifiant d’arbitre de l’épreuve.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.custom<Record<string, DayRefereeAssignment[]>>(),
    mcp: { name: 'list_busy_elsewhere', title: 'Arbitres occupés ailleurs dans la journée' },
    permissions: ['station:admin'],
  }),
  getDayStripBoard: query({
    description:
      'Pistes de la journée en temps réel : occupation par les serveurs distants, réservation, propositions de travail ; null si la journée n’existe pas.',
    input: z.object({ dayId: DayId }),
    output: z.custom<DayStripBoard | null>(),
    permissions: ['station:admin'],
  }),
  getDayTimeline: query({
    description:
      'Onglet Salle (docs/adr/0067) : par épreuve de la journée, phase, matchs saisis / total, horaire annoncé, fin estimée par le planificateur de journée recalé, pastille (terminée, rouge « blocage » avec ses motifs, grise « sans horaire »). Champ « plan » (docs/adr/0069) : pistes de la journée et leurs fenêtres d’indisponibilité, blocs par piste (poules, tours de tableau, commencés ou à venir), heures prévues des phases par épreuve, alertes (arbitres insuffisants, aucune piste), charge des arbitres par arme, repos entre deux tours. Champ « resources » (docs/adr/0111) : arbitres de la journée (nom court, club, état libre / en match / en pause / absent / tireur, matchs arbitrés, dernier passage) et pistes (libre, occupée, hors service, rencontre en cours ; sans principal : arbitres proposés pour assign_referee).',
    input: z.object({ dayId: DayId }),
    output: z.custom<DayTimeline>(),
    permissions: ['station:admin'],
    mcp: { name: 'get_day_timeline', title: 'Salle : état temporel de la journée' },
  }),
  getMatchSchedule: query({
    description:
      'Heure prévue de chaque match d’une épreuve (docs/adr/0070) : déduite des blocs du plan de sa journée, même appel du planificateur que getDayTimeline ; poule dans l’ordre des matchs, tableau par vagues sur les pistes du tour. Match réglé ou en cours : absent. Épreuve hors journée : dayId null, aucune heure. Jamais sur le réseau.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.custom<MatchSchedule>(),
    permissions: ['station:admin'],
  }),
  getDayStripOccupation: query({
    description:
      'Occupation des pistes de la salle sur la journée, lue en base (poule ou match en cours).',
    input: z.object({ dayId: DayId }),
    output: z.custom<DayStripStatus[]>(),
    permissions: ['station:admin'],
  }),
  assignDayStrip: command({
    description:
      'Place sur une piste libre le travail proposé (clé de getDayStripBoard) ; false si refusé (piste occupée, réservée à d’autres).',
    input: z.object({
      dayId: DayId,
      strip: z.number().int().min(1).max(999),
      key: z.string().max(300),
    }),
    output: z.boolean(),
    permissions: ['station:admin'],
  }),
  setDayStripRule: command({
    description:
      'Réserve une piste (épreuves, poules, tableaux autorisés) ; null : réservation levée. false si la piste n’existe pas.',
    input: z.object({
      dayId: DayId,
      strip: z.number().int().min(1).max(999),
      rule: StripRuleSchema.nullable(),
    }),
    output: z.boolean(),
    mcp: { name: 'set_day_strip_rule', title: 'Réserver une piste de la journée' },
    permissions: ['station:admin'],
  }),
  setDayAutoAssign: command({
    description: 'Active ou coupe l’affectation automatique des pistes libres de la journée.',
    input: z.object({ dayId: DayId, on: z.boolean() }),
    output: z.boolean(),
    permissions: ['station:admin'],
  }),

  // ── Indisponibilités datées (#2700, docs/adr/0068) ──
  listDayUnavailabilities: query({
    description:
      'Indisponibilités datées de la journée (docs/adr/0068) : fenêtres [début, fin[ des arbitres du groupe (arrivée, départ, pause) et des pistes de la salle (échauffement, cérémonie, réservation). Début null : depuis l’ouverture ; fin null : jusqu’à nouvel ordre.',
    input: z.object({ dayId: DayId }),
    output: z.custom<DayUnavailability[]>(),
    permissions: ['station:admin'],
    mcp: { name: 'list_day_unavailabilities', title: 'Indisponibilités datées de la journée' },
  }),
  setDayRefereePresence: command({
    description:
      'Arrivée et départ d’un arbitre de la journée (instants ISO ; null : dès l’ouverture, jusqu’à la fin). Remplace les précédents. L’arbitre n’est ni planifié ni affecté hors de sa présence.',
    input: z.object({
      dayId: DayId,
      dayRefereeId: DayRefereeId,
      arrival: IsoInstant.nullable(),
      departure: IsoInstant.nullable(),
    }),
    output: z.object({ arrival: z.string().nullable(), departure: z.string().nullable() }),
    permissions: ['station:admin'],
    mcp: {
      name: 'set_day_referee_presence',
      title: 'Arrivée et départ d’un arbitre',
      idempotent: true,
    },
  }),
  addDayUnavailability: command({
    description:
      'Ajoute une fenêtre d’indisponibilité : arbitre du groupe (motif break, other) ou piste de la salle (warmup, ceremony, reserved, other). Instants ISO ; start null : depuis l’ouverture, end null : jusqu’à nouvel ordre (pas les deux). Arrivée et départ : setDayRefereePresence. Une panne en cours se dit par setStripAvailability.',
    input: z.object({
      dayId: DayId,
      resource: z.enum(['referee', 'strip']),
      dayRefereeId: DayRefereeId.optional(),
      strip: z.number().int().min(1).max(999).optional(),
      start: IsoInstant.nullable(),
      end: IsoInstant.nullable(),
      // Arrivée et départ : setDayRefereePresence (au plus un de chaque par arbitre)
      reason: z.enum(['break', 'warmup', 'ceremony', 'reserved', 'other']),
    }),
    output: z.custom<DayUnavailability>(),
    permissions: ['station:admin'],
    mcp: { name: 'add_day_unavailability', title: 'Ajouter une indisponibilité datée' },
  }),
  removeDayUnavailability: command({
    description: 'Retire une fenêtre d’indisponibilité de la journée ; false si elle n’existe pas.',
    input: z.object({ dayId: DayId, id: Id.describe('Fenêtre (listDayUnavailabilities)') }),
    output: z.boolean(),
    permissions: ['station:admin'],
    mcp: {
      name: 'remove_day_unavailability',
      title: 'Retirer une indisponibilité datée',
      destructive: true,
      idempotent: true,
    },
  }),
  // ── Plan publié de la journée (#2702, docs/adr/0079) ──
  getPublishedDayPlan: query({
    description:
      'Plan publié de la journée (docs/adr/0079) : version demandée, sinon la dernière ; null si aucune. Par bloc (poule, tour de tableau) : pistes, début et fin annoncés ; par épreuve : début, fin des poules, début du tableau, finale, fin. Une version ne change jamais.',
    input: z.object({
      dayId: DayId,
      version: z.number().int().min(1).optional().describe('Version ; absente : la dernière'),
    }),
    output: z.custom<PublishedDayPlan | null>(),
    permissions: ['station:admin'],
    mcp: { name: 'get_published_day_plan', title: 'Plan publié de la journée' },
  }),
  listDayPlanVersions: query({
    description:
      'Versions publiées du plan de la journée, la première en tête : numéro, instant, auteur, convocations déplacées par rapport à la version précédente.',
    input: z.object({ dayId: DayId }),
    output: z.custom<DayPlanVersionInfo[]>(),
    permissions: ['station:admin'],
    mcp: { name: 'list_day_plan_versions', title: 'Versions du plan de la journée' },
  }),
  pinDayPlanBlock: command({
    description:
      'Déplace un bloc à venir du brouillon (identifiant du plan de getDayTimeline : <épreuve>:pool:<n> ou <épreuve>:T<taille>) sur des pistes et un début au plus tôt (docs/adr/0079 §4). Poule : autant de pistes qu’elle en a. Une piste prise ne fait jamais échouer : le bloc est décalé, « shifted » dit pourquoi (strip_busy, strip_closed, rest, past). L’heure annoncée ne change qu’à la publication. Refus : bloc commencé (day_plan_block_started), pistes invalides (invalid_input).',
    input: z.object({
      dayId: DayId,
      blockId: z.string().min(1).max(200),
      strips: z.array(z.number().int().min(1).max(999)).min(1).max(64),
      start: IsoInstant,
    }),
    output: z.custom<{
      pin: DayPlanPin;
      placed: { blockId: string; strips: number[]; start: string; end: string } | null;
      shifted: { requested: string; start: string; cause: string } | null;
    }>(),
    permissions: ['station:admin'],
    mcp: { name: 'pin_day_plan_block', title: 'Déplacer un bloc du plan', idempotent: true },
  }),
  unpinDayPlanBlock: command({
    description:
      'Rend un bloc déplacé au planificateur (docs/adr/0079 §4) ; false s’il n’était pas déplacé.',
    input: z.object({ dayId: DayId, blockId: z.string().min(1).max(200) }),
    output: z.boolean(),
    permissions: ['station:admin'],
    mcp: {
      name: 'unpin_day_plan_block',
      title: 'Rendre un bloc au planificateur',
      idempotent: true,
    },
  }),
  publishDayPlan: command({
    description:
      'Publie le brouillon du plan en version suivante (docs/adr/0079 §5) : heures annoncées aux tireurs et aux arbitres. expectedVersion : dernière version lue (0 sans version), sinon day_plan_stale. Convocations déplacées (début ou pistes d’un bloc déjà publié) : confirmMoves exigé, sinon day_plan_moves_unconfirmed avec la liste ; aucune limite en minutes. Les poules tirées et pas commencées reçoivent leurs pistes publiées. Un bloc commencé garde son heure annoncée.',
    input: z.object({
      dayId: DayId,
      expectedVersion: z.number().int().min(0),
      confirmMoves: z.boolean().default(false),
    }),
    output: z.custom<{ version: number; publishedAt: string; moves: DayPlanMove[] }>(),
    permissions: ['station:admin'],
    mcp: { name: 'publish_day_plan', title: 'Publier le plan de la journée' },
  }),
  getAnnouncedSchedule: query({
    description:
      'Horaire annoncé d’une épreuve par la dernière version publiée du plan de sa journée (docs/adr/0079 §3, §9) : version et instant de publication ; par bloc (poule, tour de tableau) : pistes, début et fin annoncés ; épreuve : début, fin des poules, début du tableau, finale, fin. Ni auteur ni nom. null sans version publiée ou hors journée. Lisible au poste client et aux comptes : c’est l’heure imprimée sur les feuilles et montrée sur le réseau.',
    input: z.object({ competitionId: CompetitionId }),
    // Servie hors du poste : sortie décrite, pas z.custom (docs/adr/0008 amendée)
    output: AnnouncedScheduleSchema.nullable(),
    permissions: ['competition:read'],
    mcp: { name: 'get_announced_schedule', title: 'Horaire annoncé d’une épreuve' },
  }),
  listRefereeAbsences: query({
    description:
      'Fenêtres d’indisponibilité de chaque arbitre de l’épreuve (clé : arbitre de l’épreuve, comme listBusyElsewhere), par son lien avec l’arbitre de journée, et créneaux de poule d’un arbitre qui tire (motif fencing, calculé, docs/adr/0071) ; vide hors journée.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.custom<Record<string, DayUnavailability[]>>(),
    permissions: ['station:admin'],
  }),

  // ── RGPD ──
  listPrivacyPersons: query({
    description:
      'Personnes retrouvées par nom, prénom ou licence : leurs fiches tireur et membre du club.',
    input: z.object({ query: z.string().max(1000) }),
    output: z.custom<PrivacyPerson[]>(),
    permissions: ['station:admin'],
  }),
  getPersonData: query({
    description:
      'Données d’une personne (droit d’accès et de portabilité) : lignes brutes par table.',
    input: z.object(PersonRefFields),
    output: z.custom<PersonalDataExport>(),
    permissions: ['station:admin'],
  }),
  anonymizePerson: command({
    description:
      'Anonymise une personne dans toutes les épreuves et le club. Refusé par competition_open si une de ses épreuves est ouverte.',
    input: z.object(PersonRefFields),
    output: z.object({ fencers: z.number(), members: z.number(), pseudonym: z.string() }),
    permissions: ['station:admin'],
  }),
  erasePerson: command({
    description:
      'Efface définitivement une personne (droit à l’effacement). Refusé par competition_open si une de ses épreuves est ouverte.',
    input: z.object(PersonRefFields),
    output: z.object({ fencers: z.number(), members: z.number() }),
    permissions: ['station:admin'],
  }),
  getPrivacySettings: query({
    description:
      'Réglages RGPD : noms sur le réseau, durées de conservation, action, purge automatique.',
    input: z.object({}),
    output: z.custom<PrivacySettings>(),
    permissions: ['station:admin'],
  }),
  updatePrivacySettings: command({
    description:
      'Modifie les réglages RGPD ; l’affichage des noms sur le réseau est appliqué à chaud. Renvoie les réglages effectifs.',
    input: PrivacyPatchSchema,
    output: z.custom<PrivacySettings>(),
    permissions: ['station:admin'],
  }),
  listRetentionCandidates: query({
    description: 'Épreuves et membres inactifs dont la durée de conservation est dépassée.',
    input: z.object({}),
    output: z.custom<RetentionCandidates>(),
    permissions: ['station:admin'],
  }),
  applyRetention: command({
    description:
      'Applique l’action de conservation (anonymiser ou supprimer) aux seuls identifiants listés (listRetentionCandidates) ; une épreuve ouverte est ignorée.',
    input: z.object({
      competitionIds: z.array(Id).max(5000).optional(),
      memberIds: z.array(Id).max(5000).optional(),
    }),
    output: z.custom<RetentionPurgeResult>(),
    permissions: ['station:admin'],
  }),

  // ── Agent MCP ──
  getMcpStatus: query({
    description:
      'État du serveur MCP intégré : activation, port, adresse, jeton, erreur de démarrage.',
    input: z.object({}),
    output: z.custom<McpStatus>(),
    permissions: ['station:admin'],
  }),
  updateMcpSettings: command({
    description:
      'Active ou règle le serveur MCP (port, écriture) puis le démarre, le redémarre ou l’arrête.',
    input: McpPatchSchema,
    output: z.custom<McpStatus>(),
    permissions: ['station:admin'],
  }),
  regenerateMcpToken: command({
    description: 'Nouveau jeton du serveur MCP : l’ancien est refusé, le serveur redémarre.',
    input: z.object({}),
    output: z.custom<McpStatus>(),
    permissions: ['station:admin'],
  }),
  listMcpLog: query({
    description: 'Derniers appels reçus par le serveur MCP (200 au plus).',
    input: z.object({}),
    output: z.custom<McpLogEntry[]>(),
    permissions: ['station:admin'],
  }),

  // ── Publication des résultats (GREG, FTP) : XML construit par le moteur ──
  ...publicationOperations,
} as const;
