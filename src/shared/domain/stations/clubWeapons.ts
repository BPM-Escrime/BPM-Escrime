/**
 * BPM - Escrime - Mode Club par arme (docs/adr/0054 § 3, amendée le 2026-12-16)
 * Règle pure : un compte limité à des armes (portée `weapon`) ne voit que les élèves, séances,
 * combats et matériels de ses armes et ceux sans arme précisée ; il n'écrit que dans ses armes.
 * L'adaptateur réseau appelle ces fonctions ; il ne porte aucune règle.
 */
import {
  canSeeClubMember,
  visibleClubWeapons,
  type ClubWeaponVisibility,
  type StationAccountV2,
} from './accountsV2';
import {
  choreographyWeapon,
  type ChoreographyDiscipline,
} from '../choreography/choreography.types';
import type { EffectiveAccount } from './roles';

/** Armes du Mode Club : armes de compétition et escrime artistique (« A ») */
export const CLUB_WEAPON_IDS = ['E', 'F', 'S', 'L', 'C', 'A'] as const;

/** Opérations qui touchent tout le club ou ses catalogues : refusées à un compte limité à des armes */
const CLUB_WIDE_OPERATIONS: ReadonlySet<string> = new Set([
  'createClub',
  'updateClubDetails',
  'deleteClub',
  'simulateClubSeason',
  'generateClubSessions',
  'cancelPlannedClubSessions',
  'importClubMembers',
  'importClubItems',
  'importClubExercises',
  // Arme dans le contenu du fichier, illisible ici (docs/adr/0027)
  'importChoreography',
  'updateChoreographyVocabulary',
  'importChoreographyVocabulary',
  // Import d'une compétition (docs/adr/0100) : touche tout le club
  'importClubCompetition',
  'getClubCompetitionImportPreview',
  'deleteClubCompetitionImport',
  'listClubCompetitionImports',
  'setClubInventoryLock',
  'createClubCategory',
  'renameClubCategory',
  'deleteClubCategory',
  'createClubBrand',
  'renameClubBrand',
  'deleteClubBrand',
  // Lectures dont les lignes ne portent pas d'arme (prêts, retours d'élèves) : non filtrables
  'listClubLoans',
  'listClubMemberFeedback',
]);
/** Lectures agrégées sur le club entier : exigent une arme visible dans l'entrée */
const CLUB_AGGREGATE_READS: ReadonlySet<string> = new Set([
  'getClubLeaderboard',
  'getClubMemberReport',
]);
/** Créations dont l'arme est obligatoire (vide = toutes les armes) */
const CLUB_WEAPON_REQUIRED: ReadonlySet<string> = new Set([
  'registerClubMember',
  'planClubSession',
  'planClubSessionSeries',
  'createClubBout',
  'registerClubCoach',
  'createClubExercise',
  'createChoreography',
]);
const CLUB_FILTERED: ReadonlySet<string> = new Set([
  'listClubMembers',
  'getClubMemberByCard',
  'listClubSessions',
  'getClubSession',
  'listClubBouts',
  'listClubItems',
  'listClubCoaches',
  'listClubExercises',
  'listChoreographies',
  'getChoreography',
]);

/**
 * Vrai si l'entrée vise une arme hors des portées du compte. Les opérations par identifiant sans
 * arme dans l'entrée ne se recontrôlent pas : l'identifiant ne se découvre que par les lectures filtrées.
 */
export function clubWeaponRefusal(
  name: string,
  input: unknown,
  visibility: ClubWeaponVisibility
): boolean {
  if (visibility === 'all') return false;
  if (CLUB_WIDE_OPERATIONS.has(name)) return true;
  const root = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const details =
    root.details && typeof root.details === 'object'
      ? (root.details as Record<string, unknown>)
      : {};
  const weapons: string[] = [];
  // Chorégraphie : l'arme est celle de la discipline du document (docs/adr/0027)
  const document = root.document as { discipline?: unknown } | undefined;
  if (typeof document?.discipline === 'string') {
    weapons.push(choreographyWeapon(document.discipline as ChoreographyDiscipline));
  }
  for (const src of [root, details]) {
    if (typeof src.weapon === 'string') weapons.push(src.weapon);
    if (Array.isArray(src.weapons)) {
      for (const w of src.weapons) if (typeof w === 'string') weapons.push(w);
    }
  }
  if ((CLUB_AGGREGATE_READS.has(name) || CLUB_WEAPON_REQUIRED.has(name)) && weapons.length === 0) {
    return true;
  }
  return weapons.some(w => !visibility.has(w));
}

const weaponsOf = (row: unknown): string[] => {
  if (!row || typeof row !== 'object') return [];
  const r = row as { weapon?: unknown; weapons?: unknown };
  const out: string[] = Array.isArray(r.weapons)
    ? r.weapons.filter((w): w is string => typeof w === 'string')
    : [];
  if (typeof r.weapon === 'string') out.push(r.weapon);
  return out;
};

/** Sortie d'une lecture du Club filtrée aux armes du compte (liste : lignes visibles ; fiche : null) */
export function filterClubData(
  name: string,
  data: unknown,
  visibility: ClubWeaponVisibility
): unknown {
  if (visibility === 'all' || !CLUB_FILTERED.has(name)) return data;
  const visible = (row: unknown) => canSeeClubMember(visibility, weaponsOf(row));
  if (Array.isArray(data)) return data.filter(visible);
  if (data && typeof data === 'object' && !visible(data)) return null;
  return data;
}

/**
 * Refus d'un compte limité à des armes pour une opération du Club : toutes ses armes retirées
 * (§ 4), ou entrée hors de ses armes. Faux pour un compte sans portée d'arme.
 */
export function clubWeaponDenied(
  account: StationAccountV2,
  effective: EffectiveAccount,
  name: string,
  input: unknown,
  write: boolean
): boolean {
  if (!effective.grants.some(g => g.scope.type === 'weapon')) return false;
  const visibility = visibleClubWeapons(account, write ? 'club:write' : 'club:read');
  // Toutes les armes retirées : le compte limité ne sert aucune arme
  if (visibility !== 'all' && visibility.size === 0) return true;
  return clubWeaponRefusal(name, input, visibility);
}

/** Compte pour la décision de droit : une permission du Club sur une arme vaut sur le poste (les armes sont contrôlées par clubWeaponDenied) */
export function clubDecisionAccount(effective: EffectiveAccount): EffectiveAccount {
  return {
    ...effective,
    grants: effective.grants.map(g =>
      g.scope.type === 'weapon' ? { ...g, scope: { type: 'station' as const } } : g
    ),
  };
}
