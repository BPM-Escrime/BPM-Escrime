/**
 * BPM - Escrime - Mode Club (#1872) : identification des tireurs par leur carte de club
 * depuis la tablette arbitre (serveur d'entraînement relié à une séance ouverte).
 * GET /api/club/identify?arena=N (scan proposé ? combat déjà sur la piste ? présents de la séance),
 * POST /api/club/identify (cartes A et B lues, ou tireurs choisis dans la liste des présents),
 * GET /api/club/bouts (combats terminés de la séance), POST /api/club/bouts/cancel (annule l'un
 * d'eux : hors statistiques),
 * POST /api/club/cancel (annule le combat chargé sur la piste, avant le départ du chrono).
 * Licensed under GPL-3.0
 */
import type { ApiRouteContext } from './apiRoutes';
import {
  arenaHasMatch,
  cancelClubArenaBout,
  cancelSessionFinishedBout,
  listSessionFinishedBouts,
  attendeeCardCode,
  identifyClubBout,
  linkedOpenSession,
  listSessionAttendees,
} from '../clubArena';
import { normalizeCardCode, parseClubQr } from '../../../shared/utils/clubQr';

/** Code lu (QR `BPC1:M:<code>` ou code en clair), null = identification passée */
function readCode(v: unknown): string | null | 'invalid' {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || v.length > 40) return 'invalid';
  const qr = parseClubQr(v);
  if (qr) return qr.kind === 'member' ? qr.code : 'invalid';
  return normalizeCardCode(v) ?? 'invalid';
}

export function registerClubRoutes(ctx: ApiRouteContext): void {
  ctx.app.get('/api/club/identify', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const session = ctx.isTrainingMode && ctx.session ? linkedOpenSession(ctx.db) : null;
    const club = session ? ctx.db.club.getClub(session.clubId) : null;
    const arena = Number(req.query.arena);
    const hasMatch =
      !!session &&
      Number.isInteger(arena) &&
      arena > 0 &&
      arenaHasMatch(ctx.getArena(`arena${arena}`));
    // Présents : liste déroulante de la tablette (caméra indisponible, carte oubliée)
    const members = session ? listSessionAttendees(ctx.db) : [];
    res.json({ active: !!session, club: club?.name ?? '', hasMatch, members });
  });

  ctx.app.post('/api/club/identify', (req, res) => {
    if (!ctx.isTrainingMode || !ctx.session) {
      return res.status(409).json({ ok: false, error: 'no_session' });
    }
    // Codes de carte devinables par essais : même limite que la saisie des scores
    if (!ctx.checkScoreRateLimit(ctx.getClientIp(req))) {
      return res.status(429).json({ ok: false, error: 'rate_limited' });
    }
    const body = (req.body ?? {}) as {
      arena?: unknown;
      codeA?: unknown;
      codeB?: unknown;
      memberA?: unknown;
      memberB?: unknown;
    };
    // Tireur choisi dans la liste : présent de la séance seulement
    const pick = (v: unknown, code: unknown) =>
      v === null || v === undefined || v === ''
        ? readCode(code)
        : (attendeeCardCode(ctx.db, v) ?? 'invalid');
    const codeA = pick(body.memberA, body.codeA);
    const codeB = pick(body.memberB, body.codeB);
    if (codeA === 'invalid' || codeB === 'invalid') {
      return res
        .status(400)
        .json({ ok: false, error: 'unknown_card', side: codeA === 'invalid' ? 'A' : 'B' });
    }
    try {
      const result = identifyClubBout(
        {
          club: ctx.db.club,
          getArena: id => ctx.getArena(id),
          assignMatchToArena: (id, match) => ctx.assignMatchToArena(id, match),
        },
        Number(body.arena),
        codeA,
        codeB
      );
      res.status(result.ok ? 200 : 409).json(result);
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : 'error' });
    }
  });

  ctx.app.post('/api/club/cancel', (req, res) => {
    if (!ctx.isTrainingMode || !ctx.session) {
      return res.status(409).json({ ok: false, error: 'no_session' });
    }
    if (!ctx.checkScoreRateLimit(ctx.getClientIp(req))) {
      return res.status(429).json({ ok: false, error: 'rate_limited' });
    }
    try {
      const result = cancelClubArenaBout(
        {
          club: ctx.db.club,
          getArena: id => ctx.getArena(id),
          assignMatchToArena: (id, match) => ctx.assignMatchToArena(id, match),
        },
        Number((req.body ?? {}).arena)
      );
      res.status(result.ok ? 200 : 409).json(result);
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : 'error' });
    }
  });

  ctx.app.get('/api/club/bouts', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const active = ctx.isTrainingMode && !!ctx.session && !!linkedOpenSession(ctx.db);
    res.json({ active, bouts: active ? listSessionFinishedBouts(ctx.db) : [] });
  });

  ctx.app.post('/api/club/bouts/cancel', (req, res) => {
    if (!ctx.isTrainingMode || !ctx.session) {
      return res.status(409).json({ ok: false, error: 'no_session' });
    }
    if (!ctx.checkScoreRateLimit(ctx.getClientIp(req))) {
      return res.status(429).json({ ok: false, error: 'rate_limited' });
    }
    try {
      const result = cancelSessionFinishedBout(ctx.db, (req.body ?? {}).boutId);
      res.status(result.ok ? 200 : 409).json(result);
    } catch (e) {
      res.status(500).json({ ok: false, error: e instanceof Error ? e.message : 'error' });
    }
  });
}
