/**
 * BPM - Escrime - Mode Club : écriture du club de démonstration simulé (#2512)
 * Séances closes, présences, combats terminés et prêts aux dates de la simulation : les
 * commandes ordinaires n'écrivent qu'au présent (séance ouverte, échéance future). Club,
 * membres et matériel sont créés avant par les dépôts ordinaires ; les indices du plan
 * renvoient à leurs identifiants. Transaction : celle de l'appelant.
 * Licensed under GPL-3.0
 */
import { v4 as uuidv4 } from 'uuid';
import type { SimulatedLoan, SimulatedSession } from '../../shared/types/club';
import { bodyZonesString, boutZones, entryMode, salveCount } from './clubRepo';
import type { SqlExecutor } from './sqlExecutor';

/** Instant ISO d'une heure locale de séance (HH:MM) + minutes */
const at = (date: string, time: string, minutes = 0): string => {
  const [h, m] = time.split(':').map(Number);
  return new Date(
    Date.parse(`${date}T00:00:00.000Z`) + (h * 60 + m + minutes) * 60_000
  ).toISOString();
};

export class ClubSimulationRepo {
  constructor(private readonly sql: SqlExecutor) {}

  private ensureOpen(): void {
    if (!this.sql.db) throw new Error('Database not open');
  }

  /** Séances closes, présences et combats terminés ; renvoie les volumes écrits */
  public insertSessions(
    club: { id: string; weapon?: string; stripCount: number },
    memberIds: readonly string[],
    sessions: readonly SimulatedSession[],
    nowIso: string
  ): { sessions: number; bouts: number } {
    this.ensureOpen();
    let bouts = 0;
    for (const s of sessions) {
      const id = uuidv4();
      this.sql.run(
        `INSERT INTO club_sessions (id, club_id, date, label, weapon, weapons, strip_count, status, plan,
           feedback, start_time, opened_at, closed_at, created_at, updated_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?, 'closed', '[]', ?, ?, ?, ?, ?, ?)`,
        [
          id,
          club.id,
          s.date,
          club.weapon ?? null,
          club.weapon ?? null, // weapons = [weapon] (docs/adr/0086)
          club.stripCount,
          s.feedback ? JSON.stringify(s.feedback) : null,
          s.startTime,
          at(s.date, s.startTime),
          at(s.date, s.startTime, s.endMinute),
          nowIso,
          nowIso,
        ]
      );
      const remarks = new Map(s.memberFeedback);
      s.attendees.forEach((m, k) =>
        this.sql.run(
          `INSERT OR IGNORE INTO club_attendance (session_id, member_id, checked_in_at, feedback)
           VALUES (?, ?, ?, ?)`,
          [
            id,
            memberIds[m],
            at(s.date, s.startTime, s.arrivalMinutes[k] ?? 0),
            remarks.get(m) ?? null,
          ]
        )
      );
      for (const b of s.bouts) {
        const a = memberIds[b.a];
        const z = memberIds[b.b];
        const started = at(s.date, s.startTime, b.startMinute);
        this.sql.run(
          `INSERT INTO club_bouts (id, club_id, session_id, date, strip, member_a_id, member_b_id,
             score_a, score_b, max_score, winner_id, status, entry_mode, weapon, started_at,
             finished_at, duration, zones_a, zones_b, corps_a, corps_b, salves_a, salves_b,
             created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'finished', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            uuidv4(),
            club.id,
            id,
            s.date,
            b.strip,
            a,
            z,
            b.scoreA,
            b.scoreB,
            b.maxScore,
            b.winner === 'A' ? a : b.winner === 'B' ? z : null,
            entryMode(b.entryMode),
            club.weapon ?? null,
            started,
            new Date(Date.parse(started) + b.duration * 1000).toISOString(),
            b.duration,
            b.zonesA !== undefined ? boutZones([...b.zonesA]) : null,
            b.zonesB !== undefined ? boutZones([...b.zonesB]) : null,
            b.corpsA !== undefined ? bodyZonesString([...b.corpsA]) : null,
            b.corpsB !== undefined ? bodyZonesString([...b.corpsB]) : null,
            // Salves simulées (Sabre Laser, docs/adr/0056) ; absentes = non comptées
            salveCount(b.salvesA) ?? null,
            salveCount(b.salvesB) ?? null,
            nowIso,
            nowIso,
          ]
        );
        bouts++;
      }
    }
    return { sessions: sessions.length, bouts };
  }

  /** Prêts (rendus ou en cours) ; renvoie leur nombre */
  public insertLoans(
    clubId: string,
    itemIds: readonly string[],
    memberIds: readonly string[],
    loans: readonly SimulatedLoan[],
    nowIso: string
  ): number {
    this.ensureOpen();
    for (const l of loans) {
      this.sql.run(
        `INSERT INTO club_loans (id, club_id, item_id, member_id, quantity, lent_at, due_date,
           returned_at, condition_out, condition_in, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
        [
          uuidv4(),
          clubId,
          itemIds[l.item],
          memberIds[l.member],
          Math.max(1, Math.trunc(l.quantity) || 1),
          at(l.lentOn, '19:00'),
          l.dueDate,
          l.returnedOn ? at(l.returnedOn, '19:00') : null,
          l.conditionOut,
          l.conditionIn ?? null,
          nowIso,
          nowIso,
        ]
      );
    }
    return loans.length;
  }
}
