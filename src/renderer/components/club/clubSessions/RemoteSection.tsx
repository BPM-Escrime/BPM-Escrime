/**
 * BPM - Escrime - Mode Club (#1872) : saisie distante sur tablettes.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { QrCode, Radio, Settings2, WifiOff } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';
import { ClubFoldSection } from '../ClubFoldSection';
import { ClubLobbyQr } from '../ClubLobbyQr';
import { ClubRemoteSettingsModal } from '../ClubRemoteSettingsModal';
import type { ClubRemoteSettings } from '../clubRemoteSettings';
import type { RemoteState } from './sessionUtils';

interface RemoteSectionProps {
  remote: RemoteState;
  remoteBusy: boolean;
  remoteCfg: ClubRemoteSettings;
  arenaPassword: string;
  remoteSettingsOpen: boolean;
  interfaces: { name: string; address: string }[];
  setRemoteSettingsOpen: (open: boolean) => void;
  setQrOpen: (open: boolean) => void;
  saveRemoteSettings: (next: ClubRemoteSettings, pwd: string) => Promise<void>;
  startRemote: () => Promise<void>;
  stopRemote: () => Promise<void>;
}

export const RemoteSection: React.FC<RemoteSectionProps> = ({
  remote,
  remoteBusy,
  remoteCfg,
  arenaPassword,
  remoteSettingsOpen,
  interfaces,
  setRemoteSettingsOpen,
  setQrOpen,
  saveRemoteSettings,
  startRemote,
  stopRemote,
}) => {
  const { t } = useTranslation();
  return (
    <ClubFoldSection
      id="club-remote"
      tone="cyan"
      headerClassName="club-row--align-end"
      title={t('clubSession.remote')}
      actions={
        <div className="club-row">
          <Button
            variant="ghost"
            icon={<Settings2 size={15} aria-hidden="true" />}
            disabled={remoteBusy}
            onClick={() => setRemoteSettingsOpen(true)}
          >
            {t('clubRemote.open')}
          </Button>
          {remote.active ? (
            <>
              <Button
                icon={<QrCode size={15} aria-hidden="true" />}
                onClick={() => setQrOpen(true)}
              >
                {t('clubSession.remote_qr')}
              </Button>
              <Button
                variant="danger"
                icon={<WifiOff size={15} aria-hidden="true" />}
                loading={remoteBusy}
                onClick={() => void stopRemote()}
              >
                {t('clubSession.remote_stop')}
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              data-tour="club-remote"
              icon={<Radio size={15} aria-hidden="true" />}
              loading={remoteBusy}
              onClick={() => void startRemote()}
            >
              {t('clubSession.remote_start')}
            </Button>
          )}
        </div>
      }
    >
      <p className="club-muted">
        {remote.active && remote.url
          ? t('clubSession.remote_on', { url: remote.url })
          : t('clubSession.remote_off')}
      </p>
      {remote.active && remote.url && (
        <>
          <p className="club-muted">{t('clubSession.remote_cards_hint')}</p>
          <ClubLobbyQr url={`${remote.url}/entrainement-lobby`} />
        </>
      )}
      {remoteSettingsOpen && (
        <ClubRemoteSettingsModal
          value={remoteCfg}
          password={arenaPassword}
          interfaces={interfaces}
          active={remote.active}
          onSave={(next, pwd) => void saveRemoteSettings(next, pwd)}
          onClose={() => setRemoteSettingsOpen(false)}
        />
      )}
    </ClubFoldSection>
  );
};
