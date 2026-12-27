/**
 * BPM - Escrime - Paramétrage global du poste et salles (#1880, lot 0)
 * Données du poste et de la salle, pas d'une épreuve : lues par l'écran, le mode
 * --headless et le serveur MCP depuis la base (table app_settings, venues, venue_strips).
 * Licensed under GPL-3.0
 */

import {
  DEFAULT_DURATION_CONFIG,
  validateDurationConfig,
  type MatchDurationConfig,
} from '../domain/durations/matchDurations';
import { validatePersonalTemplates, type FormulaTemplate } from '../domain/formula/formulaTemplate';

// Constantes légères dans appSettingsLegacy.ts : l'écran les lit au démarrage sans charger le
// domaine des formules (budget check:bundle-size, #2405). Réexportées ici pour les autres appelants.
export { LEGACY_LOCAL_STORAGE_KEYS, MAX_LOGO_LIBRARY, MAX_LOGO_NAME } from './appSettingsLegacy';

/** Paramètres du poste, clé → type de la valeur */
export interface AppSettings {
  /** Langue de l'interface (fr, en, de, zh-HK…) */
  language: string;
  /** Thème de l'interface */
  theme: string;
  /** Logo des documents (data URL image) ; null = aucun */
  logo: string | null;
  /** Serveur distant en HTTPS */
  remoteHttps: boolean;
  /** Interface d'écoute du serveur distant (0.0.0.0 = toutes) */
  remoteInterface: string;
  /**
   * Dossiers que l'agent (MCP) peut lire et où il peut écrire des exports ; vide = Documents,
   * Téléchargements et Bureau. Non modifiable par l'agent.
   */
  agentFolders: string[];
  /** Économie d'encre à l'impression : fonds retirés, texte et traits en noir (PDF compris) */
  inkSaving: boolean;
  /**
   * Feuilles de match du tableau (#2493) : seuls les matchs sans résultat validé sont proposés à
   * l'impression et à l'export PDF. Activé par défaut ; éteint, tous les matchs disputables.
   */
  printPendingMatchesOnly: boolean;
  /**
   * Animation de la salve (Sabre Laser, entraînement et Mode Club) sur la tablette arbitre et
   * l'écran d'arène. Activée par défaut ; éteinte, la salve est comptée sans animation.
   */
  salveAnimation: boolean;
  /**
   * Gâteau d'anniversaire du Mode Club (#2681) : membres dont l'anniversaire est à ± 3 jours,
   * sur l'en-tête, l'annuaire et les cartes de clubs. Activé par défaut ; éteint, rien n'est affiché.
   */
  clubBirthdayCake: boolean;
  /**
   * Contre-attaque (Sabre Laser d'entraînement et Mode Club) : bouton « CA » sur chaque tireur de la
   * tablette arbitre, +1 point et retrait par appui long. Éteinte par défaut.
   */
  laserCounterAttack: boolean;
  /**
   * Salve (Sabre Laser d'entraînement et Mode Club) : bouton Salve sur la tablette arbitre.
   * Activée par défaut ; éteinte, le bouton disparaît (le compte des salves déjà saisies reste).
   */
  laserSalve: boolean;
  /** Contre-attaque en compétition (docs/adr/0056, amendement). Éteinte par défaut */
  laserCounterAttackCompetition: boolean;
  /** Salve en compétition, comptée sur le match (docs/adr/0056, amendement). Éteinte par défaut */
  laserSalveCompetition: boolean;
  /**
   * Correction d'un carton par l'arbitre (docs/adr/0104 § 8), toutes armes et saisies distantes :
   * appui long sur la tablette. Activée par défaut ; vérifiée par le serveur distant.
   */
  cardCorrection: boolean;
  /**
   * Nouvelle interface de formule (aperçu, #2013 D13, docs/adr/0032) : lu par l'écran seulement,
   * jamais par le moteur ni le MCP. Activé par défaut depuis le 2026-11-29 (#2397, ADR-0032
   * amendée) ; le désactiver rend l'ancienne interface. Retiré à la sortie de la 3.0.
   */
  formulaPreview: boolean;
  /**
   * Mode expert de l'éditeur de formule (#2013 F2, docs/adr/0041) : scission, Tour Quest, tableau
   * arrêté et réglages avancés. Éteint par défaut ; ne change que ce que l'éditeur propose (une
   * formule reste valide quel que soit le mode). Distinct du réglage d'épreuve `expertMode`
   * (pistes, arbitres).
   */
  formulaExpert: boolean;
  /**
   * Mode développeur (#2378) : outils de démonstration, de test et de formation, cachés en
   * compétition. Éteint par défaut. Donne, sur l'écran, le remplissage automatique des scores
   * (poule et tableau) et, sur la tablette d'arbitre (lu via /api/session), le bouton « Match
   * précédent ». Ne change aucune règle : le moteur et le MCP l'ignorent.
   */
  developerMode: boolean;
  /**
   * Onglet Salle (docs/adr/0067) : pastille rouge « blocage » (phase finie non enchaînée, piste
   * libre avec du travail en attente, match chargé sans touche). Activée par défaut.
   */
  dayBlockedAlert: boolean;
  /** Seuil de la pastille rouge, en minutes (1 à 120, défaut 10) */
  dayBlockedMinutes: number;
  /** Repos entre deux tours d'une épreuve, en minutes (0 à 60, défaut 10), planificateur de la
   * journée (docs/adr/0069 §4) */
  dayRestMinutes: number;
  /** Seuil de l'orange et du bandeau « Publier » du plan publié, en minutes (1 à 120, défaut 15,
   * docs/adr/0079 §7) */
  dayLateMinutes: number;
  /** Rôle présélectionné à la création d'un compte du poste serveur (ADR-0096 § 2) : jamais
   * `admin` ; ne donne aucun droit tout seul (défaut `assistant`) */
  defaultAccountRole: string;
  /** Durées de match : réglages du DT, historique du poste, changement de piste (#1965) */
  matchDurations: MatchDurationConfig;
  /**
   * Modèles de formule personnels du poste (docs/adr/0033) : lus et écrits par
   * listFormulaTemplates, saveFormulaTemplate et deleteFormulaTemplate seulement
   */
  formulaTemplates: FormulaTemplate[];
}

export type AppSettingKey = keyof AppSettings;

/** Valeurs par défaut du code (dernier niveau de résolution) */
export const APP_SETTINGS_DEFAULTS: Readonly<AppSettings> = Object.freeze({
  language: 'fr',
  theme: 'default',
  logo: null,
  remoteHttps: true,
  remoteInterface: '0.0.0.0',
  agentFolders: [],
  inkSaving: false,
  printPendingMatchesOnly: true,
  salveAnimation: true,
  clubBirthdayCake: true,
  laserCounterAttack: false,
  laserSalve: true,
  laserCounterAttackCompetition: false,
  laserSalveCompetition: false,
  cardCorrection: true,
  formulaPreview: true,
  formulaExpert: false,
  developerMode: false,
  dayBlockedAlert: true,
  dayBlockedMinutes: 10,
  dayRestMinutes: 10,
  dayLateMinutes: 15,
  defaultAccountRole: 'assistant',
  matchDurations: DEFAULT_DURATION_CONFIG,
  formulaTemplates: [],
});

export const APP_SETTING_KEYS = Object.keys(APP_SETTINGS_DEFAULTS) as AppSettingKey[];

/** Taille max du logo (data URL), alignée sur l'import de logo des Paramètres */
export const MAX_LOGO_CHARS = 4 * 1024 * 1024;

/** Logo de la bibliothèque du poste : le logo actif est `AppSettings.logo` (docs/adr/0022) */
export interface LogoLibraryEntry {
  id: string;
  name: string;
  /** data URL `data:image/…` */
  data: string;
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/**
 * Valide et normalise la valeur d'un paramètre.
 * Lève une erreur explicite si la valeur ne respecte pas le schéma de la clé.
 */
export function validateAppSetting<K extends AppSettingKey>(
  key: K,
  value: unknown
): AppSettings[K] {
  const fail = (expected: string): never => {
    throw new Error(`Paramètre ${key} invalide : ${expected} attendu`);
  };
  switch (key) {
    case 'language':
      if (typeof value !== 'string' || !/^[a-z]{2}(-[A-Z]{2})?$/.test(value))
        fail('code de langue');
      return value as AppSettings[K];
    case 'theme':
      if (typeof value !== 'string' || !value.trim() || value.length > 64) fail('nom de thème');
      return (value as string).trim() as AppSettings[K];
    case 'logo':
      if (value === null || value === '') return null as AppSettings[K];
      if (
        typeof value !== 'string' ||
        !/^data:image\/[a-z0-9.+-]+;base64,/i.test(value) ||
        value.length > MAX_LOGO_CHARS
      )
        fail('image en data URL (4 Mo max) ou null');
      return value as AppSettings[K];
    case 'remoteHttps':
      if (typeof value !== 'boolean') fail('booléen');
      return value as AppSettings[K];
    case 'remoteInterface':
      if (typeof value !== 'string' || !IPV4.test(value)) fail('adresse IPv4');
      return value as AppSettings[K];
    case 'inkSaving':
    case 'printPendingMatchesOnly':
    case 'salveAnimation':
    case 'clubBirthdayCake':
    case 'laserCounterAttack':
    case 'laserSalve':
    case 'laserCounterAttackCompetition':
    case 'laserSalveCompetition':
    case 'cardCorrection':
    case 'formulaPreview':
    case 'formulaExpert':
    case 'developerMode':
    case 'dayBlockedAlert':
      if (typeof value !== 'boolean') fail('booléen');
      return value as AppSettings[K];
    case 'dayBlockedMinutes':
    case 'dayLateMinutes':
      if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 120)
        fail('entier de 1 à 120');
      return value as AppSettings[K];
    case 'dayRestMinutes':
      if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 60)
        fail('entier de 0 à 60');
      return value as AppSettings[K];
    case 'defaultAccountRole':
      if (typeof value !== 'string' || !value.trim() || value.length > 64)
        fail('identifiant de rôle');
      return (value as string).trim() as AppSettings[K];
    case 'matchDurations':
      return validateDurationConfig(value) as AppSettings[K];
    case 'formulaTemplates':
      try {
        return validatePersonalTemplates(value) as AppSettings[K];
      } catch (e) {
        return fail(`liste de modèles de formule (${(e as Error).message})`);
      }
    case 'agentFolders':
      if (
        !Array.isArray(value) ||
        value.length > 20 ||
        !value.every(
          v =>
            typeof v === 'string' &&
            v.length <= 1024 &&
            !v.includes('\0') &&
            (v.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(v) || v.startsWith('\\\\'))
        )
      )
        fail('liste de chemins absolus (20 max)');
      return [...new Set(value as string[])] as AppSettings[K];
    default:
      throw new Error(`Paramètre inconnu : ${String(key)}`);
  }
}

/** Convertit une valeur brute de localStorage vers le type du paramètre (null = ignorée) */
export function fromLegacyStorage(key: AppSettingKey, raw: string | null): unknown {
  if (raw === null) return key === 'logo' ? null : undefined;
  if (key === 'remoteHttps') return raw !== 'false';
  return raw;
}

import type { StripDevice } from './stripDevice';

// ─── Salles ────────────────────────────────────────────────────────────────

/** Piste d'une salle */
export interface VenueStrip {
  /** Numéro de piste (1…n) */
  number: number;
  /** Libellé affiché (« Piste bleue ») ; absent = « Piste n » */
  label?: string;
  /**
   * Appareil de piste déclaré sur la piste (docs/adr/0023) : Cyrano ou OPP2. Absent à
   * l'enregistrement : appareil déjà déclaré gardé ; null : appareil retiré.
   */
  deviceConfig?: StripDevice | null;
}

/** Salle : déclarée une fois, reprise par la journée, la séance club, le serveur distant et Cyrano */
export interface Venue {
  id: string;
  name: string;
  isDefault: boolean;
  strips: VenueStrip[];
  createdAt: string;
  updatedAt: string;
}

export interface VenueInput {
  /** Absent = création */
  id?: string;
  name: string;
  /** Nombre de pistes (numérotées 1…n) si `strips` est absent */
  stripCount?: number;
  strips?: VenueStrip[];
  isDefault?: boolean;
}

export const MAX_VENUE_STRIPS = 100;
