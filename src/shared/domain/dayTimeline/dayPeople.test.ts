/**
 * Tireur inscrit dans deux épreuves du jour, arbitre qui tire (#2701, docs/adr/0071 §2-4).
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus } from '../../types';
import type { PlannedBlock } from '../planning/dayPlanner';
import {
  FENCING_MARGIN_MS,
  dayEntriesOf,
  fencerOverlaps,
  inTableauContention,
  nextPoolFencing,
  tableauLosers,
  poolFencing,
  refereeFencing,
  slotsOf,
  type DayEntry,
} from './dayPeople';

const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 12, 8, 0);
const at = (m: number) => NOW + m * MIN;

const block = (
  id: string,
  start: number,
  end: number,
  kind: 'pool' | 'tableau' = id.includes(':pool:') ? 'pool' : 'tableau'
): PlannedBlock => ({
  id,
  eventId: id.split(':')[0],
  kind,
  index: Number(id.split(':').pop()?.replace('T', '')),
  matches: 10,
  strips: [1],
  start,
  end,
  fixed: false,
});

const entry = (over: Partial<DayEntry>): DayEntry => ({
  competitionId: 'm15',
  fencerId: 'f1',
  license: '123',
  lastName: 'Roux',
  firstName: 'Théo',
  pool: null,
  inContention: true,
  ...over,
});

const blocks = [
  block('m15:pool:1', at(0), at(60)),
  block('m15:pool:2', at(0), at(70)),
  block('m15:T16', at(80), at(120)),
  block('m15:T2', at(130), at(150)),
  block('m17:pool:1', at(65), at(125)),
  block('m17:pool:2', at(200), at(260)),
  block('m17:T8', at(270), at(300)),
];

describe('créneaux d’un tireur (docs/adr/0071 §2)', () => {
  it('poules tirées : sa poule ; sinon tout le tour ; tableau conditionnel tant qu’il peut y être', () => {
    expect(slotsOf(blocks, entry({ pool: 2 }), NOW)).toEqual([
      expect.objectContaining({
        kind: 'pool',
        blockId: 'm15:pool:2',
        start: at(0),
        end: at(70),
        certain: true,
      }),
      expect.objectContaining({
        kind: 'tableau',
        blockId: 'm15:T16',
        start: at(80),
        end: at(150),
        certain: false,
      }),
    ]);
    expect(slotsOf(blocks, entry({ pool: null }), NOW)[0]).toMatchObject({
      start: at(0),
      end: at(70),
    });
  });

  it('éliminé : pas de créneau de tableau ; créneau fini : ignoré', () => {
    expect(slotsOf(blocks, entry({ pool: 1, inContention: false }), NOW).map(s => s.kind)).toEqual([
      'pool',
    ]);
    expect(slotsOf(blocks, entry({ pool: 1 }), at(100)).map(s => s.kind)).toEqual(['tableau']);
  });
});

describe('tireur commun à deux épreuves : alerte seulement (docs/adr/0071 §3)', () => {
  it('poules qui se chevauchent : alerte certaine, une par personne et paire d’épreuves', () => {
    const alerts = fencerOverlaps(
      blocks,
      [entry({ pool: 2 }), entry({ competitionId: 'm17', fencerId: 'g1', pool: 1 })],
      10 * MIN,
      NOW
    );
    expect(alerts).toEqual([
      {
        name: 'T. Roux',
        eventIds: ['m15', 'm17'],
        blockIds: ['m15:pool:2', 'm17:pool:1'],
        certain: true,
        at: at(65),
      },
    ]);
  });

  it('repos compris : poules qui se touchent à moins du repos signalées', () => {
    const b = [block('m15:pool:1', at(0), at(60)), block('m17:pool:1', at(65), at(100))];
    const e = [entry({ pool: 1 }), entry({ competitionId: 'm17', pool: 1 })];
    expect(fencerOverlaps(b, e, 10 * MIN, NOW)).toHaveLength(1);
    expect(fencerOverlaps(b, e, 0, NOW)).toHaveLength(0);
  });

  it('tableau de l’une, poule de l’autre : alerte non certaine ; éliminé : rien', () => {
    const e = [entry({ pool: 1 }), entry({ competitionId: 'm17', pool: 2 })];
    const b = [...blocks.filter(x => x.id !== 'm17:pool:2'), block('m17:pool:2', at(90), at(140))];
    expect(fencerOverlaps(b, e, 0, NOW)).toEqual([
      expect.objectContaining({ certain: false, blockIds: ['m15:T16', 'm17:pool:2'], at: at(90) }),
    ]);
    expect(fencerOverlaps(b, [{ ...e[0], inContention: false }, e[1]], 0, NOW)).toEqual([]);
  });

  it('personnes différentes (licences différentes) : rien', () => {
    expect(
      fencerOverlaps(
        blocks,
        [entry({ pool: 2 }), entry({ competitionId: 'm17', license: '999', pool: 1 })],
        0,
        NOW
      )
    ).toEqual([]);
  });
});

describe('arbitre qui tire (docs/adr/0071 §4)', () => {
  it('poule : 20 min avant jusqu’à la fin, certain ; tableau : conditionnel, sans avance', () => {
    const list = refereeFencing(
      blocks,
      [{ id: 'r1', weapons: ['E'], license: '123', lastName: 'Roux', firstName: 'Théo' }],
      [entry({ competitionId: 'm17', pool: 2 })],
      NOW
    );
    expect(FENCING_MARGIN_MS).toBe(20 * MIN);
    expect(list).toEqual([
      expect.objectContaining({
        refereeId: 'r1',
        name: 'T. Roux',
        eventId: 'm17',
        blockId: 'm17:pool:2',
        certain: true,
        start: at(180),
        end: at(260),
        fencesAt: at(200),
      }),
      expect.objectContaining({ blockId: 'm17:T8', certain: false, start: at(270), end: at(300) }),
    ]);
  });

  it('arbitre sans lien (autre licence) : rien', () => {
    expect(
      refereeFencing(
        blocks,
        [{ id: 'r1', weapons: [], license: '9', lastName: 'Roux', firstName: 'Théo' }],
        [entry({})],
        NOW
      )
    ).toEqual([]);
  });

  it('créneaux qui retirent l’arbitre : poule seulement ; prochain créneau de poule non fini', () => {
    const list = refereeFencing(
      blocks,
      [{ id: 'r1', weapons: ['E'], license: '123', lastName: 'Roux', firstName: 'Théo' }],
      [entry({ competitionId: 'm17', pool: 2 })],
      NOW
    );
    expect(poolFencing(list).map(f => f.blockId)).toEqual(['m17:pool:2']);
    expect(nextPoolFencing(list, NOW)?.blockId).toBe('m17:pool:2');
    expect(nextPoolFencing(list, at(260))).toBeNull();
  });
});

describe('toujours au tableau (docs/adr/0071 §2)', () => {
  it('battu dans un match décidé : hors du tableau, avant même la clôture du tour', () => {
    const losers = tableauLosers([
      { fencerA: { id: 'a' }, fencerB: { id: 'b' }, winner: { id: 'a' } },
      { fencerA: { id: 'c' }, fencerB: { id: 'd' }, winner: null },
      { fencerA: { id: 'e' }, fencerB: null, winner: { id: 'e' }, isBye: true },
    ]);
    expect([...losers]).toEqual(['b']);
    expect(inTableauContention({ id: 'b', status: FencerStatus.QUALIFIED }, losers)).toBe(false);
    expect(inTableauContention({ id: 'c', status: FencerStatus.QUALIFIED }, losers)).toBe(true);
    // Éliminé en poules ou retiré : hors du tableau
    expect(inTableauContention({ id: 'c', status: FencerStatus.ELIMINATED }, losers)).toBe(false);
    expect(inTableauContention({ id: 'c', status: FencerStatus.ABANDONED }, losers)).toBe(false);
  });
});

describe('inscriptions de la journée (docs/adr/0071 §1-2)', () => {
  const fencers = [
    {
      id: 'a',
      lastName: 'Roux',
      firstName: 'Théo',
      license: 'L1',
      status: FencerStatus.CHECKED_IN,
    },
    { id: 'b', lastName: 'Gris', firstName: 'Léa', status: FencerStatus.ABANDONED },
    { id: 'c', lastName: 'Vert', firstName: 'Max', status: FencerStatus.ELIMINATED },
    { id: 'd', lastName: 'Bleu', firstName: 'Ana', status: FencerStatus.QUALIFIED },
  ];
  it('épreuve individuelle : tireurs non retirés, poule, encore au tableau ou non', () => {
    const out = dayEntriesOf(
      { competitionId: 'c1', team: false },
      fencers,
      { a: 2, d: 1 },
      new Set(['d'])
    );
    expect(out.map(e => [e.fencerId, e.pool, e.inContention])).toEqual([
      ['a', 2, true],
      ['c', null, false],
      ['d', 1, false],
    ]);
    expect(out[0]).toMatchObject({ competitionId: 'c1', license: 'L1', lastName: 'Roux' });
  });
  it('épreuve par équipes : aucune inscription (hors planificateur)', () => {
    expect(dayEntriesOf({ competitionId: 'c1', team: true }, fencers, {}, new Set())).toEqual([]);
  });
});
