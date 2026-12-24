/**
 * Module arbitre /js/refereeCards.js (#1401) : règles des cartons et de la passivité.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import {
  passivityCardAllowed as sharedPassivityCardAllowed,
  passivityWinner as sharedPassivityWinner,
} from '../../shared/domain/match/matchEndValidation';
import { CARD_REASON_LABELS } from '../../shared/domain/penalties/cardSystem';
import { PASSIVITY_STEPS } from '../../shared/domain/teams/passivityCardTypes';
import {
  blackCardAwaitsDtCall as sharedAwaitsDt,
  buildCard,
  getReasonsByGroupForWeapon,
  getWeaponCardConfig,
} from '../../shared/domain/penalties/cards';
import { Card, CardGroup, CardReason, Weapon } from '../../shared/types';

const req = createRequire(import.meta.url);
const C = req('./refereeCards.js');
const F = req('./refereeFaults.js');

describe('refereeCards.js cartons', () => {
  it('modernYellowOrRed : rouge si déjà jaune ou rouge', () => {
    expect(C.modernYellowOrRed([])).toBe('yellow');
    expect(C.modernYellowOrRed(['white'])).toBe('yellow');
    expect(C.modernYellowOrRed(['yellow'])).toBe('red');
    expect(C.modernYellowOrRed(['red'])).toBe('red');
  });

  it('cardFromGroup : classique (historique) et moderne', () => {
    const h = (o: Record<number, number>) => ({ isModern: false, history: o });
    expect(C.cardFromGroup(1, h({}))).toBe('white');
    expect(C.cardFromGroup(1, h({ 1: 1 }))).toBe('yellow');
    expect(C.cardFromGroup(1, h({ 1: 5 }))).toBe('yellow');
    expect(C.cardFromGroup(2, h({}))).toBe('yellow');
    expect(C.cardFromGroup(2, h({ 2: 1 }))).toBe('red');
    expect(C.cardFromGroup(3, h({}))).toBe('red');
    expect(C.cardFromGroup(3, h({ 3: 1 }))).toBe('black');
    expect(C.cardFromGroup(1, { isModern: false })).toBe('white');
    // Escrime olympique, numérotation FIE (#2207) : 1er groupe jaune puis rouge, 2e et 3e rouge
    expect(C.cardFromGroup(1, { isModern: true, standardCards: [] })).toBe('yellow');
    expect(C.cardFromGroup(1, { isModern: true, standardCards: ['yellow'] })).toBe('red');
    expect(C.cardFromGroup(1, { isModern: true, standardCards: ['red'] })).toBe('red');
    expect(C.cardFromGroup(2, { isModern: true, standardCards: [] })).toBe('red');
    expect(C.cardFromGroup(3, { isModern: true, standardCards: [] })).toBe('red');
    expect(C.cardFromGroup(3, { isModern: true, history: { 3: 1 } })).toBe('black');
  });

  it('cardEffect : classique +3 / +5, blanc, 2e blanc -> jaune', () => {
    expect(C.cardEffect({ cardType: 'white', isModern: false, whiteCount: 0 })).toEqual({
      cardType: 'white',
      secondWhite: false,
      opponentPoints: 0,
      notify: null,
    });
    expect(C.cardEffect({ cardType: 'white', isModern: false, whiteCount: 1 })).toEqual({
      cardType: 'yellow',
      secondWhite: true,
      opponentPoints: 3,
      notify: 'referee.opp_plus3',
    });
    expect(C.cardEffect({ cardType: 'red', isModern: false, whiteCount: 0 })).toMatchObject({
      opponentPoints: 5,
      notify: 'referee.opp_plus5',
    });
  });

  it('cardEffect : moderne, jaune sans point, rouge +1', () => {
    expect(C.cardEffect({ cardType: 'yellow', isModern: true, whiteCount: 0 })).toMatchObject({
      opponentPoints: 0,
      notify: null,
    });
    expect(C.cardEffect({ cardType: 'red', isModern: true, whiteCount: 0 })).toMatchObject({
      opponentPoints: 1,
      notify: 'referee.opp_plus1',
    });
  });

  it('cardVibration', () => {
    expect(C.cardVibration('red')).toEqual([100, 50, 100]);
    expect(C.cardVibration('yellow')).toBe(80);
    expect(C.cardVibration('white')).toBe(40);
  });
});

describe('refereeCards.js passivité', () => {
  it('nextPassivityCard : rouge, noir, puis plus rien (FIE t.124 d’août 2026, ADR-0028 § 5 bis)', () => {
    expect(C.nextPassivityCard([])).toBe('p-red');
    expect(C.nextPassivityCard(['yellow', 'p-red'])).toBe('p-black');
    expect(C.nextPassivityCard(['p-red', 'p-black'])).toBeNull();
    // Jaune P d'avant le 2026-12-09 : hors de la suite
    expect(C.nextPassivityCard(['p-yellow'])).toBe('p-red');
  });

  it('nextPassivityCard : même suite que les relais par équipes du domaine', () => {
    const seq = [[], ['p-red']].map(cards => C.nextPassivityCard(cards));
    expect(seq).toEqual(PASSIVITY_STEPS.map(t => `p-${t}`));
  });

  it('passivityWinner : score, puis classement initial, puis tirage', () => {
    const fa = { ranking: 5 };
    const fb = { initialRanking: 2 };
    expect(C.passivityWinner({ scoreA: 3, scoreB: 1, fencerA: fa, fencerB: fb })).toEqual({
      action: 'finish',
      winner: 'A',
      reasonKey: 'referee.reason_passivity',
    });
    expect(C.passivityWinner({ scoreA: 1, scoreB: 3 }).winner).toBe('B');
    expect(C.passivityWinner({ scoreA: 2, scoreB: 2, fencerA: fa, fencerB: fb })).toEqual({
      action: 'finish',
      winner: 'B',
      reasonKey: 'referee.reason_passivity_seed',
    });
    expect(
      C.passivityWinner({ scoreA: 2, scoreB: 2, fencerA: { ranking: 1 }, fencerB: {} }).winner
    ).toBe('A');
    expect(C.passivityWinner({ scoreA: 2, scoreB: 2, fencerA: {}, fencerB: fb }).winner).toBe('B');
    expect(C.passivityWinner({ scoreA: 2, scoreB: 2, fencerA: {}, fencerB: {} })).toEqual({
      action: 'tiebreak',
    });
    expect(
      C.passivityWinner({ scoreA: 2, scoreB: 2, fencerA: { ranking: 3 }, fencerB: { ranking: 3 } })
    ).toEqual({ action: 'tiebreak' });
  });

  it('passivityWinner : parité avec le module partagé (matchEndValidation.ts, #1829)', () => {
    const fencers = [
      undefined,
      null,
      {},
      { ranking: 1 },
      { ranking: 3 },
      { initialRanking: 2 },
      { initialRanking: 2, ranking: 9 },
      { initialRanking: null, ranking: 4 },
      { initialRanking: '5' },
      { ranking: 0 },
      { ranking: -2 },
      { ranking: 'abc' },
      { initialRanking: 1, tableauSeed: 8 },
      { tableauSeed: 3 },
      { tableauSeed: 0, ranking: 2 },
      { tableauSeed: null, initialRanking: 6 },
    ];
    const scores = [
      [0, 0],
      [2, 2],
      [3, 1],
      [1, 3],
      [14, 14],
    ];
    let count = 0;
    for (const [scoreA, scoreB] of scores)
      for (const fencerA of fencers)
        for (const fencerB of fencers) {
          const s = { scoreA, scoreB, fencerA, fencerB };
          expect(C.passivityWinner(s)).toEqual(sharedPassivityWinner(s));
          count++;
        }
    expect(count).toBe(scores.length * fencers.length * fencers.length);
  });

  it('blackCardAwaitsDtCall : parité avec le domaine (#2209)', () => {
    for (const olympic of [true, false])
      for (const training of [true, false])
        for (const dtAnswered of [true, false]) {
          const s = { olympic, training, dtAnswered };
          expect(C.blackCardAwaitsDtCall(s)).toBe(sharedAwaitsDt(s));
        }
    expect(sharedAwaitsDt({ olympic: false, training: false, dtAnswered: false })).toBe(true);
  });

  it('passivityCardAllowed : pas de carton P à 14:14, parité avec le domaine (#2214)', () => {
    expect(C.passivityCardAllowed({ scoreA: 14, scoreB: 14, scoreLimit: 15 })).toBe(false);
    expect(C.passivityCardAllowed({ scoreA: 14, scoreB: 13, scoreLimit: 15 })).toBe(true);
    expect(C.passivityCardAllowed({ scoreA: 14, scoreB: 14, scoreLimit: 0 })).toBe(true);
    for (const scoreLimit of [undefined, null, 0, 1, 5, 10, 15, 45, Infinity])
      for (const scoreA of [0, 4, 9, 13, 14, 44])
        for (const scoreB of [0, 4, 9, 13, 14, 44]) {
          const s = { scoreA, scoreB, scoreLimit };
          expect(C.passivityCardAllowed(s)).toBe(sharedPassivityCardAllowed(s));
        }
  });

  it('cardFromGroup olympique : parité avec determineCardType (domain/penalties/cards.ts, #2207)', () => {
    // Un motif FIE par groupe ; récidive du 3e groupe : noir, test cardFromGroup
    const reasonOf: Record<number, CardReason> = {
      1: CardReason.FIE_BODY_CONTACT,
      2: CardReason.FIE_UNARMED_ARM,
      3: CardReason.FIE_UNFAIR_FIGHT,
    };
    // Toutes les suites de 1 à 4 fautes, sans récidive du 3e groupe
    const sequences: number[][] = [[]];
    for (let n = 0; n < 4; n++)
      for (const s of sequences.filter(q => q.length === n))
        for (const g of [1, 2, 3]) if (!(g === 3 && s.includes(3))) sequences.push([...s, g]);
    let count = 0;
    for (const weapon of [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE])
      for (const seq of sequences.filter(q => q.length > 0)) {
        const domain: Card[] = [];
        const tablet: string[] = [];
        for (const group of seq) {
          const fromTablet = C.cardFromGroup(group, { isModern: true, standardCards: tablet });
          const card = buildCard({
            id: `c${count}`,
            at: new Date(0),
            matchId: 'm',
            fencerId: 'f',
            reason: reasonOf[group],
            previousCards: domain,
            weapon,
          });
          expect(fromTablet, `${weapon} ${seq.join('-')}`).toBe(card.type.toLowerCase());
          expect(card.group).toBe(group);
          tablet.push(fromTablet);
          domain.push(card);
          count++;
        }
      }
    expect(count).toBeGreaterThan(100);
  });

  it('Sabre Laser : carton par groupe, parité tablette / domaine (#2209)', () => {
    // 3e groupe : rouge, puis noir à la récidive (Livret 3 ASL) ; 4e : noir ; la suite s'arrête là
    const reasonOf: Record<number, CardReason> = {
      1: CardReason.COUNTER_ATTACK,
      2: CardReason.ESTOC,
      3: CardReason.BRUTALITY,
      4: CardReason.REFUSAL,
    };
    const sequences: number[][] = [[]];
    for (let n = 0; n < 4; n++)
      for (const s of sequences.filter(q => q.length === n))
        for (const g of [1, 2, 3, 4]) sequences.push([...s, g]);
    let count = 0;
    for (const seq of sequences.filter(q => q.length > 0)) {
      const domain: Card[] = [];
      const history: Record<number, number> = {};
      for (const group of seq) {
        const fromTablet = C.cardFromGroup(group, { isModern: false, history });
        const card = buildCard({
          id: `l${count}`,
          at: new Date(0),
          matchId: 'm',
          fencerId: 'f',
          reason: reasonOf[group],
          previousCards: domain,
          weapon: Weapon.LASER,
        });
        expect(fromTablet, seq.join('-')).toBe(card.type.toLowerCase());
        expect(card.group).toBe(group);
        history[group] = (history[group] || 0) + 1;
        domain.push(card);
        count++;
        if (fromTablet === 'black') break;
      }
    }
    expect(count).toBeGreaterThan(50);
  });

  it('Sabre Laser : points des cartons, parité tablette / domaine (provisoire, #2208)', () => {
    const impact = getWeaponCardConfig(Weapon.LASER).scoreImpact;
    for (const type of ['white', 'yellow', 'red'] as const) {
      const tablet = C.cardEffect({ cardType: type, isModern: false, whiteCount: 0 });
      expect(tablet.opponentPoints, type).toBe(impact[type]);
    }
    expect(impact).toEqual({ white: 0, yellow: 3, red: 5, black: 0 });
    // Carton construit par le domaine : mêmes points que la tablette
    const red = buildCard({
      id: 'c',
      at: new Date(0),
      matchId: 'm',
      fencerId: 'f',
      reason: CardReason.BRUTALITY,
      previousCards: [],
      weapon: Weapon.LASER,
    });
    expect(red.pointsAwarded).toBe(
      C.cardEffect({ cardType: 'red', isModern: false, whiteCount: 0 }).opponentPoints
    );
  });

  it('motifs olympiques de la tablette = motifs FIE du domaine, mêmes groupes (t.163, #2207)', () => {
    type Fault = { reason: string; key: string; fr: string; weapons?: string[] };
    type Group = { group: number; faults: Fault[] };
    const tablet = (F.FAULT_REASONS_OLYMPIC as Group[]).flatMap(g =>
      g.faults.map(f => ({ ...f, group: g.group }))
    );
    for (const weapon of [Weapon.EPEE, Weapon.FOIL, Weapon.SABRE]) {
      const domain = getReasonsByGroupForWeapon(weapon);
      const forWeapon = tablet.filter(f => !f.weapons || f.weapons.includes(weapon));
      for (const group of [1, 2, 3] as CardGroup[])
        expect(forWeapon.filter(f => f.group === group).map(f => f.reason)).toEqual(domain[group]);
    }
    for (const f of tablet) {
      expect(f.key).toBe(`referee.fault_${f.reason}`);
      expect(f.fr).toBe(CARD_REASON_LABELS[f.reason as CardReason]);
    }
  });

  it('referee.html charge le module et délègue', () => {
    const html =
      fs.readFileSync(path.join(__dirname, '..', 'referee.html'), 'utf8') +
      fs.readFileSync(path.join(__dirname, 'refereeApp.js'), 'utf8') +
      fs.readFileSync(path.join(__dirname, 'refereeAppBase.js'), 'utf8'); // page + script extrait (#1600)
    expect(html).toContain('<script src="/js/refereeCards.js"></script>');
    expect(html).toContain('BPRefereeCards.cardEffect(');
    expect(html).not.toContain('Groupe 3 : rouge direct');
  });
});

describe('penaltyReachesLimit : points de pénalité au score limite', () => {
  const base = { prevA: 13, prevB: 9, scoreA: 13, scoreB: 9, scoreLimit: 15, isLaserSabre: true };

  it('carton qui porte un tireur à 15 ou au-delà : vrai', () => {
    expect(C.penaltyReachesLimit({ ...base, scoreA: 16 })).toBe(true);
    expect(C.penaltyReachesLimit({ ...base, scoreA: 18 })).toBe(true);
    expect(C.penaltyReachesLimit({ ...base, prevB: 12, scoreB: 15 })).toBe(true);
  });

  it('sous la limite ou déjà au-delà : faux', () => {
    expect(C.penaltyReachesLimit({ ...base, scoreA: 14 })).toBe(false);
    expect(C.penaltyReachesLimit({ ...base, prevA: 15, scoreA: 18 })).toBe(false);
  });

  it('limite inconnue : 15 au Sabre Laser, rien ailleurs ; illimitée : faux', () => {
    expect(C.penaltyReachesLimit({ ...base, scoreLimit: 0, scoreA: 16 })).toBe(true);
    expect(C.penaltyReachesLimit({ ...base, scoreLimit: 0, isLaserSabre: false, scoreA: 16 })).toBe(
      false
    );
    expect(C.penaltyReachesLimit({ ...base, scoreLimit: Infinity, scoreA: 40 })).toBe(false);
  });
});
