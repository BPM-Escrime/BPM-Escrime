/**
 * BPM - Escrime - Tablette arbitre : chrono corrigé et incidents, armes conventionnelles (#2501).
 * Mixin appliqué à RefereeAppBase (chargé entre refereeAppBase.js et refereeApp.js) : taille des
 * fichiers bornée (scripts/check-quality-ratchet.js). Les règles pures sont dans refereeIncident.js.
 * Dialogues injectés au chargement, textes via T() : aucun ajout dans referee.html.
 * Licensed under GPL-3.0
 */
/* global RefereeAppBase, BPRefereeIncident, T, escHtml */
(function () {
  'use strict';

  const DIALOGS_HTML = `
    <div class="modal-overlay" id="chrono-edit-modal">
      <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="chrono-edit-title">
        <div class="modal-title" id="chrono-edit-title"><span data-icon="clock"></span> ${escHtml(T('referee.chrono_edit_title'))}</div>
        <div class="modal-body">
          <p>${escHtml(T('referee.chrono_edit_hint'))}</p>
          <div class="chrono-edit-fields">
            <label>${escHtml(T('referee.chrono_min'))}<input type="number" id="chrono-min" min="0" max="99" step="1" inputmode="numeric"></label>
            <label>${escHtml(T('referee.chrono_sec'))}<input type="number" id="chrono-sec" min="0" max="59" step="1" inputmode="numeric"></label>
            <label>${escHtml(T('referee.chrono_cs'))}<input type="number" id="chrono-cs" min="0" max="99" step="1" inputmode="numeric"></label>
          </div>
          <p id="chrono-edit-error" role="alert" class="chrono-edit-error" hidden></p>
        </div>
        <div class="modal-buttons">
          <button class="modal-btn modal-btn-cancel" data-click="refereeApp.closeChronoEdit">${escHtml(T('referee.cancel'))}</button>
          <button class="modal-btn modal-btn-confirm" data-click="refereeApp.confirmChronoEdit">${escHtml(T('referee.confirm'))}</button>
        </div>
      </div>
    </div>
    <div class="modal-overlay" id="incident-modal">
      <div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="incident-modal-title">
        <div class="modal-title" id="incident-modal-title"><span data-icon="flag"></span> ${escHtml(T('referee.incident_title'))}</div>
        <div class="modal-body">
          <p>${escHtml(T('referee.incident_hint'))}</p>
          <div class="incident-options">
            <button type="button" class="modal-btn" data-click="refereeApp.confirmIncident" data-args='["medical"]'>${escHtml(T('referee.incident_medical'))}</button>
            <button type="button" class="modal-btn" data-click="refereeApp.confirmIncident" data-args='["material"]'>${escHtml(T('referee.incident_material'))}</button>
            <button type="button" class="modal-btn" data-click="refereeApp.confirmIncident" data-args='["other"]'>${escHtml(T('referee.incident_other'))}</button>
          </div>
          <p class="incident-sub">${escHtml(T('referee.incident_abandon_hint'))}</p>
          <p class="incident-forfeit">${escHtml(T('referee.incident_forfeit'))}</p>
          <div class="incident-options">
            <button type="button" class="modal-btn" data-click="refereeApp.confirmIncident" data-args='["abandon","A"]'><span id="incident-fencer-a">A</span></button>
            <button type="button" class="modal-btn" data-click="refereeApp.confirmIncident" data-args='["abandon","B"]'><span id="incident-fencer-b">B</span></button>
          </div>
          <p class="incident-sub">${escHtml(T('referee.incident_exit_hint'))}</p>
          <div class="incident-options">
            <button type="button" class="modal-btn" data-click="refereeApp.incidentExit" data-args='["A"]'>${escHtml(T('referee.exit_red'))}</button>
            <button type="button" class="modal-btn" data-click="refereeApp.incidentExit" data-args='["B"]'>${escHtml(T('referee.exit_green'))}</button>
          </div>
        </div>
        <div class="modal-buttons">
          <button class="modal-btn modal-btn-cancel" data-click="refereeApp.closeIncidentModal">${escHtml(T('referee.cancel'))}</button>
        </div>
      </div>
    </div>`;

  const methods = {
    // Arme de la session : sabre laser et boutons (#2501)
    applyWeapon(weapon) {
      this.isLaserSabre = weapon === 'L';
      this.applyWeaponButtons();
    },

    // Épée, fleuret, sabre : Modifier le chrono / Annuler / Incident. Sabre laser : sorties inchangées.
    applyWeaponButtons() {
      const conv = BPRefereeIncident.isConventionalWeapon(this.weapon);
      document.querySelectorAll('.conventional-only').forEach(el => {
        el.hidden = !conv;
      });
      document.querySelectorAll('.laser-only').forEach(el => {
        el.hidden = conv;
      });
    },

    _setChronoError(reason) {
      const el = document.getElementById('chrono-edit-error');
      if (!el) return;
      el.hidden = !reason;
      el.textContent = reason ? T('referee.chrono_invalid') : '';
    },

    // Saisie préremplie avec le temps restant ; chronomètre arrêté uniquement
    openChronoEdit() {
      if (!this.currentMatch || this.matchStatus !== 'in_progress') return;
      if (this.timerRunning) {
        this.showNotification(T('referee.chrono_running'), true);
        return;
      }
      const p = BPRefereeIncident.csToParts(this._timerCs);
      document.getElementById('chrono-min').value = p.minutes;
      document.getElementById('chrono-sec').value = p.seconds;
      document.getElementById('chrono-cs').value = p.centis;
      this._setChronoError(null);
      document.getElementById('chrono-edit-modal').classList.add('active');
    },

    closeChronoEdit() {
      document.getElementById('chrono-edit-modal').classList.remove('active');
    },

    // Valeur validée puis envoyée à l'état autoritaire (pause_timer : serveur, écrans, poste).
    // Pas de reprise automatique ; score, période et priorité intacts.
    confirmChronoEdit() {
      if (this.timerRunning || !this.currentMatch) return;
      const field = id => {
        const v = document.getElementById(id).value;
        return v === '' ? NaN : Number(v);
      };
      const maxCs = (this.timerSeconds || this.defaultTimerSeconds) * 100;
      const res = BPRefereeIncident.chronoFromParts(
        { minutes: field('chrono-min'), seconds: field('chrono-sec'), centis: field('chrono-cs') },
        maxCs
      );
      if (!res.ok) {
        this._setChronoError(res.reason);
        return;
      }
      this._timerCs = res.cs;
      this.updateTimerDisplay();
      this.broadcastTimerUpdate();
      this.closeChronoEdit();
      this.showNotification(T('referee.chrono_updated'));
    },

    openIncidentModal() {
      if (!this.currentMatch || this.matchStatus !== 'in_progress' || this.incident) return;
      const nameOf = s => {
        const el = document.getElementById(`fencer-${s.toLowerCase()}-name`);
        return el ? el.textContent.trim() : s;
      };
      document.getElementById('incident-fencer-a').textContent = nameOf('A');
      document.getElementById('incident-fencer-b').textContent = nameOf('B');
      document.getElementById('incident-modal').classList.add('active');
    },

    closeIncidentModal() {
      document.getElementById('incident-modal').classList.remove('active');
    },

    // Suspension : chrono arrêté, temps et score conservés. Le motif (et le tireur pour un
    // abandon) part au DT par l'appel existant (dt_call) ; aucun résultat n'est calculé ici.
    confirmIncident(motive, fencerSide) {
      // Boutons de forfait nommés par position (gauche / droite) : côté du match à transmettre
      const side = fencerSide && this._effectiveFencer(fencerSide);
      const detail = BPRefereeIncident.incidentDetail(motive, side);
      this.closeIncidentModal();
      if (!detail || this.incident || !this.currentMatch || this.matchStatus !== 'in_progress')
        return;
      if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
      if (this.timerRunning) this.pauseTimer();
      this.incident = { motive, detail, matchId: this.currentMatch.id };
      this.socket.emit('arena_control', {
        arenaId: this.arenaId,
        action: 'dt_call',
        incident: detail,
      });
      this.updateIncidentUI();
      this.showNotification(T('referee.incident_notif'));
    },

    // Sortie de piste depuis l'incident : même traitement que la sortie directe (#1027)
    incidentExit(fencer) {
      this.closeIncidentModal();
      this.arenaExit(fencer);
    },

    // Reprise explicite (bouton) : la suspension est levée et le chrono repart
    resumeAfterIncident() {
      if (!this.incident) return;
      this.incident = null;
      this.socket.emit('arena_control', { arenaId: this.arenaId, action: 'resume_incident' });
      this.updateIncidentUI();
      this.showNotification(T('referee.incident_resumed'));
      this.startTimer();
    },

    bindIncidentEvents() {
      this.socket.on(`arena:${this.arenaId}:interruption`, d =>
        this.restoreIncident(d?.motive, d?.matchId)
      );
    },

    // Suspension rétablie pour un autre combat : sans objet sur celui qui s'ouvre (adr/0105)
    dropIncidentOfOtherMatch(matchId) {
      if (this.incident && this.incident.matchId !== matchId) this.resetIncident();
    },

    // Tablette reconnectée : bandeau et motif rétablis depuis le serveur, chrono arrêté (adr/0105)
    restoreIncident(motive, matchId) {
      if (this.incident || !BPRefereeIncident.incidentDetail(motive)) return;
      if (this.timerRunning) this.pauseTimer();
      this.incident = { motive, detail: motive, matchId };
      this.updateIncidentUI();
    },

    // Remise à zéro au changement de match : la suspension est liée au match
    resetIncident() {
      this.incident = null;
      this.updateIncidentUI();
    },

    updateIncidentUI() {
      const banner = document.getElementById('incident-banner');
      if (banner) {
        banner.hidden = !this.incident;
        if (this.incident) {
          document.getElementById('incident-banner-text').textContent =
            `${T('referee.incident_active')} — ${T(`referee.incident_${this.incident.motive}`)}`;
        }
      }
      const btn = document.getElementById('btn-incident');
      if (btn) btn.disabled = !!this.incident;
    },
  };

  Object.assign(RefereeAppBase.prototype, methods);

  // Dialogues injectés une fois la page prête (textes T(), langue active)
  const mount = () => {
    if (document.getElementById('incident-modal')) return;
    document.body.insertAdjacentHTML('beforeend', DIALOGS_HTML);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
