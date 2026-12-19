/**
 * Frise d'un membre (Mode Club #1872) : assiduité par séance, forme glissante par combat.
 */
import { describe, expect, it } from 'vitest';
import type { ClubBout, ClubSession } from '../../types/club';
import { buildMemberTimeline } from './memberTimeline';

const session = (id: string, date: string, extra: Partial<ClubSession> = {}): ClubSession => ({
  id,
  clubId: 'c',
  date,
  weapons: [],
  stripCount: 2,
  status: 'closed',
  openedAt: `${date}T18:00:00Z`,
  attendeeIds: [],
  coachIds: [],
  plan: [],
  memberFeedback: {},
  createdAt: `${date}T18:00:00Z`,
  updatedAt: `${date}T18:00:00Z`,
  ...extra,
});

let n = 0;
const bout = (
  sessionId: string,
  date: string,
  a: string,
  b: string,
  sa: number,
  sb: number
): ClubBout => ({
  id: `b${++n}`,
  sessionId,
  date,
  memberAId: a,
  memberBId: b,
  scoreA: sa,
  scoreB: sb,
  maxScore: 5,
  winnerId: sa > sb ? a : sb > sa ? b : null,
  status: 'finished',
  entryMode: 'referee',
  finishedAt: `${date}T19:00:${String(n).padStart(2, '0')}Z`,
  createdAt: `${date}T19:00:00Z`,
  updatedAt: `${date}T19:00:00Z`,
});

describe('buildMemberTimeline', () => {
  it('combat de compétition marqué dans la forme ; adversaire hors club nommé par clé (ADR-0100)', () => {
    const b = {
      ...bout('sc', '2026-12-06', 'm1', 'm2', 5, 3),
      memberBId: null,
      source: 'competition' as const,
      opponent: { name: 'Zoé Autre', club: 'Club B' },
    };
    const t = buildMemberTimeline('m1', [session('sc', '2026-12-06')], [b]);
    expect(t.form[0]).toMatchObject({ competition: true, opponentId: 'ext:zoe autre|club b' });
  });
  it('séances : présent (pointé ou combat), absent, planifiée ignorée, remarque, bilan', () => {
    const sessions = [
      session('s2', '2026-11-12', { attendeeIds: ['m'], memberFeedback: { m: ' Bras tendu ' } }),
      session('s1', '2026-11-05'),
      session('s3', '2026-11-19', { status: 'planned' }),
      session('s4', '2026-11-08'),
    ];
    const bouts = [
      bout('s2', '2026-11-12', 'm', 'x', 5, 3),
      bout('s2', '2026-11-12', 'y', 'm', 5, 2),
      bout('s4', '2026-11-08', 'm', 'x', 4, 4),
    ];
    const tl = buildMemberTimeline('m', sessions, bouts);
    expect(tl.sessions.map(s => [s.sessionId, s.present])).toEqual([
      ['s1', false],
      ['s4', true],
      ['s2', true],
    ]);
    expect(tl.sessions[2]).toMatchObject({
      bouts: 2,
      victories: 1,
      defeats: 1,
      draws: 0,
      indice: -1,
      remark: 'Bras tendu',
    });
    expect(tl.sessions[1]).toMatchObject({ draws: 1 });
  });

  it('séance archivée (docs/adr/0057) : tenue gardée, jamais tenue écartée', () => {
    const sessions = [
      session('a1', '2026-11-05', { status: 'archived', closedAt: '2026-11-05T20:00:00Z' }),
      session('a2', '2026-11-12', { status: 'archived' }),
    ];
    const tl = buildMemberTimeline('m', sessions, [bout('a1', '2026-11-05', 'm', 'x', 5, 1)]);
    expect(tl.sessions.map(s => [s.sessionId, s.present, s.bouts])).toEqual([['a1', true, 1]]);
  });

  it('séance hors catégorie : masquée si absent, gardée si présent', () => {
    const sessions = [
      session('s1', '2026-11-05'),
      session('s2', '2026-11-06', { attendeeIds: ['m'] }),
    ];
    const tl = buildMemberTimeline('m', sessions, [], { concerns: () => false });
    expect(tl.sessions.map(s => s.sessionId)).toEqual(['s2']);
  });

  it('forme : ordre chronologique, fenêtre glissante, combats des autres ignorés', () => {
    const bouts = [
      bout('s2', '2026-11-12', 'm', 'x', 1, 5), // D -4
      bout('s1', '2026-11-05', 'm', 'x', 5, 1), // V +4
      bout('s1', '2026-11-05', 'x', 'm', 5, 3), // D -2
      bout('s1', '2026-11-05', 'x', 'y', 5, 0), // pas le membre
      { ...bout('s2', '2026-11-12', 'm', 'y', 2, 0), status: 'cancelled' as const },
    ];
    const tl = buildMemberTimeline('m', [], bouts, { window: 2 });
    expect(tl.window).toBe(2);
    expect(tl.form.map(p => p.result)).toEqual(['V', 'D', 'D']);
    expect(tl.form.map(p => p.rollingWinRate)).toEqual([1, 0.5, 0]);
    expect(tl.form.map(p => p.rollingIndice)).toEqual([4, 1, -3]);
    expect(tl.form[1]).toMatchObject({ opponentId: 'x', touchesScored: 3, touchesReceived: 5 });
  });

  it('fenêtre invalide → 1 au minimum ; défaut 5', () => {
    expect(buildMemberTimeline('m', [], [], { window: 0 }).window).toBe(1);
    expect(buildMemberTimeline('m', [], []).window).toBe(5);
  });
});
