/**
 * BPM - Escrime - Comptes du multi-poste (#1982, docs/adr/0029, lot 3)
 * Identifiant, rôle proposé à la création, épreuves désignées. Règle pure : le hachage du mot
 * de passe et le fichier du poste sont dans src/main/stationAccounts.ts.
 * Licensed under GPL-3.0
 */
import type { StationRole } from './roles';
import type { StationAccountV2 } from './accountsV2';

/** Rôles qu'on peut créer : tous les rôles système (ADR-0054 § 6, ADR-0029 « Comptes ») */
export const CREATABLE_ROLES: readonly StationRole[] = [
  'admin',
  'dayDirector',
  'competitionDirector',
  'assistant',
  'checkIn',
  'clubManager',
  'referee',
  'public',
];

/** Identifiant libre : lettres, chiffres, espace, point, tiret, souligné ; 2 à 40 caractères */
const LOGIN_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{1,39}$/u;

/** Forme comparée des identifiants : sans espaces de bord, casse ignorée */
export function normalizeLogin(login: string): string {
  return login.trim().normalize('NFC').toLocaleLowerCase('fr');
}

export function isValidLogin(login: string): boolean {
  return LOGIN_PATTERN.test(login.trim().normalize('NFC'));
}

/** Compte du poste, sans son mot de passe (ce qui sort du moteur) */
export interface StationAccountView extends StationAccountV2 {
  login: string;
  createdAt: string;
  updatedAt: string;
}

/** Épreuves désignées sans doublon ni vide ; liste vide = toutes les épreuves du poste serveur */
export function cleanCompetitionIds(ids: readonly string[] | undefined): string[] {
  return [...new Set((ids ?? []).map(id => id.trim()).filter(Boolean))];
}
