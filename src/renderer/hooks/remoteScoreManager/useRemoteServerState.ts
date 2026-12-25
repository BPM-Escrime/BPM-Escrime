/**
 * BPM - Escrime - État du serveur de saisie distante : session, réseau, pistes, thèmes et synchronisation
 * Licensed under GPL-3.0
 */

import { writeStripChoice } from '../posteUiState';
import { poolMatchesKey, poolsLayoutKey } from './sessionFingerprints';
import { publicDisplayOrigin } from './publicDisplayOrigin';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useStateGroup } from '../useStateGroup';
import { useArenaThemes } from '../../components/remote/useArenaThemes';
// qrcode chargé à la demande (génération du QR uniquement à l'affichage)
import { logger, LogCategory } from '@shared/services/logger';
import { useToast } from '../../components/Toast';
import { useRemoteNetworkSettings } from '../useRemoteNetworkSettings';
import { useTranslation } from '../useTranslation';
import { ipcErrorText } from '../../services/ipcError';
import { computePoolStrips } from '../../../shared/utils/poolStrips';
import { buildSessionMatches } from '../../components/remote/sessionMatches';
import { useStripAvailability } from '../useStripAvailability';
import { normalizeStripRange } from '../../../shared/domain/planning/stripRange';
import { useRemoteViewMode } from '../../components/remote/remoteViewMode';
import { useKioskTheme, type KioskPreset } from '../useKioskTheme';
import {
  RemoteScoreManagerProps,
  RemoteSession,
  deMatchesKey,
} from '../../components/remote/remoteScoreManagerShared';
import { autoStartCyrano } from '../../components/remote/cyranoSettings';
import { useIsClientStation } from '../../components/app/ClientConnectionControl';
import { fetchVenueStripCount } from './venueStripCount';
import { useRemoteApi } from '../../api/remoteApi';

type Ctx = RemoteScoreManagerProps;

/** État du serveur de saisie distante : session, réseau, pistes, thèmes et synchronisation (extrait de RemoteScoreManager, #1599) */

const DISPLAY_FLAG_PREFIX = 'bellepoule-remote-';

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'true';
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* stockage indisponible */
  }
}

export function useRemoteServerState(ctx: Ctx) {
  const {
    competition,
    pools,
    tableauMatches,
    consolationBrackets,
    plates,
    onArenaCountChange,
    onStripStartChange,
    onStartRemote,
    onStopRemote,
    onServerStarted,
    isRemoteActive = false,
    initialStripCount,
    initialStripStart,
    isVisible = false,
  } = ctx;

  const [mode, setMode] = useRemoteViewMode(competition.id);
  const isExpert = mode === 'expert';
  const { showToast } = useToast();
  const remote = useRemoteApi();
  // Poste client (#2725) : appareils de piste de l'épreuve réglés sur le poste serveur
  const clientStation = useIsClientStation() !== false;
  const { t } = useTranslation();
  const unavailableStrips = useStripAvailability(s => s.unavailable);
  const [session, setSession] = useState<RemoteSession | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [serverUrl, setServerUrl] = useState<string>('');
  // Origine HTTP du port d'affichage public (ADR-0065) : null si désactivé
  const [publicDisplayUrl, setPublicDisplayUrl] = useState<string | null>(null);
  const {
    useHttps,
    setUseHttps,
    publicDisplay,
    setPublicDisplay,
    certFingerprint,
    setCertFingerprint,
    remotePort,
    setRemotePort,
    networkInterfaces,
    selectedInterface,
    setSelectedInterface,
  } = useRemoteNetworkSettings(competition.id);
  // Compteurs d'arènes, QR, mots de passe par arène et affichage des écrans (#1241)
  const {
    // pendingCount : valeur affichée (modifiée par +/−, non encore appliquée)
    pendingStart,
    setPendingStart,
    committedStart,
    setCommittedStart,
    pendingCount,
    setPendingCount,
    // committedCount : valeur appliquée au serveur ou confirmée par l'utilisateur
    committedCount,
    setCommittedCount,
    copiedIndex,
    setCopiedIndex,
    activeQR,
    setActiveQR,
    arenaPasswords,
    setArenaPasswords,
    arenaSwapped,
    setArenaSwapped,
    checkinPassword,
    setCheckinPassword,
    qrDataUrl,
    setQrDataUrl,
    showPhotos,
    setShowPhotos: setShowPhotosState,
    cardAnnounce,
    setCardAnnounce: setCardAnnounceState,
    cardCorrection,
    setCardCorrection: setCardCorrectionState,
    multiAccess,
    setMultiAccess: setMultiAccessState,
  } = useStateGroup({
    pendingStart: null as number | null,
    committedStart: null as number | null,
    pendingCount: null as number | null,
    committedCount: null as number | null,
    copiedIndex: null as number | null,
    activeQR: null as { url: string; label: string } | null,
    arenaPasswords: {} as Record<string, string>,
    arenaSwapped: {} as Record<string, boolean>,
    checkinPassword: '',
    qrDataUrl: null as string | null,
    // Options d'affichage mémorisées par compétition : conservées en changeant d'onglet (#1826)
    showPhotos: readFlag(`${DISPLAY_FLAG_PREFIX}show-photos-${competition.id}`),
    cardAnnounce: readFlag(`${DISPLAY_FLAG_PREFIX}card-announce-${competition.id}`),
    cardCorrection: readFlag(`${DISPLAY_FLAG_PREFIX}card-correction-${competition.id}`),
    multiAccess: readFlag(`${DISPLAY_FLAG_PREFIX}multi-access-${competition.id}`),
  });
  const setMultiAccess = (value: boolean) => {
    setMultiAccessState(value);
    writeFlag(`${DISPLAY_FLAG_PREFIX}multi-access-${competition.id}`, value);
  };
  const setShowPhotos = (value: boolean) => {
    setShowPhotosState(value);
    writeFlag(`${DISPLAY_FLAG_PREFIX}show-photos-${competition.id}`, value);
  };
  const setCardAnnounce = (value: boolean) => {
    setCardAnnounceState(value);
    writeFlag(`${DISPLAY_FLAG_PREFIX}card-announce-${competition.id}`, value);
  };
  const setCardCorrection = (value: boolean) => {
    setCardCorrectionState(value);
    writeFlag(`${DISPLAY_FLAG_PREFIX}card-correction-${competition.id}`, value);
  };
  // Thèmes, kiosque et éditeur de thème : état et actions (#1241)
  const {
    displayTheme,
    setDisplayTheme,
    arenaWallpaper,
    setArenaWallpaper,
    kioskViews,
    setKioskViews,
    arenaThemes,
    arenaScreenTab,
    setArenaScreenTab,
    themeEditorTarget,
    setThemeEditorTarget,
    themeEditorScreenType,
    setThemeEditorScreenType,
    showArenaQrModal,
    setShowArenaQrModal,
    savedThemes,
    globalThemeSection,
    setGlobalThemeSection,
    globalThemeId,
    setGlobalThemeId,
    handleArenaThemeChange,
    handleArenaScreenThemeChange,
    handleClearArenaThemeOverride,
    handleClearArenaScreenTheme,
    refreshSavedThemes,
  } = useArenaThemes({ competitionId: competition.id, hasSession: !!session });
  const {
    kioskTheme,
    kioskPreset,
    kioskThemeEditorOpen,
    setKioskThemeEditorOpen,
    applyKioskPreset: applyKioskPresetRaw,
    applyKioskCustomTheme,
  } = useKioskTheme(competition.id);
  const applyKioskPreset = async (preset: KioskPreset) => {
    const result = await applyKioskPresetRaw(preset, !!session);
    if (!result?.success) showToast(ipcErrorText(t, result, 'Erreur thème kiosk'), 'error');
  };

  useEffect(() => {
    if (!activeQR) {
      setQrDataUrl(null);
      return;
    }
    import('qrcode')
      .then(m => m.default.toDataURL(activeQR.url, { width: 220, margin: 1 }))
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [activeQR]);

  // Initialisation : priorité localStorage → initialStripCount (parent) → pistes de la salle
  // (#1880) → nombre de poules. Piste de départ : plan des pistes du moteur (docs/adr/0015)
  useEffect(() => {
    if (pendingCount !== null) return;
    let cancelled = false;
    const lsKey = `bellepoule-remote-strips-${competition.id}`;
    const lsSaved = localStorage.getItem(lsKey);
    const initStart = initialStripStart ?? 1;
    const apply = (initial: number, keepUserChoice = false) => {
      const range = normalizeStripRange(initStart, Math.max(initial, initStart));
      // Réponse asynchrone : un choix fait entre-temps par l'opérateur n'est pas écrasé
      const set = <T>(setter: (fn: (prev: T | null) => T | null) => void, value: T) =>
        setter(prev => (keepUserChoice && prev !== null ? prev : value));
      set(setPendingStart, range.start);
      set(setCommittedStart, range.start);
      set(setPendingCount, range.end);
      set(setCommittedCount, range.end);
    };
    if (lsSaved) apply(parseInt(lsSaved, 10));
    else if (initialStripCount != null) apply(initialStripCount);
    else if (pools.length > 0) apply(pools.length);
    else {
      // Pas encore de poules : pistes de la journée ou de la salle (#1880)
      void fetchVenueStripCount(competition.id).then(venueCount => {
        if (!cancelled) apply(venueCount > 0 ? venueCount : 1, true);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [initialStripCount, pools.length, competition.id]);

  // Piste de départ changée par le moteur (autre poste, MCP, relecture) : suivie si l'opérateur
  // n'a pas de modification en attente
  const engineStartRef = useRef(initialStripStart);
  useEffect(() => {
    if (initialStripStart == null || initialStripStart === engineStartRef.current) return;
    engineStartRef.current = initialStripStart;
    if (committedStart === null || pendingStart !== committedStart) return;
    setCommittedStart(initialStripStart);
    setPendingStart(initialStripStart);
    setPendingCount(c => (c !== null && c < initialStripStart ? initialStripStart : c));
    setCommittedCount(c => (c !== null && c < initialStripStart ? initialStripStart : c));
  }, [initialStripStart]);

  const effectivePending = pendingCount ?? pools.length ?? 1;
  const effectiveCommitted = committedCount ?? pools.length ?? 1;
  const effectivePendingStart = pendingStart ?? 1;
  const effectiveCommittedStart = committedStart ?? 1;
  const hasPendingChanges =
    effectivePending !== effectiveCommitted || effectivePendingStart !== effectiveCommittedStart;

  // Poules générées après le démarrage de la saisie distante ou piste modifiée :
  // réassigner les poules aux pistes côté serveur (#1037)
  const sessionPoolsLayoutRef = useRef<string>('');
  useEffect(() => {
    const layout = poolsLayoutKey(pools);
    if (!isRemoteActive || !session) {
      sessionPoolsLayoutRef.current = layout;
      return;
    }
    if (layout === sessionPoolsLayoutRef.current) return;
    sessionPoolsLayoutRef.current = layout;
    const stripMap = computePoolStrips(
      pools,
      effectiveCommitted,
      effectiveCommittedStart,
      unavailableStrips
    );
    const poolsData = pools.map(pool => ({
      poolId: pool.id,
      poolNumber: pool.number,
      strip: stripMap.get(pool.id) ?? pool.strip ?? null,
      fencers: pool.fencers ?? [],
      matches: pool.matches ?? [],
    }));
    remote.assignPools(competition.id, poolsData).catch((err: unknown) => {
      logger.warn(LogCategory.NETWORK, 'Échec assignPools', err instanceof Error ? err : undefined);
    });
  }, [pools, isRemoteActive, session]);

  // Cache poolFencersCache du serveur resynchronisé si les poules changent en session
  const sessionPoolsFingerprintRef = useRef<string>('');
  useEffect(() => {
    const fingerprint = pools
      .map(p => `${p.id}:${(p.fencers ?? []).map(f => f.id).join(',')}`)
      .join('|');
    if (!isRemoteActive || !session) {
      sessionPoolsFingerprintRef.current = fingerprint;
      return;
    }
    if (fingerprint === sessionPoolsFingerprintRef.current) return;
    sessionPoolsFingerprintRef.current = fingerprint;
    const updates = pools.map(pool => ({ poolId: pool.id, fencers: pool.fencers ?? [] }));
    remote.updatePoolFencers(competition.id, updates).catch((err: unknown) => {
      logger.warn(
        LogCategory.NETWORK,
        'Échec updatePoolFencers',
        err instanceof Error ? err : undefined
      );
    });
  }, [pools, isRemoteActive, session]);

  // Quand les résultats de matchs de poule changent dans le logiciel, synchroniser le serveur distant
  const sessionMatchesFingerprintRef = useRef<string>('');
  useEffect(() => {
    const fingerprint = poolMatchesKey(pools);
    if (!isRemoteActive || !session) {
      sessionMatchesFingerprintRef.current = fingerprint;
      return;
    }
    if (fingerprint === sessionMatchesFingerprintRef.current) return;
    sessionMatchesFingerprintRef.current = fingerprint;
    const poolsData = pools.map(pool => ({
      poolId: pool.id,
      matches: (pool.matches ?? []).map(m => ({ ...m, poolNumber: pool.number })),
    }));
    remote.syncPoolMatches(competition.id, poolsData).catch((err: unknown) => {
      logger.warn(
        LogCategory.NETWORK,
        'Échec syncPoolMatches',
        err instanceof Error ? err : undefined
      );
    });
  }, [pools, isRemoteActive, session]);

  // Quand les matchs tableau changent pendant une session active, mettre à jour le serveur
  // sans avoir à arrêter/relancer la saisie distante (transition poules → tableau).
  const prevDeMatchesKeyRef = useRef<string>('');
  const pendingDeMatches = useMemo(
    () =>
      [
        ...(tableauMatches || []),
        ...(consolationBrackets || []).flatMap(b => b.matches || []),
        ...(plates || []).flatMap(p => p.matches),
      ]
        .filter(m => m.winner === null && m.fencerA && m.fencerB)
        .map(m => ({ ...m, isTableau: true })),
    [tableauMatches, consolationBrackets, plates]
  );
  useEffect(() => {
    if (!isRemoteActive || !session) return;
    // NB : on envoie aussi la liste VIDE quand le dernier match DE vient d'être terminé
    // (ex. finale saisie dans l'appli alors qu'elle était assignée à une piste). Sans ça,
    // le serveur garde le match terminé sur la piste / en file d'attente et peut le
    // renvoyer (0-0) plus tard, écrasant le vainqueur (#909). Le ref initial vaut '' :
    // aucun envoi tant qu'aucun match DE n'a jamais existé.
    // Arbitres inclus dans la clé : un changement d'arbitre est renvoyé à la tablette (#977)
    const key = deMatchesKey(pendingDeMatches);
    if (key === prevDeMatchesKeyRef.current) return;
    prevDeMatchesKeyRef.current = key;
    remote.refreshDeMatches(competition.id, pendingDeMatches).catch((err: unknown) => {
      logger.warn(
        LogCategory.NETWORK,
        'Échec refreshDeMatches',
        err instanceof Error ? err : undefined
      );
    });
  }, [pendingDeMatches, isRemoteActive, session]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- reconnexion ou démarrage à l'activation du mode distant seulement
  useEffect(() => {
    if (!isRemoteActive) return;
    // Si une session est déjà active (retour sur l'onglet après navigation), on reconnecte
    // sans redémarrer le serveur pour ne pas perdre l'état des pistes configurées.
    remote.getSession(competition.id).then(async result => {
      if (result.success && result.session) {
        // Récupérer l'IP réseau réelle (éviter localhost)
        const info = await remote.getServerInfo(competition.id);
        if (info.success && info.serverInfo) {
          setServerUrl(info.serverInfo.url);
          setPublicDisplayUrl(publicDisplayOrigin(info.serverInfo));
          setCertFingerprint(info.serverInfo.certFingerprint ?? null);
        }
        setSession(result.session);
        // Le serveur démarre à un appareil par piste (ADR-0101) : renvoyer le réglage retenu
        if (multiAccess) void remote.updateMultiAccess(competition.id, true);
        if (cardCorrection) void remote.updateCardCorrection(competition.id, true);
        const existingCount = result.session.strips.length;
        setPendingCount(existingCount);
        setCommittedCount(existingCount);
      } else {
        startRemoteServer();
      }
    });
  }, [isRemoteActive]);

  // Séance ouverte : ses pistes font foi, y compris au retour sur l'épreuve ou après un ajout
  // par le moteur : le tableau propose les mêmes (#2929)
  const sessionStripCount = session?.strips.length;
  useEffect(() => {
    if (!sessionStripCount) return;
    writeStripChoice(competition.id, sessionStripCount);
    onArenaCountChange?.(sessionStripCount);
  }, [sessionStripCount, competition.id]);

  useEffect(() => {
    if (!isRemoteActive || !session) return;
    let cancelled = false;
    remote
      .getArenas(competition.id)
      .then(res => {
        if (cancelled || !res?.success || !res.arenas) return;
        const next: Record<string, boolean> = {};
        for (const a of res.arenas) {
          next[a.id] = !!a.swapped;
        }
        setArenaSwapped(next);
      })
      .catch(() => {});
    const unlisten = remote.onActivity('arena_updated', competition.id, data => {
      if (typeof data.update?.swapped !== 'boolean') return;
      const swapped = data.update.swapped;
      setArenaSwapped(prev =>
        prev[data.arenaId] === swapped ? prev : { ...prev, [data.arenaId]: swapped }
      );
    });
    return () => {
      cancelled = true;
      unlisten();
    };
  }, [isRemoteActive, session, competition.id, remote]);

  const startRemoteServer = async () => {
    try {
      setIsLoading(true);
      const result = await remote.startServer(
        competition.id,
        remotePort,
        selectedInterface,
        useHttps,
        publicDisplay
      );

      if (result.success && result.serverInfo) {
        if (result.serverInfo.port !== remotePort) {
          setRemotePort(result.serverInfo.port);
          localStorage.setItem(
            `bellepoule-remote-port-${competition.id}`,
            String(result.serverInfo.port)
          );
        }
        setServerUrl(result.serverInfo.url);
        setPublicDisplayUrl(publicDisplayOrigin(result.serverInfo));
        setCertFingerprint(result.serverInfo.certFingerprint ?? null);
        onServerStarted?.(result.serverInfo.url);
        await startSession(result.serverInfo.url, effectivePending);
      } else {
        showToast(`Erreur: ${ipcErrorText(t, result, 'Échec du démarrage')}`, 'error');
        // Pas de serveur : l'écran ne reste pas « actif » (#2423) ; déjà démarré : il l'est bien
        if (result.error !== 'remote_already_started') onStopRemote();
      }
    } catch (error) {
      logger.error(LogCategory.UI, 'Failed to start remote server', error as Error);
      showToast('Impossible de démarrer le serveur distant', 'error');
      onStopRemote();
    } finally {
      setIsLoading(false);
    }
  };

  const startSession = async (baseUrl: string, count: number) => {
    try {
      const { poolMatches, deMatches, allMatches } = buildSessionMatches(
        pools,
        [
          ...(tableauMatches || []),
          ...(consolationBrackets || []).flatMap(b => b.matches || []),
          ...(plates || []).flatMap(p => p.matches),
        ],
        computePoolStrips(pools, count, effectiveCommittedStart, unavailableStrips)
      );
      logger.debug(LogCategory.UI, '[RemoteScoreManager] Passing matches to server', {
        pool: poolMatches.length,
        de: deMatches.length,
      });
      // Plan des pistes : déjà connu du serveur, envoyé par le moteur (docs/adr/0015) ; une
      // poule sans piste attend dans l'intervalle de l'épreuve, jamais sur une piste masquée
      const result = await remote.startSession(
        competition.id,
        count,
        allMatches,
        showPhotos,
        kioskViews,
        cardAnnounce
      );
      if (result.success && result.session) {
        setSession(result.session);
        // La séance démarre à un appareil par piste (ADR-0101) : renvoyer le réglage retenu
        if (multiAccess) void remote.updateMultiAccess(competition.id, true);
        if (cardCorrection) void remote.updateCardCorrection(competition.id, true);
        // Appareils de piste Cyrano : démarrage automatique avec la séance (#1829), pas sur un
        // poste client (salle de l'épreuve sur le poste serveur, #2725)
        if (!clientStation) void autoStartCyrano(competition.id);
        if (kioskPreset !== 'default') {
          remote.updateKioskTheme(competition.id, { '--k-preset': kioskPreset }).catch(() => {});
        }
        // Le serveur peut étendre le nombre de pistes (poule assignée au-delà du nombre configuré)
        const effectiveCount = result.session.strips?.length || count;
        setPendingCount(effectiveCount);
        setCommittedCount(effectiveCount);
        onArenaCountChange?.(effectiveCount);
        showToast('Saisie distante démarrée', 'success');
        // Synchroniser le webhook URL configuré vers le serveur qui vient de démarrer
        const savedWebhook = localStorage.getItem('bellepoule-webhook-url');
        if (savedWebhook) {
          void remote.setWebhookUrl(savedWebhook);
        }
        // Envoyer les matchs DE avec leurs pistes au serveur (la clé ref est déjà stockée
        // avant que session/isRemoteActive soient prêts, donc l'effet ne se déclenche pas).
        if (deMatches.length > 0) {
          await remote.refreshDeMatches(competition.id, deMatches);
          prevDeMatchesKeyRef.current = deMatchesKey(deMatches);
        }
      } else {
        showToast(`Erreur session: ${ipcErrorText(t, result)}`, 'error');
      }
    } catch (error) {
      logger.error(LogCategory.UI, 'Failed to start session', error as Error);
    }
  };

  return {
    competition,
    onArenaCountChange,
    onStripStartChange,
    onStartRemote,
    onStopRemote,
    isRemoteActive,
    isVisible,
    mode,
    setMode,
    isExpert,
    showToast,
    t,
    unavailableStrips,
    session,
    setSession,
    isLoading,
    setIsLoading,
    serverUrl,
    setServerUrl,
    publicDisplayUrl,
    setPublicDisplayUrl,
    useHttps,
    setUseHttps,
    publicDisplay,
    setPublicDisplay,
    certFingerprint,
    setCertFingerprint,
    remotePort,
    setRemotePort,
    networkInterfaces,
    selectedInterface,
    setSelectedInterface,
    setPendingStart,
    setCommittedStart,
    setPendingCount,
    setCommittedCount,
    copiedIndex,
    setCopiedIndex,
    activeQR,
    setActiveQR,
    arenaPasswords,
    setArenaPasswords,
    arenaSwapped,
    setArenaSwapped,
    checkinPassword,
    setCheckinPassword,
    qrDataUrl,
    showPhotos,
    setShowPhotos,
    multiAccess,
    setMultiAccess,
    cardAnnounce,
    setCardAnnounce,
    cardCorrection,
    setCardCorrection,
    displayTheme,
    setDisplayTheme,
    arenaWallpaper,
    setArenaWallpaper,
    kioskViews,
    setKioskViews,
    arenaThemes,
    arenaScreenTab,
    setArenaScreenTab,
    themeEditorTarget,
    setThemeEditorTarget,
    themeEditorScreenType,
    setThemeEditorScreenType,
    showArenaQrModal,
    setShowArenaQrModal,
    savedThemes,
    globalThemeSection,
    setGlobalThemeSection,
    globalThemeId,
    setGlobalThemeId,
    handleArenaThemeChange,
    handleArenaScreenThemeChange,
    handleClearArenaThemeOverride,
    handleClearArenaScreenTheme,
    refreshSavedThemes,
    kioskTheme,
    kioskPreset,
    kioskThemeEditorOpen,
    setKioskThemeEditorOpen,
    applyKioskCustomTheme,
    applyKioskPreset,
    effectivePending,
    effectiveCommitted,
    effectivePendingStart,
    effectiveCommittedStart,
    hasPendingChanges,
  };
}
