/**
 * BPM - Escrime - En-tête de colonne triable (RGAA 7.1 / 5.7, #2471)
 * Le tri passe par un vrai bouton (clavier, nom accessible) ; l'en-tête porte aria-sort.
 * Licensed under GPL-3.0
 */
import React from 'react';

/** Valeur d'aria-sort de l'en-tête : colonne triée ou non */
export const sortAria = (active: boolean, asc: boolean): 'ascending' | 'descending' | undefined =>
  active ? (asc ? 'ascending' : 'descending') : undefined;

interface SortButtonProps {
  active: boolean;
  asc: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

/** Bouton de tri placé dans un <th> ; flèche décorative, le sens est donné par aria-sort */
export const SortButton: React.FC<SortButtonProps> = ({ active, asc, onClick, children }) => (
  <button type="button" className="th-sort-btn" onClick={onClick}>
    {children}
    {active && <span aria-hidden="true">{asc ? ' ▲' : ' ▼'}</span>}
  </button>
);

export default SortButton;
