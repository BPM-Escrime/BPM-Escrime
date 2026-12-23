/**
 * BPM - Escrime - Saisie distante d'une épreuve artistique (#2315, docs/adr/0098)
 * L'écran artistique remplace l'écran sportif, donc son en-tête : le bouton « Saisie distante »
 * et le gestionnaire du serveur (volet « Jury artistique ») sont repris ici.
 * Licensed under GPL-3.0
 */
import React, { Suspense, useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import type { Competition } from '../../../shared/types';
import { useRemoteApi } from '../../api/remoteApi';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';

const RemoteScoreManager = React.lazy(() => import('../RemoteScoreManager'));

const ArtisticRemote: React.FC<{ competition: Competition }> = ({ competition }) => {
  const { t } = useTranslation();
  const remote = useRemoteApi();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(false);

  // Serveur déjà démarré pour l'épreuve (retour sur l'onglet) : état rétabli
  useEffect(() => {
    let alive = true;
    void remote.getServerInfo(competition.id).then(res => {
      if (alive && res?.success && res.serverInfo) setActive(true);
    });
    return () => {
      alive = false;
    };
  }, [remote, competition.id]);

  return (
    <div className="artistic-remote">
      <Button
        icon={<Icon icon={Radio} />}
        aria-expanded={open}
        onClick={() => setOpen(value => !value)}
      >
        {t('competitionHeader.remote_button')}
      </Button>
      <Suspense fallback={null}>
        <RemoteScoreManager
          competition={competition}
          pools={NO_POOLS}
          onStartRemote={() => setActive(true)}
          onStopRemote={() => setActive(false)}
          isRemoteActive={active}
          isVisible={open}
        />
      </Suspense>
    </div>
  );
};

const NO_POOLS: never[] = [];

export default ArtisticRemote;
