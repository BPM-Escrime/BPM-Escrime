/**
 * BPM - Escrime - Bibliothèque de chorégraphies (docs/adr/0027 § 3) : un document par ligne.
 * Licensed under GPL-3.0
 */
import { v4 as uuidv4 } from 'uuid';
import type { Choreography, ChoreographyTerm } from '../../shared/domain/choreography';
import type {
  ChoreographyRecord,
  ChoreographySummary,
  ChoreographyVocabulary,
} from '../../shared/types/choreography';
import type { SqlExecutor } from './sqlExecutor';

interface Row {
  id: string;
  club_id: string | null;
  title: string;
  discipline: string;
  document: string;
  revision: number;
  created_at: string;
  updated_at: string;
}

/** Colonnes de la liste : sans le document */
type SummaryRow = Omit<Row, 'document'>;
/** Sans l'arme : règle du domaine, posée par le moteur */
export type StoredSummary = Omit<ChoreographySummary, 'weapon'>;
export type StoredChoreography = Omit<ChoreographyRecord, 'weapon'>;
/** Clé du vocabulaire du poste : aucun identifiant de club n'est vide */
const STATION_KEY = '';
const SUMMARY = 'id, club_id, title, discipline, revision, created_at, updated_at';

const toSummary = (r: SummaryRow): StoredSummary => ({
  id: r.id,
  clubId: r.club_id,
  title: r.title,
  discipline: r.discipline as Choreography['discipline'],
  revision: r.revision,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export class ChoreographyRepo {
  constructor(private readonly sql: SqlExecutor) {}

  private ensureOpen(): void {
    if (!this.sql.db) throw new Error('Database not open');
  }

  private requireClub(clubId: string | null): void {
    if (clubId !== null && !this.sql.queryOne('SELECT 1 FROM clubs WHERE id = ?', [clubId])) {
      throw new Error('Club inconnu');
    }
  }

  /** `clubId` : chorégraphies du club ; absent : toutes */
  public list(clubId?: string): StoredSummary[] {
    this.ensureOpen();
    return this.sql
      .queryAll<SummaryRow>(
        `SELECT ${SUMMARY} FROM choreographies ${clubId ? 'WHERE club_id = ?' : ''}
         ORDER BY title COLLATE NOCASE, created_at`,
        clubId ? [clubId] : []
      )
      .map(toSummary);
  }

  public get(id: string): StoredChoreography | null {
    this.ensureOpen();
    const r = this.sql.queryOne<Row>('SELECT * FROM choreographies WHERE id = ?', [id]);
    return r ? { ...toSummary(r), document: JSON.parse(r.document) as Choreography } : null;
  }

  /** Le document a été validé par le contrat */
  public create(document: Choreography, clubId: string | null): StoredChoreography {
    this.ensureOpen();
    this.requireClub(clubId);
    const id = uuidv4();
    const now = new Date().toISOString();
    this.sql.run(
      `INSERT INTO choreographies (${SUMMARY}, document) VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
      [id, clubId, document.title, document.discipline, now, now, JSON.stringify(document)]
    );
    return this.get(id)!;
  }

  /** La révision est vérifiée par l'appelant, dans la même transaction */
  public replace(id: string, document: Choreography): StoredChoreography {
    this.ensureOpen();
    this.sql.run(
      `UPDATE choreographies SET title = ?, discipline = ?, document = ?,
         revision = revision + 1, updated_at = ? WHERE id = ?`,
      [document.title, document.discipline, JSON.stringify(document), new Date().toISOString(), id]
    );
    return this.get(id)!;
  }

  /** `clubId` nul : vocabulaire du poste, rangé sous une clé vide (docs/adr/0027 § 3) */
  public vocabulary(clubId: string | null): ChoreographyVocabulary {
    this.ensureOpen();
    this.requireClub(clubId);
    const r = this.sql.queryOne<{ document: string; revision: number }>(
      'SELECT document, revision FROM choreography_vocabularies WHERE club_id = ?',
      [clubId ?? STATION_KEY]
    );
    return {
      clubId,
      terms: r ? (JSON.parse(r.document) as ChoreographyTerm[]) : [],
      revision: r?.revision ?? 0,
    };
  }

  /** La révision est vérifiée par l'appelant, dans la même transaction */
  public saveVocabulary(clubId: string | null, terms: ChoreographyTerm[]): ChoreographyVocabulary {
    this.ensureOpen();
    this.requireClub(clubId);
    this.sql.run(
      `INSERT INTO choreography_vocabularies (club_id, document, revision, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(club_id) DO UPDATE SET
         document = excluded.document, revision = revision + 1, updated_at = excluded.updated_at`,
      [clubId ?? STATION_KEY, JSON.stringify(terms), new Date().toISOString()]
    );
    return this.vocabulary(clubId);
  }

  public delete(id: string): void {
    this.ensureOpen();
    this.sql.run('DELETE FROM choreographies WHERE id = ?', [id]);
  }
}
