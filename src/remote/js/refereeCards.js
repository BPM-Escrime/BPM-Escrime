/**
 * BPM - Escrime - Arbitre : règles des cartons (extrait de referee.html #1401)
 * Pénalité d'un carton, carton selon le groupe de faute, cartons de passivité (escrime
 * olympique), vainqueur par passivité. Pur, sans DOM. Servi en /js/refereeCards.js (CSP 'self').
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  /**
   * Escrime olympique : un jaune devient rouge si le tireur a déjà un jaune ou un rouge
   * (un rouge reçu avant tout jaune transforme les jaunes suivants en rouges) (#1026).
   * @param {string[]} standardCards cartons classiques du tireur (hors passivité)
   */
  function modernYellowOrRed(standardCards) {
    return standardCards.some(c => c === 'yellow' || c === 'red') ? 'red' : 'yellow';
  }

  /**
   * Carton attribué selon le groupe de faute (1/2/3) et l'historique du tireur.
   * Escrime olympique, numérotation FIE (t.165 à t.167, #2207) : 1er groupe jaune puis rouge
   * (rouge d'emblée après un rouge), 2e et 3e groupes rouge, noir à la récidive du 3e groupe
   * (t.167.2), confirmé comme le bouton N. Sabre Laser (Livret 3 ASL, #2209) : 1er groupe blanc puis
   * jaune, 2e jaune puis rouge, 3e rouge puis noir (exclusion),
   * 4e (refus d'un défi) noir. Parité avec determineCardType
   * (shared/domain/penalties/cards.ts) testée.
   */
  function cardFromGroup(group, ctx) {
    const count = (ctx.history && ctx.history[group]) || 0;
    if (ctx.isModern) {
      if (group === 1) return modernYellowOrRed(ctx.standardCards);
      return group === 3 && count > 0 ? 'black' : 'red';
    }
    if (group === 1) return count === 0 ? 'white' : 'yellow'; // après blanc et jaune, toujours jaune
    if (group === 2) return count === 0 ? 'yellow' : 'red';
    if (group === 4) return 'black'; // refus d'un défi (#2209)
    return count === 0 ? 'red' : 'black'; // Groupe 3 : rouge, puis noir à la récidive
  }

  /**
   * Effet d'un carton donné.
   * @param {{cardType: string, isModern: boolean, whiteCount: number}} s
   * @returns {{cardType: string, secondWhite: boolean, opponentPoints: number, notify: string|null}}
   *   notify = clé i18n de la notification de pénalité
   */
  function cardEffect(s) {
    let cardType = s.cardType;
    // Conversion 2ème blanc → jaune (chemin sans sélecteur de raison)
    const secondWhite = cardType === 'white' && s.whiteCount >= 1;
    if (secondWhite) cardType = 'yellow';

    let opponentPoints = 0;
    let notify = null;
    if (s.isModern) {
      // jaune = avertissement sans point en escrime moderne
      if (cardType === 'red') {
        opponentPoints = 1;
        notify = 'referee.opp_plus1';
      }
    } else if (cardType === 'yellow') {
      opponentPoints = 3;
      notify = 'referee.opp_plus3';
    } else if (cardType === 'red') {
      opponentPoints = 5;
      notify = 'referee.opp_plus5';
    }
    return { cardType, secondWhite, opponentPoints, notify };
  }

  /** Vibration (ms ou motif) selon le carton */
  // Carton d'un match individuel, envoyé au moment du carton (ADR-0104) : motif, sinon type.
  // Le noir part avec le score de fin de match ; l'entraînement n'enregistre rien.
  function sendCard(app, side, given) {
    if (app.isTrainingMode) return;
    app.socket?.emit('arena_control', {
      arenaId: app.arenaId,
      action: 'card_given',
      side,
      ...given,
      commandId: `card-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    });
  }

  // L'annulation retirerait un carton enregistré : au Directoire technique (ADR-0104)
  function keepsCard(app, prev) {
    const kept =
      !app.isTrainingMode &&
      (prev.cardsA.length < app.cardsA.length || prev.cardsB.length < app.cardsB.length);
    if (kept) app.showNotification(window.T('referee.card_cancel_dt'));
    return kept;
  }

  // Copie de `blackCardAwaitsDtCall` (src/shared/domain/penalties/cards.ts, #2209)
  function blackCardAwaitsDtCall(s) {
    return !s.olympic && !s.training && !s.dtAnswered;
  }

  function needsDt(app) {
    return blackCardAwaitsDtCall({
      olympic: app.isModernFencing,
      training: app.isTrainingMode,
      dtAnswered: app.dtAckMatch === app.currentMatch?.id,
    });
  }

  // Confirmation du noir ouverte : match suspendu et DT appelé, « Confirmer » attend sa réponse
  function awaitDt(app) {
    const waiting = needsDt(app);
    const hint = document.getElementById('black-card-wait-dt');
    const confirm = document.getElementById('black-card-confirm');
    if (hint) hint.hidden = !waiting;
    if (confirm) confirm.disabled = waiting;
    if (!waiting) return;
    if (app.timerRunning) app.toggleTimer();
    // Bouton encore sur l'acquittement d'un autre match : le libérer pour appeler
    if (app.dtCalledMatch !== app.currentMatch?.id) app._resetDTButton();
    app.callDT();
  }

  // La réponse vaut pour le match de l'appel, pas pour celui affiché à son arrivée
  function dtAcked(app) {
    app.dtAckMatch = app.dtCalledMatch;
    if (app._pendingBlackCardFencer) awaitDt(app);
  }

  function cardVibration(cardType) {
    return cardType === 'red' ? [100, 50, 100] : cardType === 'yellow' ? 80 : 40;
  }

  /**
   * Suite des cartons de non-combativité (FIE t.124.1 et t.124.2, août 2026) : rouge P, noir P.
   * Un `p-yellow` d'avant le 2026-12-09 n'y compte pas (docs/adr/0028 § 5 bis).
   */
  const PASSIVITY_SEQUENCE = ['p-red', 'p-black'];

  /** Prochain carton de passivité selon les cartons du tireur, ou rien (noir P déjà donné) */
  function nextPassivityCard(cards) {
    const given = cards.filter(c => PASSIVITY_SEQUENCE.includes(c)).length;
    return PASSIVITY_SEQUENCE[given] ?? null;
  }

  /**
   * Carton P permis au score (t.124.3) : aucun à une touche du score limite des deux côtés
   * (14:14 à 15 touches). Limite inconnue, nulle ou infinie : permis.
   * Copie de `passivityCardAllowed` (src/shared/domain/match/matchEndValidation.ts, #2214).
   */
  function passivityCardAllowed(s) {
    const limit = s.scoreLimit;
    if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 1) return true;
    return !(s.scoreA === limit - 1 && s.scoreB === limit - 1);
  }

  /**
   * Points de pénalité (carton, sortie d'arène) qui portent un tireur au score limite :
   * franchissement seulement. Limite inconnue (0) : 15 au Sabre Laser, sinon rien.
   * Même règle que `crossedScoreLimit` (src/shared/domain/match/matchEndValidation.ts).
   */
  function penaltyReachesLimit(s) {
    const limit = s.scoreLimit > 0 ? s.scoreLimit : s.isLaserSabre ? 15 : 0;
    if (!Number.isFinite(limit) || limit <= 0) return false;
    return (s.scoreA >= limit && s.prevA < limit) || (s.scoreB >= limit && s.prevB < limit);
  }

  /**
   * P-noir : vainqueur = score le plus haut ; à égalité, le mieux classé au départ (rang du
   * tableau en cours `tableauSeed` s'il est fourni, FFE dès M15, sinon classement initial) ;
   * sans classement, tirage au sort.
   * Copie servie telle quelle aux tablettes de `passivityWinner`
   * (src/shared/domain/match/matchEndValidation.ts, #1829) : parité vérifiée par refereeCards.test.ts.
   * @returns {{action: 'finish', winner: 'A'|'B', reasonKey: string}|{action: 'tiebreak'}}
   */
  function passivityWinner(s) {
    if (s.scoreA !== s.scoreB) {
      return {
        action: 'finish',
        winner: s.scoreA > s.scoreB ? 'A' : 'B',
        reasonKey: 'referee.reason_passivity',
      };
    }
    const valid = v => {
      const r = Number(v);
      return Number.isFinite(r) && r > 0 ? r : null;
    };
    const bySeed = valid(s.fencerA?.tableauSeed) !== null || valid(s.fencerB?.tableauSeed) !== null;
    const rankOf = f => valid(bySeed ? f?.tableauSeed : (f?.initialRanking ?? f?.ranking));
    const rA = rankOf(s.fencerA);
    const rB = rankOf(s.fencerB);
    if (rA !== null || rB !== null) {
      const winner = rB === null || (rA !== null && rA < rB) ? 'A' : 'B';
      if (rA !== rB)
        return { action: 'finish', winner, reasonKey: 'referee.reason_passivity_seed' };
    }
    return { action: 'tiebreak' };
  }

  // Récidive calculée comme le moteur : il rend les fautes du match déjà enregistrées (ADR-0104)
  function syncHistory(app) {
    const matchId = app.currentMatch.id;
    const event = `arena:${app.arenaId}:card_history`;
    if (app.isTrainingMode || !app.socket) return;
    if (app.socket.off) app.socket.off(event);
    app.socket.on(event, history => {
      if (app.currentMatch?.id !== matchId || history.matchId !== matchId) return;
      app.faultHistoryA = { ...history.A };
      app.faultHistoryB = { ...history.B };
    });
    app.socket.emit('arena_control', { arenaId: app.arenaId, action: 'card_history', matchId });
  }

  const api = {
    modernYellowOrRed,
    cardFromGroup,
    cardEffect,
    sendCard,
    syncHistory,
    keepsCard,
    blackCardAwaitsDtCall,
    needsDt,
    awaitDt,
    dtAcked,
    cardVibration,
    nextPassivityCard,
    passivityCardAllowed,
    penaltyReachesLimit,
    passivityWinner,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BPRefereeCards = api;
})(typeof window !== 'undefined' ? window : undefined);
