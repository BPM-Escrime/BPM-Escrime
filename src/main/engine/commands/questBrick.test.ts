/**
 * Tour Quest par la brique de la formule (ADR-0036, amendée le 2026-11-30, PR 2, #2350) : lancé
 * par la brique, sans regarder l'arme ; réglages écrits dans la brique (commande de formule ou
 * report d'un réglage plat), sans retirer la formule ; `questConfig` plus écrit ; Tour Quest →
 * Tableau sans poules accepté (zéro tour) ; bornes du Tour Quest jugées dans la formule.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import {
  flatSettingsOf,
  legacyFormulaOf,
  questConfigOf,
  withFlatSettings,
} from '../../../shared/domain/formula/formulaV2';
import {
  applyOperationsV2,
  formulaV2Issues,
  questPhaseSettings,
} from '../../../shared/domain/formula/formulaV2Operations';
import { draftFromSettings } from '../../../shared/domain/formula/formulaDraft';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
let db: DatabaseManager;
let ctx: CommandContext;
beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());
const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

const laser = { weapon: Weapon.LASER, category: Category.SENIOR };
let n = 0;
const id = () => `q${++n}`;
/** Tour Quest → Tableau, sans poules préliminaires */
const questOnly = () =>
  applyOperationsV2(
    laser,
    [
      { op: 'removePhase', phase: 'pool-0' },
      { op: 'insertPhase', brick: 'quest', at: 0 },
    ],
    id
  );

describe('Tour Quest par la brique (domaine)', () => {
  it('questConfigOf : brique de la formule, quelle que soit l’arme ; sans brique : rien', () => {
    const f = questOnly();
    expect(f.phases.map(p => p.kind)).toEqual(['quest', 'tableau']);
    for (const weapon of [Weapon.LASER, Weapon.EPEE, Weapon.CUSTOM])
      expect(
        questConfigOf({ weapon, category: Category.SENIOR, settings: { formula: f } })
      ).toMatchObject({ enabled: true, hasPreliminaryPools: false });
    const plain = legacyFormulaOf({ ...laser, settings: {} });
    expect(questConfigOf({ ...laser, settings: { formula: plain } })).toBeUndefined();
    expect(flatSettingsOf(f).questConfig).toBeUndefined();
  });

  it('withFlatSettings : réglages du Tour Quest reportés dans la brique ; l’ajouter ou le retirer reste une structure', () => {
    const f = questOnly();
    const q = f.phases.find(p => p.kind === 'quest')!;
    const next = withFlatSettings(f, {
      questConfig: {
        ...(q.kind === 'quest' ? q.config : ({} as never)),
        enabled: true,
        numberOfArenas: 6,
      },
    });
    expect(next?.phases.find(p => p.kind === 'quest')).toMatchObject({
      config: { numberOfArenas: 6 },
    });
    expect(withFlatSettings(f, { questConfig: undefined })).toBeNull();
    // Poules préliminaires du Tour Quest : structure, pas reportée
    const qc = q.kind === 'quest' ? q.config : undefined;
    expect(
      withFlatSettings(f, { questConfig: { ...qc!, enabled: true, hasPreliminaryPools: true } })
    ).toBeNull();
    const plain = legacyFormulaOf({ ...laser, settings: {} });
    expect(
      withFlatSettings(plain, {
        questConfig: { enabled: true, hasPreliminaryPools: false, opponentConstraint: 'none' },
      })
    ).toBeNull();
    expect(withFlatSettings(plain, { questConfig: undefined })).not.toBeNull();
  });

  it('bornes du Tour Quest jugées dans la formule (qualifiés ≥ 2, combats ≥ 1)', () => {
    const f = questOnly();
    const bad = applyOperationsV2(
      { ...laser, settings: { formula: f } },
      [{ op: 'setPhase', phase: 'quest', settings: { fightsPerFencer: 0 } }],
      id
    );
    // Remarque située sur la brique du Tour Quest (clé de la frise « quest », ADR-0041)
    expect(formulaV2Issues(bad, { weapon: Weapon.LASER })).toContainEqual(
      expect.objectContaining({ code: 'quest_settings', phase: 'quest' })
    );
    expect(formulaV2Issues(f, { weapon: Weapon.LASER }).map(r => r.code)).not.toContain(
      'quest_settings'
    );
  });

  it('questPhaseSettings : champs modifiables seulement', () => {
    expect(
      questPhaseSettings({ enabled: true, numberOfArenas: 4, availableTimeMinutes: undefined })
    ).toEqual({ numberOfArenas: 4 });
  });
});

d('Tour Quest par la brique (moteur)', () => {
  const create = (settings: Record<string, unknown>) =>
    call('createCompetition', {
      title: 'Quest',
      date: '2026-12-13',
      weapon: 'L',
      gender: 'X',
      category: 'SEN',
      settings,
    });

  it('Tour Quest → Tableau sans poules : formule enregistrée (zéro tour accepté), questConfig absent', async () => {
    const r = await create({ formula: questOnly() });
    const s = db.getCompetition(r.competitionId)!.settings!;
    expect(s.poolRounds).toBe(0);
    expect(s.questConfig).toBeUndefined();
    expect(s.formula?.phases.map(p => p.kind)).toEqual(['quest', 'tableau']);
  });

  it('réglages du Tour Quest par la commande de formule : brique mise à jour, formule gardée', async () => {
    const r = await create({ formula: questOnly() });
    await call('updateCompetitionFormula', {
      competitionId: r.competitionId,
      operations: [
        {
          op: 'setPhase',
          phase: 'quest',
          settings: questPhaseSettings({ numberOfArenas: 5, availableTimeMinutes: 90 }),
        },
      ],
    });
    const comp = db.getCompetition(r.competitionId)!;
    expect(comp.settings?.formula?.phases.map(p => p.kind)).toEqual(['quest', 'tableau']);
    expect(questConfigOf(comp)).toMatchObject({ numberOfArenas: 5, availableTimeMinutes: 90 });
    expect(comp.settings?.questConfig).toBeUndefined();
  });

  it('réglage du Tour Quest écrit à plat (onglet Propriétés) : reporté dans la brique, formule gardée', async () => {
    const r = await create({ formula: questOnly() });
    const before = questConfigOf(db.getCompetition(r.competitionId)!)!;
    await call('updateCompetitionSettings', {
      competitionId: r.competitionId,
      settings: { questConfig: { ...before, fightsPerFencer: 7 } },
    });
    const comp = db.getCompetition(r.competitionId)!;
    expect(comp.settings?.formula).toBeDefined();
    expect(questConfigOf(comp)).toMatchObject({ fightsPerFencer: 7 });
  });

  it('Sabre Laser d’avant (questConfig, sans formule) : Tour Quest relu, puis dans la brique à la 1re écriture', async () => {
    const settings = {
      ...buildDefaultCompetitionSettings(laser),
      questConfig: {
        enabled: true,
        hasPreliminaryPools: false,
        opponentConstraint: 'none' as const,
        numberOfArenas: 3,
      },
    };
    const comp = db.createCompetition({
      title: 'Ancienne',
      date: new Date('2025-12-06'),
      weapon: Weapon.LASER,
      gender: Gender.MIXED,
      category: Category.SENIOR,
      settings: settings as never,
    });
    expect(questConfigOf(db.getCompetition(comp.id)!)).toMatchObject({ numberOfArenas: 3 });
    await call('updateCompetitionFormula', {
      competitionId: comp.id,
      operations: [{ op: 'setPhase', phase: 'quest', settings: { numberOfArenas: 4 } }],
    });
    const after = db.getCompetition(comp.id)!;
    expect(after.settings?.formula?.phases.map(p => p.kind)).toEqual(['quest', 'tableau']);
    expect(after.settings?.questConfig).toBeUndefined();
    expect(questConfigOf(after)).toMatchObject({ numberOfArenas: 4 });
  });

  it('onglet Formule des Propriétés (FormulaDraft) : Tour Quest lu dans la brique enregistrée', () => {
    const f = questOnly();
    const d = draftFromSettings(Weapon.LASER, Category.SENIOR, {
      ...buildDefaultCompetitionSettings(laser),
      formula: f,
    } as never);
    expect(d).toMatchObject({ questEnabled: true, questHasPools: false });
    const plain = legacyFormulaOf({ ...laser, settings: {} });
    const stale = draftFromSettings(Weapon.LASER, Category.SENIOR, {
      ...buildDefaultCompetitionSettings(laser),
      formula: plain,
      questConfig: { enabled: true, hasPreliminaryPools: false, opponentConstraint: 'none' },
    } as never);
    // Formule enregistrée sans brique : un ancien questConfig resté n'est plus lu
    expect(stale.questEnabled).toBe(false);
  });

  it('réglage de structure sans rapport (tableau retiré) : formule retirée, Tour Quest gardé à la relecture', async () => {
    const withPools = applyOperationsV2(laser, [{ op: 'insertPhase', brick: 'quest', at: 1 }], id);
    const r = await create({ formula: withPools });
    await call('updateCompetitionSettings', {
      competitionId: r.competitionId,
      settings: { hasDirectElimination: false },
    });
    const comp = db.getCompetition(r.competitionId)!;
    expect(comp.settings?.formula).toBeUndefined();
    expect(questConfigOf(comp)).toMatchObject({ enabled: true, hasPreliminaryPools: true });
  });

  it('changement d’arme (Sabre Laser → épée) : formule retirée, questConfig non écrit', async () => {
    const withPools = applyOperationsV2(laser, [{ op: 'insertPhase', brick: 'quest', at: 1 }], id);
    const r = await create({ formula: withPools });
    await call('updateCompetitionSettings', { competitionId: r.competitionId, weapon: 'E' });
    const comp = db.getCompetition(r.competitionId)!;
    expect(comp.settings?.formula).toBeUndefined();
    expect(comp.settings?.questConfig).toBeUndefined();
  });
});
