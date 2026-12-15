/**
 * BPM - Escrime - Impressions du tableau : arbre entier (#2602), noms des PDF (#2601), état des
 * feuilles de match et de l'arbre (suivi des impressions, #2603, docs/adr/0064).
 * État d'écran seulement : empreintes et états calculés par shared/domain/printing.
 * Licensed under GPL-3.0
 */
import { useCallback, useMemo, useState } from 'react';
import type { ConsolationBracket, TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { printableTableauMatches } from '../../../shared/domain/tableau/printableMatches';
import {
  tableauMatchSheetDocument,
  tableauTreeDocument,
  type PrintOutput,
  type PrintedDocumentRef,
} from '../../../shared/domain/printing/printFingerprint';
import {
  documentPrintStatus,
  summarizePrints,
  type DocumentPrintStatus,
  type PrintSummary,
} from '../../../shared/domain/printing/printStatus';
import { announcedRoundBlock } from '../../../shared/domain/dayPlan/announcedSchedule';
import type { BracketTreePaper } from '../../../shared/utils/pdfExport/bracketTreePdf';
import { pdfFileName, roundsPart } from '../../../shared/utils/pdfExport/fileNames';
import { escHtml } from '../../../shared/utils/pdfExport/bookToc';
import type { PdfTemplate } from '../../../shared/types/pdfTemplate.types';
import type { PrintTracking } from '../../hooks/usePrintTracking';
import { placementGroupKey } from './tableauPrintSelection';
import {
  defaultSheetGroups,
  isRealTableauSheet,
  sheetGroupState,
  type SheetGroupState,
} from '../../../shared/domain/printing/printSelection';

type TFn = (key: string, params?: Record<string, unknown>) => string;

const PAPER_KEY = 'bellepoule-tree-paper';
const readPaper = (): BracketTreePaper => {
  try {
    return localStorage.getItem(PAPER_KEY) === 'a3' ? 'a3' : 'a4';
  } catch {
    return 'a4';
  }
};

/** Feuille réellement imprimée : règle du domaine (docs/adr/0064) */
const isRealSheet: (m: TableauMatch) => boolean = isRealTableauSheet;

interface Input {
  matches: TableauMatch[];
  consolationBrackets: ConsolationBracket[];
  /** Consolante (docs/adr/0078) : imprimée après les tableaux de classement dans l'arbre */
  plate?: { title: string; matches: TableauMatch[] } | null;
  matchCodes: ReadonlyMap<string, string>;
  /** Réglage du poste : matchs au résultat validé retirés (#2493) */
  printPendingOnly: boolean;
  tableauSize: number;
  printTracking?: PrintTracking;
  /** Groupe d'un tableau séparé (ADR-0024) ; null : tableau unique */
  group?: string | null;
  competitionTitle?: string;
  template?: PdfTemplate;
  t: TFn;
}

export function useTableauPrinting({
  matches,
  consolationBrackets,
  plate = null,
  matchCodes,
  printPendingOnly,
  tableauSize,
  printTracking,
  group,
  competitionTitle,
  template,
  t,
}: Input) {
  const [paper, setPaperState] = useState<BracketTreePaper>(readPaper);
  // Seulement les feuilles nouvelles ou modifiées (#2603) : réglé à l'ouverture selon l'avancement
  const [onlyUnprinted, setOnlyUnprinted] = useState(true);
  const setPaper = useCallback((p: BracketTreePaper) => {
    setPaperState(p);
    try {
      localStorage.setItem(PAPER_KEY, p);
    } catch {
      // Stockage indisponible : choix gardé pour la session
    }
  }, []);

  // Heure annoncée du tour par le plan publié (docs/adr/0079 §9) : imprimée sur la feuille de match
  // et en en-tête de l'arbre, comprise dans leurs empreintes (docs/adr/0064). Tableau principal
  // seulement : les tours des tableaux de classement et de la consolante n'ont pas de bloc propre
  const schedule = printTracking?.schedule ?? null;
  const mainIds = useMemo(() => new Set(matches.map(m => m.id)), [matches]);
  const announcedStartOf = useCallback(
    (m: TableauMatch): string | null =>
      mainIds.has(m.id) ? (announcedRoundBlock(schedule, m.round)?.start ?? null) : null,
    [schedule, mainIds]
  );
  const withCode = useCallback(
    (m: TableauMatch) => ({
      ...m,
      code: matchCodes.get(m.id),
      announcedStart: announcedStartOf(m),
    }),
    [matchCodes, announcedStartOf]
  );
  const sheetDoc = useCallback(
    (m: TableauMatch): PrintedDocumentRef => tableauMatchSheetDocument(withCode(m)),
    [withCode]
  );

  const index = printTracking?.index;
  const opts = useMemo(() => ({ excludeRecorded: printPendingOnly }), [printPendingOnly]);

  // Feuilles imprimables : tableau principal puis tableaux de classement
  const mainSheets = useMemo(
    () => printableTableauMatches(matches, opts).filter(isRealSheet),
    [matches, opts]
  );
  const placementSheets = useMemo(() => {
    const byKey = new Map<string, TableauMatch[]>();
    for (const b of consolationBrackets) {
      for (const m of printableTableauMatches(b.matches, opts).filter(isRealSheet)) {
        const k = placementGroupKey(b.id, m.round);
        byKey.set(k, [...(byKey.get(k) ?? []), m]);
      }
    }
    return byKey;
  }, [consolationBrackets, opts]);

  const statusOf = useCallback(
    (m: TableauMatch): DocumentPrintStatus | null =>
      index ? documentPrintStatus(sheetDoc(m), index) : null,
    [index, sheetDoc]
  );
  const isSheetPrinted = useCallback(
    (m: TableauMatch) => statusOf(m)?.state === 'printed',
    [statusOf]
  );
  const summaryOf = useCallback(
    (ms: readonly TableauMatch[]): PrintSummary | null =>
      index && ms.length > 0 ? summarizePrints(ms.map(sheetDoc), index) : null,
    [index, sheetDoc]
  );

  const sheetsSummary = useMemo(
    () => summaryOf([...mainSheets, ...[...placementSheets.values()].flat()]),
    [summaryOf, mainSheets, placementSheets]
  );
  const roundStatus = useCallback(
    (round: number) => summaryOf(mainSheets.filter(m => m.round === round)),
    [summaryOf, mainSheets]
  );
  const placementStatus = useCallback(
    (key: string) => summaryOf(placementSheets.get(key) ?? []),
    [summaryOf, placementSheets]
  );
  const placementPrintedCount = useCallback(
    (key: string) => (placementSheets.get(key) ?? []).filter(isSheetPrinted).length,
    [placementSheets, isSheetPrinted]
  );

  // Arbre entier : principal + tableaux de classement, clé = groupe ou « main »
  const sortedBrackets = useMemo(
    () => [...consolationBrackets].sort((a, b) => a.firstPlace - b.firstPlace),
    [consolationBrackets]
  );
  const treeDoc = useMemo(
    () =>
      tableauTreeDocument(group ?? 'main', matches.map(withCode), [
        ...sortedBrackets.map(b => ({ id: b.id, matches: b.matches.map(withCode) })),
        ...(plate ? [{ id: 'plate', matches: plate.matches }] : []),
      ]),
    [group, matches, sortedBrackets, withCode, plate]
  );
  const treeStatus = useMemo(
    () => (index && matches.length > 0 ? documentPrintStatus(treeDoc, index) : null),
    [index, matches.length, treeDoc]
  );

  const tableauLabel = t('tableauToolbar.title', { n: tableauSize });

  /** Nom du PDF des feuilles de match : tours choisis, groupe, épreuve (#2601) */
  const sheetsFileName = useCallback(
    (rounds: Iterable<number>, withPlacement: boolean) =>
      pdfFileName([
        t('printTracking.file_sheets'),
        tableauLabel,
        roundsPart(rounds),
        withPlacement ? t('printTracking.file_placement') : null,
        group,
        competitionTitle,
      ]),
    [t, tableauLabel, group, competitionTitle]
  );

  /** Feuilles sorties : enregistrées avec leur empreinte (docs/adr/0064) */
  const recordSheets = useCallback(
    (output: PrintOutput, printed: readonly TableauMatch[]) =>
      printTracking?.record(output, printed.filter(isRealSheet).map(sheetDoc)),
    [printTracking, sheetDoc]
  );

  const treeHead = [tableauLabel, group, competitionTitle].filter(Boolean).join(' — ');
  /** Nom du PDF de l'arbre entier (#2601) */
  const treeFileName = pdfFileName([
    t('printTracking.file_tree'),
    tableauLabel,
    group,
    competitionTitle,
  ]);

  /** HTML de l'arbre entier : principal puis tableaux de classement (#2602) */
  const buildTreeHTML = useCallback(
    async (treePaper: BracketTreePaper) => {
      const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
      const parts = [
        { title: escHtml(treeHead), matches: matches.map(withCode) },
        ...sortedBrackets.map(b => ({
          title: escHtml(
            `${b.name || t('printTracking.places', { from: b.firstPlace, to: b.firstPlace + b.size - 1 })} — ${treeHead}`
          ),
          matches: b.matches.map(withCode),
        })),
        ...(plate
          ? [{ title: escHtml(`${plate.title} — ${treeHead}`), matches: plate.matches }]
          : []),
      ];
      const docTitle = escHtml(`${t('printTracking.file_tree')} — ${treeHead}`);
      const { generateFullBracketTreeHTML } = await import('../../../shared/utils/pdfExport');
      return generateFullBracketTreeHTML(parts, docTitle, logo, template, treePaper);
    },
    [treeHead, matches, withCode, sortedBrackets, plate, t, template]
  );

  /** Arbre sorti : enregistré avec son empreinte (docs/adr/0064) */
  const recordTree = useCallback(
    (output: PrintOutput, printed: PrintedDocumentRef = treeDoc) =>
      printTracking?.record(output, [printed]),
    [printTracking, treeDoc]
  );

  /**
   * Choix par défaut des feuilles selon l'avancement : tours où un match reste à jouer ; parmi
   * eux, ceux qui ont des feuilles nouvelles ou modifiées s'il y en a. « Seulement les nouvelles
   * ou modifiées » coché quand une partie est déjà imprimée.
   */
  const defaultSheetsSelection = useCallback(() => {
    const state = (ms: readonly TableauMatch[]) => sheetGroupState(ms, isSheetPrinted);
    const byRound = new Map<number, TableauMatch[]>();
    for (const m of mainSheets) byRound.set(m.round, [...(byRound.get(m.round) ?? []), m]);
    type Key = { round: number } | { placement: string };
    const groups: Array<[Key, SheetGroupState]> = [
      ...[...byRound.entries()].map(([round, ms]): [Key, SheetGroupState] => [
        { round },
        state(ms),
      ]),
      ...[...placementSheets.entries()].map(([placement, ms]): [Key, SheetGroupState] => [
        { placement },
        state(ms),
      ]),
    ];
    const { keys, onlyUnprinted: only } = defaultSheetGroups(groups);
    return {
      rounds: new Set(keys.flatMap(k => ('round' in k ? [k.round] : []))),
      placementRounds: new Set(keys.flatMap(k => ('placement' in k ? [k.placement] : []))),
      onlyUnprinted: !!index && only,
    };
  }, [mainSheets, placementSheets, index, isSheetPrinted]);

  return {
    paper,
    setPaper,
    onlyUnprinted,
    setOnlyUnprinted,
    hasTracking: !!index,
    sheetsSummary,
    treeStatus,
    isSheetPrinted,
    roundStatus,
    placementStatus,
    placementPrintedCount,
    sheetsFileName,
    recordSheets,
    treeFileName,
    announcedStartOf,
    buildTreeHTML,
    recordTree,
    treeDoc,
    defaultSheetsSelection,
  };
}
