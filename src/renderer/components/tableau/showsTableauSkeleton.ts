/**
 * BPM - Escrime - Écrans du tableau provisoire (docs/adr/0125 §3) : pointage, poules et
 * classement, épreuve individuelle à élimination directe, tant qu'aucun tableau n'est construit.
 * Licensed under GPL-3.0
 */
export function showsTableauSkeleton(view: {
  currentPhase: string;
  hasDirectElimination: boolean;
  isTeamEvent: boolean;
  split: boolean;
  tableauBuilt: boolean;
}): boolean {
  return (
    ['checkin', 'pools', 'ranking'].includes(view.currentPhase) &&
    view.hasDirectElimination &&
    !view.isTeamEvent &&
    !view.split &&
    !view.tableauBuilt
  );
}
