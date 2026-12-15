/**
 * Consolante (docs/adr/0078) : construction, entrants, création au bon moment, fin, classement
 */
import { describe, expect, it } from 'vitest';
import type { Fencer, PoolRanking } from '../../types';
import {
  buildPlate,
  firstRoundLosers,
  isPlateMatchId,
  plateDone,
  plateEntrants,
  plateRanking,
  plateSettled,
  plateStarted,
  plateStateOf,
  poolEliminated,
  syncPlate,
} from './plate';
import { buildTableauMatches } from './tableauCalculations';
import { propagateWinners, type TableauMatch } from './tableauTypes';

const fencer = (i: number): Fencer =>
  ({ id: `f${i}`, firstName: `F${i}`, lastName: `L${i}` }) as Fencer;
const fencers = (n: number, from = 1) => Array.from({ length: n }, (_, i) => fencer(from + i));
const ranking = (list: Fencer[]): PoolRanking[] =>
  list.map((f, i) => ({
    fencer: f,
    rank: i + 1,
    victories: 0,
    defeats: 0,
    matchesPlayed: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  }));

const num = (f: Fencer) => Number(f.id.slice(1));
/** Joue un tour : le mieux classé (plus petit numéro) gagne 15-10 */
function playRound(matches: TableauMatch[], round: number, size: number) {
  for (const m of matches) {
    if (m.round !== round || m.isBye || !m.fencerA || !m.fencerB || m.winner) continue;
    const aWins = num(m.fencerA) < num(m.fencerB);
    Object.assign(m, {
      scoreA: aWins ? 15 : 10,
      scoreB: aWins ? 10 : 15,
      winner: aWins ? m.fencerA : m.fencerB,
    });
  }
  propagateWinners(matches, size);
}

function playAll(matches: TableauMatch[], size: number) {
  for (let r = size; r >= 2; r /= 2) playRound(matches, r, size);
  playRound(matches, 3, size);
}

describe('buildPlate : construction', () => {
  it.each([
    [3, 4],
    [5, 8],
    [8, 8],
    [13, 16],
  ])('%i entrants : tableau de %i, exempts aux premiers rangs', (n, size) => {
    const entrants = fencers(n);
    const plate = buildPlate(entrants, false)!;
    expect(plate.size).toBe(size);
    expect(plate.entrants).toEqual(entrants.map(f => f.id));
    const first = plate.matches.filter(m => m.round === size);
    expect(first).toHaveLength(size / 2);
    // Exempts : les meilleurs entrants passent sans combattre
    const byes = first.filter(m => m.isBye);
    expect(byes).toHaveLength(size - n);
    const byeWinners = byes.map(m => m.winner!.id).sort();
    expect(byeWinners).toEqual(
      entrants
        .slice(0, size - n)
        .map(f => f.id)
        .sort()
    );
    // 1 contre le dernier (placement strict FIE)
    const top = first.find(m => m.fencerA?.id === 'f1' || m.fencerB?.id === 'f1')!;
    if (!top.isBye) expect([top.fencerA!.id, top.fencerB!.id]).toContain(`f${size}`);
  });

  it('identifiants plate-<tour>-<position>, préfixés par le groupe', () => {
    const plate = buildPlate(fencers(4), true)!;
    expect(plate.id).toBe('plate');
    expect(plate.matches.map(m => m.id).sort()).toEqual(
      ['plate-4-0', 'plate-4-1', 'plate-2-0', 'plate-3-0'].sort()
    );
    expect(plate.matches.every(m => isPlateMatchId(m.id))).toBe(true);
    const grouped = buildPlate(fencers(4), false, 'M')!;
    expect(grouped.id).toBe('M:plate');
    expect(grouped.matches.every(m => m.id.startsWith('M:plate-'))).toBe(true);
    expect(grouped.matches.every(m => isPlateMatchId(m.id))).toBe(true);
    expect(isPlateMatchId('cons-16-8-2')).toBe(false);
  });

  it('petite finale selon le réglage', () => {
    expect(buildPlate(fencers(4), true)!.matches.some(m => m.round === 3)).toBe(true);
    expect(buildPlate(fencers(4), false)!.matches.some(m => m.round === 3)).toBe(false);
  });

  it('moins de 2 entrants : pas de consolante', () => {
    expect(buildPlate([], false)).toBeNull();
    expect(buildPlate(fencers(1), false)).toBeNull();
  });

  it('2 entrants : une finale', () => {
    const plate = buildPlate(fencers(2), true)!;
    expect(plate.size).toBe(2);
    expect(plate.matches.map(m => m.round)).toEqual([2]);
  });
});

describe('entrants', () => {
  const field = fencers(12);
  const main = () => buildTableauMatches(ranking(field.slice(0, 8)), 8, false, false);

  it('perdants du premier tour : null tant que le tour est en cours, puis par rang d’entrée', () => {
    const m = main();
    expect(firstRoundLosers(m)).toBeNull();
    playRound(m, 8, 8);
    const losers = firstRoundLosers(m)!;
    expect(losers).toHaveLength(4);
    // Le meilleur placé gagne : perdants 5 à 8, dans l'ordre d'entrée (pas l'ordre des matchs)
    expect(losers.map(f => f.id)).toEqual(['f5', 'f6', 'f7', 'f8']);
  });

  it('perdants du premier tour : exempts exclus', () => {
    // 6 tireurs dans un tableau de 8 : les deux premiers sont exempts
    const m = buildTableauMatches(ranking(field.slice(0, 6)), 8, false, false);
    expect(m.filter(x => x.round === 8 && x.isBye)).toHaveLength(2);
    playRound(m, 8, 8);
    expect(firstRoundLosers(m)!.map(f => f.id)).toEqual(['f5', 'f6']);
  });

  it('perdants du premier tour : rang d’entrée, surprise comprise', () => {
    const m = main();
    // f8 bat f1 : f1 (entré 1ᵉʳ) passe devant les perdants 5 à 7
    const upset = m.find(x => x.round === 8 && [x.fencerA?.id, x.fencerB?.id].includes('f1'))!;
    const f8 = upset.fencerA!.id === 'f8' ? upset.fencerA! : upset.fencerB!;
    Object.assign(upset, {
      scoreA: upset.fencerA === f8 ? 15 : 10,
      scoreB: upset.fencerB === f8 ? 15 : 10,
      winner: f8,
    });
    playRound(m, 8, 8);
    expect(firstRoundLosers(m)!.map(f => f.id)).toEqual(['f1', 'f5', 'f6', 'f7']);
  });

  it('éliminés des poules : hors tableau, ordre du classement, retirés écartés', () => {
    const m = main();
    const overall = ranking(field);
    const last = new Set(field.map(f => f.id));
    const elim = poolEliminated(overall, last, m, id => id === 'f11');
    expect(elim.map(f => f.id)).toEqual(['f9', 'f10', 'f12']);
  });

  it('pool : connus dès le tirage ; firstRound et both : à la fin du premier tour', () => {
    const m = main();
    const elim = fencers(4, 9);
    expect(plateEntrants({ entrants: 'pool', thirdPlace: false }, m, elim)!.map(f => f.id)).toEqual(
      ['f9', 'f10', 'f11', 'f12']
    );
    expect(plateEntrants({ entrants: 'firstRound', thirdPlace: false }, m, elim)).toBeNull();
    expect(plateEntrants({ entrants: 'both', thirdPlace: false }, m, elim)).toBeNull();
    playRound(m, 8, 8);
    expect(plateEntrants({ entrants: 'firstRound', thirdPlace: false }, m, elim)).toHaveLength(4);
    // both : perdants du premier tour d'abord, puis éliminés des poules
    const both = plateEntrants({ entrants: 'both', thirdPlace: false }, m, elim)!;
    expect(both).toHaveLength(8);
    expect(both.slice(4).map(f => f.id)).toEqual(['f9', 'f10', 'f11', 'f12']);
  });
});

describe('syncPlate : création au bon moment, entrants figés au premier match joué', () => {
  const field = fencers(8);
  const elim = fencers(3, 9);

  it('sans réglage : aucune consolante', () => {
    const m = buildTableauMatches(ranking(field), 8, false, false);
    expect(syncPlate(null, undefined, m, elim)).toBeNull();
    expect(plateDone(null, undefined, m, elim)).toBe(true);
  });

  it('pool : créée au tirage', () => {
    const m = buildTableauMatches(ranking(field), 8, false, false);
    const plate = syncPlate(null, { entrants: 'pool', thirdPlace: false }, m, elim)!;
    expect(plate.entrants).toEqual(['f9', 'f10', 'f11']);
    expect(plateDone(plate, { entrants: 'pool', thirdPlace: false }, m, elim)).toBe(false);
  });

  it('firstRound : créée à la fin du premier tour, puis ne change plus d’entrants', () => {
    const s = { entrants: 'firstRound' as const, thirdPlace: false };
    const m = buildTableauMatches(ranking(field), 8, false, false);
    expect(syncPlate(null, s, m, elim)).toBeNull();
    // Rien à attendre tant que les entrants ne sont pas connus : la consolante viendra
    expect(plateDone(null, s, m, elim)).toBe(false);
    playRound(m, 8, 8);
    const plate = syncPlate(null, s, m, elim)!;
    expect(plate.size).toBe(4);
    const again = syncPlate(plate, s, m, fencers(5, 20));
    expect(again).toBe(plate);
  });

  it('non commencée : elle suit une correction du premier tour', () => {
    const s = { entrants: 'firstRound' as const, thirdPlace: false };
    const m = buildTableauMatches(ranking(field), 8, false, false);
    playRound(m, 8, 8);
    const plate = syncPlate(null, s, m, elim)!;
    expect(plateStarted(plate)).toBe(false);
    // Correction : f5 bat f4, f4 entre dans la consolante à sa place
    const fix = m.find(x => x.round === 8 && [x.fencerA?.id, x.fencerB?.id].includes('f4'))!;
    const f5 = fix.fencerA!.id === 'f5' ? fix.fencerA! : fix.fencerB!;
    Object.assign(fix, { winner: f5 });
    const rebuilt = syncPlate(plate, s, m, elim)!;
    expect(rebuilt).not.toBe(plate);
    expect(rebuilt.entrants).toEqual(['f4', 'f6', 'f7', 'f8']);
    // Score effacé : entrants inconnus, la consolante se retire
    Object.assign(fix, { winner: null, scoreA: null, scoreB: null });
    expect(syncPlate(rebuilt, s, m, elim)).toBeNull();
  });

  it('commencée (un match joué) : entrants figés ; les exemptions ne comptent pas', () => {
    const s = { entrants: 'firstRound' as const, thirdPlace: false };
    const m = buildTableauMatches(ranking(field), 8, false, false);
    playRound(m, 8, 8);
    const plate = syncPlate(null, s, m, elim)!;
    playRound(plate.matches, plate.size, plate.size);
    expect(plateStarted(plate)).toBe(true);
    const fix = m.find(x => x.round === 8 && [x.fencerA?.id, x.fencerB?.id].includes('f4'))!;
    Object.assign(fix, { winner: fix.fencerA!.id === 'f4' ? fix.fencerB : fix.fencerA });
    expect(syncPlate(plate, s, m, elim)!.entrants).toEqual(plate.entrants);
    // Abandon ou forfait (vainqueur sans score) : la consolante est commencée
    const fresh = syncPlate(null, s, m, elim)!;
    const forfeit = fresh.matches.find(x => x.fencerA && x.fencerB && !x.isBye)!;
    const unplayed = { ...fresh, matches: fresh.matches.map(x => ({ ...x })) };
    expect(plateStarted(unplayed)).toBe(false);
    Object.assign(
      unplayed.matches.find(x => x.id === forfeit.id)!,
      {
        winner: forfeit.fencerA,
        specialStatus: { status: 'forfait' },
      }
    );
    expect(plateStarted(unplayed)).toBe(true);
    // 3 entrants : une exemption, rien de joué
    expect(plateStarted(buildPlate(fencers(3), false))).toBe(false);
    expect(plateStarted(null)).toBe(false);
  });

  it('fin : la consolante terminée termine la phase', () => {
    const s = { entrants: 'pool' as const, thirdPlace: true };
    const m = buildTableauMatches(ranking(field), 8, false, false);
    const plate = syncPlate(null, s, m, fencers(4, 9))!;
    expect(plateSettled(plate)).toBe(false);
    playAll(plate.matches, plate.size);
    const done = syncPlate(plate, s, m, [])!;
    expect(done.isComplete).toBe(true);
    expect(plateSettled(done)).toBe(true);
    expect(plateDone(done, s, m, [])).toBe(true);
  });

  it('moins de 2 entrants une fois connus : rien à attendre', () => {
    const s = { entrants: 'pool' as const, thirdPlace: false };
    const m = buildTableauMatches(ranking(field), 8, false, false);
    expect(syncPlate(null, s, m, fencers(1, 9))).toBeNull();
    expect(plateDone(null, s, m, fencers(1, 9))).toBe(true);
  });
});

describe('plateRanking', () => {
  it('vide tant que la finale n’est pas jouée', () => {
    expect(plateRanking(null)).toEqual([]);
  });

  it('vainqueur, finaliste, petite finale, puis par tour', () => {
    const plate = buildPlate(fencers(8, 9), true)!;
    playAll(plate.matches, plate.size);
    const r = plateRanking(plate);
    expect(r).toHaveLength(8);
    expect(r[0]).toMatchObject({ rank: 1, fencer: { id: 'f9' } });
    expect(r[1].rank).toBe(2);
    expect(r[2].rank).toBe(3);
    expect(r[3].rank).toBe(4);
    // Éliminés en quart : par tour atteint, puis rang d'entrée dans la consolante
    expect(r.map(x => [x.rank, x.fencer.id])).toEqual(
      [9, 10, 11, 12, 13, 14, 15, 16].map((n, i) => [i + 1, `f${n}`])
    );
  });

  it('sans petite finale : deux 3es ex aequo', () => {
    const plate = buildPlate(fencers(4, 9), false)!;
    playAll(plate.matches, plate.size);
    const r = plateRanking(plate);
    expect(r.filter(x => x.rank === 3)).toHaveLength(2);
  });
});

describe('plateStateOf', () => {
  it('forme vérifiée', () => {
    expect(plateStateOf(null)).toBeNull();
    expect(plateStateOf({ id: 'plate' })).toBeNull();
    const plate = buildPlate(fencers(3), false)!;
    expect(plateStateOf(JSON.parse(JSON.stringify(plate)))).toEqual(plate);
  });
});
