/**
 * Droits et transport des appels du DT (docs/adr/0059 §2) : groupe OU de saisie de l'ADR-0054,
 * plus fonction du poste (relayés par un poste client), pas servis aux sockets sans compte (vue DT
 * publique), portée du compte appliquée, sans bail.
 */
import { describe, expect, it } from 'vitest';
import { contract } from '../../../shared/api/contract';
import { GROUPE_SAISIE, isStationOperation } from '../../../shared/api/contractDef';
import type { StationAccount, StationRole } from '../../../shared/domain/stations/roles';
import { relayed } from './ipcAdapter';
import { wsAccountRefusal, wsRefusal } from './wsAdapter';

const OPS = ['listDtCalls', 'onDtCalls', 'acknowledgeDtCall'] as const;

const account = (role: StationRole, competitionIds: string[] = []): StationAccount => ({
  id: `compte-${role}`,
  role,
  competitionIds,
});

describe('appels du DT : droits et relais (ADR-0059 §2)', () => {
  it.each(OPS)('%s : groupe OU de saisie, hors des fonctions du poste, relayé', name => {
    expect(contract[name].permissions).toEqual([GROUPE_SAISIE]);
    expect(isStationOperation(contract[name])).toBe(false);
    expect(relayed(name)).toBe(true);
  });

  it('outils MCP générés pour la lecture et l’acquittement', () => {
    expect(contract.listDtCalls.mcp?.name).toBe('list_dt_calls');
    expect(contract.acknowledgeDtCall.mcp?.name).toBe('acknowledge_dt_call');
  });

  it.each(OPS)('%s : refusé à un socket sans compte (vue DT publique)', name => {
    expect(wsRefusal(name, { competitionId: 'c1', arenaId: 'arena1' }, 'c1')?.code).toBe(
      'permission_denied'
    );
  });

  it('compte : DT d’épreuve et assistant sur leur épreuve, sans bail ; pointage refusé', () => {
    const input = { competitionId: 'c1', arenaId: 'arena1' };
    for (const role of ['admin', 'dayDirector', 'competitionDirector', 'assistant'] as const) {
      for (const name of OPS) {
        expect(wsAccountRefusal(name, input, account(role), 'poste'), `${role} ${name}`).toBeNull();
      }
    }
    for (const name of OPS) {
      expect(wsAccountRefusal(name, input, account('checkIn'), 'poste')?.code).toBe(
        'permission_denied'
      );
    }
  });

  it('portée du compte : épreuve non désignée refusée, abonnement sans épreuve refusé', () => {
    const assistant = account('assistant', ['c1']);
    expect(wsAccountRefusal('listDtCalls', { competitionId: 'c1' }, assistant, 'poste')).toBeNull();
    expect(wsAccountRefusal('listDtCalls', { competitionId: 'c2' }, assistant, 'poste')?.code).toBe(
      'scope_denied'
    );
    expect(
      wsAccountRefusal(
        'acknowledgeDtCall',
        { competitionId: 'c2', arenaId: 'arena1' },
        assistant,
        'poste'
      )?.code
    ).toBe('scope_denied');
    expect(wsAccountRefusal('onDtCalls', {}, assistant, 'poste')?.code).toBe('permission_denied');
  });
});
