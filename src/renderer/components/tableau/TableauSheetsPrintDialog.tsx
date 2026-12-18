/**
 * BPM - Escrime - Impression des feuilles de match du tableau (#2493, #2601, #2603)
 * Une boîte : tours à imprimer (cochés selon l'avancement), aperçu, impression et PDF. Les
 * feuilles sorties sont enregistrées avec leur empreinte (docs/adr/0064).
 * Licensed under GPL-3.0
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { ConsolationBracket, TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { getRoundName, tableauSeedRanks } from '../../../shared/domain/tableau/tableauCalculations';
import { MAX_MATCHES_PER_PAGE_TABLEAU } from '../../../shared/utils/pdfConstants';
import type { PdfTemplate } from '../../../shared/types/pdfTemplate.types';
import type { PrintOutput } from '../../../shared/domain/printing/printFingerprint';
import { useTranslation } from '../../hooks/useTranslation';
import DocumentPrintDialog from '../print/DocumentPrintDialog';
import TableauSheetsOptions, {
  countSelectedSheets,
  type TableauSheetsPrintState,
} from './TableauSheetsOptions';
import { selectPrintMatches, type PlacementPrintGroup } from './tableauPrintSelection';
import { loadDECards, loadDESignatures } from './tableauDialogState';
import { logger, LogCategory } from '../../../shared/services/logger';

export interface TableauSheetsPrintDialogProps {
  matches: TableauMatch[];
  consolationBrackets: ConsolationBracket[];
  /** Matchs proposés (printableTableauMatches, #2493) */
  printableMatches: TableauMatch[];
  placementGroups: PlacementPrintGroup[];
  printPendingOnly: boolean;
  matchCodes: ReadonlyMap<string, string>;
  /**
   * Heure annoncée du tour d'un match par le plan publié (docs/adr/0079 §9), imprimée sur sa
   * feuille ; null sans version ou hors tableau principal. Absent : cases blanches
   */
  announcedStartOf?: (m: TableauMatch) => string | null;
  tableauSize: number;
  maxScore?: number;
  /** Catégorie et sexe de l'épreuve dans l'en-tête des feuilles, ex. « M11 F » (#2491) */
  epreuveTag?: string;
  remoteServerUrl?: string | null;
  competitionId?: string;
  template?: PdfTemplate;
  matchesPerPage: number;
  setMatchesPerPage: (n: number) => void;
  stripPageBreak: boolean;
  setStripPageBreak: (value: boolean) => void;
  selectedRounds: Set<number>;
  setSelectedRounds: (rounds: Set<number>) => void;
  selectedPlacementRounds: Set<string>;
  setSelectedPlacementRounds: (keys: Set<string>) => void;
  /** Absent : pas de suivi des impressions */
  printState?: TableauSheetsPrintState;
  /** Nom du PDF : tours, classement, groupe, épreuve (#2601) */
  fileName: (rounds: Iterable<number>, withPlacement: boolean) => string;
  /** Feuilles sorties (docs/adr/0064) */
  onPrinted: (output: PrintOutput, printed: TableauMatch[]) => void;
  onClose: () => void;
}

const BUILD_DELAY_MS = 250;

export const TableauSheetsPrintDialog: React.FC<TableauSheetsPrintDialogProps> = props => {
  const {
    matches,
    consolationBrackets,
    printableMatches,
    placementGroups,
    printPendingOnly,
    matchCodes,
    announcedStartOf,
    tableauSize,
    maxScore,
    epreuveTag,
    remoteServerUrl,
    competitionId,
    template,
    matchesPerPage,
    stripPageBreak,
    selectedRounds,
    selectedPlacementRounds,
    printState,
    fileName,
    onPrinted,
    onClose,
  } = props;
  const { t } = useTranslation();
  const skipPrinted = !!printState?.onlyUnprinted;
  const isPrinted = printState?.isPrinted;

  // Rang d'entrée dans le tableau principal de chaque tireur (#1996), imprimé à tous les tours et
  // sur les feuilles des tableaux de classement
  const seeds = useMemo(() => tableauSeedRanks(matches), [matches]);

  // Tableau principal puis classement, sans doublon ; places disputées et tour en libellé
  const selected = useMemo(
    () =>
      selectPrintMatches(matches, consolationBrackets, selectedRounds, selectedPlacementRounds, {
        excludeRecorded: printPendingOnly,
      })
        // Seulement les feuilles nouvelles ou modifiées depuis l'impression (#2603)
        .filter(({ match }) => !(skipPrinted && isPrinted?.(match)))
        .map(({ match, group }) => ({
          ...match,
          seedA: (match.fencerA && seeds?.get(match.fencerA.id)) ?? match.seedA ?? null,
          seedB: (match.fencerB && seeds?.get(match.fencerB.id)) ?? match.seedB ?? null,
          code: matchCodes.get(match.id),
          announcedStart: announcedStartOf?.(match) ?? null,
          ...(group
            ? {
                label: t('tableauPdf.placement_label', {
                  from: group.fromPlace,
                  to: group.toPlace,
                  round: getRoundName(group.round, t),
                }),
              }
            : {}),
        })),
    [
      matches,
      seeds,
      consolationBrackets,
      selectedRounds,
      selectedPlacementRounds,
      printPendingOnly,
      skipPrinted,
      isPrinted,
      matchCodes,
      announcedStartOf,
      t,
    ]
  );
  const count = countSelectedSheets({
    matches: printableMatches,
    selectedRounds,
    placementGroups,
    selectedPlacementRounds,
    printState,
  });

  // HTML affiché et feuilles dont il est fait : la sortie enregistre ce qui sort (docs/adr/0064)
  const [built, setBuilt] = useState<{ html: string; sheets: TableauMatch[] } | null>(null);
  const perPage = Math.max(1, Math.min(matchesPerPage, MAX_MATCHES_PER_PAGE_TABLEAU));
  useEffect(() => {
    if (selected.length === 0) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const roundLabel = [
          ...[...selectedRounds].sort((a, b) => b - a).map(r => getRoundName(r)),
          ...(selectedPlacementRounds.size > 0 ? [t('tableauPdf.placement_phases')] : []),
        ].join(', ');
        const title = `${t('tableauToolbar.title', { n: tableauSize })}${roundLabel ? ` — ${roundLabel}` : ''}`;
        const logo = localStorage.getItem('bellepoule-logo') ?? undefined;
        // Signatures et cartons reçus par tireur, imprimés sur la feuille du match (#1829)
        const [signatures, cards] = await Promise.all([
          loadDESignatures(selected),
          loadDECards(selected, competitionId),
        ]);
        const { generateTableauHTML, buildTableauStripQrs } =
          await import('../../../shared/utils/pdfExport');
        // QR de saisie de la piste (#2495, #2537) ; saut de page par piste réglable (#2494)
        const stripQrDataUrls = await buildTableauStripQrs(selected, remoteServerUrl ?? undefined);
        const next = generateTableauHTML(
          selected,
          perPage,
          title,
          logo,
          template,
          false,
          signatures,
          {
            ...(cards ? { cards } : {}),
            ...(epreuveTag ? { epreuveTag } : {}),
            maxScore,
            stripQrDataUrls,
            stripPageBreak,
          }
        );
        if (!stale) setBuilt({ html: next, sheets: selected });
      } catch (e) {
        logger.error(LogCategory.UI, 'Feuilles de match : HTML', e as Error);
      }
    }, BUILD_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [
    selected,
    perPage,
    stripPageBreak,
    selectedRounds,
    selectedPlacementRounds,
    tableauSize,
    competitionId,
    remoteServerUrl,
    template,
    maxScore,
    epreuveTag,
    t,
  ]);

  return (
    <DocumentPrintDialog
      title={t('printTracking.sheets_title')}
      html={built?.html ?? null}
      empty={count === 0 || selected.length === 0}
      pdfFileName={fileName(selectedRounds, selectedPlacementRounds.size > 0)}
      options={
        <TableauSheetsOptions
          matches={printableMatches}
          pendingOnly={printPendingOnly}
          matchesPerPage={props.matchesPerPage}
          setMatchesPerPage={props.setMatchesPerPage}
          stripPageBreak={stripPageBreak}
          setStripPageBreak={props.setStripPageBreak}
          selectedRounds={selectedRounds}
          setSelectedRounds={props.setSelectedRounds}
          placementGroups={placementGroups}
          selectedPlacementRounds={selectedPlacementRounds}
          setSelectedPlacementRounds={props.setSelectedPlacementRounds}
          printState={printState}
        />
      }
      onClose={output => {
        if (output && built) onPrinted(output, built.sheets);
        onClose();
      }}
    />
  );
};

export default TableauSheetsPrintDialog;
