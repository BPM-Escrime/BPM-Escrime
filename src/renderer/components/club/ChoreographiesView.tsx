/**
 * BPM - Escrime - Outil « Chorégraphies » (#3033, docs/adr/0123) : la bibliothèque du poste et
 * l'éditeur, sans compétition ni club.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { ClubChoreographiesPanel } from './ClubChoreographiesPanel';

const ChoreographiesView: React.FC = () => (
  <div className="club-view">
    <ClubChoreographiesPanel clubId={null} />
  </div>
);

export default ChoreographiesView;
