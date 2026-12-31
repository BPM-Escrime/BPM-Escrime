/**
 * Épreuve à règlement générique (docs/adr/0125 § 5 et § 6, 0088, 0007, 0092) sur une base réelle :
 * gel dans le journal, bibliothèque modifiée ensuite, autre poste, notation de bout en bout.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import type { OperationName } from '../../../shared/api/contract';
import { ARTISTIC_EVENT, CLASSICAL_FFE_V4_1_R2 } from '../../../shared/domain/artistic';
import type { RulesProfile } from '../../../shared/domain/artistic/rules';
import { Category, Gender, Weapon } from '../../../shared/types';
import { invoke } from '../api/engine';
import type { CommandContext } from './context';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const OFFICIAL = CLASSICAL_FFE_V4_1_R2;
const CRITERIA = ['scenario', 'staging', 'costumes', 'theatrical', 'physical', 'space'];

/* eslint-disable @typescript-eslint/no-explicit-any */
d('règlement générique posé sur une épreuve', () => {
  let ctx: CommandContext;
  const opened: DatabaseManager[] = [];
  const station = async (): Promise<CommandContext> => {
    const db = new DatabaseManager(':memory:');
    await db.open(':memory:');
    opened.push(db);
    return { db };
  };
  beforeEach(async () => {
    ctx = await station();
  });
  afterEach(() => opened.splice(0).forEach(db => db.close()));

  const op = (name: OperationName, input: Record<string, unknown> = {}, on = ctx) =>
    invoke(on, name, input as never) as Promise<any>;
  const competition = (on = ctx) =>
    on.db.createCompetition({
      title: 'Open artistique',
      date: new Date('2026-12-17'),
      location: 'Gymnase',
      weapon: Weapon.CUSTOM,
      gender: Gender.MIXED,
      category: Category.SENIOR,
    }).id;
  const journal = (id: string) => ctx.db.eventLog.getSince(id) as any[];

  /** Règlement du club : carton propre, critère renommé, coefficient modifié ; révision 2 */
  const clubRules = async () => {
    const copy = await op('duplicateRulesProfile', { profileId: OFFICIAL.id, name: 'Club' });
    const document: RulesProfile = {
      ...copy.document,
      components: copy.document.components.map((c: any) =>
        c.kind === 'additiveGrid'
          ? {
              ...c,
              criteria: c.criteria.map((x: any) =>
                x.id === 'scenario' ? { ...x, label: 'Récit' } : x
              ),
            }
          : c
      ),
      cards: [
        {
          id: 'late',
          label: 'Retard au salut',
          color: 'yellow',
          enabled: true,
          effect: { kind: 'points', points: 0.5 },
          appliesTo: 'final',
        },
      ],
    };
    return op('updateRulesProfile', { document, expectedRevision: 1 });
  };

  const scored = async (id: string) => {
    await op('composeArtisticJury', {
      competitionId: id,
      judgeIds: ['J1', 'J2'],
      presidentId: 'J1',
    });
    const { performanceId } = await op('registerArtisticPerformance', {
      competitionId: id,
      title: 'Duel',
      fencerIds: [],
    });
    for (const judgeId of ['J1', 'J2'])
      for (const program of ['technique', 'free']) {
        await op('submitArtisticBallot', {
          competitionId: id,
          performanceId,
          program,
          judgeId,
          phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark: 8.5 }],
          criteria: program === 'free' ? Object.fromEntries(CRITERIA.map(c => [c, 7])) : {},
        });
        await op('closeArtisticBallot', { competitionId: id, performanceId, program, judgeId });
      }
    return performanceId as string;
  };
  const advance = async (id: string, performanceId: string, until: string) => {
    for (const status of [
      'called',
      'ready',
      'running',
      'finished',
      'deliberating',
      'validated',
      'published',
    ]) {
      await op('changeArtisticPerformanceStatus', { competitionId: id, performanceId, status });
      if (status === until) return;
    }
  };
  const finalOf = async (id: string, on = ctx) =>
    (await op('getArtisticState', { competitionId: id }, on)).performances[0].score.final;

  it('A5 : règlement personnalisé copié en entier, avec sa révision ; officiel par identifiant', async () => {
    const club = await clubRules();
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: club.id });
    const [event] = journal(id).filter(e => e.type === ARTISTIC_EVENT.profileSet);
    expect(event.schemaVersion).toBe(1);
    expect(event.payload).toEqual({ profileId: club.id, rules: club.document, rulesRevision: 2 });

    const other = competition();
    await op('setArtisticProfile', { competitionId: other, profileId: OFFICIAL.id });
    expect(journal(other).pop().payload).toEqual({ profileId: OFFICIAL.id });
    const { profile } = await op('getArtisticState', { competitionId: other });
    expect(profile.definition).toMatchObject({ id: OFFICIAL.id, label: OFFICIAL.name });
    expect(profile.definition).not.toHaveProperty('revision');
  });

  it('A5 : règlement modifié puis supprimé dans la bibliothèque, l’épreuve ne change pas', async () => {
    const club = await clubRules();
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: club.id });
    await scored(id);
    const before = await op('getArtisticState', { competitionId: id });
    expect(before.performances[0].score.final).toBeCloseTo((8.5 + 7.75) / 2, 9);
    expect(before.profile.definition).toMatchObject({ label: 'Club', revision: 2 });
    const units = {
      ...club.document.units,
      classes: club.document.units.classes.map((c: any) => ({ ...c, coefficient: 0.1 })),
    };
    await op('updateRulesProfile', {
      document: { ...club.document, name: 'Autre', units },
      expectedRevision: 2,
    });
    expect(await op('getArtisticState', { competitionId: id })).toEqual(before);
    await op('deleteRulesProfile', { profileId: club.id });
    expect(await op('getArtisticState', { competitionId: id })).toEqual(before);
    // Figé dès la première prestation (ADR-0088)
    await expect(
      op('setArtisticProfile', { competitionId: id, profileId: OFFICIAL.id })
    ).rejects.toMatchObject({ code: 'artistic_profile_locked' });
  });

  it('avant la première prestation, reposer le profil reprend la dernière révision', async () => {
    const club = await clubRules();
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: club.id });
    await op('updateRulesProfile', {
      document: { ...club.document, name: 'Club 2027' },
      expectedRevision: 2,
    });
    await op('setArtisticProfile', { competitionId: id, profileId: club.id });
    const { profile } = await op('getArtisticState', { competitionId: id });
    expect(profile.definition).toMatchObject({ label: 'Club 2027', revision: 3 });
  });

  it('le journal seul rejoue l’épreuve sur un autre poste, sans la bibliothèque', async () => {
    const club = await clubRules();
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: club.id });
    await scored(id);
    const other = await station();
    const copy = competition(other);
    other.db.eventLog.append(
      copy,
      journal(id)
        .filter(e => String(e.type).startsWith('Artistic'))
        .map(e => ({ type: e.type, payload: e.payload })),
      { source: 'engine' }
    );
    expect(other.db.rulesProfiles.list()).toEqual([]);
    expect(await finalOf(copy, other)).toBe(await finalOf(id));
  });

  it('bout en bout : bulletins, carton du règlement, délibération, rapport, fichier', async () => {
    const club = await clubRules();
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: club.id });
    const performanceId = await scored(id);
    const at = { competitionId: id, performanceId };
    const report = { ...at, program: 'free', color: 'yellow', authorId: 'J1' };
    await expect(
      op('reportArtisticPenalty', { ...report, reason: 'late_call' })
    ).rejects.toMatchObject({ code: 'artistic_penalty_reason_invalid' });
    const { incidentId } = await op('reportArtisticPenalty', { ...report, reason: 'late' });
    const deliberation = await op('getArtisticDeliberation', at);
    expect(deliberation.reasons).toEqual([
      { code: 'late', label: 'Retard au salut', color: 'yellow', points: 0.5, eliminates: false },
      { code: 'other', color: 'yellow', points: null, eliminates: false },
    ]);
    expect(deliberation.threshold).toBe(1);
    await op('decideArtisticIncident', { ...at, incidentId, accepted: true, authorityId: 'dt' });
    await op('decideArtisticPenalty', { ...at, points: 0.25 });
    const expected = (8.5 + 7.75) / 2 - 0.75;
    const { counters } = await op('getArtisticDeliberation', at);
    expect(counters.validatedPoints).toBeCloseTo(0.75, 9);
    expect(counters.final).toBeCloseTo(expected, 9);
    expect(counters.provisional).toBe(true);
    await advance(id, performanceId, 'published');

    const sheet = await op('getArtisticReport', { competitionId: id, scope: 'published' });
    expect(sheet.rules).toEqual({
      name: 'Club',
      revision: 2,
      reasonLabels: { late: 'Retard au salut' },
    });
    expect(sheet.rows[0]).toMatchObject({ rank: 1, provisional: true });
    expect(sheet.rows[0].final).toBeCloseTo(expected, 9);
    expect(sheet.rows[0].incidents).toMatchObject([{ reason: 'late', points: 0.5 }]);
    const file = await op('getArtisticResultsFile', { competitionId: id, format: 'csv' });
    expect(Buffer.from(file.content, 'base64').toString('utf8')).toContain(String(expected));
  });

  it('profil publié : le rapport ne porte aucun règlement', async () => {
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: 'classical-ffe-2024-v4.1' });
    const sheet = await op('getArtisticReport', { competitionId: id, scope: 'published' });
    expect(sheet.rules).toBeNull();
  });

  it('bulletin hors pas ou hors barème : incomplet, clôture refusée', async () => {
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: OFFICIAL.id });
    const performanceId = await scored(id);
    const sheet = { competitionId: id, performanceId, program: 'technique', judgeId: 'J1' };
    await op('submitArtisticBallot', {
      ...sheet,
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark: 8.3 }],
      criteria: {},
    });
    await expect(op('closeArtisticBallot', sheet)).rejects.toMatchObject({
      code: 'artistic_ballot_incomplete',
    });
  });

  it('A4 : `run1` et `run2` admis par le contrat, refusés hors Kata', async () => {
    const id = competition();
    await op('setArtisticProfile', { competitionId: id, profileId: OFFICIAL.id });
    const performanceId = await scored(id);
    for (const program of ['run1', 'run2', 'single'])
      await expect(
        op('submitArtisticBallot', {
          competitionId: id,
          performanceId,
          program,
          judgeId: 'J1',
          phrases: [],
          criteria: {},
        })
      ).rejects.toMatchObject({ code: 'artistic_program_invalid' });
  });

  it('A8 : règlement qui dépasse la saisie refusé, rien n’est écrit', async () => {
    const id = competition();
    const before = journal(id).length;
    // Kata avec une borne de durée : aucun chronométrage par passage (docs/adr/0125 § 6)
    const kata = await op('duplicateRulesProfile', { profileId: 'kata-laser-2026-2027' });
    const categories = kata.document.categories.map((c: any) => ({
      ...c,
      timings: c.timings.map((t: any) => ({ ...t, maxMs: 120_000 })),
    }));
    await op('updateRulesProfile', {
      document: { ...kata.document, categories },
      expectedRevision: kata.revision,
    });
    await expect(
      op('setArtisticProfile', { competitionId: id, profileId: kata.id })
    ).rejects.toMatchObject({ code: 'artistic_rules_unsupported' });
    const refused = [
      [{ profileId: 'inconnu' }, 'artistic_profile_unknown'],
      [{ profileId: OFFICIAL.id, n3Enabled: true }, 'artistic_config_refused'],
    ] as const;
    for (const [input, code] of refused)
      await expect(op('setArtisticProfile', { competitionId: id, ...input })).rejects.toMatchObject(
        { code }
      );
    expect(journal(id)).toHaveLength(before);
  });

  it('retrait des extrêmes refusé si le règlement ne le permet pas', async () => {
    const club = await clubRules();
    const jury = { ...club.document.jury, extremesRemovalAllowed: false };
    await op('updateRulesProfile', { document: { ...club.document, jury }, expectedRevision: 2 });
    const id = competition();
    await expect(
      op('setArtisticProfile', { competitionId: id, profileId: club.id, dropExtremes: true })
    ).rejects.toMatchObject({ code: 'artistic_config_refused' });
  });
});
