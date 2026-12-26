/**
 * BPM - Escrime - Vocabulaire ASL-FFE proposé par défaut (docs/adr/0027 § 6). Le mouvement garde
 * son texte libre : la liste ne fait que proposer.
 * Repris d'OptionsMouvements.csv de l'« Éditeur de Projet Chorégraphique » de viickel
 * (https://github.com/viickel/Editeur-Chor-graphique-ASL-FFE, GPL-3.0), avec l'accord de son auteur.
 * Listes d'escrime artistique : modèle FFE « Rédaction des combats en escrime artistique »
 * (version 1.0e, ffescrime.fr).
 * Licensed under GPL-3.0
 */
import type { ChoreographyDiscipline } from './choreography.types';

export const ASL_TECHNIQUES: readonly string[] = [
  'Amputer',
  'Attaque',
  "Attaque du Faucon (l')",
  'Attaque latérale',
  'Balayage (le)',
  'Blocage avec la main',
  'Brisé',
  'Chasse (la)',
  'Coulé',
  'Coup de genou',
  'Coup de pied',
  'Coup de pied latéral',
  'Coup de poing',
  'Coup de pommeau',
  'Coup de tête',
  'Couper en biais ou horizontalement le torse',
  'Couronné',
  'Danse de lame (la)',
  'Décapitation',
  'Désarmer',
  'Détruire l’arme',
  'Développement',
  "Écharpe d'honneur (l')",
  'Éclipse d’orbite',
  'Écraser de lame',
  'Enchaînement offensif de rotations frontales',
  'Enchaînement offensif de rotations horizontales',
  'Enchaînement offensif de rotations sagittales',
  'Enroulement',
  'Envelopper la lame',
  'Éruption solaire',
  "Éruption solaire (l')",
  'Esquive',
  'Estoc',
  'Feinte',
  'Feuille morte',
  'Flèche',
  'Frapper les tempes',
  'Froissement',
  'Halo',
  'Halo ou 3e orbite à droite / à gauche',
  'Lever le rideau',
  'Nuée de Lames',
  'Orbite',
  'Orbite ascendante',
  'Orbite descendante',
  'Orbite horizontale',
  'Orbite majeure',
  'Orbite mineure',
  'Orbite seule',
  'Parade',
  'Parade Zenith',
  'Parade du bras',
  'Parade en croix',
  'Parade horizontale',
  'Parade inversée',
  'Parade Nadir',
  'Parade verticale',
  'Passage sous la lame',
  'Prise de lame',
  'Revers du poing',
  'Trancher',
];

export const ASL_FOOTWORK: readonly string[] = [
  'Appel',
  'Balestra',
  'Bond arrière',
  'Bond avant',
  'Bond en croissant de lune',
  'Butterfly',
  'Contre Volte arrière',
  'Contre Volte avant',
  'Demi fente',
  'Déplacement en croisant arrière',
  'Déplacement en croisant de face',
  'Double inquartata',
  'Esquive',
  'Esquive arrière',
  'Esquive latérale',
  'Esquive partielle de la jambe',
  "Esquive partielle vers l'arrière",
  'Esquive partielle vers le bas',
  'Esquive sautée',
  'Fente',
  'Feuille morte',
  'Glissade avant',
  'Glissement arrière',
  'Glissement avant',
  'Grand recul',
  'Grande avancée',
  'Grande avancée marquée',
  'Inquartata',
  'Pas chassé',
  'Pas croisé arrière',
  'Pas croisé avant',
  'Retrait sur la jambe arrière',
  'Roue',
  'Roulade',
  'Saut du Croissant de lune',
  'Saut en Pleine Lune',
  'Volte',
  'Volte arrière',
  'Volte avant',
  'Volte sautée arrière',
];

export const ASL_ZONES: readonly string[] = [
  'Zone 1',
  'Zone 2',
  'Zone 3',
  'Zone 4',
  'Zone 5',
  'Zone 6',
  'Zone 1-2',
  'Zone 1-3',
  'Zone 2-6',
  'Zone 3-5',
];

export const FFE_OFFENSIVES: readonly string[] = [
  'Coup de pointe',
  'Tranché',
  'Tranché intérieur',
  'Tranché extérieur',
  'Couronné',
  'Couronné revers',
  'Moulinet intérieur',
  'Moulinet extérieur',
  'Brisé intérieur',
  'Brisé extérieur',
  'Moulinet intérieur inversé',
  'Moulinet extérieur inversé',
  'Brisé intérieur inversé',
  'Brisé extérieur inversé',
  'Dégagement par …',
  'Coupé par …',
  'Enrobement',
  'Terrassement',
  'Banderole',
  'Pression (Jeté)',
];

export const FFE_DEFENSIVES: readonly string[] = [
  'Parade directe',
  'Parade en cédant',
  'Parade circulaire',
  'Parade semi-circulaire',
  'Esquive en sautant',
  'Esquive basse',
  'Esquive latérale intérieure',
  'Esquive latérale extérieure',
  'Esquive arrière',
  'Parade dague directe',
  'Parade dague circulaire',
  'Parade dague semi-circulaire',
  'Parade bouclier',
  'Parade cape',
  'Parade de main',
  'Déséquilibre',
  'Ramassé',
  'Invitation',
  'Parade en croix',
  'Parade en double',
];

export const FFE_FOOTWORK: readonly string[] = [
  'Marche',
  'Demi-Marche',
  'Retraite',
  'Demi-Retraite',
  'Déplacement latéral interne',
  'Déplacement latéral externe',
  'Passe avant',
  'Demi-Passe avant',
  'Passe arrière',
  'Demi-Passe arrière',
  'Changement de garde avant',
  'Changement de garde arrière',
  'Fente',
  'Redoublement de fente',
  "Retour en garde vers l'avant",
  "Retour en garde vers l'arrière",
  'Balestra',
  'Bond avant',
  'Bond arrière',
  'Flèche',
  'Volte avant',
  'Contre-Volte avant',
  'Volte arrière',
  'Contre-Volte arrière',
  'Demi-Volte avant interne',
  'Demi-Volte arrière interne',
  'Demi-Volte avant externe',
  'Demi-Volte arrière externe',
  'Quart de Volte avant interne',
  'Quart de Volte arrière interne',
  'Quart de Volte avant externe',
  'Quart de Volte arrière externe',
  'Appel de pied avant',
  'Appel de pied arrière',
  'Fente inversée',
];

export const FFE_TARGETS: readonly string[] = [
  'Tête',
  'Figure',
  'Visage',
  'Épaule',
  'Poitrine',
  'Flanc',
  'Ventre',
  'Cuisse',
  'Tibia',
  'Pied',
];

/** Listes proposées à la saisie selon la discipline (docs/adr/0027 § 6) */
export function defaultVocabulary(discipline: ChoreographyDiscipline): {
  technique: readonly string[];
  footwork: readonly string[];
  zone: readonly string[];
} {
  return discipline === 'artistic'
    ? {
        technique: [...FFE_OFFENSIVES, ...FFE_DEFENSIVES],
        footwork: FFE_FOOTWORK,
        zone: FFE_TARGETS,
      }
    : { technique: ASL_TECHNIQUES, footwork: ASL_FOOTWORK, zone: ASL_ZONES };
}

const DEFENSIVE_START = /^(parade|esquive|déséquilibre|ramassé|invitation)/i;

/** Colonne de la feuille FFE : défensive si le terme est une défense ou le mouvement une réaction */
export function isDefensive(technique: string, role?: 'action' | 'reaction'): boolean {
  return role === 'reaction' || DEFENSIVE_START.test(technique.trim());
}
