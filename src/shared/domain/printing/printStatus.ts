/**
 * BPM - Escrime - État d'impression d'un document (#2603, docs/adr/0064)
 * Déduit de l'empreinte courante et des impressions enregistrées : imprimé (empreinte courante
 * déjà imprimée), modifié (imprimé, puis changé), nouveau (jamais imprimé).
 * Règle pure.
 * Licensed under GPL-3.0
 */
import type { PrintOutput, PrintedDocumentKind, PrintedDocumentRef } from './printFingerprint';

/** Impression enregistrée (requête listPrints) */
export interface PrintRecord {
  kind: PrintedDocumentKind;
  key: string;
  fingerprint: string;
  output: PrintOutput;
  /** ISO 8601 */
  at: string;
  author?: string | null;
  source?: string | null;
}

export type PrintState = 'printed' | 'modified' | 'new';

export interface DocumentPrintStatus {
  state: PrintState;
  /** Dernière impression de l'empreinte courante (état `printed`), sinon de la clé */
  last?: PrintRecord;
}

const latest = (records: readonly PrintRecord[]): PrintRecord | undefined =>
  records.reduce<PrintRecord | undefined>((a, r) => (!a || r.at > a.at ? r : a), undefined);

/** Index des impressions par document, pour des lectures répétées */
export function indexPrints(records: readonly PrintRecord[]): Map<string, PrintRecord[]> {
  const byKey = new Map<string, PrintRecord[]>();
  for (const r of records) {
    const k = `${r.kind}\u001f${r.key}`;
    const list = byKey.get(k);
    if (list) list.push(r);
    else byKey.set(k, [r]);
  }
  return byKey;
}

/** État d'impression d'un document, d'après son empreinte courante */
export function documentPrintStatus(
  doc: PrintedDocumentRef,
  index: ReadonlyMap<string, readonly PrintRecord[]>
): DocumentPrintStatus {
  const records = index.get(`${doc.kind}\u001f${doc.key}`) ?? [];
  if (records.length === 0) return { state: 'new' };
  const current = records.filter(r => r.fingerprint === doc.fingerprint);
  if (current.length > 0) return { state: 'printed', last: latest(current) };
  return { state: 'modified', last: latest(records) };
}

export interface PrintSummary {
  /** Pire état : modifié > nouveau > imprimé ; `null` sans document */
  state: PrintState | null;
  total: number;
  printed: number;
  modified: number;
  fresh: number;
  /** Dernière impression parmi les documents à jour */
  last?: PrintRecord;
}

/** Synthèse d'un ensemble de documents (pastille du bouton Imprimer) */
export function summarizePrints(
  docs: readonly PrintedDocumentRef[],
  index: ReadonlyMap<string, readonly PrintRecord[]>
): PrintSummary {
  let printed = 0;
  let modified = 0;
  let fresh = 0;
  const lasts: PrintRecord[] = [];
  for (const d of docs) {
    const s = documentPrintStatus(d, index);
    if (s.state === 'printed') {
      printed++;
      if (s.last) lasts.push(s.last);
    } else if (s.state === 'modified') modified++;
    else fresh++;
  }
  const state: PrintState | null =
    docs.length === 0 ? null : modified > 0 ? 'modified' : fresh > 0 ? 'new' : 'printed';
  return { state, total: docs.length, printed, modified, fresh, last: latest(lasts) };
}
