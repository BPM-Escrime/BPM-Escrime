/**
 * Fonctions du poste en `--server` (docs/adr/0060, lot 3) : le rôle `admin` y accède ; les
 * chemins, le poste client et le réglage du serveur restent refusés sur le réseau ; les chemins
 * sont retirés des sorties. Hors `--server`, rien ne change (docs/adr/0029).
 */
import { describe, expect, it } from 'vitest';
import { STATION_NETWORK_REFUSED, withoutNetworkPaths, wsAccountRefusal } from './wsAdapter';
import { clientOperations } from '../../../shared/api/contractClient';
import type { StationAccount } from '../../../shared/domain/stations/roles';

const admin: StationAccount = { id: 'a1', role: 'admin', competitionIds: [] };
const assistant: StationAccount = { id: 'a2', role: 'assistant', competitionIds: [] };
const input = { competitionId: 'c1' };

describe('--server : fonctions du poste au rôle admin (ADR-0060)', () => {
  it('admin accède aux fonctions du poste (listStationAccounts, getStationSettings)', () => {
    expect(wsAccountRefusal('listStationAccounts', {}, admin, 's', true)).toBeNull();
    expect(wsAccountRefusal('getStationSettings', {}, admin, 's', true)).toBeNull();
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
    expect(wsAccountRefusal('listStationAccounts', {}, admin, 's', false)?.code).toBe(
      'permission_denied'
    );
    expect(wsAccountRefusal('getStationSettings', {}, admin, 's')?.code).toBe('permission_denied');
  });

  it('chemins, réglage du serveur et poste client refusés même à admin en --server', () => {
    for (const name of [
      'setBackupDir',
      'getBackupDir',
      'setCompetitionBackupDir',
      'addAgentFolder',
      'removeAgentFolder',
      'listAgentFolders',
      'updateStationServerSettings',
      ...Object.keys(clientOperations),
    ]) {
      expect(wsAccountRefusal(name, input, admin, 's', true)?.code, name).toBe('permission_denied');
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
});

describe('sorties : champs de chemin retirés sur le réseau', () => {
  it('getStationSettings : agentFolders retiré, le reste conservé', () => {
    const out = withoutNetworkPaths('getStationSettings', {
      ok: true,
      data: { language: 'fr', agentFolders: ['/home/x/docs'] },
    });
    expect(out).toEqual({ ok: true, data: { language: 'fr' } });
  });

  it('autres opérations et erreurs : sortie inchangée', () => {
    const ok = { ok: true as const, data: { agentFolders: ['x'] } };
    expect(withoutNetworkPaths('listStationAccounts', ok)).toBe(ok);
    const ko = { ok: false as const, error: { code: 'internal', message: 'x' } as never };
    expect(withoutNetworkPaths('getStationSettings', ko)).toBe(ko);
  });
});
