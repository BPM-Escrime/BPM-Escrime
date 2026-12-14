/**
 * Textes de la page /login du poste en --server (ADR-0060 lot 5). Français et anglais ;
 * les autres langues du navigateur reprennent l'anglais.
 * Licensed under GPL-3.0
 */
export type LoginMessageKey =
  | 'title'
  | 'submit'
  | 'changeTitle'
  | 'changeHint'
  | 'invalid'
  | 'limited'
  | 'closed'
  | 'mismatch'
  | 'unreachable'
  | 'changed';

const FR: Record<LoginMessageKey, string> = {
  title: 'Connexion au poste',
  submit: 'Se connecter',
  changeTitle: 'Changer le mot de passe',
  changeHint:
    'Le compte initial utilise le mot de passe par défaut. Choisissez un nouveau mot de passe pour continuer.',
  invalid: 'Identifiant ou mot de passe incorrect.',
  limited: 'Trop de tentatives. Réessayez plus tard.',
  closed: 'Aucun compte sur ce poste.',
  mismatch: 'Les deux mots de passe ne correspondent pas.',
  unreachable: 'Le poste ne répond pas.',
  changed: 'Mot de passe changé. Connexion…',
};

const EN: Record<LoginMessageKey, string> = {
  title: 'Sign in to the station',
  submit: 'Sign in',
  changeTitle: 'Change the password',
  changeHint: 'The initial account uses the default password. Choose a new password to continue.',
  invalid: 'Wrong login or password.',
  limited: 'Too many attempts. Try again later.',
  closed: 'No account on this station.',
  mismatch: 'The two passwords do not match.',
  unreachable: 'The station does not answer.',
  changed: 'Password changed. Signing in…',
};

/** Textes selon la langue du navigateur (fr, sinon en) */
export function loginMessages(language: string | undefined): Record<LoginMessageKey, string> {
  return (language ?? '').toLowerCase().startsWith('fr') ? FR : EN;
}
