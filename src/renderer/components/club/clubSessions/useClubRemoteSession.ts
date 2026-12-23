/**
 * BPM - Escrime - Mode Club (#1872) : saisie distante sur tablettes (réglages, démarrage, arrêt).
 * Licensed under GPL-3.0
 */

import { useEffect, useState } from 'react';
import type { ClubBout, ClubSession, ClubSettings } from '../../../../shared/types/club';
import { Weapon } from '../../../../shared/types';
import { ARTISTIC_CODE, isRemoteScorable } from '../../../../shared/utils/clubWeapon';
import { remoteAvailable, type useRemoteApi } from '../../../api/remoteApi';
import type { useTrainingApi } from '../../../api/trainingApi';
import { useTranslation } from '../../../hooks/useTranslation';
import { useToast } from '../../Toast';
import {
  ALL_INTERFACES,
  TRAINING_SERVER_ID,
  loadClubRemoteSettings,
  restartNeeded,
  saveClubRemoteSettings,
  type ClubRemoteSettings,
} from '../clubRemoteSettings';
import { errText, isLive, type ClubApi, type RemoteState } from './sessionUtils';

interface Params {
  api: ClubApi;
  remoteServer: ReturnType<typeof useRemoteApi>;
  training: ReturnType<typeof useTrainingApi>;
  settings: ClubSettings;
  currentId: string | null;
  bouts: ClubBout[];
  remote: RemoteState;
  load: () => Promise<void>;
}

export function useClubRemoteSession({
  api,
  remoteServer,
  training,
  settings,
  currentId,
  bouts,
  remote,
  load,
}: Params) {
  const { t } = useTranslation();
  const { showToast } = useToast();

  const [remoteBusy, setRemoteBusy] = useState(false);
  const [remoteCfg, setRemoteCfg] = useState<ClubRemoteSettings>(loadClubRemoteSettings);
  // Mot de passe commun des pistes : en mémoire seulement, jamais enregistré
  const [arenaPassword, setArenaPassword] = useState('');
  const [remoteSettingsOpen, setRemoteSettingsOpen] = useState(false);
  const [interfaces, setInterfaces] = useState<{ name: string; address: string }[]>([]);

  // Interfaces réseau proposées pour la saisie distante (comme le mode entraînement)
  useEffect(() => {
    remoteServer
      .getNetworkInterfaces()
      .then(res => {
        const list = res?.success ? res.interfaces : undefined;
        if (list?.length) {
          setInterfaces(list);
          setRemoteCfg(prev =>
            list.some(i => i.address === prev.iface) ? prev : { ...prev, iface: ALL_INTERFACES }
          );
        }
      })
      .catch(() => undefined);
  }, [remoteServer]);

  // Saisie distante active : séance reliée (cartes scannées sur les tablettes) et
  // rafraîchissement régulier (combats lancés ou terminés depuis les tablettes)
  useEffect(() => {
    if (!remote.active || !currentId) return;
    void api.linkRemote(currentId);
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [api, remote.active, currentId, load]);

  // Score validé sur une tablette arbitre : la séance se met à jour
  useEffect(() => training.onMatchFinished(() => void load()), [training, load]);

  /** Actions propres à la séance affichée */
  const sessionActions = (current: ClubSession) => {
    /** Combat lancé : envoyé à la tablette de sa piste si la saisie distante est active */
    const pushToTablet = async (boutId: string) => {
      if (!remote.active) return;
      const r = await api.pushBout(boutId);
      if (r === 'busy') showToast(t('clubSession.remote_busy'), 'warning');
    };

    /** Thème des écrans et mot de passe commun des pistes, sur le serveur en cours */
    const applyScreens = async (
      theme: ClubRemoteSettings['theme'],
      pwd: string,
      strips: number
    ) => {
      const res = await training.setTheme(theme);
      if (!res.success) throw new Error(res.error ?? t('clubSession.remote_error'));
      for (let n = 1; n <= strips; n++) {
        const r = await remoteServer.setArenaPassword(TRAINING_SERVER_ID, `arena${n}`, pwd);
        if (!r.success) throw new Error(r.error ?? t('clubSession.remote_error'));
      }
    };

    const saveRemoteSettings = async (next: ClubRemoteSettings, pwd: string) => {
      const restart = remote.active && restartNeeded(remoteCfg, next);
      setRemoteCfg(next);
      setArenaPassword(pwd);
      saveClubRemoteSettings(next);
      setRemoteSettingsOpen(false);
      if (!remote.active) return;
      try {
        await applyScreens(next.theme, pwd, current.stripCount);
        showToast(
          t(restart ? 'clubRemote.saved_restart' : 'clubRemote.saved'),
          restart ? 'warning' : 'success'
        );
      } catch (e) {
        showToast(errText(e), 'error');
      }
    };

    const startRemote = async () => {
      if (!remoteAvailable()) return;
      setRemoteBusy(true);
      try {
        const remoteWeapon = current.weapon ?? settings.weapon;
        if (remoteWeapon === ARTISTIC_CODE) throw new Error(t('clubSession.remote_artistic'));
        const srv = await training.startServer(remoteCfg.port, remoteCfg.iface, remoteCfg.https);
        if (!srv.success && srv.error !== 'training_already_started') {
          throw new Error(srv.error ?? t('clubSession.remote_error'));
        }
        const ses = await training.startSession(
          current.stripCount,
          isRemoteScorable(remoteWeapon) ? remoteWeapon : Weapon.EPEE,
          // Zones du corps (#2955) : autres règles aux valeurs par défaut du serveur
          remoteCfg.bodyZones
            ? {
                matchDurationSeconds: 180,
                allowedZones: [],
                disableSuddenDeath: false,
                bodyZones: true,
              }
            : undefined
        );
        if (!ses.success && !(await api.remoteStatus()).active) {
          throw new Error(ses.error ?? t('clubSession.remote_error'));
        }
        await applyScreens(remoteCfg.theme, arenaPassword, current.stripCount);
        await api.linkRemote(current.id);
        for (const b of bouts.filter(isLive)) await api.pushBout(b.id);
      } catch (e) {
        showToast(errText(e), 'error');
      } finally {
        setRemoteBusy(false);
        await load();
      }
    };

    const stopRemote = async () => {
      if (!remoteAvailable()) return;
      setRemoteBusy(true);
      await api.linkRemote(null).catch(() => undefined);
      await training.stopSession().catch(() => undefined);
      await training.stopServer().catch(() => undefined);
      setRemoteBusy(false);
      await load();
    };

    return { pushToTablet, saveRemoteSettings, startRemote, stopRemote };
  };

  return {
    remoteBusy,
    remoteCfg,
    arenaPassword,
    remoteSettingsOpen,
    setRemoteSettingsOpen,
    interfaces,
    sessionActions,
  };
}
