import { describe, expect, it } from 'vitest';
import { auditCutoff, auditLine, parseAuditLine, pruneAuditLines, type AuditEntry } from './audit';

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
  at: '2026-12-15T10:00:00.000Z',
  account: 'a1',
  session: 's1',
  command: 'checkIn',
  permission: 'checkin:write',
  scope: 'competition:c1',
  decision: 'permission_denied',
  ...over,
});

describe('journal de sécurité (ADR-0054 § 8)', () => {
  it('une ligne : horodatage, compte, session, commande, permission, portée, décision', () => {
    const parsed = JSON.parse(auditLine(entry()));
    expect(Object.keys(parsed)).toEqual([
      'at',
      'account',
      'session',
      'command',
      'permission',
      'scope',
      'decision',
    ]);
    expect(parseAuditLine(auditLine(entry()))).toEqual(entry());
  });

  it('identifiants seulement : un nom libre est assaini, jamais de donnée de tireur', () => {
    const line = auditLine(entry({ account: 'Jean <Dupont> "x"' }));
    expect(line).not.toMatch(/[<>" ]Dupont|<|>/);
    expect(JSON.parse(line).account).toBe('Jean__Dupont___x_');
  });

  it('ligne invalide ou décision inconnue : refusée à la lecture', () => {
    expect(parseAuditLine('{ pas du json')).toBeNull();
    expect(parseAuditLine(JSON.stringify({ ...entry(), decision: 'ok' }))).toBeNull();
    expect(parseAuditLine(JSON.stringify({ ...entry(), at: 'hier' }))).toBeNull();
  });

  it('conservation de 12 mois : plus ancien supprimé, heure injectée', () => {
    const now = Date.parse('2026-12-15T10:00:00Z');
    expect(new Date(auditCutoff(now)).toISOString()).toBe('2025-12-15T10:00:00.000Z');
    const recent = auditLine(entry({ at: '2026-01-01T00:00:00.000Z' }));
    const old = auditLine(entry({ at: '2025-12-14T23:59:59.000Z' }));
    expect(pruneAuditLines([old, recent, '???'], now)).toEqual([recent]);
  });
});
