/**
 * BPM - Escrime - Couleur d'un combattant d'une chorégraphie : palette de l'éditeur ASL-FFE
 * (viickel/Editeur-Chor-graphique-ASL-FFE, GPL-3.0), attribuée au rang de l'identifiant.
 * La palette n'est pas écrite ; une tenue choisie (`look.suit`, docs/adr/0123) la remplace en scène.
 * Licensed under GPL-3.0
 */
export interface FighterColor {
  /** Rang dans la palette (classe CSS `choreo-color-N`) */
  index: number;
  /** En-tête, mannequin, pastille (texte blanc lisible) */
  main: string;
  /** Fond clair d'une case, avec `text` */
  soft: string;
  text: string;
}

const PALETTE: readonly Omit<FighterColor, 'index'>[] = [
  { main: '#2E86C1', soft: '#D6EAF8', text: '#1A5276' },
  { main: '#1E8449', soft: '#D5F5E3', text: '#145A32' },
  { main: '#CB4335', soft: '#FDEDEC', text: '#7B241C' },
  { main: '#B7950B', soft: '#FEF9E7', text: '#7D6608' },
  { main: '#7D3C98', soft: '#F4ECF7', text: '#4A235A' },
  { main: '#CA6F1E', soft: '#FDEBD0', text: '#784212' },
  { main: '#117A65', soft: '#E8F8F5', text: '#0E6655' },
  { main: '#616A6B', soft: '#F2F3F4', text: '#2C3E50' },
];

/** Couleur du combattant `id` ; undefined : il n'est pas du document (cible vide) */
export function fighterColor(
  fighters: readonly { id: number }[],
  id: number
): FighterColor | undefined {
  if (!fighters.some(f => f.id === id)) return undefined;
  const index = fighters.filter(f => f.id < id).length % PALETTE.length;
  return { index, ...PALETTE[index] };
}

/** Couleur d'un combattant en scène : sa tenue choisie, sinon la palette */
export function suitColor(
  fighters: readonly { id: number; look?: { suit?: string } }[],
  id: number
): string | undefined {
  return fighters.find(f => f.id === id)?.look?.suit ?? fighterColor(fighters, id)?.main;
}
