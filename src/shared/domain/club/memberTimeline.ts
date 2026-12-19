/**
 * BPM - Escrime - Mode Club (#1872) : frise d'un membre — assiduité par séance et
 * courbe de forme glissante sur ses combats terminés. Pur (docs/adr/0002).
 * Licensed under GPL-3.0
 */
import { isCompetitionBout, opponentOf } from './competitionStats';
import type {
  ClubBout,
  ClubFormPoint,
  ClubMemberTimeline,
  ClubSession,
  ClubTimelineSession,
} from '../../types/club';

/** Fenêtre glissante par défaut (combats) */
export const DEFAULT_FORM_WINDOW = 5;

export interface MemberTimelineOptions {
  /** Taille de la fenêtre glissante, 1 au minimum */
  window?: number;
  /**
   * La séance concerne-t-elle le membre (catégories d'âge du cours) ? Une séance qui ne le
   * concerne pas n'apparaît que s'il y était. Défaut : toutes.
   */
  concerns?: (s: ClubSession) => boolean;
}

const involves = (b: ClubBout, id: string) => b.memberAId === id || b.memberBId === id;

/** Ordre chronologique des combats : date, fin, création, id */
const chrono = (a: ClubBout, b: ClubBout) =>
  a.date.localeCompare(b.date) ||
  (a.finishedAt ?? a.createdAt).localeCompare(b.finishedAt ?? b.createdAt) ||
  a.id.localeCompare(b.id);

/**
 * Frise d'un membre. `sessions` : séances de la plage ; les séances seulement planifiées
 * (jamais ouvertes) sont ignorées. `bouts` : combats de la plage ; seuls les combats terminés
 * du membre comptent.
 */
export function buildMemberTimeline(
  memberId: string,
  sessions: readonly ClubSession[],
  bouts: readonly ClubBout[],
  opts: MemberTimelineOptions = {}
): ClubMemberTimeline {
  const window = Math.max(1, Math.floor(opts.window ?? DEFAULT_FORM_WINDOW));
  const mine = bouts.filter(b => b.status === 'finished' && involves(b, memberId)).sort(chrono);

  const form: ClubFormPoint[] = [];
  for (let i = 0; i < mine.length; i++) {
    const b = mine[i];
    const isA = b.memberAId === memberId;
    const td = isA ? b.scoreA : b.scoreB;
    const tr = isA ? b.scoreB : b.scoreA;
    const result: ClubFormPoint['result'] = b.winnerId === memberId ? 'V' : b.winnerId ? 'D' : 'N';
    const last = mine.slice(Math.max(0, i - window + 1), i + 1);
    let wins = 0;
    let diff = 0;
    for (const x of last) {
      const xa = x.memberAId === memberId;
      if (x.winnerId === memberId) wins++;
      diff += xa ? x.scoreA - x.scoreB : x.scoreB - x.scoreA;
    }
    form.push({
      boutId: b.id,
      ...(isCompetitionBout(b) ? { competition: true } : {}),
      sessionId: b.sessionId,
      date: b.date,
      opponentId: opponentOf(b, memberId)?.id ?? '',
      result,
      touchesScored: td,
      touchesReceived: tr,
      rollingWinRate: wins / last.length,
      rollingIndice: diff / last.length,
    });
  }

  const bySession = new Map<string, ClubFormPoint[]>();
  for (const p of form) bySession.set(p.sessionId, [...(bySession.get(p.sessionId) ?? []), p]);

  const concerns = opts.concerns ?? (() => true);
  const rows: ClubTimelineSession[] = [];
  for (const s of sessions) {
    // Séance jamais tenue (préparée, ou archivée sans fermeture) : hors chronologie (ADR-0057)
    if (s.status === 'planned' || (s.status === 'archived' && !s.closedAt)) continue;
    const played = bySession.get(s.id) ?? [];
    const present = s.attendeeIds.includes(memberId) || played.length > 0;
    if (!present && !concerns(s)) continue;
    const remark = s.memberFeedback?.[memberId]?.trim();
    rows.push({
      sessionId: s.id,
      date: s.date,
      ...(s.label ? { label: s.label } : {}),
      present,
      bouts: played.length,
      victories: played.filter(p => p.result === 'V').length,
      defeats: played.filter(p => p.result === 'D').length,
      draws: played.filter(p => p.result === 'N').length,
      indice: played.reduce((n, p) => n + p.touchesScored - p.touchesReceived, 0),
      ...(remark ? { remark } : {}),
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
  return { window, sessions: rows, form };
}
