/**
 * BPM - Escrime - Settings Modal Component
 * Licensed under GPL-3.0
 */

import React, { useState, useMemo, useId } from 'react';
import { HINT, BOLD, SMALL_BTN, TOGGLE_LABEL } from './settingsModal.styles';
import LanguageSelector from './LanguageSelector';
import ProxySettingsSection from './ProxySettingsSection';
import UpdateAutoStartSetting from './UpdateAutoStartSetting';
import BackupDirSettingsSection from './BackupDirSettingsSection';
import PrivacySettingsSection from './PrivacySettingsSection';
import McpSettingsSection from './McpSettingsSection';
import VenuesSettingsSection from './VenuesSettingsSection';
import { Bell, Hourglass } from 'lucide-react';
// Chargé à la demande : embarque jsPDF, lourd pour le bundle initial
import { InkSavingSettingsSection } from './InkSavingSettingsSection';
import { PrintPendingMatchesSettingsSection } from './PrintPendingMatchesSettingsSection';
import { SalveAnimationSettingsSection } from './SalveAnimationSettingsSection';
import { ClubBirthdayCakeSettingsSection } from './ClubBirthdayCakeSettingsSection';
import { DayAlertSettingsSection } from './DayAlertSettingsSection';
import { LaserSettingsSection } from './LaserSettingsSection';
import { CardCorrectionSettingsSection } from './CardCorrectionSettingsSection';
import { FormulaPreviewSettingsSection } from './FormulaPreviewSettingsSection';
import { DeveloperModeSettingsSection } from './DeveloperModeSettingsSection';
import { MatchDurationsSettingsSection } from './MatchDurationsSettingsSection';
import { RulesProfilesSettingsSection } from './RulesProfilesSettingsSection';
import { StationAccountsSettings, StationServerSettings } from './ClientServerSettingsSection';
import {
  StationAuditSettings,
  StationRolesMatrix,
  StationRolesSettings,
} from './StationRolesSettings';
const PdfTemplateModal = React.lazy(() => import('./PdfTemplateModal'));
import { restartGuidedTour } from './guidedTourFlags';
import { UI_SCALES, normalizeUiScale } from '../services/uiScale';
import { UI_DENSITIES, normalizeUiDensity } from '../services/uiDensity';
import { VisionSettingsSection } from './VisionSettingsSection';
import {
  TIME_FORMATS,
  normalizeTimeFormat,
  saveTimeFormat,
  useTimeFormat,
} from '../services/timeFormat';
import {
  DATE_FORMATS,
  normalizeDateFormat,
  saveDateFormat,
  useDateFormat,
} from '../services/dateFormat';
import { Button } from './common/Button';
import { ReasonButton } from './common/ReasonButton';
import { Icon } from './common/Icon';
import {
  SettingsSectionId,
  SettingsItemId,
  SETTINGS_SECTIONS,
  SECTION_STORAGE_KEY,
  isSettingsItemAvailable,
  loadActiveSection,
  normalizeSearch,
  type SettingsSectionDef,
  TTS_THRESHOLDS,
  type SettingsModalProps,
} from './settingsModal.helpers';
import { readShowScoreAuthor, writeShowScoreAuthor } from '../hooks/useScoreAuthors';
import { useSettingsHandlers } from '../hooks/settingsModal/useSettingsHandlers';
import { useSettingsPreferences } from '../hooks/settingsModal/useSettingsPreferences';
import { usePlatform } from '../platform/PlatformContext';

const SettingsModal: React.FC<SettingsModalProps> = (props: SettingsModalProps) => {
  const uid = useId();
  const settingsPreferences = useSettingsPreferences({ ...props });
  const timeFormat = useTimeFormat();
  const dateFormat = useDateFormat();
  const settingsHandlers = useSettingsHandlers({ ...props, ...settingsPreferences });
  const {
    modalRef,
    t,
    onClose,
    handleSave,
    showPdfEditor,
    setShowPdfEditor,
    settings,
    handleLanguageChange,
    pseudoLocale,
    setPseudoLocale,
    handleThemeChange,
    uiScale,
    handleUiScaleChange,
    uiDensity,
    handleUiDensityChange,
    colorVision,
    handleColorVisionChange,
    contrast,
    handleContrastChange,
    setIsDragging,
    handleDrop,
    fileInputRef,
    isDragging,
    handleFileChange,
    logoError,
    logos,
    logo,
    handleRenameLogo,
    setActiveLogo,
    handleDeleteLogo,
    quickMouseScoring,
    handleQuickMouseScoringChange,
    simplifiedInputMode,
    handleSimplifiedInputModeChange,
    chainedInputMode,
    handleChainedInputModeChange,
    auditLogEnabled,
    handleAuditLogChange,
    confettiDisabled,
    handleConfettiDisabledChange,
    splashEnabled,
    handleSplashEnabledChange,
    updateAutoCheck,
    handleUpdateAutoCheckChange,
    updateDir,
    handleChooseUpdateDir,
    handleResetUpdateDir,
    updateChannel,
    handleUpdateChannelChange,
    handleExportSettings,
    importInputRef,
    handleImportSettings,
    backupStatus,
    webhookUrl,
    handleWebhookUrlChange,
    handleTestWebhook,
    webhookTestStatus,
    webhookTestMessage,
    ttsConfig,
    handleTtsVoiceChange,
    voices,
    handleTtsTestVoice,
    handleTtsRateChange,
    handleTtsThresholdToggle,
  } = { ...props, ...settingsPreferences, ...settingsHandlers };

  // Navigation par section + recherche transversale
  const [showScoreAuthor, setShowScoreAuthor] = useState(readShowScoreAuthor);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(() => loadActiveSection());
  const [query, setQuery] = useState('');
  const normalizedQuery = normalizeSearch(query.trim());
  const searching = normalizedQuery.length > 0;

  // Mise à jour et écran de démarrage : seulement dans l'application de bureau (ADR-0030)
  const desktop = usePlatform().desktop;

  const visibleSections = useMemo(() => {
    const available = (items: SettingsSectionDef['items']) =>
      items.filter(item => isSettingsItemAvailable(item.id, desktop !== undefined));
    if (!searching) {
      const section = SETTINGS_SECTIONS.find(s => s.id === activeSection) ?? SETTINGS_SECTIONS[0];
      return [{ section, items: available(section.items) }];
    }
    return SETTINGS_SECTIONS.map(section => {
      const sectionLabel = t(section.labelKey);
      const items = available(section.items).filter(item =>
        normalizeSearch([sectionLabel, ...item.keys.map(k => t(k))].join(' ')).includes(
          normalizedQuery
        )
      );
      return { section, items };
    }).filter(entry => entry.items.length > 0);
  }, [searching, activeSection, normalizedQuery, t, desktop]);

  const matchCount = (id: SettingsSectionId): number =>
    visibleSections.find(entry => entry.section.id === id)?.items.length ?? 0;

  const selectSection = (id: SettingsSectionId) => {
    setQuery('');
    setActiveSection(id);
    try {
      localStorage.setItem(SECTION_STORAGE_KEY, id);
    } catch {
      /* stockage indisponible */
    }
  };

  const renderItem = (id: SettingsItemId): React.ReactNode => {
    switch (id) {
      case 'language':
        return (
          <>
            <div className="form-group">
              <LanguageSelector
                showLabel={true}
                value={settings.language}
                onLanguageChange={handleLanguageChange}
              />
            </div>
          </>
        );
      case 'pseudo':
        return (
          <>
            <div className="form-group">
              <label className="u-row">
                <input
                  type="checkbox"
                  checked={pseudoLocale}
                  onChange={e => setPseudoLocale(e.target.checked)}
                />
                {t('settings.pseudo_locale')}
              </label>
              <p style={HINT}>{t('settings.pseudo_locale_hint')}</p>
            </div>
          </>
        );
      case 'theme':
        return (
          <>
            <div className="form-group">
              <label htmlFor={`${uid}-theme`}>{t('settings.theme')}</label>
              <select
                id={`${uid}-theme`}
                className="form-input form-select"
                value={settings.theme}
                onChange={e => handleThemeChange(e.target.value as 'default' | 'light' | 'dark')}
              >
                <option value="default">{t('settings.theme_default')}</option>
                <option value="light">{t('settings.theme_light')}</option>
                <option value="dark">{t('settings.theme_dark')}</option>
              </select>
            </div>
          </>
        );
      case 'text_size':
        return (
          <>
            <div className="form-group">
              <label htmlFor="settings-ui-scale">{t('settings.text_size')}</label>
              <select
                id="settings-ui-scale"
                className="form-input form-select"
                value={uiScale}
                onChange={e => handleUiScaleChange(normalizeUiScale(e.target.value))}
              >
                {UI_SCALES.map(scale => (
                  <option key={scale} value={scale}>
                    {Math.round(scale * 100)} %
                  </option>
                ))}
              </select>
            </div>
          </>
        );
      case 'vision':
        return (
          <VisionSettingsSection
            colorVision={colorVision}
            contrast={contrast}
            onColorVisionChange={handleColorVisionChange}
            onContrastChange={handleContrastChange}
          />
        );
      case 'density':
        return (
          <>
            <div className="form-group">
              <label htmlFor="settings-ui-density">{t('settings.density')}</label>
              <select
                id="settings-ui-density"
                className="form-input form-select"
                value={uiDensity}
                onChange={e => handleUiDensityChange(normalizeUiDensity(e.target.value))}
              >
                {UI_DENSITIES.map(d => (
                  <option key={d} value={d}>
                    {t(`settings.density_${d}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="settings-time-format">{t('settings.time_format')}</label>
              <select
                id="settings-time-format"
                className="form-input form-select"
                value={timeFormat}
                onChange={e => saveTimeFormat(normalizeTimeFormat(e.target.value))}
              >
                {TIME_FORMATS.map(f => (
                  <option key={f} value={f}>
                    {t(`settings.time_format_${f}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="settings-date-format">{t('settings.date_format')}</label>
              <select
                id="settings-date-format"
                className="form-input form-select"
                value={dateFormat}
                onChange={e => saveDateFormat(normalizeDateFormat(e.target.value))}
              >
                {DATE_FORMATS.map(f => (
                  <option key={f} value={f}>
                    {t(`settings.date_format_${f}`)}
                  </option>
                ))}
              </select>
            </div>
          </>
        );
      case 'logo':
        return (
          <>
            <div className="form-group">
              <label>{t('settings.logo_title')}</label>
              <p style={HINT}>{t('settings.logo_hint')}</p>
              <div
                onDragOver={e => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: `2px dashed ${isDragging ? 'var(--primary, var(--color-primary))' : 'var(--border, var(--color-border-dark))'}`,
                  borderRadius: '8px',
                  padding: '1rem',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: isDragging ? 'var(--primary-light, #eff6ff)' : 'transparent',
                  transition: 'border-color 0.15s, background 0.15s',
                }}
              >
                <span className="is-fd4b7b">{t('settings.logo_drop')}</span>
                <span className="settings-modal-1">{t('settings.logo_formats')}</span>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="is-f2892a"
                onChange={handleFileChange}
              />
              {logoError && <p className="is-bb6602">{logoError}</p>}
              {logos.length > 0 && (
                <ul aria-label={t('settings.logo_library')} className="logo-library">
                  {logos.map(l => {
                    const isActive = l.data === logo;
                    return (
                      <li key={l.id} className={`logo-library-item${isActive ? ' is-active' : ''}`}>
                        <img src={l.data} alt={l.name} className="logo-library-thumb" />
                        <input
                          type="text"
                          defaultValue={l.name}
                          aria-label={t('settings.logo_name')}
                          maxLength={80}
                          onBlur={e => handleRenameLogo(l.id, e.target.value)}
                          className="logo-library-name"
                        />
                        {isActive ? (
                          <span className="logo-library-active">{t('settings.logo_active')}</span>
                        ) : (
                          <Button
                            type="button"

                            style={SMALL_BTN}
                            onClick={() => setActiveLogo(l.data)}
                          >
                            {t('settings.logo_use')}
                          </Button>
                        )}
                        <Button
                          type="button"

                          style={SMALL_BTN}
                          aria-label={`${t('settings.logo_delete')} ${l.name}`}
                          onClick={() => handleDeleteLogo(l.id)}
                        >
                          {t('settings.logo_delete')}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {logo && (
                <Button className="is-7b69a8" onClick={() => setActiveLogo(null)}>
                  {t('settings.logo_none')}
                </Button>
              )}
            </div>
          </>
        );
      case 'pdf':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.pdf_title')}</label>
              <p style={HINT}>{t('settings.pdf_hint')}</p>
              <Button className="is-af623e" onClick={() => setShowPdfEditor(true)}>
                {t('pdfTemplate.openButton')}
              </Button>
            </div>
            <PrintPendingMatchesSettingsSection />
          </>
        );
      case 'ink_saving':
        return <InkSavingSettingsSection />;
      case 'formula_preview':
        return <FormulaPreviewSettingsSection />;
      case 'developer_mode':
        return <DeveloperModeSettingsSection />;
      case 'tour':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.tour_title')}</label>
              <p style={HINT}>{t('settings.tour_hint')}</p>
              <Button type="button" onClick={restartGuidedTour}>
                {t('settings.tour_restart')}
              </Button>
            </div>
          </>
        );
      case 'score_author':
        return (
          <div className="form-group">
            <label style={BOLD}>{t('settings.score_author_title')}</label>
            <p style={HINT}>{t('settings.score_author_hint')}</p>
            <label className="u-row cursor-pointer">
              <input
                type="checkbox"
                checked={showScoreAuthor}
                onChange={e => {
                  setShowScoreAuthor(e.target.checked);
                  writeShowScoreAuthor(e.target.checked);
                }}
              />
              <span style={TOGGLE_LABEL}>{t('settings.score_author_enable')}</span>
            </label>
          </div>
        );
      case 'quick_mouse':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.quick_mouse_title')}</label>
              <p style={HINT}>{t('settings.quick_mouse_hint')}</p>
              <label className="u-row cursor-pointer">
                <input
                  type="checkbox"
                  checked={quickMouseScoring}
                  onChange={e => handleQuickMouseScoringChange(e.target.checked)}
                />
                <span style={TOGGLE_LABEL}>{t('settings.quick_mouse_enable')}</span>
              </label>
            </div>
          </>
        );
      case 'simplified':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.simplified_title')}</label>
              <p style={HINT}>{t('settings.simplified_hint')}</p>
              <label className="u-row cursor-pointer">
                <input
                  type="radio"
                  name="pool-input-mode"
                  checked={simplifiedInputMode}
                  onChange={e => handleSimplifiedInputModeChange(e.target.checked)}
                />
                <span style={TOGGLE_LABEL}>{t('settings.simplified_enable')}</span>
              </label>
            </div>
            <div className="form-group">
              <label style={BOLD}>{t('settings.chained_title')}</label>
              <p style={HINT}>{t('settings.chained_hint')}</p>
              <label className="u-row cursor-pointer">
                <input
                  type="radio"
                  name="pool-input-mode"
                  checked={chainedInputMode}
                  onChange={e => handleChainedInputModeChange(e.target.checked)}
                />
                <span style={TOGGLE_LABEL}>{t('settings.chained_enable')}</span>
              </label>
            </div>
          </>
        );
      case 'audit':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.audit_title')}</label>
              <p style={HINT}>{t('settings.audit_hint')}</p>
              <label className="u-row cursor-pointer">
                <input
                  type="checkbox"
                  checked={auditLogEnabled}
                  onChange={e => handleAuditLogChange(e.target.checked)}
                />
                <span style={TOGGLE_LABEL}>{t('settings.audit_enable')}</span>
              </label>
            </div>
          </>
        );
      case 'animations':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.animations_title')}</label>
              <p style={HINT}>{t('settings.animations_hint')}</p>
              <label className="u-row cursor-pointer">
                <input
                  type="checkbox"
                  checked={confettiDisabled}
                  onChange={e => handleConfettiDisabledChange(e.target.checked)}
                />
                <span style={TOGGLE_LABEL}>{t('settings.animations_disable')}</span>
              </label>
            </div>
            {desktop && (
              <div className="form-group">
                <label style={BOLD}>{t('settings.splash_title')}</label>
                <p style={HINT}>{t('settings.splash_hint')}</p>
                <label className="u-row cursor-pointer">
                  <input
                    type="checkbox"
                    checked={splashEnabled}
                    onChange={e => handleSplashEnabledChange(e.target.checked)}
                  />
                  <span style={TOGGLE_LABEL}>{t('settings.splash_enable')}</span>
                </label>
              </div>
            )}
          </>
        );
      case 'updates':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.updates_title')}</label>
              <p style={HINT}>{t('settings.updates_hint')}</p>
              <label className="u-row cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateAutoCheck}
                  onChange={e => handleUpdateAutoCheckChange(e.target.checked)}
                />
                <span style={TOGGLE_LABEL}>{t('settings.updates_enable')}</span>
              </label>
            </div>
            <UpdateAutoStartSetting autoCheckEnabled={updateAutoCheck} />
            {updateDir && (
              <div className="form-group">
                <label style={BOLD}>{t('settings.updates_dir')}</label>
                <p style={HINT}>{t('settings.updates_dir_hint')}</p>
                <p style={HINT} data-testid="update-dir-current">
                  {updateDir.dir}
                  {updateDir.isDefault ? ` (${t('settings.updates_dir_default')})` : ''}
                </p>
                <div className="u-row">
                  <Button
                    type="button"

                    onClick={handleChooseUpdateDir}
                  >
                    {t('settings.updates_dir_choose')}
                  </Button>
                  {!updateDir.isDefault && (
                    <Button
                      type="button"

                      onClick={handleResetUpdateDir}
                    >
                      {t('settings.updates_dir_reset')}
                    </Button>
                  )}
                </div>
              </div>
            )}
            {updateChannel && (
              <div className="form-group">
                <label htmlFor="update-channel" style={BOLD}>
                  {t('settings.updates_channel')}
                </label>
                <p style={HINT}>{t('settings.updates_channel_hint')}</p>
                <select
                  id="update-channel"
                  className="form-input form-select"
                  value={updateChannel}
                  onChange={e => handleUpdateChannelChange(e.target.value as 'stable' | 'dev')}
                >
                  <option value="stable">{t('settings.updates_channel_stable')}</option>
                  <option value="dev">{t('settings.updates_channel_dev')}</option>
                </select>
              </div>
            )}
          </>
        );
      case 'proxy':
        return <ProxySettingsSection />;
      case 'mcp':
        return <McpSettingsSection />;
      case 'privacy_network':
      case 'privacy_retention':
      case 'privacy_person':
      case 'privacy_bpm':
        return <PrivacySettingsSection item={id} />;
      case 'venues':
        return <VenuesSettingsSection />;
      case 'rules_profiles':
        return <RulesProfilesSettingsSection />;
      case 'match_durations':
        return <MatchDurationsSettingsSection />;
      case 'salve_animation':
        return <SalveAnimationSettingsSection />;
      case 'birthday_cake':
        return <ClubBirthdayCakeSettingsSection />;
      case 'card_correction':
        return <CardCorrectionSettingsSection />;
      case 'day_alert':
        return <DayAlertSettingsSection />;
      case 'laser_counter_attack':
      case 'laser_salve':
      case 'laser_counter_attack_competition':
      case 'laser_salve_competition':
        return <LaserSettingsSection item={id} />;
      case 'station_server':
        return <StationServerSettings />;
      case 'station_accounts':
        return (
          <>
            <StationAccountsSettings />
            <StationRolesSettings />
            <StationRolesMatrix />
            <StationAuditSettings />
          </>
        );
      case 'backup_dir':
        return <BackupDirSettingsSection />;
      case 'backup':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.backup_title')}</label>
              <p style={HINT}>{t('settings.backup_hint')}</p>
              <div className="u-row">
                <Button type="button" onClick={handleExportSettings}>
                  {t('settings.backup_export')}
                </Button>
                <Button
                  type="button"

                  onClick={() => importInputRef.current?.click()}
                >
                  {t('settings.backup_import')}
                </Button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  data-testid="settings-import-input"
                  onChange={handleImportSettings}
                />
              </div>
              {backupStatus && (
                <p
                  role="status"
                  style={HINT}
                  className={backupStatus.ok ? undefined : 'form-error'}
                >
                  {backupStatus.msg}
                </p>
              )}
            </div>
          </>
        );
      case 'webhook':
        return (
          <>
            <div className="form-group">
              <label style={BOLD} htmlFor={`${uid}-webhook`}>
                {t('settings.webhook_title')}
              </label>
              <p style={HINT}>{t('settings.webhook_hint')}</p>
              <p style={HINT}>{t('privacy.export_warning')}</p>
              <input
                id={`${uid}-webhook`}
                type="url"
                className="form-input mb-2"
                placeholder="https://hooks.slack.com/services/..."
                value={webhookUrl}
                onChange={e => handleWebhookUrlChange(e.target.value)}
              />
              <div className="u-row">
                <Button
                  style={SMALL_BTN}
                  onClick={handleTestWebhook}
                  disabled={webhookTestStatus === 'testing'}
                  disabledReason={!webhookUrl.trim() && t('disabledReason.url_required')}
                >
                  {webhookTestStatus === 'testing' ? (
                    <>
                      <Icon icon={Hourglass} /> {t('settings.webhook_testing')}
                    </>
                  ) : (
                    <>
                      <Icon icon={Bell} /> {t('settings.webhook_test')}
                    </>
                  )}
                </Button>
                {webhookUrl && (
                  <Button style={SMALL_BTN} onClick={() => handleWebhookUrlChange('')}>
                    {t('settings.webhook_remove')}
                  </Button>
                )}
              </div>
              {webhookTestMessage && (
                <p
                  style={{
                    fontSize: '0.8rem',
                    marginTop: '0.35rem',
                    color:
                      webhookTestStatus === 'success'
                        ? 'var(--success, #16a34a)'
                        : 'var(--danger, #ef4444)',
                  }}
                >
                  {webhookTestMessage}
                </p>
              )}
            </div>
          </>
        );
      case 'tts':
        return (
          <>
            <div className="form-group">
              <label style={BOLD}>{t('settings.tts_title')}</label>
              <p style={HINT}>{t('settings.tts_hint')}</p>

              <label className="is-933a8e" htmlFor={`${uid}-tts-voice`}>
                {t('settings.tts_voice')}
              </label>
              <div className="is-98cce7">
                <select
                  id={`${uid}-tts-voice`}
                  className="form-input form-select flex-1"
                  value={ttsConfig.voiceName ?? ''}
                  onChange={e => handleTtsVoiceChange(e.target.value)}
                >
                  <option value="">{t('settings.tts_voice_default')}</option>
                  {voices.map(v => (
                    <option key={v.name} value={v.name}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
                <Button style={SMALL_BTN} onClick={handleTtsTestVoice}>
                  {t('settings.tts_test')}
                </Button>
              </div>

              <label className="is-933a8e">
                {t('settings.tts_rate', { rate: ttsConfig.rate.toFixed(1) })}
              </label>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.1"
                value={ttsConfig.rate}
                onChange={e => handleTtsRateChange(parseFloat(e.target.value))}
                className="is-f9549b"
              />

              <label className="is-fb413b">{t('settings.tts_milestones')}</label>
              <div className="is-2b393c">
                {TTS_THRESHOLDS.map(({ key, label }) => (
                  <label key={key} className="u-row cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ttsConfig.announce[key] !== false}
                      onChange={e => handleTtsThresholdToggle(key, e.target.checked)}
                    />
                    <span style={TOGGLE_LABEL}>{t(label)}</span>
                  </label>
                ))}
              </div>
            </div>
          </>
        );
    }
  };

  return (
    <>
      {/* Clic extérieur sans effet : fermeture via ✕ / Échap (#1033) */}
      <div className="modal-overlay">
        <div
          ref={modalRef}
          className="modal settings-modal"
          onClick={e => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-header">
            <h2 className="modal-title">{t('settings.title')}</h2>
            <button className="btn-close" onClick={onClose} aria-label={t('common.close')}>
              &times;
            </button>
          </div>

          <div className="modal-body settings-body">
            <input
              type="search"
              className="form-input settings-search"
              placeholder={t('settings.search_placeholder')}
              aria-label={t('settings.search_placeholder')}
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            <div className="settings-layout">
              <nav className="settings-nav" role="tablist" aria-orientation="vertical">
                {SETTINGS_SECTIONS.map(section => {
                  const count = matchCount(section.id);
                  const selected = !searching && section.id === activeSection;
                  return (
                    <ReasonButton
                      key={section.id}
                      role="tab"
                      aria-selected={selected}
                      className={`settings-nav-item${selected ? ' is-active' : ''}`}
                      disabledReason={searching && count === 0 && t('disabledReason.no_match')}
                      onClick={() => selectSection(section.id)}
                    >
                      <section.icon size={16} aria-hidden="true" />
                      <span className="settings-nav-label">{t(section.labelKey)}</span>
                      {searching && count > 0 && (
                        <span className="settings-nav-count">{count}</span>
                      )}
                    </ReasonButton>
                  );
                })}
              </nav>
              <div className="settings-panel" role="tabpanel">
                {visibleSections.length === 0 && (
                  <p className="settings-empty">{t('settings.search_empty')}</p>
                )}
                {visibleSections.map(({ section, items }) => (
                  <section key={section.id} className="settings-section">
                    <h3 className="settings-section-title">
                      <section.icon size={16} aria-hidden="true" /> {t(section.labelKey)}
                    </h3>
                    {items.map(item => (
                      <div key={item.id} className="settings-item">
                        {renderItem(item.id)}
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <Button onClick={onClose}>{t('actions.cancel')}</Button>
            <Button variant="primary" onClick={handleSave}>
              {t('settings.save')}
            </Button>
          </div>
        </div>
      </div>
      {showPdfEditor && (
        <React.Suspense fallback={null}>
          <PdfTemplateModal onClose={() => setShowPdfEditor(false)} />
        </React.Suspense>
      )}
    </>
  );
};

export default React.memo(SettingsModal);
