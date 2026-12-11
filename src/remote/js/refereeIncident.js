/**
 * BPM - Escrime - Arbitre : correction du chrono et incidents (#2501, COMP-08). Sans DOM.
 * Servi en /js/refereeIncident.js (CSP 'self'). Règles pures, testées : l'état du match reste
 * celui du chronomètre et du serveur (aucun décompte concurrent ici).
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  /** Armes conventionnelles : boutons Modifier le chrono / Annuler / Incident (le sabre laser garde ses sorties) */
  const CONVENTIONAL_WEAPONS = ['E', 'F', 'S'];

  /** Motifs d'incident : les trois premiers suspendent le combat, « abandon » passe par le DT */
  const INTERRUPTION_MOTIVES = ['medical', 'material', 'other'];
  const INCIDENT_MOTIVES = [...INTERRUPTION_MOTIVES, 'abandon'];

  function isConventionalWeapon(weapon) {
    return CONVENTIONAL_WEAPONS.includes(weapon);
  }

  /**
   * Temps saisi (minutes, secondes, centièmes) en centièmes, ou refus.
   * Le temps ne peut dépasser la durée de la période en cours (minute supplémentaire comprise).
   * @param {{minutes: number|string, seconds: number|string, centis: number|string}} parts
   * @param {number} maxCs durée maximale de la période, en centièmes
   * @returns {{ok: true, cs: number} | {ok: false, reason: 'invalid'|'too_long'}}
   */
  function chronoFromParts(parts, maxCs) {
    // Champ vide ou non numérique : refusé (Number('') vaudrait 0)
    const num = v =>
      typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN;
    const m = num(parts?.minutes);
    const s = num(parts?.seconds);
    const c = parts?.centis === undefined ? 0 : num(parts.centis);
    const isInt = v => Number.isInteger(v) && v >= 0;
    if (!isInt(m) || !isInt(s) || !isInt(c)) return { ok: false, reason: 'invalid' };
    if (s > 59 || c > 99 || m > 99) return { ok: false, reason: 'invalid' };
    const cs = (m * 60 + s) * 100 + c;
    if (cs > maxCs) return { ok: false, reason: 'too_long' };
    return { ok: true, cs };
  }

  /** Découpe des centièmes restants en minutes, secondes, centièmes (pour la saisie préremplie) */
  function csToParts(cs) {
    const total = Math.max(0, Math.round(cs));
    return {
      minutes: Math.floor(total / 6000),
      seconds: Math.floor((total % 6000) / 100),
      centis: total % 100,
    };
  }

  /**
   * Détail transmis au DT pour un motif : « abandon » avec le côté du tireur concerné (A/B),
   * sinon le motif seul. Null si le motif ou le tireur est inconnu.
   */
  function incidentDetail(motive, fencerSide) {
    if (!INCIDENT_MOTIVES.includes(motive)) return null;
    if (motive === 'abandon')
      return fencerSide === 'A' || fencerSide === 'B' ? `abandon:${fencerSide}` : null;
    return motive;
  }

  const api = {
    CONVENTIONAL_WEAPONS,
    INTERRUPTION_MOTIVES,
    INCIDENT_MOTIVES,
    isConventionalWeapon,
    chronoFromParts,
    csToParts,
    incidentDetail,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeIncident = api;
})(typeof window !== 'undefined' ? window : undefined);
