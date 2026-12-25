/**
 * BPM - Escrime - Briques du contrat d'API (#1981) : forme d'une opération, droits,
 * constructeurs command / query / subscription, schémas communs. Partagées par contract.ts et
 * les groupes d'opérations déclarés à part (contractDtView.ts).
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { FENCER_CATEGORIES } from '../domain/fencers/fencerCategory';
import type { PermissionId, PermissionRequirement } from '../domain/stations/permissions';
import { LEGACY_RIGHT_PERMISSIONS, STATION_RIGHTS } from '../domain/stations/roles';

/** Permission du catalogue (docs/adr/0054 § 1) */
export type Permission = PermissionId;
export type { PermissionRequirement };

/**
 * Permissions requises d'une opération (docs/adr/0054 § 5) : une liste, combinée par ET ; un
 * élément en tableau est un groupe OU (au moins une de ses permissions suffit).
 */
export function operationPermissions(def: {
  permissions: readonly PermissionRequirement[];
}): Permission[] {
  return def.permissions.flatMap(r => (Array.isArray(r) ? [...r] : [r as Permission]));
}

/**
 * Droits des fonctions du poste (docs/adr/0022) : jamais servis sur le réseau, jamais journalisés
 * (ce ne sont pas des faits de l'épreuve), hors de la transaction du journal (runCommand).
 */
export const STATION_PERMISSIONS: ReadonlySet<Permission> =
  STATION_RIGHTS as ReadonlySet<Permission>;

/** Opération d'une fonction du poste : toutes ses permissions sont des fonctions du poste */
export function isStationOperation(def: {
  permissions: readonly PermissionRequirement[];
}): boolean {
  return operationPermissions(def).every(p => STATION_PERMISSIONS.has(p));
}

/** Groupes OU réutilisés par le contrat (ADR-0054 § 1 et § 5) */
export const GROUPE_SAISIE: readonly PermissionId[] = [
  'score:write_pool',
  'score:write_tableau',
  'score:write_sabre_laser',
];
export const GROUPE_COMPETITION: readonly PermissionId[] =
  LEGACY_RIGHT_PERMISSIONS['competition:write'];
export const GROUPE_STRUCTURE: readonly PermissionId[] =
  LEGACY_RIGHT_PERMISSIONS['structure:write'];

export type OperationKind = 'command' | 'query' | 'subscription';

/** Exposition comme outil MCP : écriture pour une commande, lecture pour une requête */
export interface McpExposure {
  name: string;
  title: string;
  destructive?: boolean;
  idempotent?: boolean;
  /** Champs retirés de la réponse rendue à l'agent, à toute profondeur (secret, donnée
   * personnelle : docs/adr/0117) */
  omit?: readonly string[];
  /** Objets sous ces clés réduits à ces seuls champs (docs/adr/0117) */
  keep?: Readonly<Record<string, readonly string[]>>;
  /** Lecture qui passe par les ports du poste (serveur distant, appareils : docs/adr/0117) */
  station?: boolean;
}

export interface OperationDef<
  K extends OperationKind = OperationKind,
  I extends z.ZodType = z.ZodType,
  O extends z.ZodType = z.ZodType,
> {
  kind: K;
  /** Description (documentation, outil MCP) */
  description: string;
  input: I;
  output: O;
  permissions: readonly PermissionRequirement[];
  mcp?: McpExposure;
}

type Def<K extends OperationKind, I extends z.ZodType, O extends z.ZodType> = Omit<
  OperationDef<K, I, O>,
  'kind'
>;

export const command = <I extends z.ZodType, O extends z.ZodType>(d: Def<'command', I, O>) => ({
  kind: 'command' as const,
  ...d,
});
export const query = <I extends z.ZodType, O extends z.ZodType>(d: Def<'query', I, O>) => ({
  kind: 'query' as const,
  ...d,
});
export const subscription = <I extends z.ZodType, O extends z.ZodType>(
  d: Omit<Def<'subscription', I, O>, 'mcp'>
) => ({ kind: 'subscription' as const, ...d });

export type ApiContract = Record<string, OperationDef>;

// ─── Schémas communs ─────────────────────────────────────────────────────────

export const Id = z.string().trim().min(1).max(200);
export const CompetitionId = Id.describe('Identifiant de la compétition (list_competitions)');
/** Tableaux séparés après les poules (docs/adr/0024) : groupe d'un tableau */
export const SplitGroup = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .optional()
  .describe(
    'Tableaux séparés après les poules : groupe du tableau (« F », « M »), exigé pour ce format'
  );
export const DryRun = z.boolean().optional().describe('Décrit le résultat sans rien écrire');
/** Ex aequo à la barre pour cette coupe seulement (docs/adr/0040) ; prime sur la formule */
export const TiesAtBarInput = z
  .enum(['all', 'initial_ranking', 'draw', 'barrage'])
  .optional()
  .describe(
    'Ex aequo à la barre, pour cette coupe seulement (prime sur la formule) : all = tous qualifiés, initial_ranking = départagés par le rang d’entrée du tour, draw = tirage au sort (par analogie avec FIE o.73.2.f ; la règle FIE de la barre est o.73.3, tous qualifiés), barrage = poule de barrage en 5 touches avant la coupe (refus barrage_pending tant qu’elle n’est pas jouée, generate_barrage, docs/adr/0049)'
  );
/** Ex aequo à la barre au-delà du quota, rendus par la simulation (docs/adr/0040) */
export const TiedAtBarSchema = z.object({
  rank: z.number().int(),
  fencerIds: z.array(z.string()),
  places: z.number().int(),
  /** Ex aequo départagés par un barrage à jouer (docs/adr/0049) */
  barrage: z.boolean().optional(),
});
/**
 * Barrage à jouer avant la coupe (docs/adr/0049) : phase coupée, rang de la barre, ex aequo,
 * places ; `entry` : borne d'une entrée directe. Rendu par la simulation des commandes de coupe.
 */
export const PendingBarrageSchema = z.object({
  phase: z.string(),
  bar: z.number().int(),
  places: z.number().int(),
  fencerIds: z.array(z.string()),
  entry: z.boolean().optional(),
});
export const ExpectedRevision = z
  .number()
  .int()
  .min(0)
  .optional()
  .describe(
    'Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées.'
  );
/** Révision du journal après la commande (absente si rien n'a été écrit) */
export const Revision = z.number().int().optional();
export const CommandId = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .optional()
  .describe(
    'Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)'
  );

/** Tireur exposé par le contrat (listFencers, dates en ISO 8601) */
/** Catégorie d'âge du tireur (docs/adr/0039) : entrée des commandes d'inscription */
export const FencerCategoryField = z
  .enum(FENCER_CATEGORIES)
  .nullable()
  .optional()
  .describe('Catégorie d’âge (U9 … U20, SEN, V1 … V4 ; null : effacée, docs/adr/0039)');

/** Membre d'une équipe (entrée en binômes, docs/adr/0043) */
export const FencerMemberSchema = z.object({
  lastName: z.string().trim().max(200),
  firstName: z.string().trim().max(200),
  gender: z.enum(['M', 'F']).optional(),
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('AAAA-MM-JJ'),
});

/** Membre lu (sortie) : indulgent sur la date, qui peut venir d'un import ancien */
const FencerMemberOutSchema = FencerMemberSchema.extend({ birthDate: z.string().optional() });

/** Entrée en équipes (docs/adr/0043) : champs optionnels des commandes d'inscription */
export const FencerTeamEntryShape = {
  members: z
    .array(FencerMemberSchema)
    .max(10)
    .nullable()
    .optional()
    .describe(
      'Équipe (binôme) : membres de l’équipe, le tireur porte le nom d’équipe ; null : effacés. Catégorie (moyenne des années de naissance) et sexe de l’équipe déduits quand ils ne sont pas donnés (docs/adr/0043)'
    ),
  level: z
    .number()
    .int()
    .min(1)
    .max(20)
    .nullable()
    .optional()
    .describe(
      'Niveau de l’équipe : indice (dès 1) dans les niveaux de la formule, du plus faible au plus fort'
    ),
  handicap: z.boolean().nullable().optional().describe('Marqueur « HANDI » de l’équipe'),
};

export const FencerSchema = z.object({
  id: z.string(),
  ref: z.number(),
  lastName: z.string(),
  firstName: z.string(),
  birthDate: z.string().nullable(),
  category: z.string().nullable(),
  gender: z.string(),
  nationality: z.string(),
  region: z.string().nullable(),
  department: z.string().nullable(),
  club: z.string().nullable(),
  license: z.string().nullable(),
  ranking: z.number().nullable(),
  handedness: z.enum(['R', 'L']).nullable(),
  status: z.string(),
  exclusionReason: z.string().nullable(),
  seedNumber: z.number().nullable(),
  initialRanking: z.number().nullable(),
  finalRanking: z.number().nullable(),
  members: z.array(FencerMemberOutSchema).nullable(),
  level: z.number().nullable(),
  handicap: z.boolean().nullable(),
  photo: z.string().nullable(),
});

/** Graine du tirage du tableau (docs/adr/0045) ; absente : tirée par le moteur */
export const TableauDrawSeed = z
  .number()
  .int()
  .min(0)
  .max(0xffffffff)
  .optional()
  .describe('Graine du tirage (0 à 2³² − 1) ; absente : tirée par le moteur');
/**
 * Tirage manuel saisi par le DT (docs/adr/0045 amendée le 2026-11-29) : qualifiés par
 * emplacement, exclusif de « seed » (invalid_draw)
 */
export const TableauManualOrder = z
  .array(Id)
  .min(2)
  .max(1024)
  .optional()
  .describe(
    'Tirage manuel saisi par le DT : identifiants de tous les qualifiés dans l’ordre tiré, emplacement 1 d’abord (manualOrder[k − 1] occupe l’emplacement k). Chacun reste dans son bloc (« draw.blocks » de l’aperçu) : paire ou groupe du mode, rangs placés et au-delà de drawUpTo fixes, ex aequo et non classés d’entrée dans leur bloc. Exclut « seed ». Refus : invalid_draw'
  );
/** Tirage rendu par generateTableau / generateTeamTableau, aperçu compris (docs/adr/0045) */
export const TableauDrawSummary = z.object({
  mode: z.enum(['strict', 'pairs', 'groups', 'random']),
  seed: z
    .number()
    .int()
    .optional()
    .describe('Graine du tirage par la machine ; absente : tirage manuel'),
  manual: z.literal(true).optional().describe('Tirage manuel saisi par le DT, sans graine'),
  blocks: z
    .array(z.object({ emplacements: z.array(z.number().int()), ids: z.array(z.string()) }))
    .describe(
      'Blocs de la saisie manuelle : emplacements (1 à N) et qualifiés qui se les partagent, dans l’ordre du placement strict ; couvrent tous les emplacements, un bloc d’un qualifié est fixe'
    ),
});
