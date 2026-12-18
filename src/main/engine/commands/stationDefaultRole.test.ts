/**
 * Rôle par défaut des nouveaux comptes et preuves de rôles (docs/adr/0096 §§ 2, 6)
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { logger } from '../../../shared/services/logger';
import { stationOperations } from '../../../shared/api/contractStation';
import { stationAccountOperations } from '../../../shared/api/contractStationAccounts';
import { createStationAccounts } from '../../stationAccounts';
import { createStationAudit } from '../../stationAudit';
import { stationAccountHandlers as h } from './stationAccounts';
import type { CommandContext, StationPort } from './context';
import { APP_SETTINGS_DEFAULTS, validateAppSetting } from '../../../shared/types/appSettings';
import { SYSTEM_ROLE_PERMISSIONS } from '../../../shared/domain/stations/roles';

let dir: string;
let ctx: CommandContext;
let settings: Record<string, unknown>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-defrole-'));
  const accounts = createStationAccounts(
    () => dir,
    () => Date.parse('2026-12-18T10:00:00Z')
  );
  settings = { ...APP_SETTINGS_DEFAULTS };
  ctx = {
    station: {
      accounts,
      audit: createStationAudit(
        () => dir,
        () => Date.parse('2026-12-18T10:00:00Z')
      ),
    } as unknown as StationPort,
    db: {
      settings: {
        getSetting: (k: string) => settings[k],
        updateSettings: (patch: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(patch)) {
            settings[k] = validateAppSetting(k as 'defaultAccountRole', v);
          }
        },
      },
    },
  } as unknown as CommandContext;
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('defaultAccountRole (ADR-0096 § 2)', () => {
  it('valeur initiale : assistant', () => {
    expect(h.getDefaultAccountRole(ctx, {})).toEqual({ roleId: 'assistant' });
  });

  it('un rôle système autre que admin est accepté, et lu ensuite', () => {
    expect(h.setDefaultAccountRole(ctx, { roleId: 'checkIn' })).toEqual({ roleId: 'checkIn' });
    expect(h.getDefaultAccountRole(ctx, {})).toEqual({ roleId: 'checkIn' });
  });

  it('admin refusé, valeur inchangée', () => {
    expect(() => h.setDefaultAccountRole(ctx, { roleId: 'admin' })).toThrowError(
      expect.objectContaining({ code: 'permission_denied' })
    );
    expect(h.getDefaultAccountRole(ctx, {})).toEqual({ roleId: 'assistant' });
  });

  it('rôle inconnu refusé ; rôle personnalisé sans droit du poste accepté', () => {
    expect(() => h.setDefaultAccountRole(ctx, { roleId: 'inconnu' })).toThrowError(
      expect.objectContaining({ code: 'role_not_found' })
    );
    const role = h.createRole(ctx, { name: 'Pointeur', permissions: ['checkin:write'] }) as {
      id: string;
    };
    expect(h.setDefaultAccountRole(ctx, { roleId: role.id })).toEqual({ roleId: role.id });
  });

  it('droit station:manage_accounts pour lire et régler', () => {
    expect(stationAccountOperations.getDefaultAccountRole.permissions).toEqual([
      'station:manage_accounts',
    ]);
    expect(stationAccountOperations.setDefaultAccountRole.permissions).toEqual([
      'station:manage_accounts',
    ]);
  });

  it('rôle personnalisé portant un droit du poste : refusé', () => {
    const role = h.createRole(ctx, {
      name: 'Comptable',
      permissions: ['station:manage_accounts'],
    }) as { id: string };
    expect(() => h.setDefaultAccountRole(ctx, { roleId: role.id })).toThrowError(
      expect.objectContaining({ code: 'permission_denied' })
    );
    expect(h.getDefaultAccountRole(ctx, {})).toEqual({ roleId: 'assistant' });
  });

  it('refus du réglage : une ligne au journal de sécurité (ADR-0054 § 8)', () => {
    const actor = { source: 'station', author: 'boss@s1' } as CommandContext['actor'];
    expect(() => h.setDefaultAccountRole({ ...ctx, actor }, { roleId: 'admin' })).toThrow();
    const lines = fs.readFileSync(path.join(dir, 'station-audit.log'), 'utf8');
    expect(lines).toContain('setDefaultAccountRole');
    expect(lines).toContain('permission_denied');
  });

  it('seul le magasin des comptes écrit station-accounts.json (aucun contournement par réglage ou import)', () => {
    const root = path.resolve(__dirname, '../..');
    const writers: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (/\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name)) {
          const text = fs.readFileSync(f, 'utf8');
          if (
            /['"`]station-accounts\.json['"`]/.test(text) &&
            /writeFile|rename|atomicWrite/.test(text)
          ) {
            writers.push(path.relative(root, f));
          }
        }
      }
    };
    walk(root);
    expect(writers).toEqual(['stationAccounts.ts']);
  });

  it('rôle par défaut supprimé ou devenu puissant : relu comme assistant', () => {
    const role = h.createRole(ctx, { name: 'Pointeur', permissions: ['checkin:write'] }) as {
      id: string;
    };
    h.setDefaultAccountRole(ctx, { roleId: role.id });
    h.updateRole(ctx, { roleId: role.id, permissions: ['station:manage_accounts'] });
    expect(h.getDefaultAccountRole(ctx, {})).toEqual({ roleId: 'assistant' });
    h.updateRole(ctx, { roleId: role.id, permissions: ['checkin:write'] });
    expect(h.getDefaultAccountRole(ctx, {})).toEqual({ roleId: role.id });
    h.deleteRole(ctx, { roleId: role.id });
    expect(h.getDefaultAccountRole(ctx, {})).toEqual({ roleId: 'assistant' });
  });

  it('station:admin et remote:admin ne vont jamais dans un rôle personnalisé', () => {
    for (const permission of ['station:admin', 'remote:admin']) {
      expect(() => h.createRole(ctx, { name: 'Pirate', permissions: [permission] })).toThrowError(
        expect.objectContaining({ code: 'permission_denied' })
      );
    }
  });

  it('la commande des réglages du poste ne porte pas la clé : pas de contournement des règles du rôle par défaut', () => {
    expect(
      stationOperations.updateStationSettings.input.safeParse({ defaultAccountRole: 'admin' })
        .success
    ).toBe(false);
  });

  it('changement écrit au journal ordinaire (logger), identifiant seulement', () => {
    const info = vi.spyOn(logger, 'info');
    try {
      h.setDefaultAccountRole(ctx, { roleId: 'checkIn' });
      expect(info.mock.calls.some(c => String(c[1]).includes('checkIn'))).toBe(true);
      // Journal ordinaire seulement : rien dans le journal de sécurité (ADR-0054 § 8)
      expect(fs.existsSync(path.join(dir, 'station-audit.log'))).toBe(false);
      // Le journal de sécurité est bien branché : une écriture de compte y laisse une ligne
      h.createStationAccount(ctx, {
        login: 'Assistant-9',
        password: 'mot-de-passe-1',
        role: 'assistant',
      } as never);
      expect(fs.existsSync(path.join(dir, 'station-audit.log'))).toBe(true);
    } finally {
      info.mockRestore();
    }
  });

  it('ne crée aucun compte et ne change aucun compte existant', () => {
    h.createStationAccount(ctx, {
      login: 'Assistant-1',
      password: 'mot-de-passe-1',
      role: 'assistant',
    } as never);
    h.setDefaultAccountRole(ctx, { roleId: 'checkIn' });
    const { accounts } = h.listStationAccounts(ctx, {}) as { accounts: { role: string }[] };
    expect(accounts.map(a => a.role)).toEqual(['assistant']);
  });
});

describe('rôles système : preuves exigées (ADR-0096 § 6)', () => {
  it('referee : ni gestion des comptes, ni droits du poste', () => {
    const perms = [...SYSTEM_ROLE_PERMISSIONS.referee];
    expect(perms.some(p => p.startsWith('station:') || p.startsWith('remote:'))).toBe(false);
  });

  it('checkIn : ne saisit aucun score', () => {
    const perms = [...SYSTEM_ROLE_PERMISSIONS.checkIn];
    expect(perms.some(p => p.startsWith('score:'))).toBe(false);
    expect(perms).toContain('checkin:write');
  });
});
