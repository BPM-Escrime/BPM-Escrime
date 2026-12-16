/**
 * BPM - Escrime - Gestionnaires de la fenêtre de paramètres : logos, webhook, préférences, sauvegarde et import
 * Licensed under GPL-3.0
 */

import React, { useState, useRef, useCallback } from 'react';
import type { Language } from '../../contexts/TranslationContext';
import { isConfettiDisabled } from '../../components/Confetti';
import { logger, LogCategory } from '@shared/services/logger';
import { isWebhookUrlSafe } from '@shared/services/notificationService';
import { loadUiScale, saveUiScale, type UiScale } from '../../services/uiScale';
import { loadUiDensity, saveUiDensity, type UiDensity } from '../../services/uiDensity';
import {
  loadColorVision,
  loadContrast,
  saveColorVision,
  saveContrast,
  type ColorVision,
  type Contrast,
} from '../../services/displayVision';
import { reloadTimeFormat } from '../../services/timeFormat';
import { reloadDateFormat } from '../../services/dateFormat';
import {
  LOGO_LIBRARY_MAX,
  type LogoEntry,
  loadLogoLibrary,
  saveLogoLibraryLocal,
  ensureActiveInLibrary,
  addLogo,
  renameLogo,
  removeLogo,
  newLogoId,
  logoNameFromFile,
} from '../../services/logoLibrary';
import {
  buildSettingsExport,
  parseSettingsImport,
  applySettingsValues,
  settingsExportFileName,
} from '../../services/settingsTransfer';
import { usePdfTemplateStore } from '../../../features/pdfTemplates/hooks/usePdfTemplateStore';
import {
  loadTtsConfig,
  resizeLogo,
  readInputModes,
  type SettingsModalProps,
} from '../../components/settingsModal.helpers';
import { useSettingsPreferences } from './useSettingsPreferences';
import { useRemoteApi } from '../../api/remoteApi';
import { stationAvailable, useStationApi } from '../../api/stationApi';
import { getPref, setPref, safeStorage } from '../../services/preferences';
import { usePlatform } from '../../platform/PlatformContext';

type Ctx = SettingsModalProps & ReturnType<typeof useSettingsPreferences>;

/** Gestionnaires de la fenêtre de paramètres : logos, webhook, préférences, sauvegarde et import (extrait de SettingsModal, #1599) */
export function useSettingsHandlers(ctx: Ctx) {
  const remote = useRemoteApi();
  const station = useStationApi();
  const desktop = usePlatform().desktop;
  const {
    setLogo,
    setLogos,
    setLogoError,
    logos,
    t,
    setIsDragging,
    logo,
    setWebhookUrl,
    setWebhookTestStatus,
    webhookUrl,
    setWebhookTestMessage,
    setAuditLogEnabled,
    setQuickMouseScoring,
    setConfettiDisabled,
    setSplashEnabledState,
    setUpdateAutoCheck,
    setUpdateDir,
    updateChannel,
    setUpdateChannel,
    setUiScale,
    setUiDensity,
    setColorVision,
    setContrast,
    setSimplifiedInputMode,
    setChainedInputMode,
    persistTtsConfig,
    changeLanguage,
    changeTheme,
    setSettings,
    settings,
    language,
    theme,
    onSave,
    onClose,
  } = ctx;

  // Logo actif : copie locale (PDF) + paramètre du poste en base et serveurs distants (setRemoteLogo)
  const setActiveLogo = useCallback(
    (data: string | null) => {
      setLogo(data);
      setPref('logo', data);
      void remote.updateLogo(data).then(res => {
        if (!res.success) {
          logger.warn(LogCategory.NETWORK, `Échec mise à jour logo remote : ${res.error ?? ''}`);
        }
      });
    },
    [remote]
  );

  // Bibliothèque : copie locale + bibliothèque du poste (updateLogoLibrary, docs/adr/0022)
  const persistLogos = useCallback(
    (next: LogoEntry[]) => {
      setLogos(next);
      saveLogoLibraryLocal(next);
      if (!stationAvailable()) return;
      station.logos.save(next).catch((err: unknown) => {
        logger.warn(
          LogCategory.UI,
          'Bibliothèque de logos non enregistrée',
          err instanceof Error ? err : undefined
        );
      });
    },
    [setLogos, station]
  );

  const applyLogo = useCallback(
    async (file: File) => {
      setLogoError(null);
      if (logos.length >= LOGO_LIBRARY_MAX) {
        setLogoError(t('settings.logo_limit', { max: LOGO_LIBRARY_MAX }));
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setLogoError('Image trop grande (max 5 Mo)');
        return;
      }
      if (!file.type.startsWith('image/')) {
        setLogoError('Fichier non supporté — choisissez une image');
        return;
      }
      try {
        const base64 = await resizeLogo(file);
        persistLogos(
          addLogo(logos, { id: newLogoId(), name: logoNameFromFile(file.name), data: base64 })
        );
        setActiveLogo(base64);
      } catch {
        setLogoError("Impossible de lire l'image");
      }
    },
    [logos, persistLogos, setActiveLogo, t]
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) applyLogo(file);
    e.target.value = '';
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) applyLogo(file);
    },
    [applyLogo]
  );

  const handleDeleteLogo = (id: string) => {
    const res = removeLogo(logos, id, logo);
    persistLogos(res.list);
    if (res.nextActive !== logo) setActiveLogo(res.nextActive);
  };

  const handleRenameLogo = (id: string, name: string) => {
    persistLogos(renameLogo(logos, id, name));
  };

  const handleWebhookUrlChange = (url: string) => {
    setWebhookUrl(url);
    setWebhookTestStatus('idle');
    setPref('webhookUrl', url);
    // Synchronise l'URL vers tous les serveurs distants actifs
    void remote.setWebhookUrl(url || null);
  };

  const handleTestWebhook = async () => {
    if (!webhookUrl.trim()) return;
    if (!isWebhookUrlSafe(webhookUrl)) {
      setWebhookTestStatus('error');
      setWebhookTestMessage(t('settings.webhook_invalid'));
      return;
    }
    setWebhookTestStatus('testing');
    setWebhookTestMessage('');
    try {
      // Envoi côté main : la CSP du renderer bloque les hôtes externes (#1269)
      const res = await remote.testWebhook(webhookUrl.trim());
      if (!res?.success) throw new Error(res?.error ?? 'failed');
      setWebhookTestStatus('success');
      setWebhookTestMessage(t('settings.webhook_success'));
    } catch (e) {
      setWebhookTestStatus('error');
      const detail =
        e instanceof Error && e.message.startsWith('http_') ? ` (HTTP ${e.message.slice(5)})` : '';
      setWebhookTestMessage(t('settings.webhook_failed') + detail);
    }
  };

  const handleAuditLogChange = (enabled: boolean) => {
    setAuditLogEnabled(enabled);
    setPref('auditLog', enabled);
  };

  const handleQuickMouseScoringChange = (enabled: boolean) => {
    setQuickMouseScoring(enabled);
    setPref('quickMouseScoring', enabled);
  };

  const handleConfettiDisabledChange = (disabled: boolean) => {
    setConfettiDisabled(disabled);
    setPref('confettiDisabled', disabled);
  };

  const handleSplashEnabledChange = (enabled: boolean) => {
    setSplashEnabledState(enabled);
    desktop?.setSplashEnabled(enabled).catch(() => {
      setSplashEnabledState(!enabled);
    });
  };

  const handleUpdateAutoCheckChange = (enabled: boolean) => {
    setUpdateAutoCheck(enabled);
    desktop?.updater.setAutoCheck(enabled).catch(() => {
      setUpdateAutoCheck(!enabled);
    });
  };

  const handleChooseUpdateDir = () => {
    desktop?.updater
      .chooseDownloadDir()
      .then(r => {
        if (r.success && r.dir) setUpdateDir({ dir: r.dir, isDefault: false });
      })
      .catch(() => {
        // annulé / indisponible
      });
  };

  const handleResetUpdateDir = () => {
    desktop?.updater
      .resetDownloadDir()
      .then(r => {
        if (r.success && r.dir) setUpdateDir({ dir: r.dir, isDefault: true });
      })
      .catch(() => {
        // indisponible
      });
  };

  const handleUpdateChannelChange = (channel: 'stable' | 'dev') => {
    const previous = updateChannel;
    setUpdateChannel(channel);
    desktop?.updater.setChannel(channel).catch(() => {
      setUpdateChannel(previous);
    });
  };

  // Taille du texte : appliquée et enregistrée immédiatement (#1156)
  const handleUiScaleChange = (scale: UiScale) => {
    setUiScale(scale);
    saveUiScale(scale);
  };

  // Densité d'affichage : appliquée et enregistrée immédiatement (#1541)
  const handleUiDensityChange = (density: UiDensity) => {
    setUiDensity(density);
    saveUiDensity(density);
  };

  // Vision des couleurs et contraste : appliqués et enregistrés immédiatement (#2472)
  const handleColorVisionChange = (value: ColorVision) => {
    setColorVision(value);
    saveColorVision(value);
  };

  const handleContrastChange = (value: Contrast) => {
    setContrast(value);
    saveContrast(value);
  };

  // Saisie simplifiée et enchaînée s'excluent : activer l'une désactive l'autre
  const handleSimplifiedInputModeChange = (enabled: boolean) => {
    setSimplifiedInputMode(enabled);
    setChainedInputMode(!enabled);
    setPref('simplifiedInput', enabled);
    setPref('chainedInput', !enabled);
  };

  const handleChainedInputModeChange = (enabled: boolean) => {
    setChainedInputMode(enabled);
    setSimplifiedInputMode(!enabled);
    setPref('chainedInput', enabled);
    setPref('simplifiedInput', !enabled);
  };

  // Export / import JSON des paramètres (logos inclus)
  const importInputRef = useRef<HTMLInputElement>(null);
  const [backupStatus, setBackupStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleExportSettings = () => {
    const now = new Date();
    const blob = new Blob([JSON.stringify(buildSettingsExport(safeStorage, now), null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = settingsExportFileName(now);
    a.click();
    URL.revokeObjectURL(url);
    setBackupStatus({ ok: true, msg: t('settings.backup_exported') });
  };

  const handleImportSettings = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const values = parseSettingsImport(await file.text());
      applySettingsValues(values);
      // Rafraîchit l'état local + propage (main, serveurs distants)
      if (values['bellepoule-logos'] !== undefined) {
        persistLogos(ensureActiveInLibrary(loadLogoLibrary(), getPref('logo')));
      }
      if (values['bellepoule-logo'] !== undefined) setActiveLogo(values['bellepoule-logo']);
      if (values['bellepoule-tts-config'] !== undefined) persistTtsConfig(loadTtsConfig());
      if (values['bellepoule-webhook-url'] !== undefined)
        handleWebhookUrlChange(values['bellepoule-webhook-url']);
      setAuditLogEnabled(getPref('auditLog'));
      setQuickMouseScoring(getPref('quickMouseScoring'));
      const inputModes = readInputModes(safeStorage);
      setSimplifiedInputMode(inputModes.simplified);
      setChainedInputMode(inputModes.chained);
      setConfettiDisabled(isConfettiDisabled());
      handleUiScaleChange(loadUiScale());
      handleUiDensityChange(loadUiDensity());
      handleColorVisionChange(loadColorVision());
      handleContrastChange(loadContrast());
      reloadTimeFormat();
      reloadDateFormat();
      if (values['bellepoule-pdf-templates'] !== undefined)
        await usePdfTemplateStore.persist?.rehydrate?.();
      const lang = values['bellepoule-language'] as Language | undefined;
      const th = values['bellepoule-theme'] as 'default' | 'light' | 'dark' | undefined;
      if (lang) changeLanguage(lang);
      if (th) changeTheme(th);
      setSettings(prev => ({
        ...prev,
        ...(lang ? { language: lang } : {}),
        ...(th ? { theme: th } : {}),
      }));
      setBackupStatus({
        ok: true,
        msg: t('settings.backup_imported', { count: Object.keys(values).length }),
      });
    } catch {
      setBackupStatus({ ok: false, msg: t('settings.backup_invalid') });
    }
  };

  const handleSave = () => {
    if (settings.language !== language) {
      changeLanguage(settings.language);
    }
    if (settings.theme !== theme) {
      changeTheme(settings.theme);
    }
    onSave(settings);
    onClose();
  };

  return {
    setActiveLogo,
    handleFileChange,
    handleDrop,
    handleDeleteLogo,
    handleRenameLogo,
    handleWebhookUrlChange,
    handleTestWebhook,
    handleAuditLogChange,
    handleQuickMouseScoringChange,
    handleConfettiDisabledChange,
    handleSplashEnabledChange,
    handleUpdateAutoCheckChange,
    handleChooseUpdateDir,
    handleResetUpdateDir,
    handleUpdateChannelChange,
    handleUiScaleChange,
    handleUiDensityChange,
    handleColorVisionChange,
    handleContrastChange,
    handleSimplifiedInputModeChange,
    handleChainedInputModeChange,
    importInputRef,
    backupStatus,
    handleExportSettings,
    handleImportSettings,
    handleSave,
  };
}
