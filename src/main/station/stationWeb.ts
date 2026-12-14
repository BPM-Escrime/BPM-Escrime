/**
 * Application web du poste en `--server` (#2578, ADR-0060 lot 5) : coquille `/` (protégée par le
 * cookie de session), page `/login` et fichiers statiques de dist/web, avec la CSP de page
 * (csp.ts, sans script en ligne). Jamais servie hors `--server` : registerStationWeb n'est appelé
 * que là (stationServer.ts).
 * Licensed under GPL-3.0
 */
import fs from 'fs';
import path from 'path';
import express, { type Express } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { applyPageCsp } from '../remote/csp';
import { readCookie } from '../remote/auth';
import type { StationAccounts } from '../stationAccounts';
import { STATION_COOKIE } from './stationApi';

export const WEB_LOGIN_PATH = '/login';
const INDEX_FILE = 'index.html';
const LOGIN_FILE = 'login.html';

/**
 * Dossier de l'application web : dist/web à côté de dist/main (développement), ou dans le paquet
 * packagé. Undefined si le build web n'a pas été fait : le serveur reste utilisable par l'API.
 */
export function stationWebDir(
  candidates: string[] = [
    path.join(__dirname, '../web'),
    path.join(process.resourcesPath ?? '', 'app.asar.unpacked', 'dist', 'web'),
    path.join(process.resourcesPath ?? '', 'app.asar', 'dist', 'web'),
  ]
): string | undefined {
  return candidates.find(dir => fs.existsSync(path.join(dir, INDEX_FILE)));
}

export interface StationWebOptions {
  dir: string;
  accounts: () => StationAccounts | null;
}

/** Ajoute `/`, `/login` et les fichiers statiques. À appeler après les routes de l'API. */
export function registerStationWeb(app: Express, opts: StationWebOptions): void {
  // Débit par IP (CodeQL js/missing-rate-limiting) : une page charge une centaine de fichiers
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: 600,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => ipKeyGenerator(req.ip ?? 'unknown'),
    message: 'too_many_requests',
  });
  app.use(limiter);
  const hasSession = (cookieHeader: string | undefined): boolean =>
    !!opts.accounts()?.resolveSession(readCookie(cookieHeader, STATION_COOKIE));

  app.get(['/', `/${INDEX_FILE}`], limiter, (req, res) => {
    if (!hasSession(req.headers.cookie)) return res.redirect(302, WEB_LOGIN_PATH);
    applyPageCsp(res);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(opts.dir, INDEX_FILE));
  });

  app.get([WEB_LOGIN_PATH, `/${LOGIN_FILE}`], limiter, (_req, res) => {
    applyPageCsp(res);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(opts.dir, LOGIN_FILE));
  });

  // Fichiers du build (JS, CSS, polices) : index.html exclu, servi seulement par la route ci-dessus
  app.use((_req, res, next) => {
    applyPageCsp(res);
    next();
  });
  app.use(express.static(opts.dir, { index: false, redirect: false, fallthrough: true }));
}
