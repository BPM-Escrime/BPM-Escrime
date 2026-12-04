/**
 * BPM - Escrime - Mise en page de l'arbre du tableau d'équipes (vue, #2381)
 * Pixels seulement : colonnes de largeur fixe (pas de mesure du DOM), cartes centrées sur
 * leurs créneaux comme l'arbre individuel (tableauLayout.ts), connecteurs en coude.
 * Qui occupe une case (exempt, vainqueur, case en attente) : src/shared/domain/teams
 * (resolveTeamTableauSlot, resolveTeamTableauOccupants).
 * Licensed under GPL-3.0
 */

/** Hauteur d'une carte de rencontre : bandeau (code, état, relais) + deux équipes */
export const TEAM_CARD_HEIGHT = 112;
/** Créneau de la première colonne : carte + marge */
export const TEAM_SLOT_HEIGHT = TEAM_CARD_HEIGHT + 24;
export const TEAM_COL_WIDTH = 236;
export const TEAM_COL_GAP = 44;
/** Écart entre la finale et la petite finale, place du titre compris */
export const TEAM_THIRD_PLACE_GAP = 40;

/** Tours d'un tableau de taille `size`, du premier (size/2 rencontres) à la finale (1) */
export function treeRounds(size: number): number[] {
  const list: number[] = [];
  for (let r = size / 2; r >= 1; r /= 2) list.push(r);
  return list;
}

/** Abscisse de la colonne du tour `round` */
export function columnLeft(size: number, round: number): number {
  return treeRounds(size).indexOf(round) * (TEAM_COL_WIDTH + TEAM_COL_GAP);
}

/** Ordonnée du haut de la carte (tour = nombre de rencontres, position depuis 0) */
export function cardTop(size: number, round: number, position: number): number {
  const slots = size / 2 / round; // créneaux de la première colonne couverts
  return (position + 0.5) * slots * TEAM_SLOT_HEIGHT - TEAM_CARD_HEIGHT / 2;
}

export interface TreeBox {
  width: number;
  height: number;
  /** Haut de la petite finale, dans la colonne de la finale (si demandée) */
  thirdPlaceTop: number | null;
}

/** Encombrement de l'arbre ; petite finale sous la finale, dans sa colonne */
export function treeBox(size: number, withThirdPlace: boolean): TreeBox {
  const cols = treeRounds(size).length;
  const base = (size / 2) * TEAM_SLOT_HEIGHT;
  const thirdPlaceTop = withThirdPlace
    ? cardTop(size, 1, 0) + TEAM_CARD_HEIGHT + TEAM_THIRD_PLACE_GAP
    : null;
  const height =
    thirdPlaceTop === null ? base : Math.max(base, thirdPlaceTop + TEAM_CARD_HEIGHT + 12);
  return { width: cols * TEAM_COL_WIDTH + (cols - 1) * TEAM_COL_GAP, height, thirdPlaceTop };
}

export interface TreeConnector {
  key: string;
  d: string;
  /** Branche jouée : la case d'origine a un vainqueur ou un exempt */
  decided: boolean;
}

/**
 * Connecteurs en coude, de chaque case vers la case du tour suivant ; `decided(round, pos)` :
 * la case a donné son équipe ; `visible(round, pos)` : la case est dessinée (branche vide : non)
 */
export function treeConnectors(
  size: number,
  decided: (round: number, position: number) => boolean,
  visible: (round: number, position: number) => boolean
): TreeConnector[] {
  const out: TreeConnector[] = [];
  for (const round of treeRounds(size)) {
    if (round === 1) continue;
    for (let position = 0; position < round; position++) {
      if (!visible(round, position)) continue;
      const parent = Math.floor(position / 2);
      const x1 = columnLeft(size, round) + TEAM_COL_WIDTH;
      const x2 = columnLeft(size, round / 2);
      const midX = (x1 + x2) / 2;
      const y1 = cardTop(size, round, position) + TEAM_CARD_HEIGHT / 2;
      const y2 = cardTop(size, round / 2, parent) + TEAM_CARD_HEIGHT / 2;
      out.push({
        key: `${round}-${position}`,
        d: `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`,
        decided: decided(round, position),
      });
    }
  }
  return out;
}
