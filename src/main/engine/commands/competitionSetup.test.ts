/**
 * Création, réglages et suppression d'une épreuve (docs/adr/0018), base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { effectiveSettings } from './sport';
import { validatePoolScore } from '../../../shared/domain/pools/poolOrchestration';
import {
  flatSettingsOf,
  formulaFromCustom,
  legacyFormulaOf,
} from '../../../shared/domain/formula/formulaV2';
import { createDefaultCustomFormula } from '../../../shared/utils/tournamentTemplates';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let competitionId: string;
const changes: string[] = [];

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  changes.length = 0;
  ctx = { db, emitChange: c => changes.push(c.scope) };
  competitionId = db.createCompetition({
    title: 'Inscription',
    date: new Date('2026-12-06'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as never,
  }).id;
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;

d('épreuves (docs/adr/0018)', () => {
  it('createCompetition : défauts du moteur, réglages choisis fusionnés, clé inconnue et valeur invalide refusées', async () => {
    const r = await invoke(
      ctx,
      'createCompetition' as never,
      {
        title: 'Open de Lyon',
        date: '2026-12-13',
        weapon: 'S',
        gender: 'F',
        category: 'U17',
        location: 'Lyon',
        settings: { thirdPlaceMatch: true },
      } as never
    );
    const id = (r as any).competitionId as string;
    const comp = db.getCompetition(id)!;
    expect(comp).toMatchObject({ title: 'Open de Lyon', weapon: 'S', category: 'U17' });
    expect(comp.settings.thirdPlaceMatch).toBe(true);
    expect(comp.settings.defaultPoolMaxScore).toBeGreaterThan(0);
    expect(changes).toContain('competitions');
    await expect(
      invoke(
        ctx,
        'createCompetition' as never,
        {
          title: 'X',
          date: '2026-12-13',
          weapon: 'E',
          gender: 'M',
          category: 'SEN',
          settings: { inconnu: 1 },
        } as never
      )
    ).rejects.toMatchObject({ code: 'invalid_input' });
    // Valeur invalide : refusée à l'entrée (schéma des réglages)
    await expect(
      call('updateCompetitionSettings', { settings: { defaultPoolMaxScore: 'cinq' } })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('createCompetition : réglage questExcludedKeepsPoints posé à toute création, même demandé à faux (docs/adr/0052)', async () => {
    const base = { title: 'Quest', date: '2026-12-13', gender: 'X', category: 'SEN' };
    for (const input of [
      { ...base, weapon: 'L' },
      { ...base, weapon: 'E' },
      { ...base, weapon: 'L', settings: { questExcludedKeepsPoints: false } },
    ]) {
      const r = await invoke(ctx, 'createCompetition' as never, input as never);
      const comp = db.getCompetition((r as any).competitionId)!;
      expect(comp.settings.questExcludedKeepsPoints).toBe(true);
    }
    // Épreuve d'avant la règle (créée sans la commande) : réglage absent
    expect(db.getCompetition(competitionId)!.settings.questExcludedKeepsPoints).toBeUndefined();
    // Non modifiable ensuite : changement refusé, même valeur acceptée (écran qui renvoie tout)
    await expect(
      call('updateCompetitionSettings', { settings: { questExcludedKeepsPoints: true } })
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    const created = await invoke(
      ctx,
      'createCompetition' as never,
      { ...base, weapon: 'L' } as never
    );
    const id = (created as any).competitionId as string;
    await expect(
      invoke(
        ctx,
        'updateCompetitionSettings' as never,
        {
          competitionId: id,
          settings: { questExcludedKeepsPoints: false },
        } as never
      )
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    await invoke(
      ctx,
      'updateCompetitionSettings' as never,
      {
        competitionId: id,
        settings: { ...db.getCompetition(id)!.settings, thirdPlaceMatch: true },
      } as never
    );
    expect(db.getCompetition(id)!.settings).toMatchObject({
      questExcludedKeepsPoints: true,
      thirdPlaceMatch: true,
    });
  });

  it('createCompetition : catégories M23 et +35 enregistrées, relues, scores par défaut (docs/adr/0050)', async () => {
    const base = { title: 'CdF', date: '2027-06-20', weapon: 'F', gender: 'F' };
    for (const [category, table] of [
      ['U23', 15],
      ['V35', 10],
    ] as const) {
      const r = await invoke(ctx, 'createCompetition' as never, { ...base, category } as never);
      const comp = db.getCompetition((r as any).competitionId as string)!;
      expect(comp.category).toBe(category);
      expect(comp.settings).toMatchObject({ defaultPoolMaxScore: 5, defaultTableMaxScore: table });
    }
    // Épreuve existante (code d'avant) relue à l'identique
    expect(db.getCompetition(competitionId)!.category).toBe(Category.SENIOR);
    await expect(
      invoke(ctx, 'createCompetition' as never, { ...base, category: 'M23' } as never)
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('createCompetition : formule v2 écrite pour toute arme, sans customFormula ; même formule, mêmes réglages (ADR-0036, 2026-11-30)', async () => {
    const base = { title: 'F', date: '2026-12-13', gender: 'X', category: 'SEN' };
    const read = (id: string) => db.getCompetition(id)!;
    // Sans modèle : formule construite depuis les réglages par défaut, relue à l'identique
    for (const weapon of ['E', 'C', 'L']) {
      const r = await invoke(ctx, 'createCompetition' as never, { ...base, weapon } as never);
      const comp = read((r as any).competitionId);
      expect(comp.settings.formula?.version).toBe(2);
      expect(comp.settings.customFormula).toBeUndefined();
      const defaults = buildDefaultCompetitionSettings({
        weapon: weapon as Weapon,
        category: Category.SENIOR,
      })!;
      // Identifiants de phase de l'arme « Autre » tirés de l'horloge : comparés sans eux
      const noIds = (f: { phases: Array<{ id: string }> }) =>
        f.phases.map(({ id: _id, ...p }) => p);
      expect(noIds(comp.settings.formula!)).toEqual(
        noIds(
          legacyFormulaOf({
            weapon: weapon as Weapon,
            category: Category.SENIOR,
            settings: defaults,
          })
        )
      );
    }
    // Une même formule donnée à trois armes (épée, Autre, sabre ; le Sabre Laser impose ses
    // scores, règle d'arme) : mêmes réglages de formule relus
    const formula = read(competitionId).settings.formula
      ? read(competitionId).settings.formula!
      : legacyFormulaOf({ weapon: Weapon.EPEE, category: Category.SENIOR, settings: {} });
    const flats = [];
    for (const weapon of ['E', 'C', 'S']) {
      const r = await invoke(
        ctx,
        'createCompetition' as never,
        { ...base, weapon, settings: { formula } } as never
      );
      const s = read((r as any).competitionId).settings;
      expect(s.formula).toEqual(formula);
      // Tour Quest : marqueur posé aussi avec une formule dans le patch (ADR-0052)
      expect(s.questExcludedKeepsPoints).toBe(true);
      flats.push(flatSettingsOf(s.formula!));
      for (const [k, v] of Object.entries(flatSettingsOf(formula)))
        if (v !== undefined) expect((s as any)[k], `${weapon} · ${k}`).toEqual(v);
    }
    expect(flats[1]).toEqual(flats[0]);
    expect(flats[2]).toEqual(flats[0]);
  });

  it('createCompetition « Autre » avec customFormula dans le patch (défauts de l’écran) : formule v2 écrite, ancien format effacé (ADR-0036, 2026-11-30)', async () => {
    const defaults = buildDefaultCompetitionSettings({
      weapon: Weapon.CUSTOM,
      category: Category.SENIOR,
    })!;
    const cf = { ...createDefaultCustomFormula(), ruleSet: 'modern' as const };
    const r = await invoke(
      ctx,
      'createCompetition' as never,
      {
        title: 'Autre',
        date: '2026-12-13',
        weapon: 'C',
        gender: 'X',
        category: 'SEN',
        settings: { ...defaults, customFormula: cf },
      } as never
    );
    const s = db.getCompetition((r as any).competitionId)!.settings;
    expect(s.customFormula).toBeUndefined();
    expect(s.formula).toEqual(formulaFromCustom(cf));
    // Tour Quest : marqueur posé aussi avec l'ancien format dans le patch (ADR-0052)
    expect(s.questExcludedKeepsPoints).toBe(true);
    expect(s.formula?.general.ruleSet).toBe('modern');
    // Réglages plats dérivés de cette formule (ils primaient dans l'ancien format) : 2 tours, 4 touches
    const two = {
      ...createDefaultCustomFormula(),
      phases: [
        createDefaultCustomFormula().phases[0],
        {
          ...createDefaultCustomFormula().phases[0],
          id: 'p2',
          config: { ...(createDefaultCustomFormula().phases[0].config as object), roundIndex: 1 },
        },
        createDefaultCustomFormula().phases[1],
      ].map(p =>
        p.type === 'pool_round' ? { ...p, config: { ...(p.config as object), maxScore: 4 } } : p
      ),
    };
    const r2 = await invoke(
      ctx,
      'createCompetition' as never,
      {
        title: 'Autre 2',
        date: '2026-12-13',
        weapon: 'C',
        gender: 'X',
        category: 'SEN',
        settings: { customFormula: two },
      } as never
    );
    const s2 = db.getCompetition((r2 as any).competitionId)!.settings;
    expect(s2.customFormula).toBeUndefined();
    const derived = Object.fromEntries(
      Object.entries(flatSettingsOf(s2.formula!)).filter(([, v]) => v !== undefined)
    );
    expect(s2).toMatchObject({ ...derived, poolRounds: 2, defaultPoolMaxScore: 4 });
  });

  it('createCompetition : Sabre Laser individuel et par équipes créés (score max 25)', async () => {
    const base = { title: 'Laser', date: '2026-12-13', weapon: 'L', gender: 'X', category: 'SEN' };
    const solo = await invoke(ctx, 'createCompetition' as never, base as never);
    const soloId = (solo as any).competitionId as string;
    const soloComp = db.getCompetition(soloId)!;
    // Score max 25 / 25 par défaut, réglable (provisoire, #2208) ; fin de combat à 15
    expect(soloComp.settings).toMatchObject({ defaultPoolMaxScore: 25, defaultTableMaxScore: 25 });
    const pool = (maxScore: number, scoreA: number, scoreB: number) =>
      validatePoolScore({ scoreA, scoreB, maxScore, isLaserSabre: true, tieByVictory: false });
    const eff = effectiveSettings(soloComp);
    expect(eff).toMatchObject({ poolMaxScore: 25, tableMaxScore: 25 });
    expect(pool(eff.poolMaxScore, 15, 10)).toBeNull();
    expect(pool(eff.poolMaxScore, 19, 14)).toBeNull();
    expect(pool(eff.poolMaxScore, 25, 20)).toBeNull();
    expect(pool(eff.poolMaxScore, 26, 10)).toBe('score_above_max');
    // Réglage à 30 accepté par la validation de la formule, puis 28-10 accepté
    await invoke(
      ctx,
      'updateCompetitionSettings' as never,
      { competitionId: soloId, settings: { defaultPoolMaxScore: 30 } } as never
    );
    const raised = effectiveSettings(db.getCompetition(soloId)!);
    expect(raised.poolMaxScore).toBe(30);
    expect(pool(raised.poolMaxScore, 28, 10)).toBeNull();
    // Bornes du Sabre Laser individuel : 15 à 50
    for (const v of [10, 51]) {
      await expect(
        invoke(
          ctx,
          'updateCompetitionSettings' as never,
          { competitionId: soloId, settings: { defaultPoolMaxScore: v } } as never
        )
      ).rejects.toMatchObject({ code: 'invalid_settings' });
    }
    const team = await invoke(
      ctx,
      'createCompetition' as never,
      {
        ...base,
        isTeamEvent: true,
        settings: { minTeamSize: 3, teamReserveCount: 1, laserTeamMode: 'points' },
      } as never
    );
    const teamComp = db.getCompetition((team as any).competitionId)!;
    expect(teamComp.isTeamEvent).toBe(true);
    expect(teamComp.settings).toMatchObject({ laserTeamMode: 'points', defaultPoolMaxScore: 5 });
  });

  it('Sabre Laser créé avec l’ancien repli 5 / 21 (#2174 → #2205) : lu 25 / 25 (#2208)', async () => {
    const legacy = (weapon: Weapon, isTeamEvent = false) =>
      db.getCompetition(
        db.createCompetition({
          title: 'Ancienne',
          date: new Date('2026-11-20'),
          weapon,
          gender: Gender.MIXED,
          category: Category.SENIOR,
          isTeamEvent,
          settings: {
            ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
            defaultPoolMaxScore: 5,
            defaultTableMaxScore: 21,
          } as never,
        }).id
      )!;
    const laser = legacy(Weapon.LASER);
    expect(laser.settings).toMatchObject({ defaultPoolMaxScore: 25, defaultTableMaxScore: 25 });
    expect(effectiveSettings(laser)).toMatchObject({ poolMaxScore: 25, tableMaxScore: 25 });
    // Équipes Sabre Laser et escrime olympique : réglages lus tels quels
    expect(legacy(Weapon.LASER, true).settings).toMatchObject({
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 21,
    });
    expect(legacy(Weapon.EPEE).settings).toMatchObject({
      defaultPoolMaxScore: 5,
      defaultTableMaxScore: 21,
    });
  });

  it('escrime olympique inchangée : poule à 5, 6-2 refusé, formule au-delà de 15 refusée', async () => {
    const comp = db.getCompetition(competitionId)!;
    const eff = effectiveSettings(comp);
    expect(eff.poolMaxScore).toBe(5);
    expect(
      validatePoolScore({
        scoreA: 6,
        scoreB: 2,
        maxScore: eff.poolMaxScore,
        isLaserSabre: false,
        tieByVictory: true,
      })
    ).toBe('score_above_max');
    await expect(
      call('updateCompetitionSettings', { settings: { defaultPoolMaxScore: 16 } })
    ).rejects.toMatchObject({ code: 'invalid_settings' });
  });

  it('updateCompetitionDetails : titre, date, lieu ; entrée stricte', async () => {
    const r = await call('updateCompetitionDetails', {
      details: { title: 'Renommée', location: 'Nice', date: '2027-01-02' },
    });
    expect(r.changed.sort()).toEqual(['date', 'location', 'title']);
    const comp = db.getCompetition(competitionId)!;
    expect(comp).toMatchObject({ title: 'Renommée', location: 'Nice' });
    await expect(
      call('updateCompetitionDetails', { details: { weapon: 'S' } })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('couleur de l’épreuve (#2683) : #RRGGBB normalisée à la création et à la modification, le reste refusé', async () => {
    // Donnée sans règle, non journalisée (docs/adr/0018) : la révision ne bouge pas
    const revision = db.eventLog.getRevision(competitionId);
    const r = await call('updateCompetitionDetails', { details: { color: '#ec4899' } });
    expect(r.changed).toEqual(['color']);
    expect(db.getCompetition(competitionId)!.color).toBe('#EC4899');
    expect(db.eventLog.getRevision(competitionId)).toBe(revision);
    expect(db.eventLog.getSince(competitionId, 0)).toHaveLength(revision);
    changes.length = 0;
    await expect(
      call('updateCompetitionDetails', { details: { color: 'red' } })
    ).rejects.toMatchObject({ code: 'invalid_color' });
    expect(db.getCompetition(competitionId)!.color).toBe('#EC4899');
    expect(changes).toEqual([]);

    const create = (color: string, dryRun = false) =>
      invoke(
        ctx,
        'createCompetition' as never,
        {
          title: 'Couleur',
          date: '2026-12-13',
          weapon: 'E',
          gender: 'M',
          category: 'SEN',
          color,
          dryRun,
        } as never
      ) as Promise<any>;
    const created = await create('#10b981');
    expect(db.getCompetition(created.competitionId)!.color).toBe('#10B981');
    expect(db.eventLog.getRevision(created.competitionId)).toBe(0);
    await expect(create('javascript:1', true)).rejects.toMatchObject({ code: 'invalid_color' });
  });

  it('updateCompetitionSettings : fusion, serveur distant prévenu, arme figée après le tirage', async () => {
    const remote = { stop: vi.fn(), settingsChanged: vi.fn() };
    ctx.remote = remote;
    const r = await call('updateCompetitionSettings', {
      settings: { blackCardEnabled: true },
      gender: 'F',
    });
    expect(r.changed).toEqual(['gender', 'settings.blackCardEnabled']);
    const comp = db.getCompetition(competitionId)!;
    expect(comp.settings.blackCardEnabled).toBe(true);
    expect(comp.settings.defaultPoolMaxScore).toBeGreaterThan(0); // fusion, pas remplacement
    expect(remote.settingsChanged).toHaveBeenCalledWith(competitionId, { blackCardEnabled: true });

    // Avant le tirage : l'arme change
    await call('updateCompetitionSettings', { weapon: 'F' });
    expect(db.getCompetition(competitionId)!.weapon).toBe('F');

    for (let i = 0; i < 4; i++) {
      db.addFencer(competitionId, {
        lastName: `N${i}`,
        firstName: 'P',
        status: 'P' as never,
        ranking: i + 1,
      });
    }
    await call('generatePools', { poolCount: 1 });
    await expect(call('updateCompetitionSettings', { weapon: 'E' })).rejects.toMatchObject({
      code: 'draw_done',
    });
    // Réglage non figé : toujours admis (petite finale décidée au tableau)
    await call('updateCompetitionSettings', { settings: { thirdPlaceMatch: true } });
    expect(db.getCompetition(competitionId)!.settings.thirdPlaceMatch).toBe(true);
  });

  it('deleteCompetition : saisie distante arrêtée, épreuve supprimée', async () => {
    const remote = { stop: vi.fn(), settingsChanged: vi.fn() };
    ctx.remote = remote;
    await call('deleteCompetition', {});
    expect(remote.stop).toHaveBeenCalledWith(competitionId);
    expect(db.getCompetition(competitionId)).toBeNull();
  });

  it('getCompetition et listCompetitions : dates ISO, réglages, nombre de tireurs', async () => {
    db.addFencer(competitionId, { lastName: 'A', firstName: 'A' });
    const one = (await invoke(ctx, 'getCompetition' as never, { competitionId } as never)) as any;
    expect(one).toMatchObject({ id: competitionId, title: 'Inscription', weapon: 'E' });
    expect(one.date).toMatch(/^2026-12-06/);
    expect(one.settings.defaultPoolMaxScore).toBeGreaterThan(0);
    const all = (await invoke(ctx, 'listCompetitions' as never, {} as never)) as any[];
    expect(all).toEqual([expect.objectContaining({ id: competitionId, fencerCount: 1 })]);
    await expect(
      invoke(ctx, 'getCompetition' as never, { competitionId: 'inconnue' } as never)
    ).rejects.toMatchObject({ code: 'competition_not_found' });
  });

  it('formule validée à chaque écriture (docs/adr/0012) ; réglage ancien hors bornes toléré', async () => {
    await expect(
      invoke(
        ctx,
        'createCompetition' as never,
        {
          title: 'X',
          date: '2026-12-13',
          weapon: 'E',
          gender: 'M',
          category: 'SEN',
          settings: { poolRounds: 9 },
        } as never
      )
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    await expect(
      call('updateCompetitionSettings', { settings: { poolSizeMin: 7, poolSizeMax: 5 } })
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    // Épreuve 2.0 : score de poule enregistré hors bornes, autre réglage modifiable
    const comp = db.getCompetition(competitionId)!;
    db.updateCompetition(competitionId, {
      settings: { ...comp.settings, defaultPoolMaxScore: 21 } as never,
    });
    await call('updateCompetitionSettings', { settings: { thirdPlaceMatch: true } });
    expect(db.getCompetition(competitionId)!.settings.thirdPlaceMatch).toBe(true);
  });
});
