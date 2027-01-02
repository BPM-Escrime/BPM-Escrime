/**
 * BPM - Escrime - Fichiers de l'épreuve artistique, onglet Résultats (docs/adr/0128 § 3) : liste des
 * tireurs (.txt, .fff) et sauvegarde .bpm, par les mêmes fonctions et libellés que le centre d'export.
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { Competition } from '../../../shared/types';
import { fencerFromDTO } from '../../api/fencerMapping';
import type { ArtisticFencerDTO } from '../../hooks/useArtisticFencers';
import { useExport } from '../../hooks/useExport';
import { useSaveCompetition } from '../../hooks/useSaveCompetition';
import { useTranslation } from '../../hooks/useTranslation';
import { useIsClientStation } from '../app/ClientConnectionControl';
import { Button } from '../common/Button';
import { useToast } from '../Toast';

const ArtisticFiles: React.FC<{
  competition: Competition;
  fencers: readonly ArtisticFencerDTO[];
}> = ({ competition, fencers }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { exportFencersList } = useExport({ competition, showToast });
  const saveCompetition = useSaveCompetition();
  // Poste client (#2725) : le .bpm s'enregistre sur le poste serveur ; inactif tant que l'état manque
  const clientStation = useIsClientStation() !== false;
  return (
    <>
      <p role="note" className="privacy-note">
        {t('privacy.export_warning')}
      </p>
      {fencers.length > 0 && (
        <div className="artistic-group" role="group" aria-label={t('exportCenter.fencers')}>
          <h4>{t('exportCenter.fencers')}</h4>
          <div className="artistic-toolbar">
            {(['txt', 'fff'] as const).map(format => (
              <Button
                key={format}
                onClick={() => void exportFencersList(fencers.map(fencerFromDTO), format)}
              >
                {t(`exportCenter.list_${format}`)}
              </Button>
            ))}
          </div>
        </div>
      )}
      <div className="artistic-group" role="group" aria-label={t('competition.export_section')}>
        <h4>{t('competition.export_section')}</h4>
        <Button
          disabledReason={clientStation ? t('client.server_only') : undefined}
          onClick={() => void saveCompetition(competition.id)}
        >
          {t('competition.save_progress_bpm')}
        </Button>
      </div>
    </>
  );
};

export default ArtisticFiles;
