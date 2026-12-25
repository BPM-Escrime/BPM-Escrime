/**
 * Les fonctions du poste ne sont jamais servies par le WebSocket (docs/adr/0022) : wsRefusal
 * refuse chaque opération dont le droit commence par « club: » (Mode Club), « station: »
 * (réglages, salles, thèmes, journée, RGPD, agent) ou « remote: » (pilotage du serveur distant),
 * requête et abonnement compris, y compris sur l'épreuve servie.
 */
import { describe, expect, it } from 'vitest';
import { contract, type OperationName } from '../../../shared/api/contract';
import { operationPermissions } from '../../../shared/api/contractDef';
import { WS_READ_PERMISSIONS, onlyClubWeapons, wsAccountRefusal, wsRefusal } from './wsAdapter';
import type { StationAccount } from '../../../shared/domain/stations/roles';
import type { StationAccountV2 } from '../../../shared/domain/stations/accountsV2';

const LOCAL = ['club:', 'station:', 'remote:'] as const;
const isLocal = (permissions: readonly string[]) =>
  permissions.some(p => LOCAL.some(prefix => p.startsWith(prefix)));

/**
 * Comptes, rôles et attributions : droit `station:manage_accounts`, servis sur /api à un compte
 * qui le détient, sous la règle anti-escalade (ADR-0054 § 7). Les autres opérations `station:`
 * restent locales.
 */
const isAccountOp = (n: OperationName) =>
  operationPermissions(contract[n]).every(p => p === 'station:manage_accounts');

const localOps = (Object.keys(contract) as OperationName[]).filter(
  n => isLocal(operationPermissions(contract[n])) && !isAccountOp(n)
);

describe.each(LOCAL)('wsRefusal : opérations %s*', prefix => {
  const ops = localOps.filter(n =>
    operationPermissions(contract[n]).every(p => p.startsWith(prefix))
  );

  it('le contrat compte des opérations de ce groupe', () => {
    expect(ops.length).toBeGreaterThan(0);
  });

  it('aucun droit du groupe n’est servi sur le réseau', () => {
    expect([...WS_READ_PERMISSIONS].filter(p => p.startsWith(prefix))).toEqual([]);
  });

  it.each(ops)('%s est refusé (permission_denied)', name => {
    // Entrée portant l'épreuve servie : ne doit rien changer
    const refusal = wsRefusal(name, { competitionId: 'c1', clubId: 'club1', dayId: 'd1' }, 'c1');
    expect(refusal).not.toBeNull();
    expect(refusal?.code).toBe('permission_denied');
  });

  // Compte du multi-poste (docs/adr/0029), même le rôle admin : jamais sur le réseau, sauf `club:*`
  // au compte qui le détient (ADR-0054 § 1, amendée le 2026-12-15) ; photos et sauvegardes du Club
  // restent au poste local
  const NETWORK_CLUB_FILES = [
    'importClubPhotos',
    'getClubBackupFile',
    'importClubBackup',
    'importClubCompetition',
    'getClubCompetitionImportPreview',
    'getSpreadsheetFile',
    'getClubSyncStatus',
    'enableClubSync',
    'disableClubSync',
    'syncClubNow',
    'resolveClubSyncConflict',
    'listClubBackups',
    'createClubBackup',
    'restoreClubBackup',
  ];
  const clubServed = (name: OperationName) =>
    prefix === 'club:' && !NETWORK_CLUB_FILES.includes(name);
  const input = { competitionId: 'c1', clubId: 'club1', dayId: 'd1' };

  it.each(ops.filter(n => !clubServed(n)))(
    '%s est refusé à un compte, même admin (permission_denied)',
    name => {
      const admin: StationAccount = { id: 'x', role: 'admin', competitionIds: [] };
      expect(wsAccountRefusal(name, input, admin, 's1')?.code).toBe('permission_denied');
    }
  );

  it.each(ops.filter(clubServed))('%s est servi à un compte qui détient club:*', name => {
    const day: StationAccountV2 = {
      id: 'x',
      login: 'dt',
      role: 'dayDirector',
      competitionIds: [],
      roleIds: ['dayDirector'],
    } as StationAccountV2;
    expect(wsAccountRefusal(name, input, day, 's1')).toBeNull();
  });

  it.each(ops.filter(clubServed))('%s est refusé à un compte sans club:*', name => {
    const assistant: StationAccount = { id: 'y', role: 'assistant', competitionIds: [] };
    expect(wsAccountRefusal(name, input, assistant, 's1')?.code).toBe('permission_denied');
  });
});

describe('comptes et rôles : servis à qui détient station:manage_accounts (ADR-0054 § 7)', () => {
  const accountOps = (Object.keys(contract) as OperationName[]).filter(isAccountOp);
  const custom: StationAccountV2 = {
    id: 'g',
    role: 'public',
    competitionIds: [],
    roleIds: ['public'],
    directGrants: [
      {
        id: 'd',
        kind: 'grant',
        permission: 'station:manage_accounts',
        scope: { type: 'station' },
        at: '2026-12-15T10:00:00.000Z',
        by: 'a0',
      },
    ],
  };
  const assistant: StationAccount = { id: 'a', role: 'assistant', competitionIds: [] };

  it('le contrat compte ces opérations, jamais en outil MCP', () => {
    expect(accountOps.length).toBeGreaterThan(0);
    for (const n of accountOps) expect((contract[n] as { mcp?: unknown }).mcp).toBeFalsy();
  });

  it.each(accountOps)('%s : refusé sans le droit, servi avec lui', name => {
    expect(wsAccountRefusal(name, {}, assistant, 's1')?.code).toBe('permission_denied');
    expect(wsAccountRefusal(name, {}, custom, 's1')).toBeNull();
  });
});

describe('opérations du poste : pas d’outil MCP', () => {
  it('aucune opération club:*, station:* ou remote:* n’est exposée à l’agent, sauf exception d’ADR', () => {
    // Exceptions décidées par ADR, en lecture :
    // - listFormulaTemplates : modèles de formule, ni secret ni effet externe (docs/adr/0033)
    // - getMatchDurations : durées de match agrégées, sans donnée personnelle (docs/adr/0035)
    // - getDayTimeline : état temporel de la journée ; seule donnée personnelle, le nom court
    //   d'un tireur commun ou d'un arbitre qui tire dans les alertes du plan (docs/adr/0067, 0071),
    //   nom court et club des arbitres de la journée dans `resources` (docs/adr/0111)
    // - listDayUnavailabilities : indisponibilités datées de la journée (docs/adr/0068)
    // - getPublishedDayPlan, listDayPlanVersions : plan publié et ses versions (docs/adr/0079 §3)
    const READ_EXCEPTIONS = [
      'getMatchDurations',
      'listFormulaTemplates',
      'getDayTimeline',
      'listDayUnavailabilities',
      'getPublishedDayPlan',
      'listDayPlanVersions',
    ];
    // Exercices et matériel du club, lecture et écriture (docs/adr/0116)
    const CLUB_EXCEPTIONS = [
      'listClubExercises',
      'createClubExercise',
      'updateClubExerciseDetails',
      'deleteClubExercise',
      'listClubItems',
      'addClubItem',
      'addClubItemSeries',
      'updateClubItemDetails',
      'removeClubItem',
      'listClubLoans',
      'lendClubItem',
      'returnClubLoan',
      'deleteClubLoan',
      'listClubCategories',
      'createClubCategory',
      'renameClubCategory',
      'deleteClubCategory',
      'listClubBrands',
      'createClubBrand',
      'renameClubBrand',
      'deleteClubBrand',
    ];
    // État des pistes, des appareils et des écrans connectés, en lecture (docs/adr/0118)
    const STATUS_EXCEPTIONS = [
      'listStripDevices',
      'getCompetitionStripDevices',
      'getOpp2Status',
      'listStripDeviceRoutes',
      'listRemoteArenas',
      'listRemoteClients',
    ];
    // Journées et arbitres de journée (docs/adr/0121), lecture et écriture
    const DAY_EXCEPTIONS = [
      'listEventDayReferees',
      'listBusyElsewhere',
      'createEventDay',
      'updateEventDayDetails',
      'assignCompetitionToDay',
      'registerEventDayReferee',
      'updateEventDayRefereeDetails',
      'setDayRefereeCheckIn',
      'setDayRefereeCompetitions',
      'assignEventDayReferees',
      'syncEventDayReferees',
      'setDayStripRule',
    ];
    // Séances du club et chorégraphies (docs/adr/0122)
    const SESSION_EXCEPTIONS = [
      'getClub',
      'updateClubDetails',
      'planClubSessionSeries',
      'cancelPlannedClubSessions',
      'archiveClubSession',
      'unarchiveClubSession',
      'listChoreographies',
      'getChoreography',
      'getChoreographyVocabulary',
    ];
    // En écriture, sur autorisation (--mcp-write) : présences et fenêtres datées, ni secret,
    // ni donnée personnelle, ni effet externe (docs/adr/0068 §3) ; déplacement d'un bloc et
    // publication du plan, planification par l'agent (docs/adr/0079 §3)
    const WRITE_EXCEPTIONS = [
      'setDayRefereePresence',
      'addDayUnavailability',
      'removeDayUnavailability',
      'pinDayPlanBlock',
      'unpinDayPlanBlock',
      'publishDayPlan',
    ];
    const exposed = localOps.filter(n => (contract[n] as { mcp?: unknown }).mcp);
    expect([...exposed].sort()).toEqual(
      [
        ...READ_EXCEPTIONS,
        ...WRITE_EXCEPTIONS,
        ...CLUB_EXCEPTIONS,
        ...STATUS_EXCEPTIONS,
        ...DAY_EXCEPTIONS,
        ...SESSION_EXCEPTIONS,
      ].sort()
    );
    for (const n of READ_EXCEPTIONS)
      expect(contract[n as keyof typeof contract].kind).toBe('query');
    for (const n of WRITE_EXCEPTIONS)
      expect(contract[n as keyof typeof contract].kind).toBe('command');
  });
});

describe('STATION_PERMISSIONS (pas de journal, pas de réseau)', () => {
  it('couvre exactement les droits club:, station: et remote: du contrat', async () => {
    const { STATION_PERMISSIONS } = await import('../../../shared/api/contractDef');
    const local = new Set(localOps.flatMap(n => operationPermissions(contract[n])));
    expect([...STATION_PERMISSIONS].sort()).toEqual([...local].sort());
    expect([...STATION_PERMISSIONS].filter(p => WS_READ_PERMISSIONS.has(p))).toEqual([]);
  });
});

describe('Mode Club limité à des armes (ADR-0054 § 3)', () => {
  const account = (weapons: string[]): StationAccountV2 =>
    ({
      id: 'a1',
      login: 'club',
      role: 'clubManager',
      roleIds: ['clubManager'],
      scopes: weapons.map(id => ({ type: 'weapon', id })),
      competitionIds: [],
    }) as unknown as StationAccountV2;
  const refusal = (name: string, input: unknown, w = ['E']) =>
    wsAccountRefusal(name, input, account(w), 's1')?.code ?? null;

  it('lit les listes de ses armes : le droit est accordé', () => {
    expect(refusal('listClubMembers', { clubId: 'c1' })).toBeNull();
  });
  it('refuse une écriture dans une autre arme', () => {
    expect(
      refusal('planClubSession', { clubId: 'c1', details: { date: '2026-01-01', weapon: 'F' } })
    ).toBe('scope_denied');
    expect(
      refusal('planClubSession', { clubId: 'c1', details: { date: '2026-01-01', weapon: 'E' } })
    ).toBeNull();
  });
  it('refuse un élève sans arme (= toutes) et une opération sur tout le club', () => {
    expect(
      refusal('registerClubMember', { clubId: 'c1', details: { firstName: 'a', lastName: 'b' } })
    ).toBe('scope_denied');
    expect(
      refusal('registerClubMember', {
        clubId: 'c1',
        details: { firstName: 'a', lastName: 'b', weapons: ['E'] },
      })
    ).toBeNull();
    expect(refusal('deleteClub', { clubId: 'c1' })).toBe('scope_denied');
  });
  it('classement : une arme visible exigée', () => {
    expect(refusal('getClubLeaderboard', { clubId: 'c1' })).toBe('scope_denied');
    expect(refusal('getClubLeaderboard', { clubId: 'c1', weapon: 'E' })).toBeNull();
    expect(refusal('getClubLeaderboard', { clubId: 'c1', weapon: 'S' })).toBe('scope_denied');
  });
  it('sans portée d’arme : toutes les armes', () => {
    expect(refusal('deleteClub', { clubId: 'c1' }, [])).toBeNull();
  });
  it('filtre les lectures', () => {
    const env = {
      ok: true as const,
      data: [{ weapons: ['E'] }, { weapons: ['F'] }, { weapons: [] }, { weapon: 'S' }],
    };
    const out = onlyClubWeapons('listClubMembers', env as never, new Set(['E']));
    expect((out as { data: unknown[] }).data).toHaveLength(2);
    const one = onlyClubWeapons(
      'getClubSession',
      { ok: true, data: { weapons: ['F'] } } as never,
      new Set(['E'])
    );
    expect((one as { data: unknown }).data).toBeNull();
  });

  it('toutes ses armes retirées : plus aucune opération du Club, par identifiant comprise', () => {
    const a = {
      ...account(['E']),
      directGrants: [
        {
          id: 'd1',
          at: '2026-12-16',
          by: 'x',
          kind: 'revoke',
          permission: 'club:write',
          scope: { type: 'weapon', id: 'E' },
        },
        {
          id: 'd2',
          at: '2026-12-16',
          by: 'x',
          kind: 'revoke',
          permission: 'club:read',
          scope: { type: 'weapon', id: 'E' },
        },
      ],
    } as unknown as StationAccountV2;
    for (const n of ['deleteClub', 'removeClubMember', 'listClubMembers']) {
      expect(wsAccountRefusal(n, { clubId: 'c1', memberId: 'm1' }, a, 's1')?.code).toBe(
        'scope_denied'
      );
    }
  });
  it('portées d’épreuve et d’arme : les armes ne limitent pas les épreuves', () => {
    const a = {
      ...account(['E']),
      scopes: [
        { type: 'weapon', id: 'E' },
        { type: 'competition', id: 'c1' },
      ],
    } as unknown as StationAccountV2;
    expect(wsAccountRefusal('getCompetition', { competitionId: 'c2' }, a, 's1')).toBeNull();
    expect(wsAccountRefusal('deleteClub', { clubId: 'c1' }, a, 's1')?.code).toBe('scope_denied');
  });
});
