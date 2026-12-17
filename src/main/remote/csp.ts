// CSP des pages distantes (#1149) : nonce par réponse, pas de 'unsafe-inline' pour les scripts.
import { randomBytes } from 'crypto';
import type { Request, Response } from 'express';

export function generateNonce(): string {
  return randomBytes(16).toString('base64');
}

/** Ajoute `nonce="…"` à chaque <script> / <style> qui n'en porte pas encore */
export function addNonces(html: string, nonce: string): string {
  return html.replace(/<(script|style)(?=[\s>])(?![^>]*\snonce=)/gi, `<$1 nonce="${nonce}"`);
}

/**
 * Politique des pages HTML. style-src garde 'unsafe-inline' : les attributs style="…" (statiques et
 * générés par JS) sont trop nombreux pour passer aux classes (#1157) ; seuls les scripts sont stricts.
 */
export function buildPageCsp(nonce?: string, extraImgSrc?: string): string {
  return [
    "default-src 'self'",
    nonce ? `script-src 'nonce-${nonce}' 'self'` : "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    extraImgSrc ? `img-src 'self' data: blob: ${extraImgSrc}` : "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self' ws: wss:",
    "worker-src 'self' blob:",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

const OVERLAY_PATH = /^\/(?:arene|arena)[^/]+\/overlay$/;

/** Logo de la requête, seulement pour la page overlay (les autres pages gardent `img-src` strict) */
function overlayRequestLogoOrigin(req: Request | undefined): string | undefined {
  if (!req || !OVERLAY_PATH.test(req.path)) return undefined;
  return overlayLogoOrigin(req.query.logo);
}

/** Pose la CSP de page (avec nonce si fourni). BP_CSP_REPORT_ONLY=1 : mode rapport seul. */
export function applyPageCsp(res: Response, nonce?: string): void {
  const header =
    process.env.BP_CSP_REPORT_ONLY === '1'
      ? 'Content-Security-Policy-Report-Only'
      : 'Content-Security-Policy';
  res.setHeader(header, buildPageCsp(nonce, overlayRequestLogoOrigin(res.req)));
}

/** Origine http(s) stricte : hôte ou IPv4 + port facultatif. Rien d'autre ne peut entrer dans l'en-tête. */
const IMG_ORIGIN =
  /^https?:\/\/(?:[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:.]+\])(?::\d{1,5})?$/;

/**
 * Origine du logo demandé par `?logo=` sur la page overlay (#2847), à ajouter à `img-src` de cette seule page.
 * Seules les origines http(s) bien formées passent ; chemin, requête et identifiants sont écartés.
 */
export function overlayLogoOrigin(logo: unknown): string | undefined {
  if (typeof logo !== 'string' || logo.length > 2048) return undefined;
  let url: URL;
  try {
    url = new URL(logo);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  return IMG_ORIGIN.test(url.origin) ? url.origin : undefined;
}

/** Envoie une page HTML dont des <script> inline subsistent : nonce par réponse. */
export function sendHtmlPage(res: Response, html: string): void {
  const nonce = generateNonce();
  applyPageCsp(res, nonce);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(addNonces(html, nonce));
}
