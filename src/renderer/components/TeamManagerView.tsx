/**
 * BPM - Escrime - Gestionnaire de compétitions par équipes
 * Vue: création d'équipes, affectation tireurs, poule équipes, tableau équipes, scores
 * Écritures par le contrat seulement (docs/adr/0024, lot E3) : inscription, composition,
 * tirages des poules et du tableau, fin de relais, réouverture, remplacement. État lu dans le
 * bloc « teams » du moteur (useTeamCompetition) ; le compteur de touches du relais en cours
 * est un état de l'écran, envoyé à la fin du relais (recordRelayScore). Cartons et retrait
 * d'une équipe par le moteur (docs/adr/0028, lot C2) : lus dans le bloc « teams », écrits par
 * giveTeamCard, giveRelayCard, cancelTeamCard, cancelRelayCard, withdrawTeam ; succès affiché
 * après la réponse du moteur (docs/adr/0005). Cartons P (relais FIE, t.124, #2227) par
 * givePassivityCard : essai à blanc, confirmation du noir P (il décide la rencontre), envoi.
 * Formule d'équipe (docs/adr/0044) : rang d'entrée saisi (registerTeam, updateTeam), tableau
 * seul sans poules, palier de la rencontre lu dans ses relais, petite finale, remplaçant choisi,
 * classement final lu dans le bloc « teams » (teamFinalRanking du moteur).
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import { TableauDrawChoice } from './tableau/TableauDrawChoice';
import { Competition, Fencer } from '../../shared/types';
import TeamPoolView from './TeamPoolView';
import TeamTableauView from './TeamTableauView';
import BookSectionsModal from './BookSectionsModal';
import { TEAM_BOOK_SECTION_KINDS } from '../../shared/utils/pdfExport/bookToc';
import { useTranslation } from '../hooks/useTranslation';
import { Button } from './common/Button';
import { useTeamManager } from './teamManagerView/useTeamManager';
import { TeamManagerToolbar } from './teamManagerView/TeamManagerToolbar';
import { TeamListPanel } from './teamManagerView/TeamListPanel';
import { TeamTableauDrawPanel } from './teamManagerView/TeamTableauDrawPanel';
import { LaserArenaRanking } from './teamManagerView/LaserArenaRanking';
import { FieTeamRanking } from './teamManagerView/FieTeamRanking';
import { FinalRankingSection } from './teamManagerView/FinalRankingSection';
import { WithdrawnTeamsList } from './teamManagerView/WithdrawnTeamsList';

// ── Composant ─────────────────────────────────────────────────────────────────

export type TeamViewMode = 'teams' | 'pool' | 'tableau' | 'ranking';

interface Props {
  competition: Competition;
  fencers: Fencer[];
  /** Onglet affiché — piloté par la phase courante de CompetitionView (#1085) */
  view: TeamViewMode;
  /** Demande de changement de phase (ex. vers la poule après génération) */
  onNavigate?: (view: TeamViewMode) => void;
}

export const TeamManagerView: React.FC<Props> = ({ competition, fencers, view, onNavigate }) => {
  const { t } = useTranslation();
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const manager = useTeamManager({ competition, fencers, view, onNavigate });
  const {
    loading,
    teams,
    matches,
    tableauMatches,
    classificationTables,
    withdrawn,
    teamName,
    teamPools,
    finalRows,
    rankings,
    bracketSeeding,
    drawChoice,
    setDrawChoice,
    showDrawChoice,
    run,
    handleGeneratePool,
    handleGenerateTableau,
    fencerName,
    targetRule,
    isEpee,
    isLaserPoints,
    isLaserArena,
    boutCap,
    relays,
  } = manager;
  const {
    scoringMatchId,
    setScoringMatchId,
    handleScoreBout,
    relayHandlers,
    cardTarget,
    setCardTarget,
    selectedReason,
    setSelectedReason,
    handleAddCard,
    cardHandlers,
    withDrafts,
  } = relays;
  const competitionId = competition.id;

  const drawChoiceNode = (action?: React.ReactNode) => (
    <TableauDrawChoice
      value={drawChoice}
      onChange={setDrawChoice}
      preview={async () =>
        (await run('generateTeamTableau', { competitionId, dryRun: true }))?.draw.blocks ?? []
      }
      nameOf={teamName}
      action={action}
    />
  );

  const content = (
    <>
      {/* ── Vue ÉQUIPES ── */}
      {view === 'teams' && (
        <TeamListPanel
          teams={teams}
          fencers={fencers}
          teamSize={manager.teamSize}
          reserveCount={manager.reserveCount}
          withdrawn={withdrawn}
          roster={manager.roster}
        />
      )}

      {/* ── Vue POULE ── */}
      {view === 'pool' && (
        <TeamPoolView
          teams={teams}
          matches={withDrafts(matches)}
          weapon={competition.weapon}
          targetRule={targetRule}
          isEpee={isEpee}
          isLaserPoints={isLaserPoints}
          fencerName={fencerName}
          scoringMatchId={scoringMatchId}
          onToggleScoring={id => setScoringMatchId(scoringMatchId === id ? null : id)}
          onScoreBout={handleScoreBout}
          relay={relayHandlers}
          boutCards={manager.relayCards}
          cardTarget={cardTarget}
          onSetCardTarget={setCardTarget}
          selectedReason={selectedReason}
          onSelectReason={setSelectedReason}
          onAddCard={handleAddCard}
          emptyLabel={t('teamManager.no_pool_match')}
          isLaserArena={isLaserArena}
          boutCap={boutCap}
          matchCards={manager.teamCards}
          passivityCards={manager.passivityCards}
          cards={cardHandlers}
          withdrawn={withdrawn}
          onAssignArena={manager.handleAssignArena}
        />
      )}

      {/* Choix du tirage, au-dessus du bouton « Générer le tableau » de la vue (ADR-0045 amendée) */}
      {showDrawChoice && view === 'tableau' && drawChoiceNode()}

      {/* ── Vue TABLEAU ── */}
      {view === 'tableau' && (
        <TeamTableauView
          teams={teams}
          rankedTeams={bracketSeeding}
          tableauMatches={withDrafts(tableauMatches)}
          weapon={competition.weapon}
          targetRule={targetRule}
          isEpee={isEpee}
          isLaserPoints={isLaserPoints}
          fencerName={fencerName}
          scoringMatchId={scoringMatchId}
          onToggleScoring={id => setScoringMatchId(scoringMatchId === id ? null : id)}
          onScoreBout={handleScoreBout}
          relay={relayHandlers}
          boutCards={manager.relayCards}
          cardTarget={cardTarget}
          onSetCardTarget={setCardTarget}
          selectedReason={selectedReason}
          onSelectReason={setSelectedReason}
          onAddCard={handleAddCard}
          onGenerate={() => void handleGenerateTableau()}
          isLaserArena={isLaserArena}
          boutCap={boutCap}
          matchCards={manager.teamCards}
          passivityCards={manager.passivityCards}
          cards={cardHandlers}
          withdrawn={withdrawn}
          onAssignArena={manager.handleAssignArena}
          competitionId={competition.id}
          codeOptions={manager.codeOptions}
          // Tableaux de classement (« toutes les places », docs/adr/0046)
          classificationTables={classificationTables.map(c => ({
            ...c,
            matches: withDrafts(c.matches),
          }))}
        />
      )}
      {/* Mode de tirage sous le tableau (#2600) */}
      {view === 'tableau' && tableauMatches.length > 0 && (
        <TeamTableauDrawPanel
          competition={competition}
          teams={teams}
          teamSize={manager.teamSize}
          teamById={manager.teamById}
          fencerRanking={id => manager.fencerById.get(id)?.ranking ?? null}
          bracketSize={bracketSeeding.length}
          tableauPlacement={manager.tableauPlacement}
          byEntryRank={manager.byEntryRank}
          tableauMatches={tableauMatches}
          classificationTables={classificationTables}
          withdrawn={withdrawn}
          run={run}
        />
      )}

      {/* ── Vue CLASSEMENT ── */}
      {view === 'ranking' && isLaserArena && (
        <LaserArenaRanking competition={competition} rankings={rankings} />
      )}
      {view === 'ranking' && !isLaserArena && (
        <FieTeamRanking
          competition={competition}
          rankings={rankings}
          finalRows={finalRows}
          withdrawn={withdrawn}
          onExportFederal={manager.exports.handleExportFederal}
        />
      )}
      {/* Classement final du moteur (teamFinalRanking, docs/adr/0044) */}
      {view === 'ranking' && !isLaserArena && tableauMatches.length > 0 && finalRows.length > 0 && (
        <FinalRankingSection finalRows={finalRows} provisional={manager.provisional} />
      )}
      {/* Équipes exclues (o.99.7.b, sans rang). L'équipe qui abandonne garde sa place (o.99.7.a) */}
      {view === 'ranking' && Object.values(withdrawn).some(w => w.reason === 'exclusion') && (
        <WithdrawnTeamsList withdrawn={withdrawn} teamName={teamName} />
      )}
    </>
  );

  if (loading) return <div className="content text-gray-400">{t('teams.loading')}</div>;

  return (
    <div className="content">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm text-gray-500">
          {competition.title} · {t('teams.teamCount', { count: teams.length })}
        </p>
        <div className="flex items-center gap-2">
          <TeamManagerToolbar
            view={view}
            teamCount={teams.length}
            teamPools={teamPools}
            showDrawChoice={showDrawChoice}
            canExportPdf={manager.exports.canExportPdf}
            canExportBook={matches.length > 0 || finalRows.length > 0}
            onGeneratePool={handleGeneratePool}
            onGenerateTableau={() => void handleGenerateTableau()}
            onExportPdf={manager.exports.handleExportPdf}
            onOpenBook={() => setIsBookModalOpen(true)}
          />
        </div>
      </div>
      {/* Équipes, tableau seul : choix du tirage et son bouton en tête, avant la liste */}
      {showDrawChoice &&
        view === 'teams' &&
        drawChoiceNode(
          <Button variant="primary" onClick={() => void handleGenerateTableau()}>
            {t('teams.tableauGenerate', { count: teams.length })}
          </Button>
        )}
      {content}
      {isBookModalOpen && (
        <BookSectionsModal
          kinds={TEAM_BOOK_SECTION_KINDS}
          onClose={() => setIsBookModalOpen(false)}
          onConfirm={order => {
            setIsBookModalOpen(false);
            void manager.exports.handleExportBook(order);
          }}
        />
      )}
    </div>
  );
};
