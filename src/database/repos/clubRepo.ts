import { randomBytes } from 'crypto';
import { diplomaDataUrl } from '../../shared/utils/clubDiploma';
import { v4 as uuidv4 } from 'uuid';
import type { Weapon } from '../../shared/types';
import type {
  ClubBout,
  ClubBoutFilter,
  ClubBoutInput,
  ClubBoutResult,
  ClubBoutStatus,
  ClubEntryMode,
  ClubCoach,
  ClubCoachInput,
  ClubMember,
  ClubMemberFeedback,
  ClubMemberInput,
  ClubSession,
  ClubSessionInput,
  ClubSessionStatus,
  ClubRecurrence,
  ClubDateRange,
  ClubScheduleOptions,
  ClubScheduleResult,
  Club,
  ClubSummary,
  ClubUpdate,
  Laterality,
} from '../../shared/types/club';
import { normalizeCardCode } from '../../shared/utils/clubQr';
import { bodyZonesString } from '../../shared/domain/club/bodyZones';
import { salveCount } from '../../shared/domain/arena/salves';
import { boutCardsString, normalizeCards } from '../../shared/domain/club/boutCards';

/** Zones du corps (docs/adr/0055) et salves (docs/adr/0056) : re-export pour les autres dépôts du club */
export { bodyZonesString, salveCount };
import {
  birthYearOfDate,
  normalizeAgeCategory,
  MAX_SCHEDULE_DATES,
  MAX_SCHEDULE_DAYS,
  MAX_SCHEDULE_PERIODS,
  recurrenceDates,
  weekdayDates,
} from '../../shared/utils/clubAge';
import { cleanLongText, normalizeFeedback, normalizePlan } from '../../shared/utils/clubPlan';
import { safeJsonParse } from './dbUtils';
import { planClubImport, type ClubImportResult } from '../../shared/utils/clubImport';
import { isIsoDate, winnerFromScore } from '../../shared/utils/clubStats';
import {
  isRemoteScorable,
  normalizeExerciseWeapons,
  normalizeSessionWeapons,
  parseClubWeapons,
  primarySessionWeapon,
  serializeClubWeapons,
  sessionCoversWeapon,
  type ClubWeaponCode,
} from '../../shared/utils/clubWeapon';
import { countLoanAlerts, localIsoDate } from '../../shared/utils/clubInventory';
import { birthdaysSoonFromRows } from '../../shared/domain/club/birthdays';
import { sanitizeText } from '../validation';
import type { SqlExecutor } from './sqlExecutor';

interface ClubRow {
  id: string;
  name: string | null;
  logo: string | null;
  weapon: string | null;
  weapons: string | null;
  strip_count: number | null;
  competition_weight?: number | null;
  created_at: string;
  updated_at: string;
}

interface MemberRow {
  id: string;
  club_id: string | null;
  first_name: string | null;
  last_name: string | null;
  nickname?: string | null;
  license: string | null;
  gender: string | null;
  birth_year: number | null;
  birth_date: string | null;
  weapons: string | null;
  laterality: string | null;
  category: string | null;
  notes: string | null;
  active: number;
  card_code: string | null;
  photo: string | null;
  created_at: string;
  updated_at: string;
}

interface CoachRow {
  id: string;
  club_id: string;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  phone: string | null;
  email: string | null;
  weapons: string | null;
  notes: string | null;
  diploma: string | null;
  active: number;
  created_at: string;
  updated_at: string;
}

interface SessionRow {
  id: string;
  weapons: string | null;
  objectives: string | null;
  plan: string | null;
  notes: string | null;
  feedback: string | null;
  age_from: string | null;
  age_to: string | null;
  start_time: string | null;
  series_id: string | null;
  club_id: string | null;
  date: string;
  label: string | null;
  weapon: string | null;
  strip_count: number | null;
  status: string;
  opened_at: string;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface BoutRow {
  id: string;
  session_id: string;
  date: string;
  strip: number | null;
  member_a_id: string | null;
  member_b_id: string | null;
  score_a: number;
  score_b: number;
  max_score: number;
  winner_id: string | null;
  status: string;
  entry_mode: string;
  weapon: string | null;
  started_at: string | null;
  finished_at: string | null;
  duration: number | null;
  zones_a?: string | null;
  zones_b?: string | null;
  corps_a?: string | null;
  corps_b?: string | null;
  salves_a?: number | null;
  salves_b?: number | null;
  cards_a?: string | null;
  cards_b?: string | null;
  source?: string | null;
  competition_ref?: string | null;
  source_match_id?: string | null;
  phase?: string | null;
  opponent_name?: string | null;
  opponent_club?: string | null;
  opponent_license?: string | null;
  created_at: string;
  updated_at: string;
}

/** Zones de touche gardées : lettres A/B/C, 200 au plus (docs/adr/0031) */
const MAX_ZONES = 200;
export function boutZones(list: readonly unknown[]): string {
  return list
    .filter((z): z is 'A' | 'B' | 'C' => z === 'A' || z === 'B' || z === 'C')
    .slice(0, MAX_ZONES)
    .join('');
}

const ENTRY_MODES: readonly ClubEntryMode[] = ['referee', 'self', 'master'];
const MAX_STRIPS = 99;
const MAX_SCORE = 99;

/** Texte court normalisé (#1147), null si vide */
const str = (v: unknown, max = 100): string | null => {
  if (typeof v !== 'string') return null;
  const t = sanitizeText(v).slice(0, max);
  return t ? t : null;
};
const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};
const optInt = (v: unknown, min: number, max: number): number | null =>
  v === undefined || v === null || v === '' ? null : clampInt(v, min, max, min);
const laterality = (v: unknown): Laterality | null => (v === 'L' || v === 'R' ? v : null);
export const entryMode = (v: unknown): ClubEntryMode =>
  ENTRY_MODES.includes(v as ClubEntryMode) ? (v as ClubEntryMode) : 'master';
/** Arme de club / séance : compétition ou « A » (escrime artistique) */
const oneWeapon = (v: unknown): ClubWeaponCode | null =>
  parseClubWeapons(typeof v === 'string' ? v : null)[0] ?? null;
/** Arme d'un bout / filtre de bouts : seules les armes à saisie distante (pas « A ») */
const oneBoutWeapon = (v: unknown): Weapon | undefined => {
  const w = oneWeapon(v);
  return isRemoteScorable(w) ? w : undefined;
};
const opt = <T>(v: T | null): T | undefined => (v === null ? undefined : v);

/** Heure de début HH:MM (00:00 à 23:59) ; autre valeur = absente */
const normalizeStartTime = (v: unknown): string | null =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null;
const newCardCode = (): string => randomBytes(5).toString('hex').toUpperCase();
/** Logo accepté : data URL image base64, 2 Mo max */
const LOGO_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO_LENGTH = 2_800_000;
/** Photo de membre : data URL png/jpeg/webp, ≈ 1 Mo max */
const PHOTO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_LENGTH = 1_400_000;
const validPhoto = (p: unknown): p is string =>
  typeof p === 'string' && p.length <= MAX_PHOTO_LENGTH && PHOTO_RE.test(p);

function rowToMember(r: MemberRow): ClubMember {
  return {
    id: r.id,
    clubId: r.club_id ?? '',
    firstName: r.first_name ?? '',
    lastName: r.last_name ?? '',
    nickname: opt(r.nickname ?? null),
    license: opt(r.license),
    gender: opt(r.gender),
    birthYear: opt(r.birth_year),
    birthDate: isIsoDate(r.birth_date) ? r.birth_date : undefined,
    weapons: parseClubWeapons(r.weapons),
    laterality: opt(laterality(r.laterality)),
    category: opt(r.category),
    notes: opt(r.notes),
    active: r.active !== 0,
    cardCode: r.card_code ?? '',
    photo: opt(r.photo),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToCoach(r: CoachRow): ClubCoach {
  return {
    id: r.id,
    clubId: r.club_id,
    firstName: r.first_name ?? '',
    lastName: r.last_name ?? '',
    title: opt(r.title),
    phone: opt(r.phone),
    email: opt(r.email),
    weapons: parseClubWeapons(r.weapons),
    notes: opt(r.notes),
    diploma: diplomaDataUrl(r.diploma),
    active: r.active !== 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function rowToBout(r: BoutRow): ClubBout {
  return {
    id: r.id,
    sessionId: r.session_id,
    date: r.date,
    strip: opt(r.strip),
    memberAId: r.member_a_id ?? null,
    memberBId: r.member_b_id ?? null,
    scoreA: r.score_a,
    scoreB: r.score_b,
    maxScore: r.max_score,
    source: r.source === 'competition' ? 'competition' : 'club',
    competitionRef: opt(r.competition_ref),
    sourceMatchId: opt(r.source_match_id),
    phase: opt(r.phase),
    opponent: r.opponent_name
      ? {
          name: r.opponent_name,
          club: opt(r.opponent_club),
          license: opt(r.opponent_license),
        }
      : undefined,
    winnerId: r.winner_id,
    status: r.status as ClubBoutStatus,
    entryMode: entryMode(r.entry_mode),
    weapon: oneBoutWeapon(r.weapon),
    startedAt: opt(r.started_at),
    finishedAt: opt(r.finished_at),
    duration: opt(r.duration),
    zonesA: opt(r.zones_a),
    zonesB: opt(r.zones_b),
    corpsA: opt(r.corps_a),
    corpsB: opt(r.corps_b),
    salvesA: salveCount(r.salves_a ?? undefined),
    salvesB: salveCount(r.salves_b ?? undefined),
    cardsA: normalizeCards(r.cards_a),
    cardsB: normalizeCards(r.cards_b),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/**
 * Mode Club (#1872) : annuaire des membres, séances (pistes, pointage) et combats
 * libres. Indépendant des compétitions ; combats conservés pour les stats de saison.
 */
/** Périodes valides : 1 à MAX_SCHEDULE_PERIODS, chacune du / au (inclus), 366 jours au plus */
function checkPeriods(raw: unknown): ClubDateRange[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('Période requise');
  if (raw.length > MAX_SCHEDULE_PERIODS) {
    throw new Error(`Trop de périodes : ${MAX_SCHEDULE_PERIODS} au plus`);
  }
  return raw.map(p => {
    const from = p?.from;
    const until = p?.until;
    if (!isIsoDate(from) || !isIsoDate(until) || from > until) throw new Error('Période invalide');
    const span = Math.round((Date.parse(until) - Date.parse(from)) / 86_400_000) + 1;
    if (span > MAX_SCHEDULE_DAYS) {
      throw new Error(`Période trop longue : ${MAX_SCHEDULE_DAYS} jours au plus`);
    }
    return { from, until };
  });
}

export class ClubRepo {
  constructor(private readonly sql: SqlExecutor) {}

  private ensureOpen(): void {
    if (!this.sql.db) throw new Error('Database not open');
  }

  // ─── Clubs ───────────────────────────────────────────────────────────────────

  private rowToClub(r: ClubRow): Club {
    return {
      id: r.id,
      name: r.name ?? '',
      logo: opt(r.logo),
      stripCount: clampInt(r.strip_count ?? 1, 1, MAX_STRIPS, 1),
      weapon: opt(oneWeapon(r.weapon)),
      weapons: normalizeExerciseWeapons(r.weapons ? r.weapons.split(',') : []),
      competitionWeight:
        typeof r.competition_weight === 'number' && r.competition_weight > 0
          ? r.competition_weight
          : undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  /** Clubs par nom, avec effectif actif et date de la séance ouverte */
  public listClubs(): ClubSummary[] {
    if (!this.sql.db) return [];
    const today = localIsoDate();
    return this.sql
      .queryAll<
        ClubRow & {
          members_count: number;
          open_date: string | null;
          open_count: number;
          due_dates: string | null;
          birth_rows: string | null;
        }
      >(
        `SELECT c.*,
           (SELECT GROUP_CONCAT(l.due_date) FROM club_loans l
              WHERE l.club_id = c.id AND l.returned_at IS NULL AND l.due_date IS NOT NULL) AS due_dates,
           (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id AND m.active = 1) AS members_count,
           (SELECT MAX(s.date) FROM club_sessions s WHERE s.club_id = c.id AND s.status = 'open') AS open_date,
           (SELECT COUNT(*) FROM club_sessions s WHERE s.club_id = c.id AND s.status = 'open') AS open_count,
           (SELECT GROUP_CONCAT(m.birth_date || '|' || m.first_name || '|' || m.last_name, char(10)) FROM club_members m
              WHERE m.club_id = c.id AND m.active = 1 AND m.birth_date IS NOT NULL) AS birth_rows
         FROM clubs c ORDER BY c.name COLLATE NOCASE, c.created_at`
      )
      .map(r => ({
        ...this.rowToClub(r),
        membersCount: r.members_count ?? 0,
        openSessionDate: r.open_date ?? null,
        openSessionCount: r.open_count ?? 0,
        loanAlerts: countLoanAlerts((r.due_dates ?? '').split(','), today),
        birthdaysSoon: birthdaysSoonFromRows(r.birth_rows, today),
      }));
  }

  public getClub(id: string): Club | null {
    if (!this.sql.db) return null;
    const r = this.sql.queryOne<ClubRow>('SELECT * FROM clubs WHERE id = ?', [id]);
    return r ? this.rowToClub(r) : null;
  }

  private requireClub(id: string): Club {
    const c = this.getClub(id);
    if (!c) throw new Error('Club inconnu');
    return c;
  }

  public createClub(data: { name: string; stripCount?: number }): Club {
    this.ensureOpen();
    const name = str(data?.name);
    if (!name) throw new Error('Nom du club requis');
    const id = uuidv4();
    const now = new Date().toISOString();
    this.sql.run(
      'INSERT INTO clubs (id, name, logo, strip_count, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?)',
      [
        id,
        name,
        clampInt(data.stripCount ?? this.defaultVenueStrips() ?? 1, 1, MAX_STRIPS, 1),
        now,
        now,
      ]
    );
    return this.getClub(id)!;
  }

  /** logo: null efface le logo ; logo invalide refusé ; nom vide refusé */
  public updateClub(id: string, data: ClubUpdate): Club | null {
    this.ensureOpen();
    const sets: string[] = [];
    const values: unknown[] = [];
    if (data.name !== undefined) {
      const name = str(data.name);
      if (!name) throw new Error('Nom du club requis');
      sets.push('name = ?');
      values.push(name);
    }
    if (data.logo !== undefined) {
      if (
        data.logo !== null &&
        (typeof data.logo !== 'string' ||
          data.logo.length > MAX_LOGO_LENGTH ||
          !LOGO_RE.test(data.logo))
      ) {
        throw new Error('Logo invalide (image PNG, JPEG, WebP ou SVG, 2 Mo max)');
      }
      sets.push('logo = ?');
      values.push(data.logo);
    }
    if (data.stripCount !== undefined) {
      sets.push('strip_count = ?');
      values.push(clampInt(data.stripCount, 1, MAX_STRIPS, 1));
    }
    if (data.weapon !== undefined) {
      sets.push('weapon = ?');
      values.push(oneWeapon(data.weapon));
    }
    if (data.competitionWeight !== undefined) {
      // Pondération des compétitions (docs/adr/0100) : 0,1 à 10 ; null la désactive
      sets.push('competition_weight = ?');
      values.push(
        data.competitionWeight === null
          ? null
          : Math.min(Math.max(Number(data.competitionWeight) || 1, 0.1), 10)
      );
    }
    if (data.weapons !== undefined) {
      // Liste des armes du club (E, F, S, L, A) ; l'arme par défaut des séances = 1re arme de compétition
      const list = normalizeExerciseWeapons(data.weapons);
      sets.push('weapons = ?');
      values.push(list.join(','));
      sets.push('weapon = ?');
      values.push(oneWeapon(list.find(w => w !== 'A') ?? null));
    }
    if (sets.length > 0) {
      this.sql.run(`UPDATE clubs SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, [
        ...values,
        new Date().toISOString(),
        id,
      ]);
    }
    return this.getClub(id);
  }

  /** Suppression définitive : club, membres, séances, présences, combats, exercices */
  public deleteClub(id: string): void {
    this.ensureOpen();
    this.sql.transaction(() => {
      this.sql.run(
        'DELETE FROM club_attendance WHERE session_id IN (SELECT id FROM club_sessions WHERE club_id = ?)',
        [id]
      );
      this.sql.run(
        'DELETE FROM club_session_coaches WHERE session_id IN (SELECT id FROM club_sessions WHERE club_id = ?)',
        [id]
      );
      this.sql.run('DELETE FROM club_exercises WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM choreographies WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM choreography_vocabularies WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM club_coaches WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM club_bouts WHERE club_id = ?', [id]);
      for (const t of [
        'club_competition_imports',
        'club_competition_results',
        'club_import_mappings',
      ]) {
        this.sql.run(`DELETE FROM ${t} WHERE club_id = ?`, [id]);
      }
      this.sql.run('DELETE FROM club_sessions WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM club_loans WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM club_items WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM club_item_categories WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM club_item_brands WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM club_members WHERE club_id = ?', [id]);
      this.sql.run('DELETE FROM clubs WHERE id = ?', [id]);
    });
  }

  // ─── Membres ─────────────────────────────────────────────────────────────────

  public listMembers(clubId: string, includeInactive = false): ClubMember[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<MemberRow>(
        `SELECT * FROM club_members WHERE club_id = ? ${includeInactive ? '' : 'AND active = 1'}
         ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE`,
        [clubId]
      )
      .map(rowToMember);
  }

  public getMember(id: string): ClubMember | null {
    if (!this.sql.db) return null;
    const r = this.sql.queryOne<MemberRow>('SELECT * FROM club_members WHERE id = ?', [id]);
    return r ? rowToMember(r) : null;
  }

  private memberColumns(data: Partial<ClubMemberInput>): Record<string, unknown> {
    const cols: Record<string, unknown> = {};
    if (data.firstName !== undefined) cols.first_name = str(data.firstName) ?? '';
    if (data.lastName !== undefined) cols.last_name = str(data.lastName) ?? '';
    if (data.nickname !== undefined) cols.nickname = str(data.nickname);
    if (data.license !== undefined) cols.license = str(data.license);
    if (data.gender !== undefined) cols.gender = str(data.gender);
    if (data.birthYear !== undefined) cols.birth_year = optInt(data.birthYear, 1900, 2100);
    if (data.birthDate !== undefined) {
      // Date de naissance : fixe aussi l'année (catégorie d'âge, import FFE)
      const by = birthYearOfDate(data.birthDate);
      cols.birth_date = by ? data.birthDate : null;
      if (by) cols.birth_year = by;
    }
    if (data.weapons !== undefined) cols.weapons = serializeClubWeapons(data.weapons);
    if (data.laterality !== undefined) cols.laterality = laterality(data.laterality);
    if (data.category !== undefined) cols.category = str(data.category);
    if (data.notes !== undefined)
      cols.notes =
        typeof data.notes === 'string' && data.notes.trim()
          ? data.notes.replace(/[<>]/g, '').trim().slice(0, 2000)
          : null;
    if (data.active !== undefined) cols.active = data.active ? 1 : 0;
    if (data.photo !== undefined) {
      if (data.photo !== null && !validPhoto(data.photo)) {
        throw new Error('Photo invalide (image PNG, JPEG ou WebP, 1 Mo max)');
      }
      cols.photo = data.photo;
    }
    return cols;
  }

  public createMember(clubId: string, data: ClubMemberInput): ClubMember {
    this.ensureOpen();
    this.requireClub(clubId);
    const cols = this.memberColumns({ weapons: [], active: true, ...data });
    if (!cols.first_name && !cols.last_name) throw new Error('Nom du membre requis');
    const id = uuidv4();
    const now = new Date().toISOString();
    const all = {
      id,
      club_id: clubId,
      ...cols,
      card_code: this.uniqueCardCode(),
      created_at: now,
      updated_at: now,
    };
    const keys = Object.keys(all);
    this.sql.run(
      `INSERT INTO club_members (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
      Object.values(all)
    );
    return this.getMember(id)!;
  }

  public updateMember(id: string, updates: Partial<ClubMemberInput>): ClubMember | null {
    this.ensureOpen();
    const cols = this.memberColumns(updates);
    const keys = Object.keys(cols);
    if (keys.length > 0) {
      this.sql.run(
        `UPDATE club_members SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        [...Object.values(cols), new Date().toISOString(), id]
      );
    }
    return this.getMember(id);
  }

  private uniqueCardCode(): string {
    for (;;) {
      const code = newCardCode();
      if (!this.sql.queryOne('SELECT 1 FROM club_members WHERE card_code = ?', [code])) return code;
    }
  }

  /** Membre actif correspondant au code de carte lu (QR ou saisie) */
  public findMemberByCardCode(code: string, clubId?: string): ClubMember | null {
    if (!this.sql.db) return null;
    const c = normalizeCardCode(code);
    if (!c) return null;
    const r = this.sql.queryOne<MemberRow>(
      'SELECT * FROM club_members WHERE card_code = ? AND active = 1',
      [c]
    );
    if (!r || (clubId && r.club_id !== clubId)) return null;
    return rowToMember(r);
  }

  /** Carte perdue : nouveau code, l'ancienne carte n'est plus reconnue */
  public regenerateCardCode(id: string): ClubMember | null {
    this.ensureOpen();
    this.sql.run('UPDATE club_members SET card_code = ?, updated_at = ? WHERE id = ?', [
      this.uniqueCardCode(),
      new Date().toISOString(),
      id,
    ]);
    return this.getMember(id);
  }

  /** Photos par licence (ZIP) : membres actifs ou archivés, licence identique */
  public setPhotosByLicense(
    clubId: string,
    photos: { license: string; photo: string }[]
  ): {
    matched: number;
    total: number;
  } {
    this.ensureOpen();
    let matched = 0;
    const now = new Date().toISOString();
    this.sql.transaction(() => {
      for (const { license, photo } of photos) {
        const lic = typeof license === 'string' ? license.trim() : '';
        if (!lic || !validPhoto(photo)) continue;
        const r = this.sql.run(
          'UPDATE club_members SET photo = ?, updated_at = ? WHERE club_id = ? AND license = ?',
          [photo, now, clubId, lic]
        );
        if (r.changes > 0) matched++;
      }
    });
    return { matched, total: photos.length };
  }

  /** Import en lot (fichier FFE…) : crée les nouveaux, complète les existants, ignore les doublons */
  public importMembers(clubId: string, inputs: ClubMemberInput[]): ClubImportResult {
    this.ensureOpen();
    this.requireClub(clubId);
    const list = Array.isArray(inputs) ? inputs.slice(0, 5000) : [];
    const plan = planClubImport(this.listMembers(clubId, true), list);
    let created = 0;
    let skipped = plan.skipped;
    this.sql.transaction(() => {
      for (const m of plan.create) {
        try {
          this.createMember(clubId, m);
          created++;
        } catch {
          skipped++; // ligne sans nom exploitable
        }
      }
      for (const u of plan.update) this.updateMember(u.id, u.data);
    });
    return { created, updated: plan.update.length, skipped };
  }

  /** Effacement définitif (RGPD) : membre, présences, combats et identité sur les prêts */
  public deleteMember(id: string): void {
    this.ensureOpen();
    this.sql.transaction(() => {
      this.sql.run('DELETE FROM club_bouts WHERE member_a_id = ? OR member_b_id = ?', [id, id]);
      // Palmarès et correspondances d'import de compétition (docs/adr/0100)
      this.sql.run('DELETE FROM club_competition_results WHERE member_id = ?', [id]);
      this.sql.run('DELETE FROM club_import_mappings WHERE member_id = ?', [id]);
      this.sql.run('DELETE FROM club_attendance WHERE member_id = ?', [id]);
      // Prêts : le matériel reste compté tant qu'il n'est pas rendu, sans identité
      this.sql.run('UPDATE club_loans SET member_id = NULL WHERE member_id = ?', [id]);
      this.sql.run('DELETE FROM club_members WHERE id = ?', [id]);
    });
  }

  // ─── Maîtres d'armes ─────────────────────────────────────────────────────────

  public listCoaches(clubId: string, includeInactive = false): ClubCoach[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<CoachRow>(
        `SELECT * FROM club_coaches WHERE club_id = ? ${includeInactive ? '' : 'AND active = 1'}
         ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE`,
        [clubId]
      )
      .map(rowToCoach);
  }

  public getCoach(id: string): ClubCoach | null {
    if (!this.sql.db) return null;
    const r = this.sql.queryOne<CoachRow>('SELECT * FROM club_coaches WHERE id = ?', [id]);
    return r ? rowToCoach(r) : null;
  }

  private coachColumns(data: Partial<ClubCoachInput>): Record<string, unknown> {
    const cols: Record<string, unknown> = {};
    if (data.firstName !== undefined) cols.first_name = str(data.firstName) ?? '';
    if (data.lastName !== undefined) cols.last_name = str(data.lastName) ?? '';
    if (data.title !== undefined) cols.title = str(data.title);
    if (data.phone !== undefined) cols.phone = str(data.phone, 30);
    if (data.email !== undefined) cols.email = str(data.email, 120);
    if (data.weapons !== undefined) cols.weapons = serializeClubWeapons(data.weapons);
    if (data.notes !== undefined) cols.notes = cleanLongText(data.notes) ?? null;
    if (data.diploma !== undefined) cols.diploma = diplomaDataUrl(data.diploma) ?? null;
    if (data.active !== undefined) cols.active = data.active ? 1 : 0;
    return cols;
  }

  public createCoach(clubId: string, data: ClubCoachInput): ClubCoach {
    this.ensureOpen();
    this.requireClub(clubId);
    const cols = this.coachColumns({ weapons: [], active: true, ...data });
    if (!cols.first_name && !cols.last_name) throw new Error("Nom du maître d'armes requis");
    const id = uuidv4();
    const now = new Date().toISOString();
    const all = { id, club_id: clubId, ...cols, created_at: now, updated_at: now };
    const keys = Object.keys(all);
    this.sql.run(
      `INSERT INTO club_coaches (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
      Object.values(all)
    );
    return this.getCoach(id)!;
  }

  public updateCoach(id: string, updates: Partial<ClubCoachInput>): ClubCoach | null {
    this.ensureOpen();
    const cols = this.coachColumns(updates);
    if (cols.first_name !== undefined || cols.last_name !== undefined) {
      const cur = this.getCoach(id);
      if (!(cols.first_name ?? cur?.firstName) && !(cols.last_name ?? cur?.lastName)) {
        throw new Error("Nom du maître d'armes requis");
      }
    }
    const keys = Object.keys(cols);
    if (keys.length > 0) {
      this.sql.run(
        `UPDATE club_coaches SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        [...Object.values(cols), new Date().toISOString(), id]
      );
    }
    return this.getCoach(id);
  }

  /** Effacement définitif : retiré de l'encadrement des séances */
  public deleteCoach(id: string): void {
    this.ensureOpen();
    this.sql.transaction(() => {
      this.sql.run('DELETE FROM club_session_coaches WHERE coach_id = ?', [id]);
      this.sql.run('DELETE FROM club_coaches WHERE id = ?', [id]);
    });
  }

  private sessionCoaches(sessionId: string): string[] {
    return this.sql
      .queryAll<{ coach_id: string }>(
        `SELECT sc.coach_id FROM club_session_coaches sc
         JOIN club_coaches c ON c.id = sc.coach_id
         WHERE sc.session_id = ?
         ORDER BY c.last_name COLLATE NOCASE, c.first_name COLLATE NOCASE`,
        [sessionId]
      )
      .map(r => r.coach_id);
  }

  /** Remplace l'encadrement de la séance ; seuls les maîtres d'armes du club sont retenus */
  private setSessionCoaches(sessionId: string, clubId: string, coachIds: unknown): void {
    const ids = Array.isArray(coachIds)
      ? [...new Set(coachIds.filter((x): x is string => typeof x === 'string'))]
      : [];
    this.sql.run('DELETE FROM club_session_coaches WHERE session_id = ?', [sessionId]);
    for (const coachId of ids) {
      this.sql.run(
        `INSERT INTO club_session_coaches (session_id, coach_id)
         SELECT ?, id FROM club_coaches WHERE id = ? AND club_id = ?`,
        [sessionId, coachId, clubId]
      );
    }
  }

  // ─── Séances ─────────────────────────────────────────────────────────────────

  private memberFeedbackOf(sessionId: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const r of this.sql.queryAll<{ member_id: string; feedback: string | null }>(
      'SELECT member_id, feedback FROM club_attendance WHERE session_id = ? AND feedback IS NOT NULL',
      [sessionId]
    )) {
      if (r.feedback) out[r.member_id] = r.feedback;
    }
    return out;
  }

  /** Remarque pour un tireur présent à la séance ; texte vide = effacée */
  public setMemberFeedback(sessionId: string, memberId: string, text: string): void {
    this.ensureOpen();
    const r = this.sql.run(
      'UPDATE club_attendance SET feedback = ? WHERE session_id = ? AND member_id = ?',
      [cleanLongText(text, 1000) ?? null, sessionId, memberId]
    );
    if (r.changes === 0) throw new Error('Tireur absent de la séance');
  }

  /** Remarques reçues par un tireur, plus récentes d'abord */
  public getMemberFeedback(memberId: string): ClubMemberFeedback[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<{ session_id: string; date: string; label: string | null; feedback: string }>(
        `SELECT a.session_id, s.date, s.label, a.feedback
         FROM club_attendance a JOIN club_sessions s ON s.id = a.session_id
         WHERE a.member_id = ? AND a.feedback IS NOT NULL AND a.feedback <> ''
         ORDER BY s.date DESC, s.opened_at DESC`,
        [memberId]
      )
      .map(r => ({
        sessionId: r.session_id,
        date: r.date,
        label: opt(r.label),
        text: r.feedback,
      }));
  }

  private attendees(sessionId: string): string[] {
    return this.sql
      .queryAll<{
        member_id: string;
      }>(
        'SELECT member_id FROM club_attendance WHERE session_id = ? ORDER BY checked_in_at, member_id',
        [sessionId]
      )
      .map(r => r.member_id);
  }

  private sessionWeapons(r: SessionRow): ClubWeaponCode[] {
    const list = normalizeSessionWeapons(r.weapons ?? '');
    const single = oneWeapon(r.weapon);
    return list.length === 0 && single ? [single] : list;
  }

  /**
   * Armes à écrire pour une entrée de séance : `weapons` l'emporte, sinon `weapon` seule ; arme
   * principale dérivée (ADR-0086). undefined = rien à changer.
   */
  private weaponColumns(
    input: Pick<ClubSessionInput, 'weapon' | 'weapons'>
  ): { weapons: string; weapon: ClubWeaponCode | null } | undefined {
    let list: ClubWeaponCode[];
    if (input.weapons !== undefined) list = normalizeSessionWeapons(input.weapons);
    else if (input.weapon !== undefined) {
      const one = oneWeapon(input.weapon);
      list = one ? [one] : [];
    } else return undefined;
    return { weapons: list.join(','), weapon: primarySessionWeapon(list) ?? null };
  }

  private rowToSession(r: SessionRow): ClubSession {
    return {
      id: r.id,
      clubId: r.club_id ?? '',
      date: r.date,
      label: opt(r.label),
      weapon: opt(oneWeapon(r.weapon)),
      // Séance antérieure à la migration 63 : la liste reprend l'arme seule (ADR-0086)
      weapons: this.sessionWeapons(r),
      stripCount: r.strip_count ?? 1,
      status: (['planned', 'closed', 'archived'].includes(r.status)
        ? r.status
        : 'open') as ClubSessionStatus,
      openedAt: r.opened_at,
      closedAt: opt(r.closed_at),
      attendeeIds: this.attendees(r.id),
      coachIds: this.sessionCoaches(r.id),
      objectives: opt(r.objectives),
      plan: normalizePlan(safeJsonParse(r.plan, [], 'club_sessions.plan')),
      notes: opt(r.notes),
      feedback: normalizeFeedback(safeJsonParse(r.feedback, null, 'club_sessions.feedback')),
      memberFeedback: this.memberFeedbackOf(r.id),
      ageFrom: opt(normalizeAgeCategory(r.age_from) ?? null),
      ageTo: opt(normalizeAgeCategory(r.age_to) ?? null),
      startTime: opt(normalizeStartTime(r.start_time)),
      seriesId: opt(r.series_id),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  /** Séances, plus récentes d'abord ; bornes from/to incluses (AAAA-MM-JJ) */
  public listSessions(clubId: string, range: { from?: string; to?: string } = {}): ClubSession[] {
    if (!this.sql.db) return [];
    const where: string[] = ['club_id = ?'];
    const params: unknown[] = [clubId];
    if (isIsoDate(range.from)) {
      where.push('date >= ?');
      params.push(range.from);
    }
    if (isIsoDate(range.to)) {
      where.push('date <= ?');
      params.push(range.to);
    }
    return this.sql
      .queryAll<SessionRow>(
        `SELECT * FROM club_sessions WHERE ${where.join(' AND ')} AND kind = 'club'
         ORDER BY date DESC, opened_at DESC`,
        params
      )
      .map(r => this.rowToSession(r));
  }

  public getSession(id: string): ClubSession | null {
    if (!this.sql.db) return null;
    const r = this.sql.queryOne<SessionRow>('SELECT * FROM club_sessions WHERE id = ?', [id]);
    return r ? this.rowToSession(r) : null;
  }

  public createSession(clubId: string, data: ClubSessionInput, seriesId?: string): ClubSession {
    this.ensureOpen();
    const club = this.requireClub(clubId);
    if (!isIsoDate(data.date)) throw new Error(`Date de séance invalide : ${data.date}`);
    const id = uuidv4();
    const now = new Date().toISOString();
    // Armes : celles données, sinon l'arme par défaut du club (ADR-0086)
    const weaponCols = this.weaponColumns(data) ?? {
      weapons: club.weapon ?? '',
      weapon: club.weapon ?? null,
    };
    this.sql.run(
      `INSERT INTO club_sessions (id, club_id, date, label, weapon, weapons, strip_count, status,
         objectives, plan, notes, age_from, age_to, start_time, series_id, opened_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        clubId,
        data.date,
        str(data.label),
        weaponCols.weapon,
        weaponCols.weapons || null,
        clampInt(data.stripCount ?? club.stripCount, 1, MAX_STRIPS, 1),
        data.planned ? 'planned' : 'open',
        cleanLongText(data.objectives) ?? null,
        JSON.stringify(normalizePlan(data.plan)),
        cleanLongText(data.notes) ?? null,
        normalizeAgeCategory(data.ageFrom) ?? null,
        normalizeAgeCategory(data.ageTo) ?? null,
        normalizeStartTime(data.startTime),
        seriesId ?? null,
        now,
        now,
        now,
      ]
    );
    // Salle de la séance : salle par défaut du poste (#1880)
    this.sql.run(
      'UPDATE club_sessions SET venue_id = (SELECT id FROM venues WHERE is_default = 1) WHERE id = ?',
      [id]
    );
    if (data.coachIds !== undefined) this.setSessionCoaches(id, clubId, data.coachIds);
    return this.getSession(id)!;
  }

  /** Pistes de la salle par défaut (#1880) : nombre de pistes d'un nouveau club */
  private defaultVenueStrips(): number | null {
    const row = this.sql.queryOne<{ n: number | null }>(
      `SELECT MAX(s.number) AS n FROM venues v JOIN venue_strips s ON s.venue_id = v.id
       WHERE v.is_default = 1`
    );
    return row?.n ?? null;
  }

  /**
   * Séance préparée répétée (tous les X jours, N fois ou jusqu'à une date) : une séance
   * par date, même plan (copie indépendante, modifiable semaine après semaine), même série.
   */
  public createSeries(
    clubId: string,
    data: ClubSessionInput,
    recurrence: ClubRecurrence
  ): ClubSession[] {
    this.ensureOpen();
    if (!isIsoDate(data.date)) throw new Error(`Date de séance invalide : ${data.date}`);
    const dates = recurrenceDates(data.date, recurrence?.everyDays, {
      count: recurrence?.count,
      until: recurrence?.until,
    });
    const seriesId = dates.length > 1 ? uuidv4() : undefined;
    const out: ClubSession[] = [];
    this.sql.transaction(() => {
      for (const date of dates) {
        out.push(
          this.createSession(
            clubId,
            {
              ...data,
              date,
              planned: true,
              plan: normalizePlan(data.plan).map(it => ({ ...it, id: '', done: false })),
            },
            seriesId
          )
        );
      }
    });
    return out;
  }

  /**
   * Séances préparées sur les jours d'ouverture (lundi, mercredi…) sur une ou plusieurs périodes :
   * une série, plan et encadrement copiés. Les dates déjà occupées par une séance du club sont
   * ignorées ; une même date n'est créée qu'une fois.
   */
  public generateSessions(
    clubId: string,
    data: ClubSessionInput,
    options: ClubScheduleOptions
  ): ClubScheduleResult {
    this.ensureOpen();
    const periods = checkPeriods(options?.periods);
    const dateSet = new Set<string>();
    for (const p of periods) {
      for (const d of weekdayDates(p.from, p.until, options.weekdays ?? [])) dateSet.add(d);
    }
    const all = [...dateSet].sort();
    if (all.length === 0) throw new Error('Aucune date dans cette période');
    if (all.length > MAX_SCHEDULE_DATES) {
      throw new Error(`Trop de séances : ${MAX_SCHEDULE_DATES} au plus`);
    }
    const taken = new Set(
      this.listSessions(clubId, {
        from: periods.reduce((m, p) => (p.from < m ? p.from : m), periods[0].from),
        to: periods.reduce((m, p) => (p.until > m ? p.until : m), periods[0].until),
      }).map(s => s.date)
    );
    const dates = all.filter(d => !taken.has(d));
    const seriesId = dates.length > 1 ? uuidv4() : undefined;
    const created: ClubSession[] = [];
    this.sql.transaction(() => {
      for (const date of dates) {
        created.push(
          this.createSession(
            clubId,
            {
              ...data,
              date,
              planned: true,
              plan: normalizePlan(data.plan).map(it => ({ ...it, id: '', done: false })),
            },
            seriesId
          )
        );
      }
    });
    return { created, skipped: all.length - dates.length };
  }

  /**
   * Fermeture : supprime les séances prévues (jamais ouvertes ni closes) sur une ou plusieurs
   * périodes incluses. Renvoie le nombre supprimé.
   */
  public deletePlannedInPeriods(clubId: string, periods: ClubDateRange[]): number {
    this.ensureOpen();
    const ps = checkPeriods(periods);
    const ids = new Set<string>();
    for (const p of ps) {
      for (const r of this.sql.queryAll<{ id: string }>(
        `SELECT id FROM club_sessions WHERE club_id = ? AND status = 'planned'
         AND date >= ? AND date <= ?`,
        [clubId, p.from, p.until]
      )) {
        ids.add(r.id);
      }
    }
    this.sql.transaction(() => {
      for (const id of ids) {
        this.sql.run('DELETE FROM club_bouts WHERE session_id = ?', [id]);
        this.sql.run('DELETE FROM club_attendance WHERE session_id = ?', [id]);
        this.sql.run('DELETE FROM club_session_coaches WHERE session_id = ?', [id]);
        this.sql.run('DELETE FROM club_sessions WHERE id = ?', [id]);
      }
    });
    return ids.size;
  }

  public updateSession(id: string, updates: Partial<ClubSessionInput>): ClubSession | null {
    this.ensureOpen();
    const sets: string[] = [];
    const values: unknown[] = [];
    if (updates.date !== undefined) {
      if (!isIsoDate(updates.date)) throw new Error(`Date de séance invalide : ${updates.date}`);
      sets.push('date = ?');
      values.push(updates.date);
    }
    if (updates.label !== undefined) {
      sets.push('label = ?');
      values.push(str(updates.label));
    }
    const weaponCols = this.weaponColumns(updates);
    if (weaponCols) {
      sets.push('weapon = ?', 'weapons = ?');
      values.push(weaponCols.weapon, weaponCols.weapons || null);
    }
    if (updates.stripCount !== undefined) {
      sets.push('strip_count = ?');
      values.push(clampInt(updates.stripCount, 1, MAX_STRIPS, 1));
    }
    if (updates.objectives !== undefined) {
      sets.push('objectives = ?');
      values.push(cleanLongText(updates.objectives) ?? null);
    }
    if (updates.notes !== undefined) {
      sets.push('notes = ?');
      values.push(cleanLongText(updates.notes) ?? null);
    }
    if (updates.feedback !== undefined) {
      const fb = normalizeFeedback(updates.feedback);
      sets.push('feedback = ?');
      values.push(fb ? JSON.stringify(fb) : null);
    }
    for (const [key, col] of [
      ['ageFrom', 'age_from'],
      ['ageTo', 'age_to'],
    ] as const) {
      if (updates[key] !== undefined) {
        sets.push(`${col} = ?`);
        values.push(normalizeAgeCategory(updates[key]) ?? null);
      }
    }
    if (updates.startTime !== undefined) {
      sets.push('start_time = ?');
      values.push(normalizeStartTime(updates.startTime));
    }
    if (updates.plan !== undefined) {
      sets.push('plan = ?');
      values.push(JSON.stringify(normalizePlan(updates.plan)));
    }
    const clubId =
      updates.coachIds !== undefined
        ? this.sql.queryOne<{ club_id: string }>('SELECT club_id FROM club_sessions WHERE id = ?', [
            id,
          ])?.club_id
        : undefined;
    if (sets.length === 0 && !clubId) return this.getSession(id);
    this.sql.transaction(() => {
      if (clubId) this.setSessionCoaches(id, clubId, updates.coachIds);
      this.sql.run(
        `UPDATE club_sessions SET ${[...sets, 'updated_at = ?'].join(', ')} WHERE id = ?`,
        [...values, new Date().toISOString(), id]
      );
      // Date dénormalisée dans les combats : garder les filtres par période cohérents
      if (updates.date !== undefined) {
        this.sql.run('UPDATE club_bouts SET date = ? WHERE session_id = ?', [updates.date, id]);
      }
    });
    return this.getSession(id);
  }

  /** Ferme la séance ; les combats non terminés sont annulés */
  public closeSession(id: string): ClubSession | null {
    this.ensureOpen();
    const now = new Date().toISOString();
    this.sql.transaction(() => {
      this.sql.run(
        `UPDATE club_bouts SET status = 'cancelled', updated_at = ?
         WHERE session_id = ? AND status IN ('pending', 'in_progress')`,
        [now, id]
      );
      this.sql.run(
        `UPDATE club_sessions SET status = 'closed', closed_at = ?, updated_at = ? WHERE id = ?`,
        [now, now, id]
      );
    });
    return this.getSession(id);
  }

  /** Séance préparée → ouverte maintenant (plusieurs séances ouvertes possibles) */
  public startSession(id: string): ClubSession | null {
    this.ensureOpen();
    const s = this.getSession(id);
    if (!s || s.status !== 'planned') return s;
    const now = new Date().toISOString();
    this.sql.run(
      `UPDATE club_sessions SET status = 'open', opened_at = ?, updated_at = ? WHERE id = ?`,
      [now, now, id]
    );
    return this.getSession(id);
  }

  /** Séance fermée → rouverte (plusieurs séances ouvertes possibles) */
  public reopenSession(id: string): ClubSession | null {
    this.ensureOpen();
    const s = this.getSession(id);
    if (!s || s.status !== 'closed') return s;
    this.sql.run(
      `UPDATE club_sessions SET status = 'open', closed_at = NULL, updated_at = ? WHERE id = ?`,
      [new Date().toISOString(), id]
    );
    return this.getSession(id);
  }

  /** Séance fermée ou préparée → archivée ; une séance ouverte reste ouverte (docs/adr/0057) */
  public archiveSession(id: string): ClubSession | null {
    this.ensureOpen();
    const s = this.getSession(id);
    if (!s || (s.status !== 'closed' && s.status !== 'planned')) return s;
    this.sql.run(`UPDATE club_sessions SET status = 'archived', updated_at = ? WHERE id = ?`, [
      new Date().toISOString(),
      id,
    ]);
    return this.getSession(id);
  }

  /** Séance archivée → fermée si elle a été tenue (closed_at), sinon préparée (docs/adr/0057) */
  public unarchiveSession(id: string): ClubSession | null {
    this.ensureOpen();
    const s = this.getSession(id);
    if (!s || s.status !== 'archived') return s;
    this.sql.run(`UPDATE club_sessions SET status = ?, updated_at = ? WHERE id = ?`, [
      s.closedAt ? 'closed' : 'planned',
      new Date().toISOString(),
      id,
    ]);
    return this.getSession(id);
  }

  public deleteSession(id: string): void {
    this.ensureOpen();
    this.sql.transaction(() => {
      this.sql.run('DELETE FROM club_bouts WHERE session_id = ?', [id]);
      this.sql.run('DELETE FROM club_attendance WHERE session_id = ?', [id]);
      this.sql.run('DELETE FROM club_session_coaches WHERE session_id = ?', [id]);
      this.sql.run('DELETE FROM club_sessions WHERE id = ?', [id]);
    });
  }

  /** Pointe (present=true) ou dépointe un membre */
  public setAttendance(sessionId: string, memberId: string, present: boolean): string[] {
    this.ensureOpen();
    if (present) {
      const m = this.getMember(memberId);
      const s = this.getSession(sessionId);
      if (!m || !s || m.clubId !== s.clubId) throw new Error('Membre inconnu');
      this.sql.run(
        'INSERT OR IGNORE INTO club_attendance (session_id, member_id, checked_in_at) VALUES (?, ?, ?)',
        [sessionId, memberId, new Date().toISOString()]
      );
    } else {
      this.sql.run('DELETE FROM club_attendance WHERE session_id = ? AND member_id = ?', [
        sessionId,
        memberId,
      ]);
    }
    return this.attendees(sessionId);
  }

  // ─── Combats ─────────────────────────────────────────────────────────────────

  public getBout(id: string): ClubBout | null {
    if (!this.sql.db) return null;
    const r = this.sql.queryOne<BoutRow>('SELECT * FROM club_bouts WHERE id = ?', [id]);
    return r ? rowToBout(r) : null;
  }

  public listBouts(filter: ClubBoutFilter = {}): ClubBout[] {
    if (!this.sql.db) return [];
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.clubId) {
      where.push('club_id = ?');
      params.push(filter.clubId);
    }
    if (filter.sessionId) {
      where.push('session_id = ?');
      params.push(filter.sessionId);
    }
    if (filter.memberId) {
      where.push('(member_a_id = ? OR member_b_id = ?)');
      params.push(filter.memberId, filter.memberId);
    }
    if (isIsoDate(filter.from)) {
      where.push('date >= ?');
      params.push(filter.from);
    }
    if (isIsoDate(filter.to)) {
      where.push('date <= ?');
      params.push(filter.to);
    }
    const w = oneBoutWeapon(filter.weapon);
    if (w) {
      where.push('weapon = ?');
      params.push(w);
    }
    if (filter.source === 'club' || filter.source === 'competition') {
      where.push('source = ?');
      params.push(filter.source);
    }
    if (!filter.includeUnfinished) where.push(`status = 'finished'`);
    return this.sql
      .queryAll<BoutRow>(
        `SELECT * FROM club_bouts ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY date ASC, created_at ASC, rowid ASC`,
        params
      )
      .map(rowToBout);
  }

  /** Crée un combat (appariement manuel) sur une séance ouverte */
  public createBout(data: ClubBoutInput): ClubBout {
    this.ensureOpen();
    const session = this.getSession(data.sessionId);
    if (!session) throw new Error('Séance inconnue');
    if (session.status !== 'open') throw new Error('Séance fermée');
    if (data.memberAId === data.memberBId) throw new Error('Un membre ne peut pas se combattre');
    // Arme du combat : une arme de la séance (ADR-0086), par défaut l'arme principale
    const boutWeapon = data.weapon === undefined ? undefined : oneBoutWeapon(data.weapon);
    if (data.weapon !== undefined && !boutWeapon) throw new Error('Arme invalide');
    if (boutWeapon && !sessionCoversWeapon(session.weapons, boutWeapon)) {
      throw new Error('Arme absente de la séance');
    }
    const ma = this.getMember(data.memberAId);
    const mb = this.getMember(data.memberBId);
    if (!ma || !mb || ma.clubId !== session.clubId || mb.clubId !== session.clubId) {
      throw new Error('Membre inconnu');
    }
    const strip = optInt(data.strip, 1, session.stripCount);
    if (
      strip !== null &&
      this.sql.queryOne(
        `SELECT 1 FROM club_bouts WHERE session_id = ? AND strip = ? AND status IN ('pending', 'in_progress')`,
        [session.id, strip]
      )
    ) {
      throw new Error(`Piste ${strip} occupée`);
    }
    const id = uuidv4();
    const now = new Date().toISOString();
    this.sql.run(
      `INSERT INTO club_bouts (id, club_id, session_id, date, strip, member_a_id, member_b_id, max_score,
         status, entry_mode, weapon, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
      [
        id,
        session.clubId,
        session.id,
        session.date,
        strip,
        data.memberAId,
        data.memberBId,
        clampInt(data.maxScore ?? 5, 1, MAX_SCORE, 5),
        entryMode(data.entryMode),
        boutWeapon ?? session.weapon ?? null,
        now,
        now,
      ]
    );
    return this.getBout(id)!;
  }

  public startBout(id: string): ClubBout | null {
    this.ensureOpen();
    const now = new Date().toISOString();
    this.sql.run(
      `UPDATE club_bouts SET status = 'in_progress', started_at = COALESCE(started_at, ?), updated_at = ?
       WHERE id = ? AND status = 'pending'`,
      [now, now, id]
    );
    return this.getBout(id);
  }

  /** Score en cours (tablette arbitre / tireurs), sans terminer */
  public updateBoutScore(id: string, scoreA: number, scoreB: number): ClubBout | null {
    this.ensureOpen();
    const b = this.getBout(id);
    if (!b || b.status === 'finished' || b.status === 'cancelled') return b;
    this.sql.run(
      `UPDATE club_bouts SET score_a = ?, score_b = ?, status = 'in_progress',
         started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?`,
      [
        clampInt(scoreA, 0, MAX_SCORE, 0),
        clampInt(scoreB, 0, MAX_SCORE, 0),
        new Date().toISOString(),
        new Date().toISOString(),
        id,
      ]
    );
    return this.getBout(id);
  }

  /** Termine (ou corrige) un combat avec son score final */
  public finishBout(id: string, result: ClubBoutResult): ClubBout | null {
    this.ensureOpen();
    const b = this.getBout(id);
    if (!b) return null;
    if (b.status === 'cancelled') throw new Error('Combat annulé');
    if (b.source === 'competition') throw new Error('Combat de compétition non modifiable');
    const scoreA = clampInt(result.scoreA, 0, MAX_SCORE, 0);
    const scoreB = clampInt(result.scoreB, 0, MAX_SCORE, 0);
    const explicit =
      result.winnerId === b.memberAId || result.winnerId === b.memberBId
        ? result.winnerId
        : undefined;
    const winnerId = explicit ?? winnerFromScore(b.memberAId, b.memberBId, scoreA, scoreB);
    const now = new Date().toISOString();
    // Zones de la tablette (docs/adr/0031) ; saisie sans zones : celles déjà enregistrées
    const zones = (list: readonly string[] | undefined, old: string | undefined) =>
      list ? boutZones(list) : (old ?? null);
    // Zones du corps (docs/adr/0055) : même règle, alphabet B A M J C P T R H
    const corps = (list: readonly string[] | undefined, old: string | undefined) =>
      list ? bodyZonesString(list) : (old ?? null);
    // Salves de la tablette (docs/adr/0056) : compte normalisé ; saisie sans salves : celles déjà enregistrées
    const salves = (n: number | undefined, old: number | undefined) =>
      n === undefined ? (old ?? null) : (salveCount(n) ?? old ?? null);
    // Cartons de la tablette (docs/adr/0094) : même règle, saisie sans cartons : ceux déjà enregistrés
    const cards = (list: readonly string[] | undefined, old: string | undefined) =>
      list ? boutCardsString(list) : (old ?? null);
    this.sql.run(
      `UPDATE club_bouts SET score_a = ?, score_b = ?, winner_id = ?, status = 'finished',
         entry_mode = ?, duration = ?, zones_a = ?, zones_b = ?, corps_a = ?, corps_b = ?,
         salves_a = ?, salves_b = ?, cards_a = ?, cards_b = ?, started_at = COALESCE(started_at, ?),
         finished_at = COALESCE(finished_at, ?), updated_at = ? WHERE id = ?`,
      [
        scoreA,
        scoreB,
        winnerId,
        result.entryMode ? entryMode(result.entryMode) : b.entryMode,
        optInt(result.duration, 0, 86400) ?? b.duration ?? null,
        zones(result.zonesA, b.zonesA),
        zones(result.zonesB, b.zonesB),
        corps(result.corpsA, b.corpsA),
        corps(result.corpsB, b.corpsB),
        salves(result.salvesA, b.salvesA),
        salves(result.salvesB, b.salvesB),
        cards(result.cardsA, b.cardsA),
        cards(result.cardsB, b.cardsB),
        now,
        now,
        now,
        id,
      ]
    );
    return this.getBout(id);
  }

  public cancelBout(id: string): ClubBout | null {
    this.ensureOpen();
    this.sql.run(`UPDATE club_bouts SET status = 'cancelled', updated_at = ? WHERE id = ?`, [
      new Date().toISOString(),
      id,
    ]);
    return this.getBout(id);
  }

  public deleteBout(id: string): void {
    this.ensureOpen();
    this.sql.run('DELETE FROM club_bouts WHERE id = ?', [id]);
  }
}
