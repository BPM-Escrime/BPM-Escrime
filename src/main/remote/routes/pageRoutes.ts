/**
 * BPM - Escrime - Routes du serveur distant (extraites de remoteScoreServer.ts, #1065).
 * Licensed under GPL-3.0
 */

import { buildFencerSchedule, type ScheduleMatchInput } from '../fencerSchedule';
import { announcedPoolOfFencer } from '../announced';
import type { RouteContext, SessionMatch } from './context';
import { logger, LogCategory, toError } from '../../../shared/services/logger';
import { registerTrainingLobbyRoutes } from './trainingLobbyRoutes';
import { applyPageCsp } from '../csp';
import { getUiLanguage } from '../../menuLabels';

/** Textes de la page d'accueil du serveur distant, dans la langue de l'application (#1213). */
interface LandingTexts {
  title: string;
  intro: string;
  use: string;
  software: string;
  addresses: string;
  arena: string;
  referee: string;
  kiosk: string;
  lobby: string;
}

const LANDING_TEXTS: Readonly<Record<string, LandingTexts>> = {
  fr: {
    title: 'BPM - Escrime : serveur distant',
    intro: "Ce serveur ne contient pas de page d'accueil à consulter dans un navigateur.",
    use: "Il alimente les écrans, les tablettes et les arbitres de la salle. Pour l'utiliser :",
    software:
      "ouvrez le logiciel BPM - Escrime sur cet ordinateur ou sur celui de l'épreuve, et branchez-y les écrans et tablettes ;",
    addresses: 'Ou ouvrez directement une adresse de la salle, par exemple :',
    arena: "(écran de l'arène 1)",
    referee: "(tablette d'arbitrage)",
    kiosk: '(affichage public)',
    lobby: '(attente).',
  },
  en: {
    title: 'BPM - Escrime: remote server',
    intro: 'This server has no home page to open in a browser.',
    use: 'It feeds the screens, tablets and referees of the venue. To use it:',
    software:
      'open the BPM - Escrime software on this computer or on the competition computer, and connect the screens and tablets to it;',
    addresses: 'Or open a venue address directly, for example:',
    arena: '(arena 1 screen)',
    referee: '(referee tablet)',
    kiosk: '(public display)',
    lobby: '(waiting).',
  },
  de: {
    title: 'BPM - Escrime: Fernserver',
    intro: 'Dieser Server hat keine Startseite zum Öffnen im Browser.',
    use: 'Er versorgt die Bildschirme, Tablets und Schiedsrichter der Halle. So verwenden Sie ihn:',
    software:
      'öffnen Sie die Software BPM - Escrime auf diesem Computer oder auf dem Wettkampfrechner und verbinden Sie dort Bildschirme und Tablets;',
    addresses: 'Oder öffnen Sie direkt eine Adresse der Halle, zum Beispiel:',
    arena: '(Bildschirm Arena 1)',
    referee: '(Schiedsrichter-Tablet)',
    kiosk: '(öffentliche Anzeige)',
    lobby: '(Warteseite).',
  },
};

/** Page d'accueil du serveur distant : il n'a pas de page de navigation, on l'explique (statique). */
export function landingHtml(uiLang: string): string {
  const key = uiLang in LANDING_TEXTS ? uiLang : 'fr';
  const t = LANDING_TEXTS[key] as LandingTexts;
  return `<!DOCTYPE html>
<html lang="${key}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.title}</title>
</head>
<body>
<main>
<h1>${t.title}</h1>
<p>${t.intro}</p>
<p>${t.use}</p>
<ul>
<li>${t.software}</li>
</ul>
<p>${t.addresses}</p>
<ul>
<li><code>/arene1</code> ${t.arena}</li>
<li><code>/arene1/arbitre</code> ${t.referee}</li>
<li><code>/kiosk</code> ${t.kiosk}</li>
<li><code>/lobby</code> ${t.lobby}</li>
</ul>
</main>
</body>
</html>
`;
}

/** Pages HTML des arènes, écrans, tablettes et suivi public. */
export function registerPageRoutes(ctx: RouteContext): void {
  registerTrainingLobbyRoutes(ctx); // lobby du mode entraînement (#1500)

  // Racine : message explicite au lieu de « Cannot GET / » (Express)
  ctx.app.get('/', (_req, res) => {
    applyPageCsp(res);
    res
      .set('Content-Type', 'text/html; charset=utf-8')
      .status(200)
      .send(landingHtml(getUiLanguage()));
  });

  // Support both /arena1 and /arene1 formats
  ctx.app.get('/arena:arenaId', (req, res) => {
    const arenaId = req.params.arenaId;
    if (!ctx.arenas.has(`arena${arenaId}`)) {
      return res.status(404).send('Arène non trouvée');
    }
    logger.info(LogCategory.NETWORK, `[RemoteScoreServer] Accès à l'arène ${arenaId}`);
    ctx.sendHtmlFromMemory('arena.html', res);
  });

  // Alias /arene pour compatibilité française
  ctx.app.get('/arene:arenaId', (req, res) => {
    const arenaId = req.params.arenaId;
    if (!ctx.arenas.has(`arena${arenaId}`)) {
      return res.status(404).send('Arène non trouvée');
    }
    logger.info(LogCategory.NETWORK, `[RemoteScoreServer] Accès à l'arène (arene) ${arenaId}`);
    ctx.sendHtmlFromMemory('arena.html', res);
  });

  // Interface d'arbitrage - Dynamique (sans vérification d'existence)
  ctx.app.get('/arena:arenaId/referee', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès à l'interface arbitre pour l'arène ${arenaId}`
    );
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.redirect(
        302,
        `/login?arena=arena${arenaId}&return=${encodeURIComponent(req.path)}`
      );
    }
    ctx.sendHtmlFromMemory('referee.html', res);
  });

  // Alias /arene pour l'interface d'arbitrage (français)
  ctx.app.get('/arene:arenaId/referee', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès à l'interface arbitre pour l'arène ${arenaId} (arene)`
    );
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.redirect(
        302,
        `/login?arena=arena${arenaId}&return=${encodeURIComponent(req.path)}`
      );
    }
    ctx.sendHtmlFromMemory('referee.html', res);
  });

  // Alias /arbitre pour l'interface d'arbitrage
  ctx.app.get('/arbitre/:arenaId', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès à l'interface arbitre (alias /arbitre) pour l'arène ${arenaId}`
    );
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.redirect(
        302,
        `/login?arena=arena${arenaId}&return=${encodeURIComponent(req.path)}`
      );
    }
    ctx.sendHtmlFromMemory('referee.html', res);
  });

  // Nouveau: Route /arbitre/areneX (format demandé par l'utilisateur)
  ctx.app.get('/arbitre/arene:arenaId', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès à l'interface arbitre /arbitre/arene${arenaId}`
    );
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.redirect(
        302,
        `/login?arena=arena${arenaId}&return=${encodeURIComponent(req.path)}`
      );
    }
    ctx.sendHtmlFromMemory('referee.html', res);
  });

  // Route /areneX/arbitre (format français demandé)
  ctx.app.get('/arene:arenaId/arbitre', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès à l'interface arbitre /arene${arenaId}/arbitre`
    );
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.redirect(
        302,
        `/login?arena=arena${arenaId}&return=${encodeURIComponent(req.path)}`
      );
    }
    ctx.sendHtmlFromMemory('referee.html', res);
  });

  // ── Format arène Sabre Laser équipe : affichage + tablette arbitre ──────────
  // Routes distinctes des arènes individuelles ci-dessus (aucun chemin partagé),
  // même modèle d'authentification par arène (checkArenaAuth).
  ctx.app.get('/equipe:arenaId', (req, res) => {
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès affichage équipe /equipe${req.params.arenaId}`
    );
    ctx.sendHtmlFromMemory('teamArena.html', res);
  });

  ctx.app.get('/equipe:arenaId/arbitre', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès arbitre équipe /equipe${arenaId}/arbitre`
    );
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.redirect(
        302,
        `/login?arena=arena${arenaId}&return=${encodeURIComponent(req.path)}`
      );
    }
    ctx.sendHtmlFromMemory('teamReferee.html', res);
  });

  // Configurateur d'overlay (interface graphique pour générer l'URL OBS)
  ctx.app.get('/overlay-config', (req, res) => {
    ctx.sendHtmlFromMemory('overlay-config.html', res);
  });

  // Overlay de score pour streaming (OBS, vMix…) — lecture seule, aucune auth requise
  ctx.app.get('/arene:arenaId/overlay', (req, res) => {
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès overlay /arene${req.params.arenaId}/overlay`
    );
    ctx.sendHtmlFromMemory('overlay.html', res);
  });
  ctx.app.get('/arena:arenaId/overlay', (req, res) => {
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès overlay /arena${req.params.arenaId}/overlay`
    );
    ctx.sendHtmlFromMemory('overlay.html', res);
  });

  // Vue publique par arène (lecture seule, pas d'authentification requise)
  ctx.app.get('/arene:arenaId/public', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès vue publique /arene${arenaId}/public`
    );
    ctx.sendHtmlFromMemory('public.html', res);
  });

  ctx.app.get('/arena:arenaId/public', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès vue publique /arena${arenaId}/public`
    );
    ctx.sendHtmlFromMemory('public.html', res);
  });

  // Ordre des matchs de la poule en cours sur l'arène (lecture seule, sans auth, #911)
  ctx.app.get('/arene:arenaId/matchs', (_req, res) => {
    ctx.sendHtmlFromMemory('matchs.html', res);
  });
  ctx.app.get('/arena:arenaId/matchs', (_req, res) => {
    ctx.sendHtmlFromMemory('matchs.html', res);
  });

  // Horaire annoncé de l'épreuve (kiosque, lecture seule, sans auth) : dernière version publiée,
  // jamais l'heure estimée ni l'heure prévue (docs/adr/0079 §9). Remplace /api/public/eta (#1077).
  ctx.app.get('/api/public/announced-schedule', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!ctx.session || ctx.isTrainingMode) return res.json({ schedule: null });
    res.json({ schedule: ctx.announced.schedule() });
  });

  // Suivi personnel d'un tireur (QR imprimé, lecture seule, sans auth, #1078)
  ctx.app.get('/tireur/:fencerId', (_req, res) => {
    ctx.sendHtmlFromMemory('tireur.html', res);
  });
  ctx.app.get('/api/public/fencers/:fencerId/schedule', (req, res) => {
    const { fencerId } = req.params;
    if (!/^[\w-]{1,64}$/.test(fencerId)) return res.status(400).json({ error: 'invalid_id' });
    try {
      const source = ctx.sessionMatches.map(m => {
        const update = ctx.sessionMatchScores.get(m.id);
        return update ? { ...m, ...update } : m;
      });
      const arenas = [...ctx.arenas.values()].map(a => ({
        number: a.number,
        activePoolId: a.activePoolId,
        currentMatchId: a.currentMatch && a.status !== 'finished' ? a.currentMatch.id : undefined,
        currentPoolId: a.currentMatch?.poolId,
      }));
      const schedule = buildFencerSchedule(
        fencerId,
        [...source, ...finishedTableauMatches(ctx, source)],
        arenas,
        ctx.sessionPoolArenas,
        // Heure annoncée de sa poule (docs/adr/0079 §9), jamais l'estimée
        announcedPoolOfFencer(ctx.db, ctx.announced.schedule(), fencerId)
      );
      if (!schedule) return res.status(404).json({ error: 'fencer_not_found' });
      res.set('Cache-Control', 'no-store');
      res.json(schedule);
    } catch (err) {
      logger.error(
        LogCategory.NETWORK,
        '[RemoteScoreServer] Erreur planning tireur:',
        toError(err)
      );
      res.status(500).json({ error: 'internal' });
    }
  });

  // Page saisie OCR feuille poule (pas d'authentification par arène nécessaire)
  ctx.app.get('/poule-ocr', (req, res) => {
    if (!ctx.hasAnyValidToken(req.headers.cookie)) {
      return res.redirect(302, `/login?return=${encodeURIComponent('/poule-ocr')}`);
    }
    ctx.sendHtmlFromMemory('pool-ocr.html', res);
  });

  // Vue de saisie de poule par arène
  ctx.app.get('/arene:arenaId/poule', (req, res) => {
    const arenaId = req.params.arenaId;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Accès à la vue poule /arene${arenaId}/poule`
    );
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.redirect(
        302,
        `/login?arena=arena${arenaId}&return=${encodeURIComponent(req.path)}`
      );
    }
    ctx.sendHtmlFromMemory('pool.html', res);
  });

  // Affichage kiosk grand écran public
  ctx.app.get('/kiosk', (req, res) => {
    logger.info(LogCategory.NETWORK, '[RemoteScoreServer] Accès au mode kiosk');
    ctx.sendHtmlFromMemory('kiosk.html', res);
  });

  // Kiosk journée multi-épreuves (#1714) : toutes les épreuves + pistes de la salle
  ctx.app.get('/journee', (req, res) => {
    logger.info(LogCategory.NETWORK, '[RemoteScoreServer] Accès au kiosk journée');
    ctx.sendHtmlFromMemory('journee.html', res);
  });

  // Démo autonome : affichage du tournoi fictif (poules, classements, tableau)
  ctx.app.get('/demo', (_req, res) => {
    ctx.sendHtmlFromMemory('demo.html', res);
  });

  // Page d'attente sans arène assignée (lobby)
  ctx.app.get('/lobby', (_req, res) => {
    ctx.sendHtmlFromMemory('lobby.html', res);
  });

  // Page de connexion pour les pages protégées par mot de passe
  ctx.app.get('/login', (_req, res) => {
    ctx.sendHtmlFromMemory('login.html', res);
  });

  // ── Auto-inscription tireur (phase CHECKIN) ────────────────────────────
  ctx.app.get('/register', (_req, res) => {
    ctx.sendHtmlFromMemory('register.html', res);
  });

  ctx.app.get('/inscription', (_req, res) => {
    ctx.sendHtmlFromMemory('register.html', res);
  });
}

/**
 * Matchs de tableau terminés, lus en base : le renderer ne transmet au serveur que
 * les matchs de tableau restant à jouer (#1078). Doublons avec la session ignorés.
 */
function finishedTableauMatches(ctx: RouteContext, source: SessionMatch[]): ScheduleMatchInput[] {
  if (!ctx.session || typeof ctx.db.getTableauMatchesForExport !== 'function') return [];
  const key = (round: unknown, a?: string, b?: string) => `${round}:${[a, b].sort().join('|')}`;
  const known = new Set(
    source.filter(m => m.isTableau).map(m => key(m.round, m.fencerA?.id, m.fencerB?.id))
  );
  try {
    return ctx.db
      .getTableauMatchesForExport(ctx.session.competitionId)
      .filter(
        m =>
          m.winner && m.fencerA && m.fencerB && !known.has(key(m.round, m.fencerA.id, m.fencerB.id))
      )
      .map(m => ({
        id: m.id,
        isTableau: true,
        round: m.round,
        fencerA: m.fencerA,
        fencerB: m.fencerB,
        scoreA: m.scoreA,
        scoreB: m.scoreB,
        status: 'finished',
      }));
  } catch {
    return [];
  }
}
