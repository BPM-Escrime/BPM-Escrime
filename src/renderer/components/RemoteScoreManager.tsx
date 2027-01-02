/**
 * BPM - Escrime - Remote Score Management Component
 * Interface for managing remote score entry
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Icon } from './common/Icon';
import { Pencil, Zap } from 'lucide-react';
import { createPortal } from 'react-dom';
// qrcode chargé à la demande (génération du QR uniquement à l'affichage)
import ThemeEditor from './ThemeEditor';
import { getBuiltinThemeOptions } from './remote/builtinThemes';
import { OBSOverlayConfig } from './OBSOverlayConfig';
import { OrgNotePanel } from './remote/OrgNotePanel';
import { ConnectedScreensPanel } from './remote/ConnectedScreensPanel';
import { ipcErrorText } from '../services/ipcError';
import { DisplayOptionsPanel } from './remote/DisplayOptionsPanel';
import { UrlCopyRow } from './remote/UrlCopyRow';
import { DtViewPanel } from './remote/DtViewPanel';
import { JuryAccessPanel } from './remote/JuryAccessPanel';
import { useIsArtistic } from '../hooks/useArtisticState';
import RemoteViewModeTabs from './remote/RemoteViewModeTabs';
import { RSM_STYLES } from './remote/rsmStyles';
import { StripPlanCard } from './remote/StripPlanCard';
import { type KioskPreset } from '../hooks/useKioskTheme';
import { Button } from './common/Button';
import { RemoteScoreManagerProps } from './remote/remoteScoreManagerShared';
import { useRemoteServerActions } from '../hooks/remoteScoreManager/useRemoteServerActions';
import { useRemoteServerState } from '../hooks/remoteScoreManager/useRemoteServerState';
import { RemoteArenaGrid } from './remote/RemoteArenaGrid';
import { RemoteHeaderSection } from './remote/RemoteHeaderSection';
import { StripDevicesCard } from './remote/StripDevicesCard';
import { useRemoteFolds, RemoteFoldAllButton, type RemoteSectionId } from './remote/RemoteFold';
import { useRemoteApi } from '../api/remoteApi';

/** Volets affichés selon le mode (même conditions que le rendu ci-dessous) */
export function visibleSections(isExpert: boolean, trainerEnabled: boolean): RemoteSectionId[] {
  const ids: RemoteSectionId[] = ['strips', 'kiosk'];
  if (isExpert) ids.push('orgNote');
  ids.push('globalTheme');
  if (isExpert) ids.push('displayOptions', 'overlay', 'checkin', 'dtView');
  if (trainerEnabled) ids.push('trainer');
  if (isExpert) ids.push('lobby');
  ids.push('screens');
  return ids;
}

const RemoteScoreManager: React.FC<RemoteScoreManagerProps> = (props: RemoteScoreManagerProps) => {
  const remote = useRemoteApi();
  const pwdFieldId = React.useId();
  const remoteServerState = useRemoteServerState({ ...props });
  const remoteServerActions = useRemoteServerActions({ ...props, ...remoteServerState });
  const {
    mode,
    setMode,
    t,
    isExpert,
    serverUrl,
    publicDisplayUrl,
    competition,
    remotePort,
    handlePortChange,
    isLoading,
    arenaCount,
    stripStart,
    stripCountControls,
    effectiveCommittedStart,
    effectiveCommitted,
    showPhotos,
    setShowPhotos,
    multiAccess,
    setMultiAccess,
    cardAnnounce,
    setCardAnnounce,
    commonArenaPassword,
    setCommonArenaPassword,
    handleApplyCommonPassword,
    arenaThemes,
    savedThemes,
    handleArenaThemeChange,
    setThemeEditorTarget,
    handleArenaScreenThemeChange,
    copyToClipboard,
    copiedIndex,
    setActiveQR,
    globalThemeSection,
    setGlobalThemeSection,
    setGlobalThemeId,
    globalThemeId,
    handleGlobalThemeApply,
    applyThemeToAllScreens,
    displayTheme,
    setDisplayTheme,
    arenaWallpaper,
    setArenaWallpaper,
    kioskViews,
    setKioskViews,
    kioskTheme,
    kioskPreset,
    applyKioskPreset,
    setKioskThemeEditorOpen,
    kioskUrl,
    checkinUrl,
    checkinPassword,
    setCheckinPassword,
    applyCheckinPassword,
    trainerEnabled,
    trainerUrl,
    trainerPassword,
    setTrainerPassword,
    applyTrainerPassword,
    exportTrainerComments,
    lobbyUrl,
    isRemoteActive,
    themeEditorTarget,
    themeEditorScreenType,
    showToast,
    refreshSavedThemes,
    kioskThemeEditorOpen,
    applyKioskCustomTheme,
    activeQR,
    qrDataUrl,
    isVisible,
    selectedInterface,
    networkInterfaces,
    useHttps,
    publicDisplay,
    setSelectedInterface,
    setUseHttps,
    setPublicDisplay,
    onStartRemote,
  } = { ...props, ...remoteServerState, ...remoteServerActions };
  const ctx = { ...props, ...remoteServerState, ...remoteServerActions };
  // Générateur de thème global (toutes les pistes, type d'écran choisi : public, arbitre…)
  const [globalThemeEditorOpen, setGlobalThemeEditorOpen] = React.useState(false);
  // Éditeur : « Toutes sources » → affichage piste (#1795)
  const editorSection = globalThemeSection === 'all' ? 'arena' : globalThemeSection;
  // Volets dépliables par section (état replié mémorisé localement)
  const { fold, collapsed, setAll } = useRemoteFolds();
  // Épreuve artistique : accès des juges par code (ADR-0098)
  const isArtistic = useIsArtistic(competition.id) === true;
  const artisticScreenUrl = `${serverUrl}/competition/${competition.id}/ecran`;

  // Tous les hooks ont été appelés — retour null si l'onglet n'est pas visible
  if (!isVisible) return null;

  if (!isRemoteActive) {
    const portValid = remotePort >= 1 && remotePort <= 65535 && !isNaN(remotePort);
    const previewHost =
      selectedInterface === '0.0.0.0'
        ? (networkInterfaces.find(i => i.address !== '0.0.0.0')?.address ?? 'localhost')
        : selectedInterface;
    const networkPreview = `${useHttps ? 'https' : 'http'}://${previewHost}:${remotePort}`;

    return (
      <div className="remote-score-manager">
        <div className="rsm-inactive">
          {/* Hero */}
          <div className="rsm-hero">
            <span className="rsm-status-dot rsm-status-dot--off" />
            <div>
              <h3 className="rsm-hero-title">{t('remote.inactive_title')}</h3>
              <p className="rsm-hero-desc">{t('rsm.inactive_desc')}</p>
            </div>
          </div>

          {/* Sections grid */}
          <div className="rsm-sections">
            {/* Pistes */}
            <div className="rsm-section">
              <div className="rsm-section-label">{t('rsm.section_strips')}</div>
              <div className="rsm-strip-row">{stripCountControls}</div>
              <StripPlanCard start={effectiveCommittedStart} end={effectiveCommitted} />
            </div>

            {/* Réseau : à droite de la carte Pistes (#1414) */}
            <div className="rsm-section">
              <div className="rsm-section-label">{t('rsm.section_network')}</div>
              <div className="rsm-network-grid">
                <select
                  id="remote-interface"
                  aria-label={t('rsm.section_network')}
                  value={selectedInterface}
                  onChange={e => {
                    setSelectedInterface(e.target.value);
                    localStorage.setItem('bellepoule-remote-interface', e.target.value);
                  }}
                  disabled={isLoading}
                >
                  {networkInterfaces.map(iface => (
                    <option key={iface.address} value={iface.address}>
                      {iface.name}
                    </option>
                  ))}
                </select>
                <input
                  id="remote-port"
                  aria-label={t('rsm.port')}
                  type="number"
                  min={1}
                  max={65535}
                  value={remotePort}
                  onChange={e => handlePortChange(parseInt(e.target.value, 10))}
                  className={portValid ? '' : 'rsm-input-error'}
                  disabled={isLoading}
                />
              </div>
              {!portValid && <div className="rsm-port-error">{t('rsm.port_invalid')}</div>}
              <label className="remote-score-manager-1">
                <input
                  type="checkbox"
                  checked={useHttps}
                  onChange={e => {
                    setUseHttps(e.target.checked);
                    localStorage.setItem('bellepoule-remote-https', String(e.target.checked));
                  }}
                  disabled={isLoading}
                />
                {t('rsm.enable_https')}
              </label>
              <label className="remote-score-manager-1">
                <input
                  type="checkbox"
                  checked={publicDisplay}
                  onChange={e => {
                    setPublicDisplay(e.target.checked);
                    localStorage.setItem(
                      'bellepoule-remote-public-display',
                      String(e.target.checked)
                    );
                  }}
                  disabled={isLoading}
                />
                {t('rsm.public_display', { port: remotePort + 1000 })}
              </label>
              {useHttps ? (
                <div className="remote-score-manager-2">{t('rsm.https_hint')}</div>
              ) : (
                <div role="alert" style={RSM_STYLES.httpWarning}>
                  {t('rsm.http_warning')}
                </div>
              )}
              <span className="rsm-network-preview">{networkPreview}</span>
            </div>
          </div>

          {/* Appareils des pistes de l'épreuve : dès qu'un pilote tourne, sans saisie distante */}
          <StripDevicesCard competitionId={competition.id} start={stripStart} end={arenaCount} />

          {/* CTA */}
          <button
            className="rsm-start-btn"
            data-tour="start-remote"
            onClick={onStartRemote}
            disabled={!portValid || isLoading}
          >
            {isLoading ? <span className="rsm-spinner" /> : <Icon icon={Zap} />}
            {t('rsm.start')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="remote-score-manager">
      <div className="rsm-mode-bar">
        <RemoteViewModeTabs mode={mode} onChange={setMode} />
        <RemoteFoldAllButton
          ids={visibleSections(isExpert, trainerEnabled)}
          collapsed={collapsed}
          onSetAll={setAll}
        />
      </div>
      <RemoteHeaderSection ctx={ctx} />

      <div className="arena-urls-section">
        {fold('strips')(
          <>
            {/* Pistes et options : deux cartes sur une ligne, comme l'écran d'attente (#1006) */}
            <div className="rsm-sections">
              <div className="rsm-section">
                <div className="rsm-section-label">
                  {t('rsm.strips_n', { count: arenaCount - stripStart + 1 })}
                </div>
                <div className="rsm-strip-row">{stripCountControls}</div>
                <StripPlanCard start={effectiveCommittedStart} end={effectiveCommitted} />
              </div>
              <div className="rsm-section">
                <div className="rsm-section-label">{t('rsm.section_display')}</div>
                <label className="rsm-toggle-row">
                  <input
                    type="checkbox"
                    checked={showPhotos}
                    onChange={async e => {
                      setShowPhotos(e.target.checked);
                      await remote.updateShowPhotos(competition.id, e.target.checked);
                    }}
                  />
                  {t('rsm.show_photos_long')}
                </label>
                <label className="rsm-toggle-row">
                  <input
                    type="checkbox"
                    checked={cardAnnounce}
                    onChange={async e => {
                      setCardAnnounce(e.target.checked);
                      await remote.updateCardAnnounce(competition.id, e.target.checked);
                    }}
                  />
                  {t('rsm.card_announce_long')}
                </label>
              </div>
            </div>
            {/* MDP Pistes et accès multi-points : sous les cartes Pistes et Affichage (#2921) */}
            <div className="rsm-pwd-row">
              <div className="rsm-pwd-card">
                <span className="rsm-pwd-label">{t('rsm.common_pwd')}</span>
                <input
                  type="password"
                  className="arena-password-input rsm-pwd-input"
                  placeholder={t('rsm.common_pwd_placeholder')}
                  title={t('rsm.common_pwd_placeholder')}
                  value={commonArenaPassword}
                  onChange={e => setCommonArenaPassword(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleApplyCommonPassword();
                  }}
                />
                <button
                  className="btn-copy"
                  title={t('rsm.apply_all_strips')}
                  onClick={handleApplyCommonPassword}
                >
                  ✓
                </button>
              </div>
              <button
                type="button"
                className={`rsm-pwd-card rsm-multi-access${multiAccess ? ' active' : ''}`}
                aria-pressed={multiAccess}
                title={t('rsm.multi_access_hint')}
                onClick={async () => {
                  const value = !multiAccess;
                  setMultiAccess(value);
                  await remote.updateMultiAccess(competition.id, value);
                }}
              >
                {t('rsm.multi_access')}
              </button>
            </div>

            {/* Appareils des pistes de l'épreuve (pilote Cyrano ou OPP2 démarré) */}
            <StripDevicesCard competitionId={competition.id} start={stripStart} end={arenaCount} />

            <RemoteArenaGrid ctx={ctx} />
          </>
        )}

        {fold('kiosk')(
          <div className="arena-url-card" style={RSM_STYLES.kioskCard}>
            <div className="arena-url-header u-row-between">
              <strong>{t('rsm.kiosk_card')}</strong>
              <div className="remote-score-manager-3">
                <select
                  className="form-input remote-score-manager-4"
                  value={kioskTheme ? '' : kioskPreset}
                  onChange={e => applyKioskPreset(e.target.value as KioskPreset)}
                  title={t('rsm.kiosk_look')}
                  aria-label={t('rsm.kiosk_look')}
                >
                  {kioskTheme && <option value="">{t('rsm.custom')}</option>}
                  <option value="default">{t('rsm.opt_dark')}</option>
                  <option value="neon">{t('rsm.opt_neon')}</option>
                  <option value="light">{t('rsm.opt_light')}</option>
                </select>
                <button
                  title={t('rsm.kiosk_custom_theme')}
                  className={`arena-theme-btn ${kioskTheme ? 'active' : ''}`}
                  onClick={() => setKioskThemeEditorOpen(true)}
                >
                  {t('rsm.theme_btn')}
                </button>
              </div>
            </div>
            <UrlCopyRow
              url={kioskUrl}
              id={999}
              copiedIndex={copiedIndex}
              onCopy={copyToClipboard}
              onQr={() => setActiveQR({ url: kioskUrl, label: t('rsm.kiosk_qr') })}
            />
          </div>
        )}

        {isExpert &&
          fold('orgNote')(
            <>
              {/* Note d'organisation */}
              <OrgNotePanel competitionId={competition.id} />
            </>
          )}

        {fold('globalTheme')(
          <>
            {/* ── Thème global : générateur + bibliothèque (toutes les pistes) ── */}
            {(() => {
              const filteredForSection = savedThemes.filter(
                t =>
                  globalThemeSection === 'all' || (t.targetType ?? 'arena') === globalThemeSection
              );
              return (
                <div className="arena-url-card" style={RSM_STYLES.kioskCard}>
                  <div className="arena-url-header">
                    <strong>{t('rsm.global_theme')}</strong>
                  </div>
                  <div className="remote-score-manager-5">
                    <select
                      aria-label={t('a11y.theme_section')}
                      value={globalThemeSection}
                      onChange={e => {
                        setGlobalThemeSection(e.target.value as typeof globalThemeSection);
                        setGlobalThemeId('');
                      }}
                      className="remote-score-manager-6"
                    >
                      <option value="all">{t('rsm.gt_all')}</option>
                      <option value="arena">{t('rsm.gt_arena')}</option>
                      <option value="kiosk">{t('rsm.gt_kiosk')}</option>
                      <option value="public">{t('rsm.gt_public')}</option>
                      <option value="referee">{t('rsm.gt_referee')}</option>
                      <option value="pool">{t('rsm.gt_pool')}</option>
                    </select>
                    <select
                      aria-label={t('rsm.global_theme')}
                      value={globalThemeId}
                      onChange={e => setGlobalThemeId(e.target.value)}
                      className="remote-score-manager-7"
                    >
                      <option value="">{t('rsm.choose_theme')}</option>
                      <optgroup label={t('rsm.gt_builtin')}>
                        {getBuiltinThemeOptions(globalThemeSection, t).map(o => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </optgroup>
                      {filteredForSection.length > 0 && (
                        <optgroup label={t('rsm.gt_saved')}>
                          {filteredForSection.map(th => (
                            <option key={th.id} value={th.id}>
                              {globalThemeSection === 'all'
                                ? `${th.name} (${t(`rsm.gt_${th.targetType ?? 'arena'}`)})`
                                : th.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <Button
                      variant="primary"
                      disabled={!globalThemeId}
                      onClick={() => void handleGlobalThemeApply()}
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      {t('rsm.apply_all')}
                    </Button>
                    <button
                      title={t('rsm.theme_custom')}
                      aria-label={t('rsm.theme_custom')}
                      className="arena-theme-btn"
                      onClick={() => setGlobalThemeEditorOpen(true)}
                    >
                      <Icon icon={Pencil} /> {t('rsm.theme_custom')}
                    </button>
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {isExpert &&
          fold('displayOptions')(
            <DisplayOptionsPanel
              competitionId={competition.id}
              displayTheme={displayTheme}
              setDisplayTheme={setDisplayTheme}
              arenaWallpaper={arenaWallpaper}
              setArenaWallpaper={setArenaWallpaper}
              kioskViews={kioskViews}
              setKioskViews={setKioskViews}
            />
          )}

        {isExpert &&
          fold('overlay')(
            <>
              <div className="arena-url-card" style={RSM_STYLES.kioskCard}>
                <div className="arena-url-header">
                  <strong>{t('rsm.overlay_card')}</strong>
                </div>
                <OBSOverlayConfig
                  serverUrl={serverUrl}
                  arenaCount={arenaCount}
                  publicDisplayUrl={publicDisplayUrl}
                />
              </div>
            </>
          )}

        {isExpert &&
          fold('checkin')(
            <>
              <div className="arena-url-card" style={RSM_STYLES.kioskCard}>
                <div className="arena-url-header">
                  <strong>{t('rsm.checkin_card')}</strong>
                </div>
                <UrlCopyRow
                  url={checkinUrl}
                  id={996}
                  copiedIndex={copiedIndex}
                  onCopy={copyToClipboard}
                  onQr={() => setActiveQR({ url: checkinUrl, label: t('rsm.checkin_qr') })}
                />
                <div className="arena-url-row">
                  <label className="arena-url-label" htmlFor={`${pwdFieldId}-checkin`}>
                    {t('rsm.pwd')}
                  </label>
                  <input
                    id={`${pwdFieldId}-checkin`}
                    type="password"
                    className="arena-password-input"
                    placeholder={t('rsm.checkin_pwd_placeholder')}
                    value={checkinPassword}
                    onChange={e => setCheckinPassword(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') applyCheckinPassword();
                    }}
                  />
                  <button
                    className="btn-copy"
                    title={t('rsm.set_pwd')}
                    onClick={applyCheckinPassword}
                  >
                    ✓
                  </button>
                </div>
              </div>
            </>
          )}

        {isArtistic && (
          <JuryAccessPanel
            competitionId={competition.id}
            serverUrl={serverUrl}
            isRemoteActive={isRemoteActive}
            copiedIndex={copiedIndex}
            onCopy={copyToClipboard}
            onQr={(url, label) => setActiveQR({ url, label })}
          />
        )}

        {/* Écran de projecteur (ADR-0128 § 9) */}
        {isArtistic && (
          <div className="arena-url-card">
            <div className="arena-url-header">
              <strong>{t('themeEditor.l_public')}</strong>
            </div>
            <UrlCopyRow
              url={artisticScreenUrl}
              id={992}
              copiedIndex={copiedIndex}
              onCopy={copyToClipboard}
              onQr={() => setActiveQR({ url: artisticScreenUrl, label: t('themeEditor.l_public') })}
            />
          </div>
        )}

        {isExpert &&
          fold('dtView')(
            <DtViewPanel
              competitionId={competition.id}
              serverUrl={serverUrl}
              isRemoteActive={isRemoteActive}
              copiedIndex={copiedIndex}
              onCopy={copyToClipboard}
              onQr={(url, label) => setActiveQR({ url, label })}
            />
          )}

        {trainerEnabled &&
          fold('trainer')(
            <div className="arena-url-card" style={RSM_STYLES.kioskCard}>
              <div className="arena-url-header">
                <strong>{t('rsm.trainer_card')}</strong>
              </div>
              <UrlCopyRow
                url={trainerUrl}
                id={995}
                copiedIndex={copiedIndex}
                onCopy={copyToClipboard}
                onQr={() => setActiveQR({ url: trainerUrl, label: t('rsm.trainers') })}
              />
              <div className="arena-url-row">
                <label className="arena-url-label" htmlFor={`${pwdFieldId}-trainer`}>
                  {t('rsm.pwd')}
                </label>
                <input
                  id={`${pwdFieldId}-trainer`}
                  type="password"
                  className="arena-password-input"
                  placeholder={t('rsm.trainer_pwd_placeholder')}
                  value={trainerPassword}
                  onChange={e => setTrainerPassword(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') applyTrainerPassword();
                  }}
                />
                <button
                  className="btn-copy"
                  title={t('rsm.set_pwd')}
                  onClick={applyTrainerPassword}
                >
                  ✓
                </button>
              </div>
              <div className="arena-url-row">
                <Button size="sm" onClick={exportTrainerComments}>
                  {t('rsm.trainer_pdf')}
                </Button>
              </div>
            </div>
          )}

        {isExpert &&
          fold('lobby')(
            <div className="arena-url-card" style={RSM_STYLES.kioskCard}>
              <div className="arena-url-header">
                <strong>{t('rsm.lobby_card')}</strong>
              </div>
              <UrlCopyRow
                url={lobbyUrl}
                id={997}
                copiedIndex={copiedIndex}
                onCopy={copyToClipboard}
                onQr={() => setActiveQR({ url: lobbyUrl, label: t('rsm.lobby_qr') })}
              />
            </div>
          )}

        {/* ── Section : Écrans connectés (+ modale kiosk) — dans le même conteneur que les autres volets ── */}
        {fold('screens')(
          <ConnectedScreensPanel
            competitionId={competition.id}
            isRemoteActive={isRemoteActive}
            arenaCount={arenaCount}
          />
        )}
      </div>

      {themeEditorTarget && (
        <ThemeEditor
          targetArenaId={themeEditorTarget}
          targetType={themeEditorScreenType}
          initialTheme={
            themeEditorScreenType === 'arena'
              ? arenaThemes[themeEditorTarget]?.customTheme
              : arenaThemes[themeEditorTarget]?.screenThemes?.[
                  themeEditorScreenType as 'public' | 'referee' | 'pool'
                ]
          }
          onApply={async (arenaId, theme) => {
            if (themeEditorScreenType === 'arena') {
              await handleArenaThemeChange(arenaId, 'custom', theme);
            } else {
              await handleArenaScreenThemeChange(
                arenaId,
                themeEditorScreenType as 'public' | 'referee' | 'pool',
                theme
              );
            }
            setThemeEditorTarget(null);
            showToast(t('rsm.custom_theme_applied'), 'success');
          }}
          onClose={() => {
            setThemeEditorTarget(null);
            refreshSavedThemes();
          }}
        />
      )}

      {globalThemeEditorOpen && (
        <ThemeEditor
          targetArenaId={globalThemeSection === 'kiosk' ? 'kiosk' : 'all'}
          targetType={editorSection}
          initialTheme={globalThemeSection === 'kiosk' ? kioskTheme : undefined}
          onApply={async (_arenaId, theme) => {
            setGlobalThemeEditorOpen(false);
            refreshSavedThemes();
            await applyThemeToAllScreens(editorSection, theme);
          }}
          onClose={() => {
            setGlobalThemeEditorOpen(false);
            refreshSavedThemes();
          }}
        />
      )}

      {kioskThemeEditorOpen && (
        <ThemeEditor
          targetArenaId="kiosk"
          targetType="kiosk"
          initialTheme={kioskTheme}
          onApply={async (_arenaId, theme) => {
            const result = await applyKioskCustomTheme(theme);
            setKioskThemeEditorOpen(false);
            if (result?.success) {
              showToast(t('rsm.kiosk_theme_applied'), 'success');
            } else {
              showToast(ipcErrorText(t, result, t('rsm.kiosk_theme_error')), 'error');
            }
          }}
          onClose={() => {
            setKioskThemeEditorOpen(false);
            refreshSavedThemes();
          }}
        />
      )}

      {activeQR &&
        createPortal(
          <div className="qr-popup-overlay" onClick={() => setActiveQR(null)}>
            <div className="qr-popup" onClick={e => e.stopPropagation()}>
              <strong>{activeQR.label}</strong>
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={t('rsm.qr_code')} width={220} height={220} />
              ) : (
                <div style={RSM_STYLES.qrSpinner}>{t('rsm.generating')}</div>
              )}
              <code style={RSM_STYLES.qrCode}>{activeQR.url}</code>
              <Button onClick={() => setActiveQR(null)}>{t('rsm.close')}</Button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default React.memo(RemoteScoreManager);
