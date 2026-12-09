/**
 * BPM - Escrime - Notification Service
 * Browser notifications and webhook alerts
 * Licensed under GPL-3.0
 */

import { Competition, Match, Fencer } from '../types';
import { logger, LogCategory } from './logger';

export interface NotificationConfig {
  browser: boolean;
  webhook?: {
    url: string;
    headers?: Record<string, string>;
  };
  events: {
    matchStarting: boolean;
    matchCompleted: boolean;
    competitionStarted: boolean;
    competitionEnded: boolean;
    fencerLate: boolean;
  };
}

/**
 * Valide qu'une URL webhook est sécurisée (https uniquement, pas d'IP privée/localhost).
 * Partagée entre le service de notification et l'UI de réglages pour éviter toute divergence.
 */
export function isWebhookUrlSafe(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:') return false;
    const h = url.hostname;
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      /^10\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^169\.254\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface NotificationPayload {
  title: string;
  body: string;
  icon?: string;
  data?: Record<string, unknown>;
  actions?: { action: string; title: string }[];
}

export class NotificationService {
  private config: NotificationConfig;

  constructor(config: Partial<NotificationConfig> = {}) {
    this.config = {
      browser: true,
      events: {
        matchStarting: true,
        matchCompleted: true,
        competitionStarted: true,
        competitionEnded: true,
        fencerLate: true,
      },
      ...config,
    };
  }

  /**
   * Request notification permission
   */
  async requestPermission(): Promise<NotificationPermission> {
    if (!('Notification' in window)) {
      return 'denied';
    }

    if (Notification.permission === 'granted') {
      return 'granted';
    }

    if (Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission();
      return permission;
    }

    return Notification.permission;
  }

  /**
   * Send a notification
   */
  async notify(payload: NotificationPayload): Promise<void> {
    // Browser notification
    if (this.config.browser && Notification.permission === 'granted') {
      await this.showBrowserNotification(payload);
    }

    // Webhook notification
    if (this.config.webhook) {
      await this.sendWebhook(payload);
    }
  }

  /**
   * Show browser notification
   */
  private async showBrowserNotification(payload: NotificationPayload): Promise<void> {
    new Notification(payload.title, {
      body: payload.body,
      icon: payload.icon,
    });
  }

  /**
   * Send webhook notification
   */
  private async sendWebhook(payload: NotificationPayload): Promise<void> {
    if (!this.config.webhook) return;

    if (!isWebhookUrlSafe(this.config.webhook.url)) {
      logger.error(
        LogCategory.NETWORK,
        'Webhook refusé : URL non sécurisée (doit être https vers un hôte public)'
      );
      return;
    }

    try {
      await fetch(this.config.webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.config.webhook.headers,
        },
        body: JSON.stringify({
          text: `${payload.title}: ${payload.body}`,
          ...payload.data,
        }),
      });
    } catch (error) {
      logger.error(LogCategory.NETWORK, 'Webhook notification failed', error as Error);
    }
  }

  /**
   * Notify when a match is starting
   */
  notifyMatchStarting(match: Match, strip: number): void {
    if (!this.config.events.matchStarting) return;

    this.notify({
      title: '🔔 Match Commence',
      body: `${match.fencerA?.firstName} ${match.fencerA?.lastName} vs ${match.fencerB?.firstName} ${match.fencerB?.lastName} sur la piste ${strip}`,
      data: {
        matchId: match.id,
        type: 'match-starting',
      },
      actions: [
        { action: 'view', title: 'Voir' },
        { action: 'dismiss', title: 'Ignorer' },
      ],
    });
  }

  /**
   * Notify when a match is completed
   */
  notifyMatchCompleted(match: Match): void {
    if (!this.config.events.matchCompleted) return;

    const scoreA = match.scoreA?.value ?? 0;
    const scoreB = match.scoreB?.value ?? 0;
    const winner = scoreA > scoreB ? match.fencerA : match.fencerB;

    this.notify({
      title: '✅ Match Terminé',
      body: `${match.fencerA?.firstName} ${match.fencerA?.lastName} ${scoreA} - ${scoreB} ${match.fencerB?.firstName} ${match.fencerB?.lastName} - Vainqueur: ${winner?.firstName} ${winner?.lastName}`,
      data: {
        matchId: match.id,
        type: 'match-completed',
      },
    });
  }

  /**
   * Notify when competition starts
   */
  notifyCompetitionStarted(competition: Competition): void {
    if (!this.config.events.competitionStarted) return;

    this.notify({
      title: '🏆 Compétition Commencée',
      body: `${competition.title} a commencé!`,
      data: {
        competitionId: competition.id,
        type: 'competition-started',
      },
    });
  }

  /**
   * Notify when competition ends
   */
  notifyCompetitionEnded(competition: Competition): void {
    if (!this.config.events.competitionEnded) return;

    this.notify({
      title: '🏆 Compétition Terminée',
      body: `${competition.title} est terminée! Consultez les résultats.`,
      data: {
        competitionId: competition.id,
        type: 'competition-ended',
      },
    });
  }

  /**
   * Notify when a fencer is late
   */
  notifyFencerLate(fencer: Fencer, delayMinutes: number): void {
    if (!this.config.events.fencerLate) return;

    this.notify({
      title: '⏰ Tireur en Retard',
      body: `${fencer.firstName} ${fencer.lastName} est en retard de ${delayMinutes} minutes`,
      data: {
        fencerId: fencer.id,
        type: 'fencer-late',
      },
    });
  }

  /**
   * Schedule a notification for future time
   */
  scheduleNotification(payload: NotificationPayload, delayMs: number): void {
    setTimeout(() => {
      this.notify(payload);
    }, delayMs);
  }
}

export default NotificationService;
