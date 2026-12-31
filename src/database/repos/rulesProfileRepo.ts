/**
 * BPM - Escrime - Règlements artistiques personnalisés du poste (docs/adr/0125 § 4) : un document
 * par ligne, validé par le moteur avant chaque écriture.
 * Licensed under GPL-3.0
 */
import type { RulesProfile } from '../../shared/domain/artistic/rules';
import type { RulesProfileRecord } from '../../shared/types/rulesProfile';
import type { SqlExecutor } from './sqlExecutor';

interface Row {
  id: string;
  name: string;
  document: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

export type StoredRulesProfile = RulesProfileRecord & { revision: number };

function toRecord(r: Row): StoredRulesProfile {
  const document = JSON.parse(r.document) as RulesProfile;
  return {
    id: r.id,
    name: r.name,
    season: document.season,
    mode: document.mode,
    builtin: false,
    revision: r.revision,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    document,
  };
}

export class RulesProfileRepo {
  constructor(private readonly sql: SqlExecutor) {}

  private ensureOpen(): void {
    if (!this.sql.db) throw new Error('Database not open');
  }

  public list(): StoredRulesProfile[] {
    this.ensureOpen();
    return this.sql
      .queryAll<Row>('SELECT * FROM rules_profiles ORDER BY name COLLATE NOCASE, created_at')
      .map(toRecord);
  }

  public get(id: string): StoredRulesProfile | null {
    this.ensureOpen();
    const r = this.sql.queryOne<Row>('SELECT * FROM rules_profiles WHERE id = ?', [id]);
    return r ? toRecord(r) : null;
  }

  /** Ligne nouvelle seulement : un identifiant déjà pris échoue, il n'écrase rien */
  public create(document: RulesProfile): StoredRulesProfile {
    this.ensureOpen();
    const now = new Date().toISOString();
    this.sql.run(
      `INSERT INTO rules_profiles (id, name, document, revision, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?)`,
      [document.id, document.name, JSON.stringify(document), now, now]
    );
    return this.get(document.id)!;
  }

  /** La révision est vérifiée par l'appelant, dans la même transaction */
  public replace(document: RulesProfile): StoredRulesProfile {
    this.ensureOpen();
    this.sql.run(
      `UPDATE rules_profiles SET name = ?, document = ?, revision = revision + 1, updated_at = ?
       WHERE id = ?`,
      [document.name, JSON.stringify(document), new Date().toISOString(), document.id]
    );
    return this.get(document.id)!;
  }

  public delete(id: string): void {
    this.ensureOpen();
    this.sql.run('DELETE FROM rules_profiles WHERE id = ?', [id]);
  }
}
