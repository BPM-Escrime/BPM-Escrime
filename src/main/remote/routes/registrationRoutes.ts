/**
 * BPM - Escrime - Routes du serveur distant (extraites de remoteScoreServer.ts, #1065).
 * Licensed under GPL-3.0
 */

import type express from 'express';
import type { Arena } from '../../../shared/types/remote';
import { FencerStatus, type Fencer } from '../../../shared/types';
import type { RouteContext } from './context';
import { getSharedMainWindow } from '../../mainWindowRef';
import { logger, LogCategory, toError } from '../../../shared/services/logger';
import { notifyScreen } from '../remoteActivity';
import { runRemoteCommand } from '../remoteCommand';
import { registerInput } from '../../../shared/api/registration';

type Guard = (cookieHeader: string | undefined) => {
  status: number;
  body: Record<string, unknown>;
} | null;

/** État et contrôles d'accès utilisés par l'inscription, l'appel et l'espace formateurs. */
export interface RegistrationRouteContext extends RouteContext {
  readonly registrationEnabled: boolean;
  readonly checkinEnabled: boolean;
  readonly checkinPassword: string | null;
  readonly checkinTokens: Map<string, number>;
  readonly trainerEnabled: boolean;
  readonly trainerPassword: string | null;
  readonly trainerTokens: Map<string, number>;
  getClientIp(req: express.Request): string;
  checkRegistrationRateLimit(ip: string): boolean;
  checkLoginAllowed(ip: string, target: string): { retryAfterSec: number } | null;
  sendLoginLimited(res: express.Response, limited: { retryAfterSec: number }): unknown;
  verifyPassword(password: unknown, stored: string | null | undefined): Promise<boolean>;
  issueToken(store: Map<string, number>): string;
  recordLoginFailure(ip: string, target: string): Promise<void>;
  recordLoginSuccess(ip: string): void;
  checkCheckinAuth(cookieHeader: string | undefined): boolean;
  checkTrainerAuth(cookieHeader: string | undefined): boolean;
  checkinGuard: Guard;
  trainerGuard: Guard;
  findArenaOfReferee(refereeId: string): Arena | undefined;
  arenaMatchLabel(arena: Arena): string;
}

/** Longueur max d'un champ texte de l'inscription distante. */
const MAX_REGISTER_FIELD_LENGTH = 200;

/** Licence normalisée : sans espaces ni tirets, en majuscules. */
const normLicense = (s: string): string => s.replace(/[\s-]/g, '').toUpperCase();

/** Jours (UTC et local) d'une date stockée, au format AAAA-MM-JJ. */
function birthDays(d: Date | string | undefined): string[] {
  if (!d) return [];
  const date = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(date.getTime())) return [];
  const pad = (n: number) => String(n).padStart(2, '0');
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return [date.toISOString().slice(0, 10), local];
}

/**
 * Pointage autonome d'un tireur (#1858) : n° de licence + date de naissance, deux données
 * que seul le tireur (ou son entourage) connaît ensemble. Tentatives limitées par IP.
 */
function registerSelfCheckinRoutes(ctx: RegistrationRouteContext): void {
  ctx.app.get('/competition/:competitionId/checkin', (req, res) => {
    // Identifiant réinjecté côté client : format strict (anti-XSS réfléchie, #997)
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(req.params.competitionId)) {
      return res.status(400).send('Identifiant invalide');
    }
    ctx.sendHtmlFromMemory('selfcheckin.html', res);
  });

  ctx.app.post('/api/competitions/:competitionId/self-checkin', async (req, res) => {
    const ip = ctx.getClientIp(req);
    const limited = ctx.checkLoginAllowed(ip, 'selfcheckin');
    if (limited) return ctx.sendLoginLimited(res, limited);
    const { license, birthDate } = (req.body ?? {}) as { license?: unknown; birthDate?: unknown };
    if (
      typeof license !== 'string' ||
      typeof birthDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(birthDate) ||
      normLicense(license).length === 0 ||
      license.length > 40
    ) {
      return res.status(400).json({ error: 'invalid_input' });
    }
    const competitionId = ctx.session?.competitionId;
    if (!competitionId || competitionId !== req.params.competitionId) {
      return res.status(404).json({ error: 'competition_not_active' });
    }
    const wanted = normLicense(license);
    const fencer = ctx.db
      .getFencersByCompetition(competitionId)
      .find(
        f =>
          !!f.license &&
          normLicense(f.license) === wanted &&
          birthDays(f.birthDate).includes(birthDate)
      );
    if (!fencer) {
      // Réponse identique licence inconnue / date fausse : rien n'est divulgué
      await ctx.recordLoginFailure(ip, 'selfcheckin');
      return res.status(401).json({ error: 'no_match' });
    }
    ctx.recordLoginSuccess(ip);
    const who = { lastName: fencer.lastName, firstName: fencer.firstName };
    if (fencer.status === FencerStatus.CHECKED_IN) {
      return res.json({ success: true, already: true, ...who });
    }
    // Pointage par la commande checkIn (#2159) : statut sportif (éliminé, exclu, forfait…)
    // jamais écrasé, règle du moteur (canToggleCheckIn)
    const run = runRemoteCommand(ctx.db, 'checkIn', {
      competitionId,
      fencers: [fencer.id],
      present: true,
    });
    if (!run.ok) return res.status(500).json({ error: 'update_failed' });
    if (run.result.skipped > 0) return res.status(409).json({ error: 'status_locked' });
    const mainWin = getSharedMainWindow();
    if (mainWin && !mainWin.isDestroyed?.()) {
      notifyScreen({
        kind: 'checkin_updated',
        competitionId: ctx.session?.competitionId ?? null,
        person: 'fencer',
        id: fencer.id,
        present: true,
      });
    }
    res.json({ success: true, already: false, ...who });
  });
}

/** Refus de `checkInByMemberCard` rendus à la page d'appel (catalogue ADR-0009) */
const CARD_STATUS: Record<string, number> = {
  member_card_unknown: 404,
  fencer_not_found: 404,
  member_license_missing: 422,
  license_ambiguous: 409,
  fencer_status_locked: 409,
};

/** Inscription, appel et espace formateur. */
export function registerRegistrationRoutes(ctx: RegistrationRouteContext): void {
  registerSelfCheckinRoutes(ctx);
  ctx.app.get('/api/register/status', (_req, res) => {
    res.json({ open: ctx.registrationEnabled });
  });

  ctx.app.post('/api/register', (req, res) => {
    if (!ctx.registrationEnabled) {
      return res.status(403).json({ registrationClosed: true, error: 'registration_closed' });
    }

    const ip = ctx.getClientIp(req);

    // Rate limit : 5 inscriptions par IP par minute
    if (!ctx.checkRegistrationRateLimit(ip)) {
      return res.status(429).json({ error: 'rate_limited' });
    }

    const { lastName, firstName, gender, club, license, nationality, birthDate } =
      req.body as Record<string, string | null | undefined>;
    // Photo conservée seulement avec le consentement explicite coché (RGPD, #1882)
    const photo =
      (req.body as Record<string, unknown>).photoConsent === true
        ? (req.body as Record<string, string | null | undefined>).photo
        : undefined;

    if (!lastName || typeof lastName !== 'string' || lastName.trim() === '') {
      return res.status(400).json({ error: 'last_name_required' });
    }
    if (!firstName || typeof firstName !== 'string' || firstName.trim() === '') {
      return res.status(400).json({ error: 'first_name_required' });
    }
    if (!gender || !['M', 'F', 'X'].includes(gender)) {
      return res.status(400).json({ error: 'invalid_gender' });
    }

    const competitionId = ctx.session?.competitionId;
    if (!competitionId) {
      return res.status(503).json({ error: 'no_competition' });
    }

    // Champs texte bornés avant tout traitement (#1193)
    for (const v of [lastName, firstName, club, license, nationality, birthDate]) {
      if (typeof v === 'string' && v.length > MAX_REGISTER_FIELD_LENGTH) {
        return res.status(400).json({ error: 'field_too_long' });
      }
    }

    // Valider la taille de la photo (base64, max ~500 KB → ~667 KB en base64)
    if (photo && typeof photo === 'string' && photo.length > 700_000) {
      return res.status(400).json({ error: 'photo_too_large' });
    }

    try {
      // Troncature AVANT nettoyage et sans regex à balayage (ReDoS, #1193)
      const strip = (s: unknown, max = 100) =>
        typeof s === 'string'
          ? s
              .substring(0, max)
              // eslint-disable-next-line no-control-regex
              .replace(/[<>"`\u0000-\u001f]/g, '')
              .trim()
          : undefined;

      const strippedLast = strip(lastName, 100);
      const strippedFirst = strip(firstName, 100);
      if (!strippedLast) return res.status(400).json({ error: 'invalid_last_name' });
      if (!strippedFirst) return res.status(400).json({ error: 'invalid_first_name' });

      const fencerData = {
        lastName: strippedLast.toUpperCase(),
        firstName: strippedFirst,
        gender,
        club: strip(club) || undefined,
        license: strip(license, 50) || undefined,
        // Code ISO de 2 ou 3 lettres exigé par le contrat ; sinon FRA, comme avant
        nationality: (strip(nationality, 3) ?? '').length >= 2 ? strip(nationality, 3) : 'FRA',
        birthDate: birthDate ? new Date(birthDate) : undefined,
        photo:
          photo && typeof photo === 'string' && photo.startsWith('data:image/') ? photo : undefined,
        status: FencerStatus.NOT_CHECKED_IN,
      };

      // Inscription par la commande registerFencers (#2159, docs/adr/0018)
      const run = runRemoteCommand(ctx.db, 'registerFencers', {
        competitionId,
        fencers: [registerInput(fencerData as Partial<Fencer>)],
      });
      if (!run.ok) {
        logger.warn(
          LogCategory.NETWORK,
          `[RemoteScoreServer] Inscription refusée (${run.code}) : ${run.message}`
        );
        return res.status(400).json({ error: 'registration_failed' });
      }
      const newFencer = run.result.fencers[0];
      logger.info(
        LogCategory.NETWORK,
        `[RemoteScoreServer] Inscription tireur: ${fencerData.lastName} ${fencerData.firstName} (id=${newFencer.id})`
      );
      // Liste d'appel de l'organisateur rafraîchie en direct (#986)
      const mainWin = getSharedMainWindow();
      if (mainWin && !mainWin.isDestroyed?.()) {
        notifyScreen({
          kind: 'checkin_updated',
          competitionId: ctx.session?.competitionId ?? null,
          person: 'fencer',
          id: newFencer.id,
          present: false,
        });
      }
      res.json({ success: true, fencerRef: newFencer.ref, fencerId: newFencer.id });
    } catch (err) {
      logger.error(
        LogCategory.NETWORK,
        '[RemoteScoreServer] Erreur inscription tireur:',
        toError(err)
      );
      res.status(500).json({ error: 'registration_failed' });
    }
  });

  // ── Appel distant tireurs/arbitres (#919) ──────────────────────────────
  ctx.app.get('/appel', (_req, res) => {
    ctx.sendHtmlFromMemory('checkin.html', res);
  });

  ctx.app.get('/checkin', (_req, res) => {
    ctx.sendHtmlFromMemory('checkin.html', res);
  });

  // ── Espace formateurs : commentaires d'arbitrage (#989) ────────────────
  ctx.app.get('/formateur', (_req, res) => {
    ctx.sendHtmlFromMemory('trainer.html', res);
  });

  ctx.app.get('/api/trainer/status', (req, res) => {
    res.json({
      open: ctx.trainerEnabled,
      configured: !!ctx.trainerPassword,
      authenticated: ctx.checkTrainerAuth(req.headers.cookie),
    });
  });

  ctx.app.post('/api/trainer/login', async (req, res) => {
    const ip = ctx.getClientIp(req);
    const limited = ctx.checkLoginAllowed(ip, 'trainer');
    if (limited) return ctx.sendLoginLimited(res, limited);
    if (!ctx.trainerEnabled || !ctx.trainerPassword) {
      return res.status(403).json({ success: false, notConfigured: true });
    }
    const { password } = (req.body ?? {}) as { password?: unknown };
    if (!(await ctx.verifyPassword(password, ctx.trainerPassword))) {
      await ctx.recordLoginFailure(ip, 'trainer');
      return res.status(401).json({ success: false, error: 'wrong_password' });
    }
    ctx.recordLoginSuccess(ip);
    const token = ctx.issueToken(ctx.trainerTokens);
    res.setHeader(
      'Set-Cookie',
      `bp_trainer_token=${token}; HttpOnly; SameSite=Strict; Max-Age=${8 * 3600}; Path=/${req.secure ? '; Secure' : ''}`
    );
    res.json({ success: true });
  });

  ctx.app.get('/api/trainer/referees', (req, res) => {
    const denied = ctx.trainerGuard(req.headers.cookie);
    if (denied) return res.status(denied.status).json(denied.body);
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_competition' });
    const counts = new Map<string, number>();
    for (const c of ctx.db.getRefereeComments(competitionId)) {
      counts.set(c.refereeId, (counts.get(c.refereeId) ?? 0) + 1);
    }
    const referees = ctx.db.getRefereesByCompetition(competitionId).map(r => {
      const arena = ctx.findArenaOfReferee(r.id);
      return {
        id: r.id,
        lastName: r.lastName,
        firstName: r.firstName,
        club: r.club ?? '',
        inMatch: !!arena,
        arenaNumber: arena?.number ?? null,
        matchLabel: arena ? ctx.arenaMatchLabel(arena) : null,
        commentCount: counts.get(r.id) ?? 0,
      };
    });
    res.json({ referees });
  });

  ctx.app.get('/api/trainer/referees/:refereeId/comments', (req, res) => {
    const denied = ctx.trainerGuard(req.headers.cookie);
    if (denied) return res.status(denied.status).json(denied.body);
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_competition' });
    res.json({ comments: ctx.db.getRefereeComments(competitionId, req.params.refereeId) });
  });

  ctx.app.post('/api/trainer/referees/:refereeId/comments', (req, res) => {
    const denied = ctx.trainerGuard(req.headers.cookie);
    if (denied) return res.status(denied.status).json(denied.body);
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_competition' });
    const { refereeId } = req.params;
    const referee = ctx.db.getRefereesByCompetition(competitionId).find(r => r.id === refereeId);
    if (!referee) return res.status(404).json({ error: 'referee_unknown' });
    const { comment, author } = (req.body ?? {}) as { comment?: unknown; author?: unknown };
    const text = typeof comment === 'string' ? comment.trim().slice(0, 4000) : '';
    if (!text) return res.status(400).json({ error: 'empty_comment' });
    const authorName = typeof author === 'string' ? author.trim().slice(0, 100) : null;
    const arena = ctx.findArenaOfReferee(refereeId);
    // Commande addRefereeComment (#2159)
    const run = runRemoteCommand(ctx.db, 'addRefereeComment', {
      competitionId,
      refereeId,
      comment: text,
      author: authorName,
      matchLabel: arena ? ctx.arenaMatchLabel(arena) : null,
    });
    if (!run.ok) {
      if (run.code === 'referee_not_found')
        return res.status(404).json({ error: 'referee_unknown' });
      return res.status(500).json({ error: 'save_failed' });
    }
    res.json({ success: true, comment: run.result });
  });

  ctx.app.get('/api/checkin/status', (req, res) => {
    res.json({
      open: ctx.checkinEnabled,
      configured: !!ctx.checkinPassword,
      authenticated: ctx.checkCheckinAuth(req.headers.cookie),
    });
  });

  ctx.app.post('/api/checkin/login', async (req, res) => {
    const ip = ctx.getClientIp(req);
    const limited = ctx.checkLoginAllowed(ip, 'checkin');
    if (limited) return ctx.sendLoginLimited(res, limited);
    if (!ctx.checkinPassword) {
      return res.status(403).json({ success: false, notConfigured: true });
    }
    const { password } = (req.body ?? {}) as { password?: unknown };
    if (!(await ctx.verifyPassword(password, ctx.checkinPassword))) {
      await ctx.recordLoginFailure(ip, 'checkin');
      return res.status(401).json({ success: false, error: 'wrong_password' });
    }
    ctx.recordLoginSuccess(ip);
    const token = ctx.issueToken(ctx.checkinTokens);
    res.setHeader(
      'Set-Cookie',
      `bp_checkin_token=${token}; HttpOnly; SameSite=Strict; Max-Age=${8 * 3600}; Path=/${req.secure ? '; Secure' : ''}`
    );
    res.json({ success: true });
  });

  ctx.app.get('/api/checkin/list', (req, res) => {
    const denied = ctx.checkinGuard(req.headers.cookie);
    if (denied) return res.status(denied.status).json(denied.body);
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_competition' });
    const fencers = ctx.db.getFencersByCompetition(competitionId).map(f => ({
      id: f.id,
      ref: f.ref,
      lastName: f.lastName,
      firstName: f.firstName,
      club: f.club ?? '',
      present: f.status === 'P',
      editable: f.status === 'P' || f.status === 'N',
    }));
    const referees = ctx.db.getRefereesByCompetition(competitionId).map(r => ({
      id: r.id,
      ref: r.ref,
      lastName: r.lastName,
      firstName: r.firstName,
      club: r.club ?? '',
      present: r.status !== 'unavailable',
      editable: r.status !== 'assigned',
    }));
    res.json({ fencers, referees });
  });

  // Pointage par carte de membre du Mode Club (#2383, docs/adr/0051) : seul le code circule
  ctx.app.post('/api/checkin/card', (req, res) => {
    const denied = ctx.checkinGuard(req.headers.cookie);
    if (denied) return res.status(denied.status).json(denied.body);
    const { card } = (req.body ?? {}) as { card?: unknown };
    if (typeof card !== 'string' || !card.trim() || card.length > 64) {
      return res.status(400).json({ error: 'invalid_params' });
    }
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_competition' });
    const run = runRemoteCommand(ctx.db, 'checkInByMemberCard', { competitionId, card });
    if (!run.ok) {
      const status = CARD_STATUS[run.code];
      return res.status(status ?? 500).json({ error: status ? run.code : 'update_failed' });
    }
    const { fencerId, lastName, firstName, alreadyPresent } = run.result;
    const mainWin = getSharedMainWindow();
    if (mainWin && !mainWin.isDestroyed?.()) {
      notifyScreen({
        kind: 'checkin_updated',
        competitionId,
        person: 'fencer',
        id: fencerId,
        present: true,
      });
    }
    res.json({ success: true, lastName, firstName, alreadyPresent });
  });

  ctx.app.post('/api/checkin/:kind/:id', (req, res) => {
    const denied = ctx.checkinGuard(req.headers.cookie);
    if (denied) return res.status(denied.status).json(denied.body);
    const { kind, id } = req.params;
    const { present } = (req.body ?? {}) as { present?: unknown };
    if (kind !== 'fencers' && kind !== 'referees') {
      return res.status(404).json({ error: 'unknown_type' });
    }
    if (typeof present !== 'boolean') {
      return res.status(400).json({ error: 'invalid_present' });
    }
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_competition' });

    try {
      if (kind === 'fencers') {
        // Commande checkIn (#2159) : statut sportif jamais écrasé (règle du moteur)
        const run = runRemoteCommand(ctx.db, 'checkIn', { competitionId, fencers: [id], present });
        if (!run.ok) return res.status(500).json({ error: 'update_failed' });
        if (run.result.unknown.length > 0) {
          return res.status(404).json({ error: 'fencer_not_found' });
        }
        if (run.result.skipped > 0) return res.status(409).json({ error: 'status_locked' });
      } else {
        const referee = ctx.db.getRefereesByCompetition(competitionId).find(r => r.id === id);
        if (!referee) return res.status(404).json({ error: 'referee_not_found' });
        // Arbitre affecté à une poule : l'appel distant ne le dépointe pas (l'écran le peut)
        if (referee.status === 'assigned') {
          return res.status(409).json({ error: 'referee_already_assigned' });
        }
        const run = runRemoteCommand(ctx.db, 'setRefereeAvailability', {
          competitionId,
          refereeIds: [id],
          available: present,
        });
        if (!run.ok) return res.status(500).json({ error: 'update_failed' });
      }
    } catch (err) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur appel distant:', toError(err));
      return res.status(500).json({ error: 'update_failed' });
    }

    const mainWin = getSharedMainWindow();
    if (mainWin && !mainWin.isDestroyed?.()) {
      notifyScreen({
        kind: 'checkin_updated',
        competitionId: ctx.session?.competitionId ?? null,
        person: kind === 'fencers' ? 'fencer' : 'referee',
        id,
        present,
      });
    }
    res.json({ success: true });
  });
}
