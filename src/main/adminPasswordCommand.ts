/**
 * Commandes du paquet pour le mot de passe `admin` de l'image Raspberry Pi (docs/adr/0075 § 2 à 4) :
 * `--init-admin-password` (premier démarrage seulement) et `--reset-admin-password` (shell root).
 * Le mot de passe n'est écrit que sur la sortie standard, une fois : jamais dans un journal.
 */
import { randomBytes } from 'crypto';
import {
  adminPasswordExitCode,
  generateInitialPassword,
  shouldShowPassword,
  type AdminPasswordOutcome,
  type RandomBytes,
} from '../shared/domain/stations/initialPassword';
import type { StationAccounts } from './stationAccounts';

export interface AdminPasswordDeps {
  accounts: Pick<StationAccounts, 'setAdminPassword'>;
  /** Hasard cryptographique : injecté pour les tests */
  random?: RandomBytes;
  /** Sortie standard : seul canal du mot de passe */
  out: (text: string) => void;
  /** Sortie d'erreur : jamais le mot de passe */
  err: (text: string) => void;
  /** Poste de l'image Raspberry Pi (BPM_ESCRIME_IMAGE=1) : seul cas où `admin` est créé ici */
  image: boolean;
}

/** Libellés (français, comme le reste du poste) : le mot de passe est dans la seule ligne `out` */
const MESSAGES = {
  created:
    'Compte admin créé. Mot de passe initial (affiché une seule fois, à changer à la première connexion) :',
  reset:
    'Mot de passe admin réinitialisé (affiché une seule fois, à changer à la première connexion) :',
} as const;

export function runAdminPasswordCommand(
  mode: 'init' | 'reset',
  deps: AdminPasswordDeps
): { outcome: AdminPasswordOutcome; exitCode: 0 | 1 } {
  // Hors image, ADR-0060 interdit de créer le compte initial en dehors de --server
  if (!deps.image) {
    deps.err("Commande réservée à l'image Raspberry Pi (BPM_ESCRIME_IMAGE=1).\n");
    return { outcome: 'refused', exitCode: 1 };
  }
  const password = generateInitialPassword(deps.random ?? randomBytes);
  const outcome = deps.accounts.setAdminPassword(password, mode);
  if (shouldShowPassword(outcome)) {
    deps.out(`${MESSAGES[outcome as 'created' | 'reset']}\n${password}\n`);
  } else if (outcome === 'refused') {
    deps.err(
      mode === 'reset'
        ? 'Réinitialisation refusée : le fichier des comptes est illisible, ou un autre compte existe sans compte admin.\n'
        : 'Création du compte admin refusée : le fichier des comptes est illisible.\n'
    );
  }
  return { outcome, exitCode: adminPasswordExitCode(outcome) };
}
