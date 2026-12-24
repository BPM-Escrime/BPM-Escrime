/**
 * BPM - Escrime - Referee Manager Component
 * Interface for managing referee assignments
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useRefereeManager, type RefereeManagerProps } from './refereeManager/useRefereeManager';
import { RefereeForm } from './refereeManager/RefereeForm';
import { RefereeImportBar } from './refereeManager/RefereeImportBar';
import { RefereeTable } from './refereeManager/RefereeTable';
import { RefereeStatsTab } from './refereeManager/RefereeStatsTab';
import { RefereeHistoryTab } from './refereeManager/RefereeHistoryTab';
import { RotationConfigPanel } from './refereeManager/RotationConfigPanel';
import { ShortageReport } from './refereeManager/ShortageReport';
import { RotationReport } from './refereeManager/RotationReport';
import { AvailableReferees } from './refereeManager/AvailableReferees';
import { MatchAssignmentList } from './refereeManager/MatchAssignmentList';

export const RefereeManagerComponent: React.FC<RefereeManagerProps> = props => {
  const { competition, referees, pools, matches } = props;
  const {
    t,
    busyElsewhere,
    absences,
    config,
    setConfig,
    assignments,
    neutrality,
    setNeutrality,
    saveRefereeing,
    lockedMatchIds,
    unlockMatch,
    shortages,
    showReport,
    setShowReport,
    activeTab,
    setActiveTab,
    newReferee,
    setNewReferee,
    editingId,
    addError,
    importStatus,
    fileInputRef,
    historyRows,
    loadHistory,
    handleAutoAssign,
    handleManualAssign,
    getRefereeStats,
    rotationReport,
    getConflictWarning,
    handleExportFile,
    handleImportFile,
    matchStats,
    toggleRefereeCheckin,
    submitReferee,
    cancelEdit,
    startEdit,
    deleteReferee,
    uncheckedReferees,
    checkInAllReferees,
    pendingMatches,
  } = useRefereeManager(props);

  return (
    <div className="referee-manager is-da3621">
      <h2 className="is-5a6e65">{t('refereeManager.title')}</h2>

      {/* Onglets */}
      <div className="is-c6beb3">
        {(['referees', 'assignments', 'history', 'stats'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '0.5rem 1.25rem',
              borderRadius: '6px',
              border: 'none',
              cursor: 'pointer',
              fontWeight: activeTab === tab ? '700' : '400',
              background: activeTab === tab ? 'var(--color-primary)' : 'var(--color-surface-2)',
              color: activeTab === tab ? 'white' : 'var(--color-text)',
            }}
          >
            {tab === 'referees'
              ? 'Arbitres'
              : tab === 'assignments'
                ? 'Assignations'
                : tab === 'history'
                  ? 'Historique'
                  : 'Statistiques'}
          </button>
        ))}
      </div>

      {activeTab === 'referees' && (
        <div>
          {/* Formulaire ajout */}
          <RefereeForm
            newReferee={newReferee}
            setNewReferee={setNewReferee}
            editingId={editingId}
            addError={addError}
            submitReferee={submitReferee}
            cancelEdit={cancelEdit}
          />

          {/* Import fichier Arbitres */}
          <RefereeImportBar
            referees={referees}
            fileInputRef={fileInputRef}
            handleImportFile={handleImportFile}
            handleExportFile={handleExportFile}
            uncheckedReferees={uncheckedReferees}
            checkInAllReferees={checkInAllReferees}
            importStatus={importStatus}
          />

          {/* Liste arbitres */}
          <RefereeTable
            referees={referees}
            matches={matches}
            absences={absences}
            busyElsewhere={busyElsewhere}
            toggleRefereeCheckin={toggleRefereeCheckin}
            startEdit={startEdit}
            deleteReferee={deleteReferee}
            trainees={competition.settings?.refereeing?.trainees}
            setTrainees={ids => saveRefereeing({ trainees: ids })}
          />
        </div>
      )}

      {activeTab === 'stats' && <RefereeStatsTab matchStats={matchStats} />}

      {activeTab === 'history' && (
        <RefereeHistoryTab historyRows={historyRows} loadHistory={loadHistory} />
      )}

      {activeTab === 'assignments' && (
        <>
          {/* Configuration */}
          <RotationConfigPanel
            config={config}
            setConfig={setConfig}
            neutrality={neutrality}
            setNeutrality={setNeutrality}
            saveRefereeing={saveRefereeing}
          />

          {/* Actions */}
          <div className="is-c79afc">
            <button onClick={handleAutoAssign} className="is-493f4c">
              {t('refereeManager.auto_assign')}
            </button>
            <button onClick={() => setShowReport(!showReport)} className="is-212c2e">
              {showReport ? t('refereeManager.hide_report') : t('refereeManager.show_report')}
            </button>
          </div>

          {/* Diagnostic des manques (#1959) */}
          <ShortageReport shortages={shortages} pendingMatches={pendingMatches} />

          {/* Rotation Report */}
          {showReport && <RotationReport rotationReport={rotationReport} />}

          {/* Arbitres List */}
          <AvailableReferees
            referees={referees}
            matches={matches}
            absences={absences}
            busyElsewhere={busyElsewhere}
            getRefereeStats={getRefereeStats}
          />

          {/* Match Assignments */}
          <MatchAssignmentList
            competition={competition}
            pools={pools}
            referees={referees}
            pendingMatches={pendingMatches}
            assignments={assignments}
            getConflictWarning={getConflictWarning}
            lockedMatchIds={lockedMatchIds}
            unlockMatch={unlockMatch}
            handleManualAssign={handleManualAssign}
          />
        </>
      )}
    </div>
  );
};

export default React.memo(RefereeManagerComponent);
