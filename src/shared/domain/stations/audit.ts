/**
 * BPM - Escrime - Journal de sécurité du poste (docs/adr/0054 § 8)
 * Règles pures : forme d'une ligne, lecture, conservation de 12 mois. Heure injectée (ADR-0002) ;
 * le fichier <userData>/station-audit.log est dans src/main/stationAudit.ts. Aucune donnée de
 * tireur, aucun nom : identifiants seulement (RGPD, docs/RGPD_TECHNIQUE.md).
 * Licensed under GPL-3.0
 */

/** Décisions consignées : refus d'accès et changements de comptes, rôles, attributions */
export type AuditDecision = 'permission_denied' | 'scope_denied' | 'lease_required' | 'changed';

export interface AuditEntry {
  /** Horodatage ISO */
  at: string;
  /** Identifiant du compte, ou `anonymous` (poste local, session fermée) */
  account: string;
  session: string;
  /** Commande ou requête du contrat */
  command: string;
  /** Permission demandée */
  permission: string;
  /** Portée demandée, `station` si aucune ; identifiants seulement */
  scope: string;
  decision: AuditDecision;
}

/** Taille bornée du fichier courant avant rotation (deux fichiers au plus) */
export const AUDIT_MAX_BYTES = 5 * 1024 * 1024;
/** Conservation (ADR-0054 § 8) : pas de réglage dans cette livraison */
export const AUDIT_RETENTION_MONTHS = 12;
/** Lignes rendues au plus par une lecture */
export const AUDIT_READ_MAX = 1000;

const DECISIONS: readonly AuditDecision[] = [
  'permission_denied',
  'scope_denied',
  'lease_required',
  'changed',
];

/** Identifiant seulement : caractères sûrs, longueur bornée (aucun nom libre) */
const safe = (v: string): string => v.replace(/[^\p{L}\p{N}:_@.\-/]/gu, '_').slice(0, 120);

export function auditLine(entry: AuditEntry): string {
  return JSON.stringify({
    at: entry.at,
    account: safe(entry.account),
    session: safe(entry.session),
    command: safe(entry.command),
    permission: safe(entry.permission),
    scope: safe(entry.scope),
    decision: entry.decision,
  });
}

/** Ligne lue, ou null si elle n'est pas une entrée valide */
export function parseAuditLine(line: string): AuditEntry | null {
  try {
    const e = JSON.parse(line) as Partial<AuditEntry>;
    if (
      typeof e.at !== 'string' ||
      Number.isNaN(Date.parse(e.at)) ||
      typeof e.account !== 'string' ||
      typeof e.session !== 'string' ||
      typeof e.command !== 'string' ||
      typeof e.permission !== 'string' ||
      typeof e.scope !== 'string' ||
      !DECISIONS.includes(e.decision as AuditDecision)
    ) {
      return null;
    }
    return e as AuditEntry;
  } catch {
    return null;
  }
}

/** Date limite de conservation : 12 mois avant `nowMs` */
export function auditCutoff(nowMs: number): number {
  const d = new Date(nowMs);
  d.setUTCMonth(d.getUTCMonth() - AUDIT_RETENTION_MONTHS);
  return d.getTime();
}

/** Lignes conservées : plus anciennes que 12 mois ou illisibles, elles sont supprimées */
export function pruneAuditLines(lines: readonly string[], nowMs: number): string[] {
  const cutoff = auditCutoff(nowMs);
  return lines.filter(line => {
    const e = parseAuditLine(line);
    return e !== null && Date.parse(e.at) >= cutoff;
  });
}
