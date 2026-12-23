/**
 * BPM - Escrime - Exports PDF, livre et fédéraux (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import { Competition, Fencer } from '../../../shared/types';
import { TeamRow, TeamMatchRow } from '../../../shared/domain/teams/team.types';
import { generalRelayTargetRule } from '../../../shared/domain/teams/teamMatchRule';
import { teamAllPlacesOf, teamRowCoder } from '../../../shared/domain/teams/teamMatchCode';
import type { BookSectionKind } from '../../../shared/utils/pdfExport/bookToc';
import { exportFileName } from '../../../shared/utils/fileNames';
import { fileLabel } from '../../../shared/utils/pdfExport/fileLabels';
import { usePdfTemplateStore } from '../../../features/pdfTemplates/hooks/usePdfTemplateStore';
import { useToast } from '../Toast';
import { useTranslation } from '../../hooks/useTranslation';
import { useBpmClient } from '../../api/BpmClientContext';
import type { TeamClassificationTableView } from '../../hooks/useTeamCompetition';
import type { TeamViewMode } from '../TeamManagerView';

interface Options {
  competition: Competition;
  view: TeamViewMode;
  teams: TeamRow[];
  matches: TeamMatchRow[];
  tableauMatches: TeamMatchRow[];
  classificationTables: TeamClassificationTableView[];
  bracketSeeding: TeamRow[];
  finalRows: { rank: number; team: TeamRow }[];
  finalRankingView: { rows: { rank: number; team: TeamRow }[]; provisional: boolean };
  fencerById: Map<string, Fencer>;
  fencerName: (id: string) => string;
  isLaserArena: boolean;
  targetRule: ReturnType<typeof generalRelayTargetRule>;
  codeOptions: ReturnType<typeof teamAllPlacesOf>;
}

export function useTeamExports({
  competition,
  view,
  teams,
  matches,
  tableauMatches,
  classificationTables,
  bracketSeeding,
  finalRows,
  finalRankingView,
  fencerById,
  fencerName,
  isLaserArena,
  targetRule,
  codeOptions,
}: Options) {
  const { showToast } = useToast();
  const { t } = useTranslation();
  const client = useBpmClient();

  const canExportPdf =
    (view === 'pool' && matches.length > 0) ||
    (view === 'tableau' && bracketSeeding.length >= 2 && tableauMatches.length > 0) ||
    (view === 'ranking' && finalRows.length > 0);

  const handleExportPdf = async () => {
    try {
      const pdf = await import('../../../shared/utils/pdfExport/teamPdf');
      const opts = {
        title: competition.title,
        teams,
        fencerName,
        isLaserArena,
        // Modèles PDF de l'individuel : titre, logo, couleurs, sections, colonnes (#2475)
        templates: usePdfTemplateStore.getState().templates,
        logo: localStorage.getItem('bellepoule-logo') ?? undefined,
        // Score cible des relais, si la colonne est choisie dans le modèle (#2475)
        relayRule: targetRule,
        // Codes courts des rencontres (#2476)
        codeOf: teamRowCoder(
          competition.id,
          bracketSeeding.length,
          codeOptions,
          classificationTables
        ),
      };
      if (view === 'pool') await pdf.exportTeamPoolsToPDF(opts, matches);
      else if (view === 'tableau')
        await pdf.exportTeamTableauToPDF(
          opts,
          bracketSeeding,
          tableauMatches,
          classificationTables
        );
      // Classement final de l'état (teamFinalRanking du moteur, docs/adr/0044)
      else await pdf.exportTeamRankingToPDF(opts, finalRankingView);
    } catch (e) {
      showToast(`${t('teams.pdfError')} : ${(e as Error).message}`, 'error');
    }
  };

  const handleExportBook = async (order: BookSectionKind[]) => {
    try {
      const pdf = await import('../../../shared/utils/pdfExport/teamPdf');
      const opts = { title: competition.title, teams, fencerName, isLaserArena };
      await pdf.exportTeamBookToPDF(
        opts,
        matches,
        bracketSeeding,
        tableauMatches,
        finalRankingView,
        order,
        classificationTables
      );
    } catch (e) {
      showToast(`${t('teams.pdfError')} : ${(e as Error).message}`, 'error');
    }
  };

  // Résultats pour la fédération (#1949) : classement final, noms d'équipe et licences conservés ;
  // XML au profil ffe ou fie construit par le moteur depuis la base (getResultsXml, docs/adr/0076
  // décision 5)
  const handleExportFederal = async (kind: 'fff' | 'xml' | 'xml-fie') => {
    try {
      let blob: Blob;
      if (kind === 'fff') {
        const fff = await import('../../../shared/utils/fencerExport');
        // Classement final lu dans l'état (teamFinalRanking du moteur, docs/adr/0044)
        const results = finalRows.map(r => ({
          id: r.team.id,
          rank: r.rank,
          name: r.team.name,
          club: r.team.club,
          fencers: [...r.team.fencers]
            .sort((a, b) => Number(a.isReserve) - Number(b.isReserve) || a.teamOrder - b.teamOrder)
            .map(tf => fencerById.get(tf.fencerId))
            .filter((f): f is Fencer => !!f),
        }));
        blob = new Blob(
          [fff.encodeFFFWin1252(fff.exportTeamResultsToFFF(competition, results)) as BlobPart],
          { type: 'text/plain;charset=windows-1252' }
        );
      } else {
        const { content } = await client.query('getResultsXml', {
          competitionId: competition.id,
          profile: kind === 'xml-fie' ? 'fie' : 'ffe',
        });
        blob = new Blob([content], { type: 'application/xml' });
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        kind === 'xml-fie'
          ? exportFileName([fileLabel.results(), competition.title, 'FIE'], 'xml')
          : exportFileName([fileLabel.results(), competition.title], kind);
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  return { canExportPdf, handleExportPdf, handleExportBook, handleExportFederal };
}
