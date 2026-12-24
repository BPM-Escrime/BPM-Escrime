/**
 * Fonctions du poste en `--server` (docs/adr/0060, lot 3) : le rôle `admin` y accède ; les
 * chemins, le poste client et le réglage du serveur restent refusés sur le réseau ; les chemins
 * sont retirés des sorties. Hors `--server`, rien ne change (docs/adr/0029).
 */
import { describe, expect, it } from 'vitest';
import {
  CLUB_FILE_OPERATIONS,
  STATION_NETWORK_REFUSED,
  withoutNetworkPaths,
  wsAccountRefusal,
} from './wsAdapter';
import { clientOperations } from '../../../shared/api/contractClient';
import { contract, type OperationName } from '../../../shared/api/contract';
import { STATION_PERMISSIONS, operationPermissions } from '../../../shared/api/contractDef';
import type { StationAccount } from '../../../shared/domain/stations/roles';

const admin: StationAccount = { id: 'a1', role: 'admin', competitionIds: [] };
const assistant: StationAccount = { id: 'a2', role: 'assistant', competitionIds: [] };
const input = { competitionId: 'c1' };

describe('--server : fonctions du poste au rôle admin (ADR-0060)', () => {
  it('admin accède aux fonctions du poste (listStationAccounts, getStationSettings)', () => {
    expect(wsAccountRefusal('listStationAccounts', {}, admin, 's', true)).toBeNull();
    expect(wsAccountRefusal('getStationSettings', {}, admin, 's', true)).toBeNull();
  });

  it('admin limité à une portée : fonctions du poste refusées même en --server', () => {
    const scoped = {
      ...admin,
      roleIds: ['admin'],
      scopes: [{ type: 'competition' as const, id: 'c1' }],
    };
    expect(wsAccountRefusal('getStationSettings', {}, scoped, 's', true)?.code).toBe(
      'permission_denied'
    );
  });

  it('les autres rôles restent refusés (fonctions du poste)', () => {
    expect(wsAccountRefusal('listStationAccounts', {}, assistant, 's', true)?.code).toBe(
      'permission_denied'
    );
    expect(wsAccountRefusal('getStationSettings', {}, assistant, 's', true)?.code).toBe(
      'permission_denied'
    );
  });

  it('hors --server : admin toujours refusé (ADR-0029)', () => {
    expect(wsAccountRefusal('getStationSettings', {}, admin, 's')?.code).toBe('permission_denied');
  });

  it.each([...STATION_NETWORK_REFUSED])('%s refusé même à admin en --server', name => {
    expect(wsAccountRefusal(name, input, admin, 's', true)?.code).toBe('permission_denied');
  });

  it('chemins, réglage du serveur et poste client : tous dans la liste constante', () => {
    for (const name of [
      'setBackupDir',
      'resetBackupDir',
      'setCompetitionBackupDir',
      'resetCompetitionBackupDir',
      'getBackupDir',
      'getCompetitionBackupDir',
      'addAgentFolder',
      'removeAgentFolder',
      'listAgentFolders',
      'updateStationServerSettings',
      ...Object.keys(clientOperations),
    ]) {
      expect(STATION_NETWORK_REFUSED.has(name), name).toBe(true);
    }
  });

  it('getResolvedSetting sur agentFolders refusé ; sur les autres clés, admin passe', () => {
    expect(
      wsAccountRefusal(
        'getResolvedSetting',
        { key: 'agentFolders', competitionId: 'c1' },
        admin,
        's',
        true
      )?.code
    ).toBe('permission_denied');
    expect(
      wsAccountRefusal(
        'getResolvedSetting',
        { key: 'language', competitionId: 'c1' },
        admin,
        's',
        true
      )
    ).toBeNull();
  });

  it('liste constante : tous les refus ci-dessus y figurent', () => {
    expect(STATION_NETWORK_REFUSED.has('setBackupDir')).toBe(true);
    expect(STATION_NETWORK_REFUSED.has('updateStationServerSettings')).toBe(true);
    expect(STATION_NETWORK_REFUSED.has('listStationAccounts')).toBe(false);
  });
  it('mise à jour automatique au démarrage : refusée sur le réseau (ADR-0077)', () => {
    for (const name of ['getUpdateAutoOnStart', 'setUpdateAutoOnStart']) {
      expect(STATION_NETWORK_REFUSED.has(name), name).toBe(true);
    }
  });
});

describe('espace disque du serveur à la console web (ADR-0095 § 10)', () => {
  it('getServerDiskUsage : servie à admin en --server, refusée aux autres rôles et hors --server', () => {
    expect(STATION_NETWORK_REFUSED.has('getServerDiskUsage')).toBe(false);
    expect(wsAccountRefusal('getServerDiskUsage', {}, admin, 's', true)).toBeNull();
    expect(wsAccountRefusal('getServerDiskUsage', {}, assistant, 's', true)?.code).toBe(
      'permission_denied'
    );
    expect(wsAccountRefusal('getServerDiskUsage', {}, admin, 's')?.code).toBe('permission_denied');
  });
});

describe('mise à jour du serveur à la console web (ADR-0095 § 5)', () => {
  it.each(['getServerUpdate', 'installServerUpdate'])(
    '%s : servie à admin en --server, refusée aux autres rôles et hors --server',
    name => {
      expect(STATION_NETWORK_REFUSED.has(name)).toBe(false);
      expect(wsAccountRefusal(name, {}, admin, 's', true)).toBeNull();
      expect(wsAccountRefusal(name, {}, assistant, 's', true)?.code).toBe('permission_denied');
      expect(wsAccountRefusal(name, {}, admin, 's')?.code).toBe('permission_denied');
    }
  );
});

describe('sauvegardes du serveur à la console web (ADR-0106 § 1)', () => {
  it.each(['listServerBackups', 'createServerBackup', 'restoreServerBackup'])(
    '%s : servie à admin en --server, refusée aux autres rôles et hors --server',
    name => {
      expect(STATION_NETWORK_REFUSED.has(name)).toBe(false);
      expect(wsAccountRefusal(name, {}, admin, 's', true)).toBeNull();
      expect(wsAccountRefusal(name, {}, assistant, 's', true)?.code).toBe('permission_denied');
      expect(wsAccountRefusal(name, {}, admin, 's')?.code).toBe('permission_denied');
    }
  );
});

describe('assistant de premier démarrage à la console web (docs/adr/0099 § 6)', () => {
  it.each(['getFirstSetup', 'completeFirstSetup'])(
    '%s : servie à admin en --server, refusée à tout autre rôle et hors --server',
    name => {
      expect(STATION_NETWORK_REFUSED.has(name)).toBe(false);
      expect(wsAccountRefusal(name, {}, admin, 's', true)).toBeNull();
      expect(wsAccountRefusal(name, {}, assistant, 's', true)?.code).toBe('permission_denied');
      expect(wsAccountRefusal(name, {}, admin, 's')?.code).toBe('permission_denied');
    }
  );
});

describe('--server : toute fonction du poste non refusée passe au rôle admin', () => {
  const allowed = (Object.keys(contract) as OperationName[]).filter(
    n =>
      operationPermissions(contract[n]).every(p => STATION_PERMISSIONS.has(p)) &&
      !STATION_NETWORK_REFUSED.has(n)
  );
  it('le contrat compte des fonctions du poste admises', () => {
    expect(allowed.length).toBeGreaterThan(0);
  });
  it.each(allowed)('%s : servie à admin en --server', name => {
    expect(wsAccountRefusal(name, input, admin, 's', true)).toBeNull();
  });
});

describe('sorties : champs de chemin retirés sur le réseau', () => {
  it('getStationSettings : agentFolders retiré, le reste conservé', () => {
    const out = withoutNetworkPaths('getStationSettings', {
      ok: true,
      data: { language: 'fr', agentFolders: ['/home/x/docs'] },
    });
    expect(out).toEqual({ ok: true, data: { language: 'fr' } });
  });

  it('updateStationSettings : agentFolders retiré aussi (réponse de la modification)', () => {
    const out = withoutNetworkPaths('updateStationSettings', {
      ok: true,
      data: { language: 'de', agentFolders: ['/srv'] },
    });
    expect(out).toEqual({ ok: true, data: { language: 'de' } });
  });

  it('autres opérations et erreurs : sortie inchangée', () => {
    const ok = { ok: true as const, data: { agentFolders: ['x'] } };
    expect(withoutNetworkPaths('listStationAccounts', ok)).toBe(ok);
    expect(withoutNetworkPaths('getBackupDir', ok)).toBe(ok);
    const ko = { ok: false as const, error: { code: 'internal', message: 'x' } as never };
    expect(withoutNetworkPaths('getStationSettings', ko)).toBe(ko);
  });
});

describe('Mode Club en --server : fichiers de données au seul rôle admin (ADR-0054 § 1)', () => {
  const dayDirector: StationAccount = { id: 'd', role: 'dayDirector', competitionIds: [] };
  const admin: StationAccount = { id: 'a', role: 'admin', competitionIds: [] };
  const files = [...CLUB_FILE_OPERATIONS, 'getSpreadsheetFile'];
  it.each(files)('%s : refusé à dayDirector, servi à admin', name => {
    const input = { clubId: 'club1' };
    expect(wsAccountRefusal(name, input, dayDirector, 's', true)?.code).toBe('permission_denied');
    expect(wsAccountRefusal(name, input, admin, 's', true)).toBeNull();
  });
  it('getClub : servi à dayDirector, même en --server', () => {
    expect(wsAccountRefusal('getClub', { clubId: 'club1' }, dayDirector, 's', true)).toBeNull();
  });
});
