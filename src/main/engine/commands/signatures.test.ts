import { GROUPE_COMPETITION, operationPermissions } from '../../../shared/api/contractDef';
/**
 * Signatures des feuilles (#2159), base SQLite réelle : règles de la feuille de poule (tireur
 * de la poule, matchs terminés, verrou) et réserve de la feuille de match au tableau.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { generatePools, listMatches } from './sport';
import { invoke } from '../api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

let db: DatabaseManager;
let ctx: CommandContext;
let competitionId: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db };
  competitionId = db.createCompetition({
    title: 'Signatures',
    date: new Date('2026-12-06'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
  }).id;
  for (let i = 0; i < 4; i++) {
    db.addFencer(competitionId, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  generatePools(ctx, competitionId, { poolCount: 1 });
});

afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, { competitionId, ...input } as never) as Promise<any>;

d('signPoolSheet (#2159)', () => {
  it('matchs terminés exigés, puis feuille verrouillée une fois signée par tous', async () => {
    const matches = listMatches(ctx, competitionId);
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerIds = [...new Set(matches.flatMap(m => [m.fencerA!.id, m.fencerB!.id]))];
    await expect(
      call('signPoolSheet', { poolId, fencerId: fencerIds[0], signatureData: PNG })
    ).rejects.toMatchObject({ code: 'fencer_matches_pending' });
    for (const m of matches) {
      await call('recordScore', { matchId: m.matchId, scoreA: 5, scoreB: 1, winner: 'A' });
    }
    const first = await call('signPoolSheet', {
      poolId,
      fencerId: fencerIds[0],
      signatureData: PNG,
    });
    expect(first).toMatchObject({ signed: 1, total: 4, locked: false });
    await call('signPoolSheet', { poolId, fencerId: fencerIds[1], signatureData: PNG });
    await call('signPoolSheet', { poolId, fencerId: fencerIds[2], signatureData: PNG });
    const last = await call('signPoolSheet', {
      poolId,
      fencerId: fencerIds[3],
      signatureData: PNG,
    });
    expect(last).toMatchObject({ signed: 4, locked: true });
    expect(db.getPoolSignatures(poolId)).toHaveLength(4);
    await expect(
      call('signPoolSheet', { poolId, fencerId: fencerIds[0], signatureData: PNG })
    ).rejects.toMatchObject({ code: 'signatures_locked' });
  });

  it('tireur hors poule, image non PNG : refus', async () => {
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    await expect(
      call('signPoolSheet', { poolId, fencerId: 'inconnu', signatureData: PNG })
    ).rejects.toMatchObject({ code: 'fencer_not_in_pool' });
    await expect(
      call('signPoolSheet', { poolId, fencerId: 'x', signatureData: 'data:image/jpeg;base64,AA' })
    ).rejects.toMatchObject({ code: 'invalid_input' });
  });
});

d('signMatchSheet (#2159)', () => {
  it('match de poule refusé, match inconnu refusé', async () => {
    const m = listMatches(ctx, competitionId)[0];
    await expect(
      call('signMatchSheet', { matchId: m.matchId, fencerId: m.fencerA!.id, signatureData: PNG })
    ).rejects.toMatchObject({ code: 'signature_tableau_only' });
    await expect(
      call('signMatchSheet', { matchId: 'zz', fencerId: 'f', signatureData: PNG })
    ).rejects.toMatchObject({ code: 'match_not_found' });
  });
});

d('resetPoolSignatures (ADR-0072)', () => {
  it('efface les signatures de la poule : feuille de nouveau signable', async () => {
    const matches = listMatches(ctx, competitionId);
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerIds = [...new Set(matches.flatMap(m => [m.fencerA!.id, m.fencerB!.id]))];
    for (const m of matches) {
      await call('recordScore', { matchId: m.matchId, scoreA: 5, scoreB: 1, winner: 'A' });
    }
    for (const fencerId of fencerIds) {
      await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    }
    await expect(
      call('signPoolSheet', { poolId, fencerId: fencerIds[0], signatureData: PNG })
    ).rejects.toMatchObject({ code: 'signatures_locked' });

    const reset = await call('resetPoolSignatures', { poolId });
    expect(reset).toEqual({ poolId, cleared: fencerIds.length });
    expect(db.getPoolSignatures(poolId)).toEqual([]);

    const again = await call('signPoolSheet', {
      poolId,
      fencerId: fencerIds[0],
      signatureData: PNG,
    });
    expect(again).toMatchObject({ signed: 1, locked: false });
  });

  it('feuille sans signature : pool_not_signed', async () => {
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    await expect(call('resetPoolSignatures', { poolId })).rejects.toMatchObject({
      code: 'pool_not_signed',
    });
  });

  it('poule en session seule : signée, donc remise à zéro (même recherche que signPoolSheet)', async () => {
    const matches = listMatches(ctx, competitionId);
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerIds = [...new Set(matches.flatMap(m => [m.fencerA!.id, m.fencerB!.id]))];
    for (const m of matches) {
      await call('recordScore', { matchId: m.matchId, scoreA: 5, scoreB: 1, winner: 'A' });
    }
    // Matchs absents de la base : la feuille vit dans l'état de session
    (db as unknown as { db: { prepare(q: string): { run(...a: unknown[]): void } } }).db
      .prepare('DELETE FROM matches WHERE pool_id = ?')
      .run(poolId);
    expect(db.getMatchesByPool(poolId)).toHaveLength(0);
    for (const fencerId of fencerIds) {
      await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    }
    const reset = await call('resetPoolSignatures', { poolId });
    expect(reset).toEqual({ poolId, cleared: fencerIds.length });
    expect(db.getPoolSignatures(poolId)).toEqual([]);
  });

  it('poule inconnue : pool_not_found', async () => {
    await expect(call('resetPoolSignatures', { poolId: 'absente' })).rejects.toMatchObject({
      code: 'pool_not_found',
    });
  });
});

d('resetPoolSignatures : contrat (ADR-0072)', () => {
  it('pas d’outil MCP (choix 4 de l’ADR)', async () => {
    const { reportOperations } = await import('../../../shared/api/contractReports');
    expect((reportOperations.resetPoolSignatures as { mcp?: unknown }).mcp).toBeUndefined();
  });
});

d('resetPoolSignatures : journal, avis, verrou, droit (ADR-0072)', () => {
  const finishAll = async () => {
    for (const m of listMatches(ctx, competitionId)) {
      await call('recordScore', { matchId: m.matchId, scoreA: 5, scoreB: 1, winner: 'A' });
    }
  };
  it('hors journal : la révision de l’épreuve ne bouge pas', async () => {
    await finishAll();
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerId = listMatches(ctx, competitionId)[0].fencerA!.id;
    await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    const before = db.eventLog.getRevision(competitionId);
    await call('resetPoolSignatures', { poolId });
    expect(db.eventLog.getRevision(competitionId)).toBe(before);
  });

  it('publie l’avis pool:signatures_reset avec la poule', async () => {
    const { onCompetitionEvent } = await import('../api/events');
    await finishAll();
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerId = listMatches(ctx, competitionId)[0].fencerA!.id;
    await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    const seen: { type: string; poolId?: string }[] = [];
    const unsubscribe = onCompetitionEvent(e => seen.push(e));
    await call('resetPoolSignatures', { poolId });
    unsubscribe();
    expect(seen).toContainEqual(expect.objectContaining({ type: 'pool:signatures_reset', poolId }));
  });

  it('verrou : après remise à zéro et nouvelle signature complète, la feuille se reverrouille', async () => {
    const matches = listMatches(ctx, competitionId);
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerIds = [...new Set(matches.flatMap(m => [m.fencerA!.id, m.fencerB!.id]))];
    for (const m of matches) {
      await call('recordScore', { matchId: m.matchId, scoreA: 5, scoreB: 1, winner: 'A' });
    }
    for (const fencerId of fencerIds) {
      await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    }
    await call('resetPoolSignatures', { poolId });
    let last: { locked: boolean } | undefined;
    for (const fencerId of fencerIds) {
      last = await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    }
    expect(last).toMatchObject({ locked: true });
    await expect(
      call('signPoolSheet', { poolId, fencerId: fencerIds[0], signatureData: PNG })
    ).rejects.toMatchObject({ code: 'signatures_locked' });
  });

  it('expectedRevision périmée : revision_conflict, rien d’effacé', async () => {
    await finishAll();
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerId = listMatches(ctx, competitionId)[0].fencerA!.id;
    await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    const stale = db.eventLog.getRevision(competitionId) + 99;
    await expect(
      call('resetPoolSignatures', { poolId, expectedRevision: stale })
    ).rejects.toMatchObject({ code: 'revision_conflict' });
    expect(db.getPoolSignatures(poolId)).toHaveLength(1);
  });

  it('droit : gestion de l’épreuve (groupe OU de competition:*), pas le score', async () => {
    const { reportOperations } = await import('../../../shared/api/contractReports');
    expect(operationPermissions(reportOperations.resetPoolSignatures as never)).toEqual([
      'pools:close',
    ]);
  });

  it('tableau tiré : refus bracket_exists, signatures conservées', async () => {
    await finishAll();
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerId = listMatches(ctx, competitionId)[0].fencerA!.id;
    await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    await call('generateTableau', {});
    await expect(call('resetPoolSignatures', { poolId })).rejects.toMatchObject({
      code: 'bracket_exists',
    });
    expect(db.getPoolSignatures(poolId)).toHaveLength(1);
  });
});

d('resetPoolSignatures : documentation du contrat (ADR-0008)', () => {
  it('docs/API_CONTRACT.md liste l’opération', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const doc = fs.readFileSync(
      path.resolve(__dirname, '../../../../docs/API_CONTRACT.md'),
      'utf8'
    );
    expect(doc).toContain('| `resetPoolSignatures` |');
  });

  it('remise à zéro : aucun avis de feuille mise à jour sur le canal de l’écran (pas de pool_signature_updated, ADR-0072)', async () => {
    const { onRemoteActivityEvent } = await import('../api/events');
    for (const m of listMatches(ctx, competitionId)) {
      await call('recordScore', { matchId: m.matchId, scoreA: 5, scoreB: 1, winner: 'A' });
    }
    const poolId = db.getCompetitionPools(competitionId)[0].id;
    const fencerId = listMatches(ctx, competitionId)[0].fencerA!.id;
    await call('signPoolSheet', { poolId, fencerId, signatureData: PNG });
    const seen: unknown[] = [];
    const stop = onRemoteActivityEvent(e => seen.push(e));
    await call('resetPoolSignatures', { poolId });
    stop();
    expect(seen).toEqual([]);
  });
});
