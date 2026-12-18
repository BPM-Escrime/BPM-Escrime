import type { RankingOriginLine } from '../domain/ranking/rankingOrigin';
import { FencerStatus, Gender, MatchStatus } from '../types';
import type { Pool, PoolRanking, Fencer, Match, Score } from '../types';
import type { TableauMatchForPDF } from './pdfExport';

const NOW = new Date();

function f(
  id: string,
  ref: number,
  lastName: string,
  firstName: string,
  club: string,
  gender: Gender = Gender.MALE
): Fencer {
  return {
    id,
    ref,
    lastName,
    firstName,
    club,
    gender,
    nationality: 'FRA',
    license: `${String(ref).padStart(3, '0')}1234`,
    status: FencerStatus.QUALIFIED,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function score(value: number, isVictory: boolean): Score {
  return { value, isVictory, isAbstention: false, isExclusion: false, isForfait: false };
}

function match(
  id: string,
  num: number,
  a: Fencer,
  b: Fencer,
  va: number,
  vb: number,
  winA: boolean
): Match {
  return {
    id,
    number: num,
    fencerA: a,
    fencerB: b,
    scoreA: score(va, winA),
    scoreB: score(vb, !winA),
    maxScore: 5,
    status: MatchStatus.FINISHED,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function pending(id: string, num: number, a: Fencer, b: Fencer): Match {
  return {
    id,
    number: num,
    fencerA: a,
    fencerB: b,
    scoreA: null,
    scoreB: null,
    maxScore: 5,
    status: MatchStatus.NOT_STARTED,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

const F1 = f('f1', 1, 'MARTIN', 'Pierre', 'Escrime Paris');
const F2 = f('f2', 2, 'DUPONT', 'Sophie', 'CE Lyon', Gender.FEMALE);
const F3 = f('f3', 3, 'BERNARD', 'Lucas', 'EC Bordeaux');
const F4 = f('f4', 4, 'ROUSSEAU', 'Marie', 'Montpellier Escrime', Gender.FEMALE);
const F5 = f('f5', 5, 'LEROY', 'Antoine', 'Strasbourg CE');

export const PREVIEW_POOL: Pool = {
  id: 'preview-pool',
  number: 1,
  phaseId: 'phase-1',
  fencers: [F1, F2, F3, F4, F5],
  matches: [
    match('m1', 1, F1, F2, 5, 3, true),
    match('m2', 2, F3, F4, 5, 2, true),
    match('m3', 3, F1, F3, 4, 5, false),
    match('m4', 4, F2, F4, 5, 1, true),
    match('m5', 5, F1, F4, 5, 0, true),
    match('m6', 6, F2, F3, 3, 5, false),
    match('m7', 7, F5, F1, 2, 5, false),
    pending('m8', 8, F5, F2),
    pending('m9', 9, F5, F3),
    pending('m10', 10, F5, F4),
  ],
  referees: [],
  isComplete: false,
  hasError: false,
  ranking: [],
  createdAt: NOW,
  updatedAt: NOW,
};

/**
 * Heure annoncée d'exemple, 10:30 du jour en heure locale : l'aperçu des modèles montre où tombe
 * l'heure du plan publié sur la feuille de poule et la feuille de match (docs/adr/0079 §9, #2813)
 */
export const PREVIEW_ANNOUNCED_START = new Date(
  NOW.getFullYear(),
  NOW.getMonth(),
  NOW.getDate(),
  10,
  30
).toISOString();

const PREVIEW_TABLEAU_MATCHES: TableauMatchForPDF[] = [
  {
    id: 't1',
    round: 4,
    position: 1,
    fencerA: { id: 'f1', lastName: 'MARTIN', firstName: 'Pierre', club: 'Escrime Paris' },
    fencerB: { id: 'f5', lastName: 'LEROY', firstName: 'Antoine', club: 'Strasbourg CE' },
    seedA: 1,
    seedB: 4,
    scoreA: 15,
    scoreB: 9,
    winner: { id: 'f1' },
    isBye: false,
  },
  {
    id: 't2',
    round: 4,
    position: 2,
    fencerA: { id: 'f2', lastName: 'DUPONT', firstName: 'Sophie', club: 'CE Lyon' },
    fencerB: { id: 'f6', lastName: 'GARCIA', firstName: 'Carlos', club: 'Toulouse ESC' },
    seedA: 3,
    seedB: 2,
    scoreA: 11,
    scoreB: 15,
    winner: { id: 'f6' },
    isBye: false,
  },
  {
    id: 't3',
    round: 3,
    position: 1,
    fencerA: { id: 'f5', lastName: 'LEROY', firstName: 'Antoine', club: 'Strasbourg CE' },
    fencerB: { id: 'f2', lastName: 'DUPONT', firstName: 'Sophie', club: 'CE Lyon' },
    seedA: 4,
    seedB: 3,
    scoreA: 15,
    scoreB: 12,
    winner: { id: 'f5' },
    isBye: false,
  },
  {
    id: 't4',
    round: 2,
    position: 1,
    fencerA: { id: 'f1', lastName: 'MARTIN', firstName: 'Pierre', club: 'Escrime Paris' },
    fencerB: { id: 'f6', lastName: 'GARCIA', firstName: 'Carlos', club: 'Toulouse ESC' },
    seedA: 1,
    seedB: 2,
    scoreA: null,
    scoreB: null,
    winner: null,
    isBye: false,
  },
];

export const PREVIEW_TABLEAU: TableauMatchForPDF[] = PREVIEW_TABLEAU_MATCHES.map(m => ({
  ...m,
  announcedStart: PREVIEW_ANNOUNCED_START,
}));

export const PREVIEW_RANKING: PoolRanking[] = [
  {
    fencer: F1,
    rank: 1,
    victories: 8,
    defeats: 2,
    matchesPlayed: 10,
    touchesScored: 42,
    touchesReceived: 28,
    index: 14,
    ratio: 0.8,
  },
  {
    fencer: F3,
    rank: 2,
    victories: 7,
    defeats: 3,
    matchesPlayed: 10,
    touchesScored: 38,
    touchesReceived: 30,
    index: 8,
    ratio: 0.7,
  },
  {
    fencer: F2,
    rank: 3,
    victories: 6,
    defeats: 4,
    matchesPlayed: 10,
    touchesScored: 35,
    touchesReceived: 32,
    index: 3,
    ratio: 0.6,
  },
  {
    fencer: F4,
    rank: 4,
    victories: 5,
    defeats: 5,
    matchesPlayed: 10,
    touchesScored: 30,
    touchesReceived: 33,
    index: -3,
    ratio: 0.5,
  },
  {
    fencer: F5,
    rank: 5,
    victories: 3,
    defeats: 7,
    matchesPlayed: 10,
    touchesScored: 25,
    touchesReceived: 38,
    index: -13,
    ratio: 0.3,
  },
];

/** Aperçu du modèle « Appel » (#2718) : tireurs pointés et un non pointé */
export const PREVIEW_APPEL: Fencer[] = [F1, F2, F3, F4, F5].map((fencer, i) => ({
  ...fencer,
  status: i === 4 ? FencerStatus.NOT_CHECKED_IN : FencerStatus.CHECKED_IN,
}));

/** Origine du classement de l'aperçu (#2740) : deux tours, le second cumulé, puis un tableau */
export const PREVIEW_RANKING_ORIGIN: RankingOriginLine[] = [
  { kind: 'tableau', third: 'tied' },
  { kind: 'tableau_ties' },
  { kind: 'pools', round: 2, rounds: 2, cumulative: true, places: false, criteria: 'standard' },
  { kind: 'pools', round: 1, rounds: 2, cumulative: false, places: false, criteria: 'standard' },
];
