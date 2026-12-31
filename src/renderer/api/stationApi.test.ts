import { operationPermissions } from '../../shared/api/contractDef';
/**
 * Poste (#1981 lot 2, docs/adr/0022) : chaque appel de l'écran donne une entrée que le schéma
 * zod de l'opération du contrat accepte (nom d'opération connu, entrée nommée valide).
 */
import { describe, expect, it } from 'vitest';
import { contract, type OperationName } from '../../shared/api/contract';
import { fileOperations } from '../../shared/api/contractFiles';
import { publicationOperations } from '../../shared/api/contractPublication';
import { stationAccountOperations } from '../../shared/api/contractStationAccounts';
import { CHOREO } from '../../shared/domain/artistic/rules/rules.fixtures';
import { clientOperations } from '../../shared/api/contractClient';
import type { ApiBridge } from '../../shared/api/client';
import { Category, Weapon } from '../../shared/types';
import { IpcClient } from './IpcClient';
import { createStationApi } from './stationApi';
import { draftFromSettings } from '../../shared/domain/formula/formulaDraft';

const seen: Array<{ name: string; input: unknown }> = [];
const bridge: ApiBridge = {
  invoke: async (name, input) => {
    seen.push({ name, input });
    const def = contract[name as OperationName];
    if (!def) return { ok: false, error: { code: 'unknown_operation', message: name } };
    const parsed = def.input.safeParse(input ?? {});
    if (!parsed.success) {
      return { ok: false, error: { code: 'invalid_input', message: parsed.error.message } };
    }
    return { ok: true, data: null };
  },
  subscribe: async () => ({ ok: true, data: null }),
  unsubscribe: () => undefined,
  onEvent: () => () => undefined,
};
const api = createStationApi(new IpcClient(() => bridge));

const theme = {
  id: 'custom-1',
  name: 'Nuit',
  targetType: 'arena' as const,
  variables: { '--bg': '#000' },
  overlayMode: false,
};
const rule = { competitions: ['c1'], pools: true, tableau: false, tableauMax: 8 };

const CALLS: Array<[string, () => Promise<unknown>]> = [
  ['settings.get', () => api.settings.get()],
  ['settings.update', () => api.settings.update({ inkSaving: true, language: 'en' })],
  [
    'settings.importLegacy',
    () =>
      api.settings.importLegacy({ 'bellepoule-language': 'fr', 'bellepoule-logo': null }, 'write'),
  ],
  ['settings.resolve', () => api.settings.resolve('stripCount', { competitionId: 'c1' })],
  ['settings.resolve (sans portée)', () => api.settings.resolve('language')],
  ['settings.listVenues', () => api.settings.listVenues()],
  [
    'settings.upsertVenue',
    () =>
      api.settings.upsertVenue({
        id: 'v1',
        name: 'Gymnase',
        strips: [
          { number: 1, label: 'Bleue', deviceConfig: { protocol: 'cyrano', ip: '10.0.0.5' } },
          { number: 2 },
        ],
        isDefault: true,
      }),
  ],
  ['settings.setDefaultVenue', () => api.settings.setDefaultVenue('v1')],
  ['settings.deleteVenue', () => api.settings.deleteVenue('v1')],
  ['settings.searchPlaces', () => api.settings.searchPlaces('gymnase', 'fr')],
  ['settings.getAgentFolders', () => api.settings.getAgentFolders()],
  ['settings.addAgentFolder', () => api.settings.addAgentFolder('/media/usb')],
  ['settings.removeAgentFolder', () => api.settings.removeAgentFolder('/media/usb')],
  ['logos.list', () => api.logos.list()],
  [
    'logos.save',
    () => api.logos.save([{ id: 'logo-1', name: 'Club', data: 'data:image/png;base64,AAAA' }]),
  ],
  ['proxy.get', () => api.proxy.get()],
  [
    'proxy.update',
    () => api.proxy.update({ mode: 'manual', server: 'proxy.club.fr:3128', bypass: '*.local' }),
  ],
  ['proxy.update (système)', () => api.proxy.update({ mode: 'system' })],
  ['proxy.test', () => api.proxy.test()],
  ['updater.getAutoOnStart', () => api.updater.getAutoOnStart()],
  ['updater.setAutoOnStart', () => api.updater.setAutoOnStart(true)],
  ['themes.list', () => api.themes.list()],
  ['themes.save', () => api.themes.save(theme)],
  ['themes.delete', () => api.themes.delete('custom-1')],
  ['eventDay.list', () => api.eventDay.list()],
  [
    'eventDay.create',
    () => api.eventDay.create({ name: 'Open', date: '2026-12-06', stripCount: 16 }),
  ],
  ['eventDay.update', () => api.eventDay.update('d1', { name: 'Open 2026', stripCount: 12 })],
  ['eventDay.delete', () => api.eventDay.delete('d1')],
  ['eventDay.setCompetitionDay', () => api.eventDay.setCompetitionDay('c1', 'd1')],
  ['eventDay.setCompetitionDay (détacher)', () => api.eventDay.setCompetitionDay('c1', null)],
  ['eventDay.getDaySplits', () => api.eventDay.getDaySplits('c1')],
  ['eventDay.setDaySplits', () => api.eventDay.setDaySplits('c1', [])],
  ['eventDay.listReferees', () => api.eventDay.listReferees('d1')],
  [
    'eventDay.createReferee',
    () =>
      api.eventDay.createReferee('d1', {
        firstName: 'Ada',
        lastName: 'Lovelace',
        club: 'CE',
        weapons: [Weapon.EPEE],
      }),
  ],
  ['eventDay.updateReferee', () => api.eventDay.updateReferee('r1', { weapons: [Weapon.FOIL] })],
  ['eventDay.deleteReferee', () => api.eventDay.deleteReferee('r1')],
  ['eventDay.syncReferees', () => api.eventDay.syncReferees('d1')],
  [
    'eventDay.assignReferees',
    () => api.eventDay.assignReferees('d1', ['c1'], { replace: false, dryRun: true }),
  ],
  ['eventDay.setRefereeCheckIn', () => api.eventDay.setRefereeCheckIn('r1', true)],
  ['eventDay.setRefereeCompetitions', () => api.eventDay.setRefereeCompetitions('r1', null)],
  ['eventDay.getOverview', () => api.eventDay.getOverview('d1')],
  ['eventDay.getBusyElsewhere', () => api.eventDay.getBusyElsewhere('c1')],
  ['eventDay.getStripOccupation', () => api.eventDay.getStripOccupation('d1')],
  ['eventDay.getStripBoard', () => api.eventDay.getStripBoard('d1')],
  ['eventDay.getTimeline', () => api.eventDay.getTimeline('d1')],
  ['eventDay.getMatchSchedule', () => api.eventDay.getMatchSchedule('c1')],
  ['eventDay.getPublishedPlan', () => api.eventDay.getPublishedPlan('d1')],
  ['eventDay.getPublishedPlan (version)', () => api.eventDay.getPublishedPlan('d1', 2)],
  ['eventDay.listPlanVersions', () => api.eventDay.listPlanVersions('d1')],
  [
    'eventDay.pinPlanBlock',
    () => api.eventDay.pinPlanBlock('d1', 'c1:pool:1', [2, 3], '2026-12-12T10:00:00.000Z'),
  ],
  ['eventDay.unpinPlanBlock', () => api.eventDay.unpinPlanBlock('d1', 'c1:pool:1')],
  ['eventDay.publishPlan', () => api.eventDay.publishPlan('d1', 0, false)],
  ['eventDay.assignStrip', () => api.eventDay.assignStrip('d1', 2, 'c1:pool:p1')],
  ['eventDay.setStripRule', () => api.eventDay.setStripRule('d1', 2, rule)],
  ['eventDay.setStripRule (levée)', () => api.eventDay.setStripRule('d1', 2, null)],
  ['eventDay.setAutoAssign', () => api.eventDay.setAutoAssign('d1', true)],
  ['eventDay.listUnavailabilities', () => api.eventDay.listUnavailabilities('d1')],
  [
    'eventDay.setRefereePresence',
    () => api.eventDay.setRefereePresence('d1', 'r1', '2026-12-12T12:00:00.000Z', null),
  ],
  [
    'eventDay.addUnavailability',
    () =>
      api.eventDay.addUnavailability({
        dayId: 'd1',
        resource: 'strip',
        strip: 2,
        start: null,
        end: '2026-12-12T09:00:00.000Z',
        reason: 'warmup',
      }),
  ],
  ['eventDay.removeUnavailability', () => api.eventDay.removeUnavailability('d1', 'w1')],
  ['eventDay.getRefereeAbsences', () => api.eventDay.getRefereeAbsences('c1')],
  ['disk.getUsage', () => api.disk.getUsage()],
  ['update.get', () => api.update.get(true)],
  ['update.install', () => api.update.install()],
  ['backups.list', () => api.backups.list()],
  ['backups.create', () => api.backups.create()],
  ['backups.restore', () => api.backups.restore('BPM-Escrime-avant-restauration-x.bpm')],
  ['firstSetup.get', () => api.firstSetup.get()],
  ['firstSetup.complete', () => api.firstSetup.complete('192.168.1.0/24')],
  ['backup.getDir', () => api.backup.getDir()],
  ['backup.setDir', () => api.backup.setDir('/media/usb')],
  ['backup.resetDir', () => api.backup.resetDir()],
  ['backup.getCompetitionDir', () => api.backup.getCompetitionDir('c1')],
  ['backup.setCompetitionDir', () => api.backup.setCompetitionDir('c1', '/media/usb')],
  ['backup.resetCompetitionDir', () => api.backup.resetCompetitionDir('c1')],
  ['privacy.getSettings', () => api.privacy.getSettings()],
  [
    'privacy.setSettings',
    () =>
      api.privacy.setSettings({
        nameMasking: 'initials',
        competitionRetentionMonths: 24,
        retentionAction: 'delete',
        autoPurge: true,
      }),
  ],
  ['privacy.findPersons', () => api.privacy.findPersons('lefevre')],
  ['privacy.getPersonData', () => api.privacy.getPersonData({ fencerIds: ['f1'] })],
  [
    'privacy.anonymizePerson',
    () => api.privacy.anonymizePerson({ fencerIds: ['f1'], memberIds: ['m1'] }),
  ],
  ['privacy.erasePerson', () => api.privacy.erasePerson({ fencerIds: ['f1'] })],
  ['privacy.retentionCandidates', () => api.privacy.retentionCandidates()],
  [
    'privacy.applyRetention',
    () => api.privacy.applyRetention({ competitionIds: ['c1'], memberIds: [] }),
  ],
  ['durations.get', () => api.durations.get()],
  ['durations.setChangeover', () => api.durations.setChangeover(90_000)],
  [
    'durations.setOverride',
    () => api.durations.setOverride({ weapon: 'E', phase: 'pool', maxScore: 5 }, 240_000),
  ],
  ['durations.resetHistory', () => api.durations.resetHistory()],
  ['durations.recordHistory', () => api.durations.recordHistory('c1')],
  ['formulaTemplates.list', () => api.formulaTemplates.list({ weapon: Weapon.EPEE })],
  [
    'formulaTemplates.save',
    () =>
      api.formulaTemplates.save({
        name: 'Club',
        body: {
          kind: 'draft',
          draft: draftFromSettings(Weapon.EPEE, Category.SENIOR, undefined),
        },
      }),
  ],
  ['formulaTemplates.delete', () => api.formulaTemplates.delete('perso/1')],
  ['rules.list', () => api.rules.list()],
  ['rules.get', () => api.rules.get('r1')],
  ['rules.duplicate', () => api.rules.duplicate('r1', 'Copie')],
  ['rules.update', () => api.rules.update(CHOREO, 1)],
  ['rules.delete', () => api.rules.delete('r1')],
  ['rules.import', () => api.rules.import('AAEC')],
  ['rules.export', () => api.rules.export('r1')],
  ['mcp.getStatus', () => api.mcp.getStatus()],
  ['mcp.setSettings', () => api.mcp.setSettings({ enabled: true, port: 8067, allowWrite: false })],
  ['mcp.regenerateToken', () => api.mcp.regenerateToken()],
  ['mcp.getLog', () => api.mcp.getLog()],
];

const methods = Object.entries(api).flatMap(([group, fns]) =>
  Object.keys(fns)
    .filter(m => m !== 'onChanged')
    .map(m => `${group}.${m}`)
);

describe('createStationApi : entrées du contrat', () => {
  it.each(CALLS)('%s', async (_method, call) => {
    seen.length = 0;
    await expect(call()).resolves.toBeNull();
    expect(seen).toHaveLength(1);
    expect(contract).toHaveProperty(seen[0].name);
  });

  it('couvre toutes les méthodes de l’écran', () => {
    const covered = new Set(CALLS.map(([m]) => m.replace(/ \(.*\)$/, '')));
    expect([...covered].sort()).toEqual([...methods].sort());
  });

  it('toutes les opérations station:admin du contrat sont appelées par l’écran', async () => {
    const used = new Set<string>();
    for (const [, call] of CALLS) {
      seen.length = 0;
      await call();
      used.add(seen[0].name);
    }
    api.settings.onChanged(() => undefined);
    used.add('onStationSettingsChanged');
    // Fichiers de données : appelés par filesApi (filesApi.test.ts) ; publication des
    // résultats : appelée par useExport (useExport.test.tsx) ; mode Client-Serveur :
    // Paramètres (ClientServerSettingsSection.test.tsx) ; poste client : connexion et bandeau
    // (ClientConnection.test.tsx, docs/adr/0029)
    const declared = (Object.keys(contract) as OperationName[]).filter(
      n =>
        operationPermissions(contract[n]).every(p => p === 'station:admin') &&
        !(n in fileOperations) &&
        !(n in publicationOperations) &&
        !(n in stationAccountOperations) &&
        !(n in clientOperations)
    );
    expect(declared.filter(n => !used.has(n))).toEqual([]);
  });

  it('un logo qui n’est pas une image est refusé par le contrat', async () => {
    await expect(
      api.logos.save([{ id: 'x', name: 'Script', data: 'javascript:alert(1)' }])
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('une entrée hors bornes est refusée par le contrat', async () => {
    await expect(api.mcp.setSettings({ port: 70_000 })).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(
      api.privacy.setSettings({ competitionRetentionMonths: 9999 })
    ).rejects.toMatchObject({
      code: 'invalid_input',
    });
  });
});
