/**
 * BPM - Escrime - Arbitre : correction d'un carton mis par erreur (docs/adr/0104 § 8)
 * Appui long sur un bouton de carton, confirmation, puis le serveur annule le dernier carton ; la
 * tablette ne le retire (avec ses points) qu’à la réponse. Réglage du poste (Paramètres →
 * Arbitrage), actif par défaut ; coupé, le carton reste à la charge du Directoire technique.
 * Script classique : window.BPRefereeCardCancel.install(RefereeApp.prototype). Servi en /js.
 * Licensed under GPL-3.0
 */
(function (root) {
  'use strict';

  function element(tag, className, key, parent) {
    const el = document.createElement(tag);
    el.className = className;
    if (key) {
      el.setAttribute('data-i18n', key);
      el.textContent = window.T(key);
    }
    parent.appendChild(el);
    return el;
  }

  /** Fenêtre de confirmation, construite au premier usage */
  function modal(app) {
    const found = document.getElementById('card-cancel-modal');
    if (found) return found;
    const overlay = element('div', 'modal-overlay', null, document.body);
    overlay.id = 'card-cancel-modal';
    const box = element('div', 'modal-content', null, overlay);
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'card-cancel-text');
    element('p', 'modal-body', 'referee.card_cancel_confirm', box).id = 'card-cancel-text';
    const buttons = element('div', 'modal-buttons', null, box);
    element('button', 'modal-btn modal-btn-cancel', 'referee.card_cancel_no', buttons).onclick =
      () => app.closeCardCancel();
    element('button', 'modal-btn modal-btn-confirm', 'referee.card_cancel_yes', buttons).onclick =
      () => app.confirmCardCancel();
    return overlay;
  }

  const methods = {
    // Appui long sur un bouton carton : entraînement, retrait direct (P : passivité, escrime
    // olympique) ; match enregistré, correction confirmée
    removeCardFromButton(config) {
      if (!this.isTrainingMode) return this.askCardCancel(config);
      if (this.isModernFencing && config.cardType === 'white') this.removeLastPassivityCard();
      else this.removeLastCard(config.fencer);
    },

    askCardCancel(config) {
      if (!this.cardCorrection) return this.showNotification(window.T('referee.card_cancel_dt'));
      if (!this.currentMatch || this.matchStatus === 'finished' || this.cyranoCardLocked()) return;
      this._cardCancel = {
        side: this._effectiveFencer(config.fencer),
        passivity: !!(this.isModernFencing && config.cardType === 'white'),
      };
      modal(this).classList.add('active');
    },

    confirmCardCancel() {
      const asked = this._cardCancel;
      this.closeCardCancel();
      if (!asked) return;
      if (!this.socket.connected) return this.showNotification(window.T('remote.offline'));
      const reply = `arena:${this.arenaId}:card_cancelled`;
      this.socket.off?.(reply);
      this.socket.on(reply, answer => this.onCardCancelled(answer));
      this.socket.emit('arena_control', { arenaId: this.arenaId, action: 'card_cancel', ...asked });
    },

    closeCardCancel() {
      this._cardCancel = null;
      document.getElementById('card-cancel-modal')?.classList.remove('active');
    },

    onCardCancelled({ matchId, side, passivity, card }) {
      if (matchId !== this.currentMatch?.id) return;
      if (!card) return this.showNotification(window.T('referee.no_card_to_remove'));
      if (passivity) this.removeLastPassivityCard();
      else this.removeLastCard(this._effectiveFencer(side), card);
      // « Annuler » rendrait le carton à la tablette seule
      this.actionHistory = [];
      document.getElementById('btn-undo').disabled = true;
    },
  };

  const api = { install: prototype => Object.assign(prototype, methods) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BPRefereeCardCancel = api;
})(typeof window !== 'undefined' ? window : globalThis);
