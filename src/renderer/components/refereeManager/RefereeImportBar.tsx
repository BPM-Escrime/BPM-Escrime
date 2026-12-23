/**
 * BPM - Escrime - Import / export des arbitres et pointage global
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Button } from '../common/Button';
import type { Referee } from '../../../shared/types';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  fileInputRef: RefereeManagerState['fileInputRef'];
  handleImportFile: RefereeManagerState['handleImportFile'];
  handleExportFile: RefereeManagerState['handleExportFile'];
  uncheckedReferees: RefereeManagerState['uncheckedReferees'];
  checkInAllReferees: RefereeManagerState['checkInAllReferees'];
  importStatus: RefereeManagerState['importStatus'];
  referees: Referee[];
}

export const RefereeImportBar: React.FC<Props> = ({
  fileInputRef,
  handleImportFile,
  handleExportFile,
  uncheckedReferees,
  checkInAllReferees,
  importStatus,
  referees,
}) => {
  const { t } = useTranslation();
  return (
    <div className="is-dd1407">
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.csv"
        className="is-f2892a"
        onChange={handleImportFile}
      />
      <Button
        onClick={() => fileInputRef.current?.click()}
        title={t('refereeManager.import_title')}
      >
        {t('refereeManager.import_btn')}
      </Button>
      <Button
        onClick={handleExportFile}
        disabledReason={referees.length === 0 && t('disabledReason.nothing_to_export')}
        title={t('refereeManager.export_title')}
      >
        {t('refereeManager.export_btn')}
      </Button>
      {uncheckedReferees.length > 0 && (
        <Button onClick={checkInAllReferees}>✓ {t('actions.check_in_all')}</Button>
      )}
      {importStatus && (
        <span
          style={{
            fontSize: '0.875rem',
            color: importStatus.errors.length ? '#dc2626' : '#166534',
          }}
        >
          {t('plural.referees_imported', { count: importStatus.count })}
          {importStatus.errors.length > 0 &&
            ` — ${t('plural.errors', { count: importStatus.errors.length })}`}
        </span>
      )}
    </div>
  );
};
