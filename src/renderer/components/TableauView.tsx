/**
 * BPM - Escrime - Tableau View Component
 * Direct Elimination Table
 * Licensed under GPL-3.0
 */

import React, { useEffect, useCallback, useMemo, useRef, useState } from 'react';
import { Fencer } from '../../shared/types';
export {
  TableauMatch,
  ConsolationBracket,
  propagateWinners,
} from '../../shared/domain/tableau/tableauTypes';
import {
  TableauMatch,
  propagateWinners,
  type ConsolationBracket,
} from '../../shared/domain/tableau/tableauTypes';
import { plateSettled, type PlateTableau } from '../../shared/domain/tableau/plate';
import Bracket from './Bracket';
import MatchCard from './tableau/MatchCard';
import BracketMinimap from './tableau/BracketMinimap';
import BracketZoomControls from './tableau/BracketZoomControls';
import SeedingTable from './tableau/SeedingTable';
import TableauScoreModal from './tableau/TableauScoreModal';
import TableauPendingSection from './tableau/TableauPendingSection';
import TableauToolbar from './tableau/TableauToolbar';
import TableauSheetsPrintDialog from './tableau/TableauSheetsPrintDialog';
import TableauTreePrintDialog from './tableau/TableauTreePrintDialog';
import { usePrintShortcut } from '../hooks/usePrintShortcut';
import TableauArenaModal from './tableau/TableauArenaModal';
import TableauRoundReferees from './tableau/TableauRoundReferees';
import { orderByRole, principalEntry } from '../../shared/domain/referees/refereeRoles';
import TableauRefereeModal, { type RefereeWithRole } from './tableau/TableauRefereeModal';
import TableauSignaturesModal from './tableau/TableauSignaturesModal';
import ConsolationBracketsSection from './tableau/ConsolationBracketsSection';
import MatchCodeSearch from './tableau/MatchCodeSearch';
import { placementPrintGroups } from './tableau/tableauPrintSelection';
import { findByMatchCode, individualMatchCodes } from '../../shared/domain/tableau/matchCode';
import {
  getRoundName,
  calculateFinalResults,
  isTableauDone,
  mainTableauSize,
  tableauSeedRanks,
} from '../../shared/domain/tableau/tableauCalculations';
import { countRoundProgress } from '../../shared/domain/tableau/tableauBouts';
import { printableTableauMatches } from '../../shared/domain/tableau/printableMatches';
import { usePrintPendingMatchesOnly } from '../hooks/usePrintPendingMatchesOnly';
import { isTableauEligible } from '../../shared/domain/fencers/fencerStatus';
import {
  BASE_MATCH_HEIGHT,
  SLOT_HEIGHT,
  calculateMatchVerticalPosition,
} from './tableau/tableauLayout';
import { stripNumbers } from '../../shared/utils/stripRange';
import { ChevronDown, ChevronRight, Trophy } from 'lucide-react';
import { Icon } from './common/Icon';
import { BracketMatch, TableauViewProps, TV_STYLES } from './tableau/tableauViewShared';
import { useTableauViewScoring } from '../hooks/tableauView/useTableauViewScoring';
import { useTableauViewState } from '../hooks/tableauView/useTableauViewState';
import { useTableauPrinting } from './tableau/useTableauPrinting';
import { sideOfFencer } from './tableau/sideOfFencer';

// ─── Static style constants ───────────────────────────────────────────────────

/** Consolante présentée comme un tableau de la section des tableaux de classement */
function plateBracketView(plate: PlateTableau, name: string): ConsolationBracket {
  return {
    id: plate.id,
    name,
    firstPlace: 1,
    matches: plate.matches,
    size: plate.size,
    isComplete: plate.isComplete,
    sourceRound: 0,
    parentBracketId: '',
  };
}

const TableauViewComponent: React.FC<TableauViewProps> = (props: TableauViewProps) => {
  const tableauViewState = useTableauViewState({ ...props });
  const tableauViewScoring = useTableauViewScoring({ ...props, ...tableauViewState });
  const {
    tableauSize,
    ranking,
    arenaCount,
    autoAssignArenas,
    handleAutoAssignToggle,
    handleBulkDeassign,
    handleAutoFillScores,
    undo,
    readOnly,
    viewMode,
    setViewMode,
    pyramidViewMode,
    setPyramidViewMode,
    matches,
    setSelectedRounds,
    selectedPlacementRounds,
    setSelectedPlacementRounds,
    setShowPdfModal,
    isPanningRef,
    zoom,
    scrollAreaRef,
    handleBracketMouseDown,
    handleBracketMouseMove,
    handleBracketMouseUp,
    bracketContentRef,
    pan,
    setPan,
    setZoom,
    setPendingOrder,
    t,
    pendingOrder,
    expandedRounds,
    stripStart,
    remoteServerUrl,
    playAllPositions,
    openScoreModal,
    setSelectedMatchForArena,
    setShowArenaModal,
    openRefereeModal,
    setSignaturesMatch,
    bracketWrapRef,
    svgConnectors,
    consolationBrackets,
    setSelectedMatchConsolationBracketId,
    showScoreModal,
    editingMatch,
    editingConsolationId,
    editScoreA,
    setEditScoreA,
    editScoreB,
    setEditScoreB,
    maxScore,
    isUnlimitedScore,
    modalRef,
    setShowScoreModal,
    handleScoreSubmit,
    handleMatchCancel,
    tieBreakByVictory,
    victoryA,
    victoryB,
    setVictoryA,
    setVictoryB,
    showPdfModal,
    pdfMatchesPerPage,
    setPdfMatchesPerPage,
    pdfStripPageBreak,
    setPdfStripPageBreak,
    selectedRounds,
    showArenaModal,
    selectedMatchForArena,
    selectedMatchConsolationBracketId,
    setConsolationBrackets,
    onMatchArenaChange,
    onMatchesChange,
    showRefereeModal,
    selectedMatchForReferee,
    setShowRefereeModal,
    setSelectedMatchForReferee,
    onConsolationBracketsChange,
    onMatchRefereeChange,
    competitionReferees,
    signaturesMatch,
    competitionId,
    epreuveTag,
    tableauTemplate,
    onBlackCard,
    onWithdraw,
    updateConsolationMatch,
    setEditingMatch,
    setEditingConsolationId,
    onComplete,
    closeScoreModal,
    visualBaseRound,
    isRoundExpanded,
    colRefs,
    plate,
    onPlateAssign,
    onBracketAssign,
    thirdPlaceMatch,
    setCollapsedRounds,
    setExpandedRounds,
  } = { ...props, ...tableauViewState, ...tableauViewScoring };
  // Tableau à tirer par le moteur (docs/adr/0045) : taille prévue affichée avant le tirage
  const shownSize =
    tableauSize ||
    (props.engineDraw && matches.length === 0
      ? mainTableauSize(ranking.filter(r => isTableauEligible(r.fencer)).length, playAllPositions)
      : 0);

  // Code court de chaque match (#2476) : structure prévue, stable au fil des résultats
  const matchCodes = useMemo(
    () =>
      individualMatchCodes(matches, consolationBrackets, {
        allPlaces: playAllPositions,
        placesUpTo: props.placesUpTo,
      }),
    [matches, consolationBrackets, playAllPositions, props.placesUpTo]
  );

  // Feuilles de match : sans les matchs au résultat validé si le réglage du poste le demande (#2493)
  const printPendingOnly = usePrintPendingMatchesOnly();
  const printableMatches = useMemo(
    () => printableTableauMatches(matches, { excludeRecorded: printPendingOnly }),
    [matches, printPendingOnly]
  );
  // Tours des tableaux de classement générés (« toutes les places », #2492), même filtre
  const placementGroups = useMemo(
    () => placementPrintGroups(consolationBrackets, { excludeRecorded: printPendingOnly }),
    [consolationBrackets, printPendingOnly]
  );
  // Arbre entier, noms des PDF, état des impressions (#2601, #2602, #2603)
  const plateTitle = t('plate.title');
  const platePrint = useMemo(
    () =>
      plate && plate.matches.length > 0 ? { title: plateTitle, matches: plate.matches } : null,
    [plate, plateTitle]
  );
  const printing = useTableauPrinting({
    matches,
    consolationBrackets,
    plate: platePrint,
    matchCodes,
    printPendingOnly,
    tableauSize,
    printTracking: props.printTracking,
    group: props.printGroup,
    competitionTitle: props.competitionTitle,
    template: tableauTemplate,
    t: t as (key: string, params?: Record<string, unknown>) => string,
  });

  // Feuilles de match : tours cochés selon l'avancement, seulement les nouvelles si une partie
  // est imprimée (#2603) ; la boîte propose aperçu, impression et PDF
  const handlePrintClick = useCallback(() => {
    const defaults = printing.defaultSheetsSelection();
    setSelectedRounds(defaults.rounds);
    setSelectedPlacementRounds(defaults.placementRounds);
    printing.setOnlyUnprinted(defaults.onlyUnprinted);
    setShowPdfModal(true);
  }, [printing, setSelectedRounds, setSelectedPlacementRounds, setShowPdfModal]);
  const [showTreePrint, setShowTreePrint] = useState(false);

  // Ctrl+P / Cmd+P → feuilles de match du tableau (une seule boîte à la fois)
  usePrintShortcut(!showPdfModal && !showTreePrint && matches.length > 0, handlePrintClick);

  const handleSpecialStatus = (
    status: 'abandon' | 'forfait' | 'exclusion',
    fencerId: string,
    blackCard = false
  ) => {
    if (!editingMatch) return;
    // Un fait, un chemin (docs/adr/0016) : le moteur décide le match, qualifie l'adversaire et
    // pose le statut ; l'écran relit la session. Format hors moteur : saisie locale ci-dessous
    if (onWithdraw) {
      const matchId = editingMatch;
      const side = sideOfFencer(
        [...matches, ...consolationBrackets.flatMap(b => b.matches), ...(plate?.matches ?? [])],
        matchId,
        fencerId
      );
      void onWithdraw({ fencerId, reason: status, blackCard, matchId, side }).then(outcome => {
        if (outcome === 'local') applySpecialStatusLocally(status, fencerId, blackCard, matchId);
        else if (outcome === 'recorded') {
          setShowScoreModal(false);
          setEditingMatch(null);
          setEditingConsolationId(null);
        }
      });
      return;
    }
    applySpecialStatusLocally(status, fencerId, blackCard, editingMatch);
  };

  const applySpecialStatusLocally = (
    status: 'abandon' | 'forfait' | 'exclusion',
    fencerId: string,
    blackCard: boolean,
    editingMatch: string
  ) => {
    if (status === 'exclusion' && blackCard) onBlackCard?.(fencerId);

    // L'adversaire du tireur sélectionné (qui abandonne / forfait / est exclu) gagne
    const opponentWinner = (m: { fencerA?: Fencer | null; fencerB?: Fencer | null }) => {
      if (m.fencerA?.id === fencerId) return m.fencerB ?? null;
      if (m.fencerB?.id === fencerId) return m.fencerA ?? null;
      return null;
    };

    // Si c'est un match de consolation
    if (editingConsolationId) {
      const bracket = consolationBrackets.find(b => b.id === editingConsolationId);
      const match = bracket?.matches.find(m => m.id === editingMatch);
      if (bracket && match) {
        const winner = opponentWinner(match);
        updateConsolationMatch(
          editingConsolationId,
          editingMatch,
          match.scoreA ?? 0,
          match.scoreB ?? 0,
          winner,
          { fencerId, status }
        );
      }
      setShowScoreModal(false);
      setEditingMatch(null);
      setEditingConsolationId(null);
      return;
    }

    const match = matches.find(m => m.id === editingMatch);
    if (!match) return;

    undo.record(matches);
    // Dans un tableau à élimination directe, l'adversaire gagne dans tous les cas
    const winner: Fencer | null = opponentWinner(match);

    const updatedMatches = matches.map(m => {
      if (m.id === editingMatch) {
        return {
          ...m,
          winner,
          specialStatus: { fencerId, status },
        };
      }
      return m;
    });

    // Propager les gagnants avant de sauvegarder
    propagateWinners(updatedMatches, tableauSize);
    onMatchesChange([...updatedMatches]);

    // Vérifier si le tableau est complet après statut spécial
    if (isTableauDone(updatedMatches) && onComplete && plateSettled(plate)) {
      onComplete(calculateFinalResults(updatedMatches, ranking, tableauSize));
    }

    closeScoreModal();
  };

  // Rang de sortie de poules affiché sur les cartes (#1119) : celui du tirage du tableau,
  // figé (#1996), sinon le classement courant (tableau tiré avant cet enregistrement)
  const seedRanks = useMemo(() => {
    const current = new Map(ranking.map(r => [r.fencer.id, r.rank]));
    const drawn = tableauSeedRanks(matches);
    if (drawn) for (const [id, rank] of drawn) current.set(id, rank);
    return current;
  }, [ranking, matches]);

  const [foundMatchId, setFoundMatchId] = useState<string | null>(null);
  const [searchReset, setSearchReset] = useState(0);
  const searchOpenedModal = useRef(false);
  // Saisie ouverte par la recherche puis fermée : champ vidé, focus rendu (enchaîner)
  useEffect(() => {
    if (showScoreModal || !searchOpenedModal.current) return;
    searchOpenedModal.current = false;
    setSearchReset(n => n + 1);
  }, [showScoreModal]);
  useEffect(() => {
    if (!foundMatchId) return;
    const timer = setTimeout(() => setFoundMatchId(null), 4000);
    return () => clearTimeout(timer);
  }, [foundMatchId]);

  /** Amène la carte du match à l'écran : déplacement de l'arbre, sinon défilement */
  const revealMatch = (id: string) => {
    setFoundMatchId(id);
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-match-id="${CSS.escape(id)}"]`);
      if (!el) return;
      const area = scrollAreaRef.current;
      if (area?.contains(el) && viewMode === 'full' && !pyramidViewMode) {
        const a = area.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        setPan({
          x: pan.x + a.left + a.width / 2 - (r.left + r.width / 2),
          y: pan.y + a.top + a.height / 2 - (r.top + r.height / 2),
        });
      } else el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    });
  };

  /** Matchs non terminés dont dépend un match en attente (codes) */
  const waitingFor = (m: TableauMatch, list: TableauMatch[]): string[] => {
    const prev = m.round === 3 ? 4 : m.round * 2;
    const round = list.filter(x => x.round === prev);
    const bySlot = round.length === prev / 2 && m.round !== 3;
    return round
      .filter(x => !bySlot || x.position === 2 * m.position || x.position === 2 * m.position + 1)
      .filter(x => !x.winner)
      .sort((a, b) => a.position - b.position)
      .map(x => matchCodes.get(x.id) ?? '')
      .filter(Boolean);
  };

  /** Recherche par code (#2476) : message à afficher, ou null (saisie ouverte) */
  const handleCodeSearch = (input: string): string | null => {
    const items = [
      ...matches.map(m => ({ m, bracketId: undefined as string | undefined, list: matches })),
      ...consolationBrackets.flatMap(b =>
        b.matches.map(m => ({ m, bracketId: b.id as string | undefined, list: b.matches }))
      ),
    ];
    const res = findByMatchCode(input, items, i => matchCodes.get(i.m.id));
    if (res.kind === 'malformed') return t('tableauView.code_malformed', { code: res.code });
    if (res.kind === 'unknown') return t('tableauView.code_unknown', { code: res.code });
    const { m, bracketId, list } = res.item;
    if (m.fencerA && m.fencerB && !m.isBye && !readOnly) {
      setFoundMatchId(m.id);
      searchOpenedModal.current = true;
      openScoreModal(m, bracketId);
      return null;
    }
    revealMatch(m.id);
    if (m.fencerA && m.fencerB && !m.isBye) return null;
    if (m.isBye) return t('tableauView.code_bye', { code: res.code });
    const pending = waitingFor(m, list);
    return pending.length > 0
      ? t('tableauView.code_waiting', { code: res.code, list: pending.join(', ') })
      : t('tableauView.code_not_ready', { code: res.code });
  };

  const renderMatch = (match: TableauMatch, verticalPosition?: number) => (
    <MatchCard
      key={match.id}
      match={match}
      code={matchCodes.get(match.id)}
      highlighted={foundMatchId === match.id}
      verticalPosition={verticalPosition}
      viewMode={viewMode}
      baseMatchHeight={BASE_MATCH_HEIGHT}
      onMatchClick={openScoreModal}
      onArenaClick={id => {
        setSelectedMatchForArena(id);
        setShowArenaModal(true);
      }}
      onRefereeClick={openRefereeModal}
      onSignaturesClick={setSignaturesMatch}
      readOnly={readOnly}
      seedRanks={seedRanks}
    />
  );

  const getMatchPosition = (match: TableauMatch): number => {
    if (viewMode === 'pending') return match.position;

    // Petite finale : à la hauteur de la finale, dans la colonne à sa droite (#2931)
    const slotRound = match.round === 3 ? 2 : match.round;
    return calculateMatchVerticalPosition(slotRound, match.position, visualBaseRound);
  };

  // Affectation automatique des arbitres d'un tour (docs/adr/0084) : tours du tableau principal
  // et petite finale (hors barrages), épreuve connue du moteur, écran non en lecture seule
  const isTreeRound = (round: number) => round >= 2 && round <= (tableauSize || round);
  const canAssignRound = (round: number) => !!competitionId && !readOnly && isTreeRound(round);
  const [replaceReferees, setReplaceReferees] = useState(false);
  // Pistes (#2928) : case sous les en-têtes de tour de l'arbre ; ailleurs, dans Options
  const stripsInRounds = !readOnly && viewMode === 'full' && !pyramidViewMode;

  const renderRound = (round: number) => {
    const roundMatches =
      viewMode === 'pending'
        ? pendingMatches.filter(m => m.round === round)
        : matches.filter(m => m.round === round);
    const sortedMatches = [...roundMatches].sort((a, b) => a.position - b.position);

    const isExpanded = isRoundExpanded(round);
    const progress = countRoundProgress(matches, round);

    return (
      <div
        key={round}
        ref={(el: HTMLDivElement | null) => void colRefs.current.set(round, el)}
        style={TV_STYLES.roundCol}
      >
        <button
          type="button"
          onClick={() => toggleRoundCollapse(round)}
          style={TV_STYLES.roundHeader}
          aria-expanded={isExpanded}
        >
          <span style={TV_STYLES.roundHeaderChevron} aria-hidden="true">
            <Icon icon={isExpanded ? ChevronDown : ChevronRight} />
          </span>
          <span>{getRoundName(round, t)}</span>
          {progress.total > 0 && (
            <span
              style={
                progress.done === progress.total
                  ? TV_STYLES.roundProgressComplete
                  : TV_STYLES.roundProgress
              }
            >
              · {progress.done}/{progress.total}
            </span>
          )}
        </button>
        {!readOnly && isTreeRound(round) && (!!competitionId || arenaCount > 0) && (
          <div className="tableau-round-referees">
            {canAssignRound(round) && (
              <TableauRoundReferees
                competitionId={competitionId!}
                round={round}
                played={progress.total > 0 && progress.done === progress.total}
                replace={replaceReferees}
              />
            )}
            {stripsInRounds && arenaCount > 0 && (
              <label className="tableau-round-strips">
                <input
                  type="checkbox"
                  checked={autoAssignArenas}
                  onChange={e => handleAutoAssignToggle(e.target.checked)}
                />
                {t('tableauToolbar.auto_assign')}
              </label>
            )}
          </div>
        )}
        {isExpanded && (
          <div
            style={
              viewMode === 'full'
                ? { position: 'relative', height: `${(visualBaseRound / 2) * SLOT_HEIGHT}px` }
                : {}
            }
          >
            {sortedMatches.map(match => {
              const verticalPosition = viewMode === 'full' ? getMatchPosition(match) : undefined;
              return <div key={match.id}>{renderMatch(match, verticalPosition)}</div>;
            })}
          </div>
        )}
      </div>
    );
  };

  const convertToBracketMatches = (): BracketMatch[] => {
    // Exclure la petite finale (round=3) et les barrages (round=tableauSize*2) :
    // ces rounds ne s'insèrent pas dans l'arbre puissance-de-2 de Bracket.tsx et
    // produiraient des indices flottants (ex. log2(16/3)+1 ≈ 3.415).
    const mainMatches = matches.filter(m => m.round !== 3 && m.round !== tableauSize * 2);
    return mainMatches.map(match => ({
      id: match.id,
      // round=1 = Finale (match.round=2), round=log2(tableauSize) = premier tour
      round: Math.log2(match.round),
      position: match.position,
      fencerA: match.fencerA,
      fencerB: match.fencerB,
      scoreA: match.scoreA,
      scoreB: match.scoreB,
      winnerId: match.winner?.id,
      isBye: match.isBye,
    }));
  };

  if (ranking.length === 0) {
    return (
      <div className="empty-state">
        <Icon icon={Trophy} size={24} className="empty-state-icon" />
        <h2 className="empty-state-title">{t('tableauView.empty_title')}</h2>
        <p className="empty-state-description">{t('tableauView.empty_hint')}</p>
      </div>
    );
  }

  const finalMatch = matches.find(m => m.round === 2);
  const champion = finalMatch?.winner;

  const rounds: number[] = [];
  let r = tableauSize;
  while (r >= 2) {
    rounds.push(r);
    r = r / 2;
  }
  // Petite finale après la finale : entre les deux, elle masquait les liaisons (#2931)
  if ((thirdPlaceMatch || playAllPositions) && tableauSize >= 4) rounds.push(3);

  const pendingMatches = matches.filter(m => m.fencerA && m.fencerB && !m.isBye && !m.winner);
  const pendingViewRounds: number[] =
    viewMode === 'pending'
      ? [...new Set(matches.map(m => m.round))].sort((a, b) =>
          pendingOrder === 'asc' ? a - b : b - a
        )
      : [];

  const toggleRoundCollapse = (round: number) => {
    setCollapsedRounds(prev => {
      const next = new Set(prev);
      if (next.has(round)) next.delete(round);
      else next.add(round);
      return next;
    });
  };

  const toggleRoundExpansion = (round: number) => {
    setExpandedRounds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(round)) {
        newSet.delete(round);
      } else {
        newSet.add(round);
      }
      return newSet;
    });
  };

  return (
    <div style={TV_STYLES.root}>
      <TableauToolbar
        tableauSize={shownSize}
        rankingCount={ranking.length}
        arenaCount={arenaCount}
        autoAssignArenas={autoAssignArenas}
        onAutoAssignToggle={handleAutoAssignToggle}
        autoAssignInMenu={!stripsInRounds}
        replaceReferees={replaceReferees}
        onReplaceRefereesToggle={competitionId && !readOnly ? setReplaceReferees : undefined}
        onBulkDeassign={handleBulkDeassign}
        onAutoFillScores={handleAutoFillScores}
        onUndo={undo.canUndo && !readOnly ? undo.undo : undefined}
        viewMode={viewMode}
        onViewModeToggle={() => setViewMode(viewMode === 'full' ? 'pending' : 'full')}
        pyramidViewMode={pyramidViewMode}
        onPyramidViewModeToggle={() => setPyramidViewMode(!pyramidViewMode)}
        printMenu={{
          sheets: printing.sheetsSummary,
          tree: printing.treeStatus,
          onPrintSheets: handlePrintClick,
          onPrintTree: () => setShowTreePrint(true),
        }}
        champion={champion}
        codeSearch={
          matches.length > 0 ? (
            <MatchCodeSearch onSearch={handleCodeSearch} resetToken={searchReset} />
          ) : undefined
        }
      />

      <div
        style={{
          ...TV_STYLES.scrollArea,
          overflow:
            viewMode === 'full' && !pyramidViewMode ? 'hidden' : TV_STYLES.scrollArea.overflowY,
          cursor: isPanningRef.current
            ? 'grabbing'
            : viewMode === 'full' && !pyramidViewMode && zoom !== 1
              ? 'grab'
              : 'default',
          position: 'relative',
          userSelect: 'none',
          overscrollBehavior: 'contain',
        }}
        ref={scrollAreaRef}
        onMouseDown={handleBracketMouseDown}
        onMouseMove={handleBracketMouseMove}
        onMouseUp={handleBracketMouseUp}
        onMouseLeave={handleBracketMouseUp}
      >
        {viewMode === 'full' && !pyramidViewMode && (
          <>
            <BracketMinimap
              viewportRef={scrollAreaRef}
              contentRef={bracketContentRef}
              zoom={zoom}
              pan={pan}
              onPan={setPan}
            />
            <BracketZoomControls zoom={zoom} setZoom={setZoom} setPan={setPan} />
          </>
        )}
        {viewMode === 'pending' ? (
          pendingViewRounds.length > 0 ? (
            <>
              <div style={TV_STYLES.pendingOrderRow}>
                <button
                  onClick={() => setPendingOrder(prev => (prev === 'asc' ? 'desc' : 'asc'))}
                  style={TV_STYLES.pendingOrderBtn}
                  title={t(`tableauView.order_${pendingOrder}_title`)}
                >
                  {t(`tableauView.order_${pendingOrder}`)}
                </button>
              </div>
              {pendingViewRounds.map(round => (
                <TableauPendingSection
                  key={round}
                  round={round}
                  matches={matches}
                  isExpanded={expandedRounds.has(round)}
                  onToggle={toggleRoundExpansion}
                  renderMatch={renderMatch}
                />
              ))}

              <div style={TV_STYLES.summaryBox}>
                <h4 style={TV_STYLES.summaryTitle}>{t('tableauView.strips_summary')}</h4>
                <div style={TV_STYLES.summaryFlex}>
                  {stripNumbers(stripStart, arenaCount).map(arenaNum => {
                    const arenaMatches = pendingMatches.filter(m => m.arena === arenaNum);
                    return (
                      <div
                        key={arenaNum}
                        className={`tv-arena-chip${arenaMatches.length > 0 ? ' is-busy' : ''}`}
                      >
                        <strong>{t('tableauView.strip_n', { n: arenaNum })}</strong>:{' '}
                        {t('tableauView.matches', { count: arenaMatches.length })}
                      </div>
                    );
                  })}
                  <div
                    className={`tv-arena-chip${pendingMatches.some(m => !m.arena) ? ' is-warning' : ''}`}
                  >
                    <strong>{t('tableauView.unassigned')}</strong>:{' '}
                    {t('tableauView.matches', {
                      count: pendingMatches.filter(m => !m.arena).length,
                    })}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div style={TV_STYLES.pendingEmpty}>{t('tableauView.all_done')}</div>
          )
        ) : pyramidViewMode ? (
          <Bracket
            matches={convertToBracketMatches()}
            tableSize={tableauSize}
            onMatchClick={bm => {
              const original = matches.find(m => m.id === bm.id);
              if (original) openScoreModal(original);
            }}
          />
        ) : (
          <div
            ref={bracketContentRef}
            style={{
              transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
              transformOrigin: 'top left',
              willChange: 'transform',
            }}
          >
            {playAllPositions && matches.some(m => m.round === tableauSize * 2) && (
              <div style={TV_STYLES.barragesBox}>
                <div style={TV_STYLES.barragesTitle}>{t('tableauView.barrages')}</div>
                <div style={TV_STYLES.barragesFlex}>
                  {matches
                    .filter(m => m.round === tableauSize * 2)
                    .sort((a, b) => a.position - b.position)
                    .map(match => (
                      <MatchCard
                        key={match.id}
                        match={match}
                        code={matchCodes.get(match.id)}
                        highlighted={foundMatchId === match.id}
                        viewMode="full"
                        baseMatchHeight={BASE_MATCH_HEIGHT}
                        onMatchClick={openScoreModal}
                        onArenaClick={id => {
                          setSelectedMatchForArena(id);
                          setShowArenaModal(true);
                        }}
                        onRefereeClick={openRefereeModal}
                        onSignaturesClick={setSignaturesMatch}
                        readOnly={readOnly}
                        seedRanks={seedRanks}
                      />
                    ))}
                </div>
              </div>
            )}
            <div className="relative" ref={bracketWrapRef}>
              {svgConnectors}
              <div style={TV_STYLES.fullRoundsRow}>{rounds.map(round => renderRound(round))}</div>
            </div>
          </div>
        )}
      </div>
      {/* scrollArea */}

      <SeedingTable ranking={ranking} tableauSize={shownSize} byEntryRank={props.byEntryRank} />

      {/* Brackets de consolation (mode Jouer toutes les places) */}
      {playAllPositions && consolationBrackets.length > 0 && (
        <ConsolationBracketsSection
          consolationBrackets={consolationBrackets}
          arenaCount={arenaCount}
          readOnly={readOnly}
          onMatchClick={(m, bracketId) => openScoreModal(m, bracketId)}
          onArenaClick={(matchId, bracketId) => {
            setSelectedMatchForArena(matchId);
            setSelectedMatchConsolationBracketId(bracketId);
            setShowArenaModal(true);
          }}
          onRefereeClick={openRefereeModal}
          onSignaturesClick={setSignaturesMatch}
          seedRanks={seedRanks}
          matchCodes={matchCodes}
          foundMatchId={foundMatchId}
        />
      )}

      {/* Consolante (docs/adr/0078) : créée par le moteur, à part du classement officiel */}
      {plate && plate.matches.length > 0 && (
        <section data-testid="plate-section" aria-label={t('plate.title')}>
          <p className="u-hint">{t('plate.hint')}</p>
          <ConsolationBracketsSection
            consolationBrackets={[plateBracketView(plate, t('plate.title'))]}
            arenaCount={arenaCount}
            readOnly={readOnly}
            onMatchClick={m => openScoreModal(m, plate.id)}
            onArenaClick={matchId => {
              setSelectedMatchForArena(matchId);
              setSelectedMatchConsolationBracketId(plate.id);
              setShowArenaModal(true);
            }}
            onRefereeClick={openRefereeModal}
            onSignaturesClick={setSignaturesMatch}
            seedRanks={seedRanks}
            foundMatchId={foundMatchId}
          />
        </section>
      )}

      {/* Score Modal */}
      {showScoreModal &&
        editingMatch &&
        (() => {
          const inPlate = !!plate && editingConsolationId === plate.id;
          const match = inPlate
            ? plate.matches.find(m => m.id === editingMatch)
            : editingConsolationId
              ? consolationBrackets
                  .find(b => b.id === editingConsolationId)
                  ?.matches.find(m => m.id === editingMatch)
              : matches.find(m => m.id === editingMatch);
          if (!match) return null;
          return (
            <TableauScoreModal
              competitionId={competitionId}
              match={match}
              code={matchCodes.get(match.id)}
              editScoreA={editScoreA}
              setEditScoreA={setEditScoreA}
              editScoreB={editScoreB}
              setEditScoreB={setEditScoreB}
              maxScore={maxScore}
              isUnlimitedScore={isUnlimitedScore}
              modalRef={modalRef}
              onClose={() => setShowScoreModal(false)}
              onSubmit={handleScoreSubmit}
              onSpecialStatus={handleSpecialStatus}
              onMatchCancel={
                match.round <= (inPlate ? plate.size : tableauSize) ? handleMatchCancel : undefined
              }
              getRoundName={r => getRoundName(r, t)}
              tieBreakByVictory={tieBreakByVictory}
              victoryA={victoryA}
              victoryB={victoryB}
              onVictoryChange={side => {
                setVictoryA(side === 'A');
                setVictoryB(side === 'B');
              }}
            />
          );
        })()}

      {showPdfModal && (
        <TableauSheetsPrintDialog
          matches={matches}
          consolationBrackets={consolationBrackets}
          printableMatches={printableMatches}
          placementGroups={placementGroups}
          printPendingOnly={printPendingOnly}
          matchCodes={matchCodes}
          announcedStartOf={printing.announcedStartOf}
          tableauSize={tableauSize}
          maxScore={maxScore}
          epreuveTag={epreuveTag}
          remoteServerUrl={remoteServerUrl}
          competitionId={competitionId}
          template={tableauTemplate}
          matchesPerPage={pdfMatchesPerPage}
          setMatchesPerPage={setPdfMatchesPerPage}
          stripPageBreak={pdfStripPageBreak}
          setStripPageBreak={setPdfStripPageBreak}
          selectedRounds={selectedRounds}
          setSelectedRounds={setSelectedRounds}
          selectedPlacementRounds={selectedPlacementRounds}
          setSelectedPlacementRounds={setSelectedPlacementRounds}
          fileName={printing.sheetsFileName}
          onPrinted={(output, printed) => void printing.recordSheets(output, printed)}
          onClose={() => setShowPdfModal(false)}
          printState={
            printing.hasTracking
              ? {
                  onlyUnprinted: printing.onlyUnprinted,
                  setOnlyUnprinted: printing.setOnlyUnprinted,
                  isPrinted: printing.isSheetPrinted,
                  roundStatus: printing.roundStatus,
                  placementStatus: printing.placementStatus,
                  placementPrintedCount: printing.placementPrintedCount,
                }
              : undefined
          }
        />
      )}

      {showTreePrint && (
        <TableauTreePrintDialog
          paper={printing.paper}
          onPaperChange={printing.setPaper}
          buildHtml={printing.buildTreeHTML}
          fileName={printing.treeFileName}
          document={printing.treeDoc}
          onPrinted={(output, printed) => void printing.recordTree(output, printed)}
          onClose={() => setShowTreePrint(false)}
        />
      )}

      {showArenaModal &&
        selectedMatchForArena &&
        (() => {
          const plateMatch =
            plate && selectedMatchConsolationBracketId === plate.id
              ? (plate.matches.find(m => m.id === selectedMatchForArena) ?? null)
              : null;
          const isConsolation = !!selectedMatchConsolationBracketId && !plateMatch;
          const consolationBracket = isConsolation
            ? consolationBrackets.find(b => b.id === selectedMatchConsolationBracketId)
            : null;
          const currentArena = plateMatch
            ? (plateMatch.arena ?? null)
            : isConsolation
              ? (consolationBracket?.matches.find(m => m.id === selectedMatchForArena)?.arena ??
                null)
              : (matches.find(m => m.id === selectedMatchForArena)?.arena ?? null);

          const closeModal = () => {
            setShowArenaModal(false);
            setSelectedMatchForArena(null);
            setSelectedMatchConsolationBracketId(null);
          };

          const assignArena = (arenaNum: number | null) => {
            const oldArena = currentArena;
            if (plateMatch) {
              // Consolante (docs/adr/0078) : piste écrite par le moteur
              onPlateAssign?.({ matchId: plateMatch.id, strip: arenaNum });
              onMatchArenaChange?.(
                plateMatch.id,
                oldArena,
                arenaNum,
                plateMatch.fencerA ?? null,
                plateMatch.fencerB ?? null
              );
            } else if (isConsolation && consolationBracket) {
              const updatedBracket = {
                ...consolationBracket,
                matches: consolationBracket.matches.map(m =>
                  m.id === selectedMatchForArena ? { ...m, arena: arenaNum } : m
                ),
              };
              setConsolationBrackets(prev =>
                prev.map(b => (b.id === consolationBracket.id ? updatedBracket : b))
              );
              const consolMatch = consolationBracket.matches.find(
                m => m.id === selectedMatchForArena
              );
              onMatchArenaChange?.(
                selectedMatchForArena!,
                oldArena,
                arenaNum,
                consolMatch?.fencerA ?? null,
                consolMatch?.fencerB ?? null
              );
            } else {
              const updatedMatches = matches.map(m =>
                m.id === selectedMatchForArena ? { ...m, arena: arenaNum } : m
              );
              onMatchesChange(updatedMatches);
              onMatchArenaChange?.(selectedMatchForArena!, oldArena, arenaNum);
            }
            closeModal();
          };

          return (
            <TableauArenaModal
              matches={matches}
              selectedMatchId={selectedMatchForArena}
              arenaCount={arenaCount}
              stripStart={stripStart}
              currentArena={currentArena}
              onAssign={assignArena}
              onClose={closeModal}
            />
          );
        })()}

      {showRefereeModal &&
        selectedMatchForReferee &&
        (() => {
          const selectedMatch =
            matches.find(m => m.id === selectedMatchForReferee) ??
            consolationBrackets
              .flatMap(b => b.matches)
              .find(m => m.id === selectedMatchForReferee) ??
            plate?.matches.find(m => m.id === selectedMatchForReferee);
          // Arbitres avec leur rôle, lus du moteur (docs/adr/0084 §5) ; sans refereeRoles, aucun rôle
          // n'est déduit de la position : seul le principal connu (`referee`) est P
          const currentReferees: RefereeWithRole[] = selectedMatch?.refereeRoles?.length
            ? selectedMatch.refereeRoles.map(e => ({ ...e.referee, role: e.role }))
            : selectedMatch?.referee
              ? [{ ...selectedMatch.referee, role: 'P' as const }]
              : [];

          const closeModal = () => {
            setShowRefereeModal(false);
            setSelectedMatchForReferee(null);
          };

          // Liste complète du match avec les rôles, écrite par le moteur (assignMatches) ;
          // referees[0] = arbitre principal (P)
          const assignReferees = (refs: RefereeWithRole[]) => {
            const ordered = orderByRole(refs);
            const people = ordered.map(({ id, firstName, lastName }) => ({
              id,
              firstName,
              lastName,
            }));
            const principal = principalEntry(ordered) ? people[0] : null;
            const roles = ordered.map(r => ({
              referee: { id: r.id, firstName: r.firstName, lastName: r.lastName },
              role: r.role,
              strip: 0,
            }));
            const apply = (m: TableauMatch) =>
              m.id === selectedMatchForReferee
                ? { ...m, referee: principal, referees: people, refereeRoles: roles }
                : m;
            const inMain = matches.some(m => m.id === selectedMatchForReferee);
            const inPlate = !!plate?.matches.some(m => m.id === selectedMatchForReferee);
            // Fermer d'abord : une erreur de persistance ne doit pas bloquer la modal
            closeModal();
            if (inPlate) {
              // Consolante (docs/adr/0078) : arbitre principal écrit par le moteur
              onPlateAssign?.({
                matchId: selectedMatchForReferee!,
                referees: ordered.map(r => ({ refereeId: r.id, role: r.role })),
              });
              return;
            }
            if (inMain) {
              onMatchesChange(matches.map(apply));
            } else if (onBracketAssign) {
              // Tableau de classement : la liste complète avec ses rôles par le moteur, comme le
              // tableau principal ; l'écran relit l'état (jamais l'état de session écrit ici)
              onBracketAssign({
                matchId: selectedMatchForReferee!,
                referees: ordered.map(r => ({ refereeId: r.id, role: r.role })),
              });
              return;
            } else {
              onConsolationBracketsChange?.(
                consolationBrackets.map(b => ({ ...b, matches: b.matches.map(apply) }))
              );
            }
            onMatchRefereeChange?.(selectedMatchForReferee!, principal?.id ?? null);
          };

          return (
            <TableauRefereeModal
              currentReferees={currentReferees}
              referees={competitionReferees}
              onAssign={assignReferees}
              onClose={closeModal}
            />
          );
        })()}

      {signaturesMatch && (
        <TableauSignaturesModal
          match={signaturesMatch}
          competitionId={competitionId}
          onClose={() => setSignaturesMatch(null)}
        />
      )}
    </div>
  );
};

const TableauView = React.memo(TableauViewComponent);
export default TableauView;
