/**
 * BPM - Escrime - Mode Club : bibliothèque d'exercices, propre à chaque club (docs/adr/0085)
 * Licensed under GPL-3.0
 */
import { v4 as uuidv4 } from 'uuid';
import type { ClubExercise, ClubExerciseInput } from '../../shared/types/club';
import { normalizeAgeCategories } from '../../shared/utils/clubAge';
import {
  normalizeCategory,
  normalizeExerciseInput,
  normalizeImages,
} from '../../shared/utils/clubPlan';
import { normalizeExerciseWeapons } from '../../shared/utils/clubWeapon';
import { safeJsonParse } from './dbUtils';
import type { SqlExecutor } from './sqlExecutor';

interface ExerciseRow {
  id: string;
  club_id: string | null;
  title: string;
  category: string;
  minutes: number | null;
  details: string | null;
  images: string | null;
  age_categories: string | null;
  weapons: string | null;
  created_at: string;
  updated_at: string;
}

export class ClubExerciseRepo {
  constructor(private readonly sql: SqlExecutor) {}

  private ensureOpen(): void {
    if (!this.sql.db) throw new Error('Database not open');
  }

  /** Le club doit exister : un exercice n'est jamais sans club */
  private requireClub(clubId: string): void {
    if (!this.sql.queryOne('SELECT 1 FROM clubs WHERE id = ?', [clubId])) {
      throw new Error('Club inconnu');
    }
  }

  private rowToExercise(r: ExerciseRow): ClubExercise {
    return {
      id: r.id,
      clubId: r.club_id ?? '',
      title: r.title,
      category: normalizeCategory(r.category) ?? 'other',
      minutes: r.minutes ?? 0,
      details: r.details ?? undefined,
      images: normalizeImages(safeJsonParse(r.images, [], 'club_exercises.images')),
      ageCategories: normalizeAgeCategories(
        safeJsonParse(r.age_categories, [], 'club_exercises.age_categories')
      ),
      weapons: normalizeExerciseWeapons(safeJsonParse(r.weapons, [], 'club_exercises.weapons')),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public listExercises(clubId: string): ClubExercise[] {
    if (!this.sql.db) return [];
    return this.sql
      .queryAll<ExerciseRow>(
        'SELECT * FROM club_exercises WHERE club_id = ? ORDER BY category, title COLLATE NOCASE',
        [clubId]
      )
      .map(r => this.rowToExercise(r));
  }

  public getExercise(id: string): ClubExercise | null {
    if (!this.sql.db) return null;
    const r = this.sql.queryOne<ExerciseRow>('SELECT * FROM club_exercises WHERE id = ?', [id]);
    return r ? this.rowToExercise(r) : null;
  }

  public createExercise(clubId: string, data: ClubExerciseInput): ClubExercise {
    this.ensureOpen();
    this.requireClub(clubId);
    const e = normalizeExerciseInput(data);
    if (!e) throw new Error("Titre de l'exercice requis");
    const id = uuidv4();
    const now = new Date().toISOString();
    this.sql.run(
      `INSERT INTO club_exercises (id, club_id, title, category, minutes, details, images,
         age_categories, weapons, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        clubId,
        e.title,
        e.category,
        e.minutes,
        e.details ?? null,
        JSON.stringify(e.images),
        JSON.stringify(e.ageCategories),
        JSON.stringify(e.weapons),
        now,
        now,
      ]
    );
    return this.getExercise(id)!;
  }

  public updateExercise(id: string, data: Partial<ClubExerciseInput>): ClubExercise | null {
    this.ensureOpen();
    const cur = this.getExercise(id);
    if (!cur) return null;
    const e = normalizeExerciseInput({ ...cur, ...data });
    if (!e) throw new Error("Titre de l'exercice requis");
    this.sql.run(
      `UPDATE club_exercises SET title = ?, category = ?, minutes = ?, details = ?, images = ?,
         age_categories = ?, weapons = ?, updated_at = ?
       WHERE id = ?`,
      [
        e.title,
        e.category,
        e.minutes,
        e.details ?? null,
        JSON.stringify(e.images),
        JSON.stringify(e.ageCategories),
        JSON.stringify(e.weapons),
        new Date().toISOString(),
        id,
      ]
    );
    return this.getExercise(id);
  }

  public deleteExercise(id: string): void {
    this.ensureOpen();
    this.sql.run('DELETE FROM club_exercises WHERE id = ?', [id]);
  }

  /** Import dans un club : même titre (casse ignorée) et même famille dans ce club = doublon ignoré */
  public importExercises(
    clubId: string,
    list: ClubExerciseInput[]
  ): { created: number; skipped: number } {
    this.ensureOpen();
    this.requireClub(clubId);
    const key = (title: string, cat: string) => `${cat}|${title.trim().toLowerCase()}`;
    const seen = new Set(this.listExercises(clubId).map(e => key(e.title, e.category)));
    let created = 0;
    let skipped = 0;
    this.sql.transaction(() => {
      for (const raw of (Array.isArray(list) ? list : []).slice(0, 1000)) {
        const e = normalizeExerciseInput(raw);
        if (!e || seen.has(key(e.title, e.category))) {
          skipped++;
          continue;
        }
        this.createExercise(clubId, e);
        seen.add(key(e.title, e.category));
        created++;
      }
    });
    return { created, skipped };
  }
}
