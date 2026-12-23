/**
 * BPM - Escrime - Boutons d'en-tête du gestionnaire d'équipes (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { TeamViewMode } from '../TeamManagerView';

interface Props {
  view: TeamViewMode;
  teamCount: number;
  teamPools: boolean;
  showDrawChoice: boolean;
  canExportPdf: boolean;
  canExportBook: boolean;
  onGeneratePool: () => void;
  onGenerateTableau: () => void;
  onExportPdf: () => void;
  onOpenBook: () => void;
}

export const TeamManagerToolbar: React.FC<Props> = ({
  view,
  teamCount,
  teamPools,
  showDrawChoice,
  canExportPdf,
  canExportBook,
  onGeneratePool,
  onGenerateTableau,
  onExportPdf,
  onOpenBook,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {view === 'teams' && teamCount >= 2 && teamPools && (
        <button
          onClick={onGeneratePool}
          className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          {t('teamManager.generate_pool')}
        </button>
      )}
      {/* Formule d'équipe sans tour de poules : tableau au rang d'entrée (docs/adr/0044) ; avec
          un choix du tirage, le bouton est dans le cadre du choix */}
      {view === 'teams' && teamCount >= 2 && !teamPools && !showDrawChoice && (
        <button
          onClick={() => onGenerateTableau()}
          className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          {t('teams.tableauGenerate', { count: teamCount })}
        </button>
      )}
      {canExportPdf && (
        <button
          onClick={onExportPdf}
          className="px-3 py-1.5 text-sm rounded border border-gray-300 text-gray-600 hover:bg-gray-100"
        >
          ↓ {t('teams.pdfExport')}
        </button>
      )}
      {canExportBook && (
        <button
          onClick={onOpenBook}
          className="px-3 py-1.5 text-sm rounded border border-gray-300 text-gray-600 hover:bg-gray-100"
        >
          ↓ {t('teams.pdfBook')}
        </button>
      )}
    </>
  );
};
