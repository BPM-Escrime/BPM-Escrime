/**
 * BPM - Escrime - Main App Component
 * Licensed under GPL-3.0
 */

import { ScoreAuthorsProvider } from './hooks/useScoreAuthors';
import React, { useCallback, useMemo, useState, Suspense } from 'react';
import { dtCallCompetitionIds } from './services/dtCallScope';
import { Shield } from 'lucide-react';
import CompetitionList from './components/CompetitionList';

const DemoLauncherModal = React.lazy(() => import('./components/training/DemoLauncherModal'));
const CompetitionView = React.lazy(() => import('./components/CompetitionView'));
const ClubView = React.lazy(() => import('./components/club/ClubView'));
const ChoreographiesView = React.lazy(() => import('./components/club/ChoreographiesView'));
const DayRoomView = React.lazy(() => import('../features/dayRoom/components/DayRoomView'));
const DetachedDayApp = React.lazy(() => import('./components/app/DetachedDayApp'));
const ClubsHomeSection = React.lazy(() =>
  import('./components/club/ClubPicker').then(m => ({ default: m.ClubsHomeSection }))
);
const CommandPalette = React.lazy(() => import('./components/CommandPalette'));
const NewCompetitionModal = React.lazy(() => import('./components/NewCompetitionModal'));
const ReportIssueModal = React.lazy(() => import('./components/ReportIssueModal'));
const AboutModal = React.lazy(() => import('./components/AboutModal'));
const SettingsModal = React.lazy(() => import('./components/SettingsModal'));
const DTCallNotification = React.lazy(() => import('./components/DTCallNotification'));
const PrivacyPrompts = React.lazy(() => import('./components/PrivacyPrompts'));
const EncryptedBpmPrompt = React.lazy(() => import('./components/EncryptedBpmPrompt'));
const UpdateNotification = React.lazy(() => import('./components/UpdateNotification'));
const KeyboardShortcutsHelp = React.lazy(() => import('./components/KeyboardShortcutsHelp'));
const WikiModal = React.lazy(() => import('./components/WikiModal'));
const ArenaPlannerModal = React.lazy(() =>
  import('./components/ArenaPlannerModal').then(m => ({ default: m.ArenaPlannerModal }))
);
const RoadmapModal = React.lazy(() =>
  import('./components/roadmap/RoadmapModal').then(m => ({ default: m.RoadmapModal }))
);
const WifiQRModal = React.lazy(() =>
  import('./components/WifiQRModal').then(m => ({ default: m.WifiQRModal }))
);
const XiaomiRemotePanel = React.lazy(() =>
  import('./components/XiaomiRemotePanel').then(m => ({ default: m.XiaomiRemotePanel }))
);
const TrainingLauncherModal = React.lazy(
  () => import('./components/training/TrainingLauncherModal')
);
const TrainingPanel = React.lazy(() => import('./components/training/TrainingPanel'));
import { CompetitionViewSkeleton } from './components/Skeleton';
import ArtisticGate from './components/artistic/ArtisticGate';
import { ToastProvider, useToast } from './components/Toast';
import { OperationProvider, useOperation } from './components/common/OperationProgress';
import PrintDialogHost from './components/print/PrintDialogHost';
import { PlatformProvider, usePlatform } from './platform/PlatformContext';
import { ConfirmProvider, useConfirm } from './components/ConfirmDialog';
import { TranslationProvider, useTranslation } from './contexts/TranslationContext';
import { WikiHelpProvider, type WikiTarget } from './contexts/WikiHelpContext';
import { DtCallsProvider } from './contexts/DtCallsContext';
import { executeSlashCommand, SHOW_SHORTCUTS_EVENT } from './services/slashCommands';
import { saveActiveSection } from './components/settingsModal.helpers';
import { ErrorBoundary, CompetitionErrorBoundary } from './components/ErrorBoundary';
import { useAppState } from './hooks/useAppState';
import { announceOpenedCompetitions, useAppMenuHandlers } from './hooks/useAppMenuHandlers';
import { useCompetitionFileOpen } from './hooks/useCompetitionFileOpen';
import { useTrainingSession } from './hooks/useTrainingSession';
import { useClubTab } from './hooks/useClubTab';
import { creationHandler, useCompetitionTabs } from './hooks/useCompetitionTabs';
import { useAppGlobalEffects } from './hooks/useAppGlobalEffects';
import { AppTabBar } from './components/app/AppTabBar';
import { AppHeader } from './components/app/AppHeader';
import { trainingAvailable } from './api/trainingApi';
import { DetachedBar } from './components/app/DetachedBar';
import { useCompetitionWindows } from './hooks/useCompetitionWindows';
import { detachedCompetitionId, detachedDayId } from '@shared/utils/detachedCompetition';
import { useDayRoomTab } from './hooks/useDayRoomTab';
import { useRelinkDayReferees } from './hooks/useRelinkDayReferees';

/** Fenêtre de compétition détachée (multi-écrans) : épreuve affichée ; null pour la principale */
const DETACHED_ID = detachedCompetitionId(window.location.href);
/** Fenêtre détachée de l'onglet Salle d'une journée (docs/adr/0067) */
const DETACHED_DAY_ID = detachedDayId(window.location.href);

interface AppContentProps {
  /** Fenêtre détachée : n'affiche que cette épreuve, sans accueil ni onglets */
  detachedId: string | null;
}

const AppContent: React.FC<AppContentProps> = ({ detachedId }) => {
  const { t, changeTheme, changeLanguage } = useTranslation();
  const { showToast, showActionableError } = useToast();
  const { runOperation } = useOperation();
  const { confirm } = useConfirm();
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  /** Journée d'où la création est lancée (#2369) ; null : création ordinaire */
  const [newCompetitionDayId, setNewCompetitionDayId] = useState<string | null>(null);
  const [showWikiModal, setShowWikiModal] = useState(false);
  // Aide intégrée (#2013 F5) : section du wiki demandée par un écran (lien « ? » de la formule)
  const [wikiTarget, setWikiTarget] = useState<WikiTarget | undefined>(undefined);
  const openWikiAt = useCallback((target: WikiTarget) => {
    setWikiTarget(target);
    setShowWikiModal(true);
  }, []);
  const openWiki = useCallback(() => {
    setWikiTarget(undefined);
    setShowWikiModal(true);
  }, []);
  const [showWifiQR, setShowWifiQR] = useState(false);
  const [showTVRemote, setShowTVRemote] = useState(false);
  const [showArenaPlanner, setShowArenaPlanner] = useState(false);
  const [showRoadmap, setShowRoadmap] = useState(false);
  const [remoteServerUrl, setRemoteServerUrl] = useState<string | null>(null);
  const [remoteArenaCount, setRemoteArenaCount] = useState<number>(1);
  // Entraînement / démo autonome : état et lancement (#1897)
  const {
    showTrainingModal,
    setShowTrainingModal,
    showDemoModal,
    setShowDemoModal,
    trainingActive,
    showTrainingPanel,
    setShowTrainingPanel,
    trainingServerUrl,
    trainingStrips,
    trainingWeapon,
    trainingLaunching,
    handleLaunchTraining,
    handleStartDemo,
    handleLaunchDemo,
    handleStopTraining,
  } = useTrainingSession(showToast);

  const {
    view,
    competitions,
    currentCompetition,
    openCompetitions,
    activeTabId,
    showNewCompetitionModal,
    showReportIssueModal,
    showSettingsModal,
    requestedPhase,
    isLoading,
    setView,
    setCompetitions,
    setCurrentCompetition,
    setOpenCompetitions,
    setActiveTabId,
    setShowNewCompetitionModal,
    setShowReportIssueModal,
    setShowSettingsModal,
    setRequestedPhase,
    loadCompetitions,
    handleUpdateCompetition,
    handleSettingsSave,
    handleTabSwitch,
  } = useAppState(showToast);

  // Mode Club (#1872) : onglet mémorisé, club affiché (logo, nom) — hook dédié (#1897)
  const { clubTabOpen, setClubTabOpen, activeClubId, setActiveClubId, activeClub } =
    useClubTab(view);
  const clubIcon = (size: number) =>
    activeClub?.logo ? (
      <img className="club-icon-logo" src={activeClub.logo} alt="" width={size} height={size} />
    ) : (
      <Shield size={size} aria-hidden="true" />
    );

  // Accueil sans compétition : l'état vide porte déjà le CTA principal
  const isEmptyHome = view === 'home' && !isLoading && competitions.length === 0;

  // Sauvegarde .bpm ouverte par l'accueil : fichier par la plateforme, fusion par le contrat
  const announceOpened = useCallback(
    (ids: string[]) =>
      announceOpenedCompetitions(
        {
          reloadCompetitions: loadCompetitions,
          openImportedCompetition: id => openImportedCompetitionRef.current(id),
          showToast,
        },
        ids
      ),
    [loadCompetitions, showToast]
  );
  const bpmOpen = useCompetitionFileOpen(announceOpened);

  // Menu natif et fichiers (.bpm ouvert, sauvegarde) : hook dédié (#1897)
  useAppMenuHandlers({
    onNewCompetition: () => setShowNewCompetitionModal(true),
    onReportIssue: () => setShowReportIssueModal(true),
    onChoreographies: () => {
      setActiveTabId(null);
      setView('choreographies');
    },
    onAbout: () => setShowAboutModal(true),
    onOpenSettings: () => setShowSettingsModal(true),
    reloadCompetitions: loadCompetitions,
    openImportedCompetition: id => openImportedCompetitionRef.current(id),
    showToast,
    onEncryptedFile: bpmOpen.requestPassword,
  });

  // Effets globaux : chargement initial, Ctrl+K, molette des champs numériques, logo (#1897)
  useAppGlobalEffects({
    loadCompetitions,
    toggleCommandPalette: () => setShowCommandPalette(prev => !prev),
    setCurrentCompetition,
    setOpenCompetitions,
  });

  // Ouverture / fermeture / suppression des compétitions et de leurs onglets (#1897)
  const {
    handleCreateCompetition,
    handleSelectCompetition,
    handleOpenCompetitionById,
    openImportedCompetitionRef,
    handleExportCompetition,
    handleTabClose,
    removeTab,
    releaseCompetition,
    handleDeleteCompetition,
  } = useCompetitionTabs({
    openCompetitions,
    activeTabId,
    currentCompetition,
    setCompetitions,
    setOpenCompetitions,
    setActiveTabId,
    setCurrentCompetition,
    setView,
    setShowNewCompetitionModal,
    showToast,
    showActionableError,
    runOperation,
    confirm,
  });

  // Multi-écrans (ADR-0061) : onglets détachés dans leur fenêtre, rattachement
  const desktop = usePlatform().desktop;
  const {
    isDetachedWindow,
    detachTab: handleTabDetach,
    selectCompetition,
    openCompetitionById,
    deleteCompetition,
    attachToMain,
  } = useCompetitionWindows({
    detachedId,
    view,
    openCompetitions,
    currentCompetition,
    removeTab,
    releaseCompetition,
    selectCompetition: handleSelectCompetition,
    openCompetitionById: handleOpenCompetitionById,
    deleteCompetition: handleDeleteCompetition,
    markDirty: id =>
      setOpenCompetitions(prev =>
        prev.map(o => (o.competition.id === id ? { ...o, isDirty: true } : o))
      ),
    confirm,
    setCurrentCompetition: desktop ? id => desktop.setCurrentCompetition(id) : undefined,
    onError: key => showToast(t(key), 'error'),
  });

  // Onglet Salle d'une journée (docs/adr/0067) : ouvert depuis l'accueil et la fenêtre Journées
  const dayRoom = useDayRoomTab({
    showDay: () => {
      setActiveTabId(null);
      setView('day');
    },
    showHome: () => setView('home'),
    isDayShown: () => view === 'day',
    openCompetition: id => void openCompetitionById(id),
    onError: key => showToast(t(key), 'error'),
  });
  // Journée suivante d'une épreuve répartie : arbitres reliés à l'ouverture (docs/adr/0119 §5)
  useRelinkDayReferees(view === 'day' ? (dayRoom.dayTab?.id ?? null) : null);

  // Commandes « / » de la palette (docs/COMMANDES.md)
  const handleRunCommand = useCallback(
    (text: string) => {
      setShowCommandPalette(false);
      const competitionId = view === 'competition' ? activeTabId : null;
      void executeSlashCommand(text, {
        t,
        competitions,
        activeCompetitionId: competitionId ?? null,
        openCompetition: id => void openCompetitionById(id),
        goToPhase: phase => setRequestedPhase(phase),
        newCompetition: () => setShowNewCompetitionModal(true),
        openSettings: () => setShowSettingsModal(true),
        openTraining: () => !trainingActive && setShowTrainingModal(true),
        openWifi: () => setShowWifiQR(true),
        openWiki,
        openAbout: () => setShowAboutModal(true),
        openReport: () => setShowReportIssueModal(true),
        openHelp: () => window.dispatchEvent(new Event(SHOW_SHORTCUTS_EVENT)),
        setTheme: changeTheme,
        setLanguage: lang => void changeLanguage(lang),
      }).then(res => {
        if (res.message) showToast(res.message, res.ok ? 'success' : 'error');
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- commandes du menu : setters et fonctions de thème / langue stables
    [view, activeTabId, competitions, t, trainingActive, openCompetitionById]
  );

  // Appels du DT suivis : onglets ouverts et épreuves du jour (docs/adr/0059 §3)
  const openIdsKey = openCompetitions.map(o => o.competition.id).join('\n');
  const dtCallIds = useMemo(
    () => dtCallCompetitionIds(competitions, openIdsKey ? openIdsKey.split('\n') : [], new Date()),
    [competitions, openIdsKey]
  );

  const openClub = useCallback(() => {
    setClubTabOpen(true);
    setActiveTabId(null);
    setView('club');
  }, [setClubTabOpen, setActiveTabId, setView]);

  /** Outil Chorégraphies : sans compétition ni club (docs/adr/0123) */
  const openChoreographies = useCallback(() => {
    setActiveTabId(null);
    setView('choreographies');
  }, [setActiveTabId, setView]);

  /** Ouvre l'onglet Club sur un club donné (null : choix / création) — accueil */
  const openClubById = useCallback(
    (id: string | null) => {
      setActiveClubId(id);
      openClub();
    },
    [setActiveClubId, openClub]
  );

  const content = (
    <WikiHelpProvider value={openWikiAt}>
      <Suspense fallback={null}>
        <UpdateNotification />
      </Suspense>
      <Suspense fallback={null}>
        <DTCallNotification />
      </Suspense>
      <Suspense fallback={null}>
        <PrivacyPrompts />
      </Suspense>
      {bpmOpen.pending && (
        <Suspense fallback={null}>
          <EncryptedBpmPrompt
            fileName={bpmOpen.pending.fileName}
            onSubmit={bpmOpen.submitPassword}
            onCancel={bpmOpen.cancel}
          />
        </Suspense>
      )}
      <div className="app">
        {isDetachedWindow && (
          <DetachedBar competition={currentCompetition} onAttach={attachToMain} />
        )}
        {!isDetachedWindow && (
          <AppHeader
            isEmptyHome={isEmptyHome}
            showHomeButton={
              (view === 'choreographies' ||
                openCompetitions.length > 0 ||
                clubTabOpen ||
                !!dayRoom.dayTab) &&
              view !== 'home'
            }
            clubActive={view === 'club'}
            choreographiesActive={view === 'choreographies'}
            showTools={view === 'competition' && !!currentCompetition}
            clubIcon={clubIcon}
            trainingActive={trainingActive}
            showTrainingPanel={showTrainingPanel}
            onSearch={() => setShowCommandPalette(true)}
            onHome={() => {
              setView('home');
              setActiveTabId(null);
            }}
            onNewCompetition={() => setShowNewCompetitionModal(true)}
            onOpenClub={openClub}
            onOpenChoreographies={openChoreographies}
            onTraining={() => {
              if (!trainingActive) setShowTrainingModal(true);
              else setShowTrainingPanel(v => !v);
            }}
            onWiki={openWiki}
            onWifiQR={() => setShowWifiQR(true)}
            onTVRemote={() => setShowTVRemote(true)}
            onArenaPlanner={() => setShowArenaPlanner(true)}
            onRoadmap={() => setShowRoadmap(true)}
            onStartDemo={handleStartDemo}
            onSettings={() => setShowSettingsModal(true)}
          />
        )}

        {/* Onglets des compétitions ouvertes (+ onglet Club permanent) — #1897 */}
        {!isDetachedWindow && (openCompetitions.length > 0 || clubTabOpen || dayRoom.dayTab) && (
          <AppTabBar
            view={view}
            activeTabId={activeTabId}
            openCompetitions={openCompetitions}
            setOpenCompetitions={setOpenCompetitions}
            clubTabOpen={clubTabOpen}
            clubIcon={clubIcon}
            clubName={activeClub?.name}
            onHome={() => {
              setView('home');
              setActiveTabId(null);
            }}
            onOpenClub={openClub}
            onCloseClub={() => {
              setClubTabOpen(false);
              if (view === 'club') setView('home');
            }}
            dayTab={dayRoom.dayTab}
            onOpenDay={() => dayRoom.dayTab && dayRoom.openDay(dayRoom.dayTab)}
            onCloseDay={dayRoom.closeDay}
            onDetachDay={dayRoom.detachDay}
            onSwitchTab={handleTabSwitch}
            onCloseTab={handleTabClose}
            onDetachTab={handleTabDetach}
          />
        )}

        <main className="main">
          {view === 'home' && !isDetachedWindow && (
            <ErrorBoundary
              fallback={
                <div className="app-1">
                  <h3>{t('app.load_error_title')}</h3>
                  <p>{t('app.load_error_message')}</p>
                  <button onClick={() => window.location.reload()}>{t('app.reload')}</button>
                </div>
              }
            >
              {/* Accueil : compétitions puis section Clubs en dessous (une seule zone défilante) */}
              <div className="home-stack">
                <CompetitionList
                  competitions={competitions}
                  isLoading={isLoading}
                  onSelect={selectCompetition}
                  onDelete={deleteCompetition}
                  onExport={handleExportCompetition}
                  onNewCompetition={dayId => {
                    // Création depuis une Journée : épreuve rattachée à la journée (#2369)
                    setNewCompetitionDayId(dayId ?? null);
                    setShowNewCompetitionModal(true);
                  }}
                  onOpenDay={dayRoom.openDay}
                  onStartDemo={trainingAvailable() ? handleStartDemo : undefined}
                  onOpenFile={() =>
                    void bpmOpen
                      .openFile()
                      .catch(err => showActionableError('messages.import_failed', err))
                  }
                />
                <Suspense fallback={null}>
                  <ClubsHomeSection onOpenClub={openClubById} />
                </Suspense>
              </div>
            </ErrorBoundary>
          )}

          {view === 'club' && (
            <ErrorBoundary
              fallback={
                <div className="club-view">
                  <h3>{t('app.load_error_title')}</h3>
                </div>
              }
            >
              <Suspense fallback={null}>
                <ClubView clubId={activeClubId} onSelectClub={setActiveClubId} />
              </Suspense>
            </ErrorBoundary>
          )}

          {view === 'choreographies' && (
            <ErrorBoundary fallback={<h3>{t('app.load_error_title')}</h3>}>
              <Suspense fallback={null}>
                <ChoreographiesView />
              </Suspense>
            </ErrorBoundary>
          )}

          {view === 'day' && dayRoom.dayTab && (
            <ErrorBoundary fallback={<h3>{t('app.load_error_title')}</h3>}>
              <Suspense fallback={null}>
                <DayRoomView
                  dayId={dayRoom.dayTab.id}
                  onOpenCompetition={id => void openCompetitionById(id)}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {view === 'competition' && currentCompetition && activeTabId && (
            <CompetitionErrorBoundary key={currentCompetition.id}>
              <Suspense fallback={<CompetitionViewSkeleton />}>
                <ScoreAuthorsProvider competitionId={currentCompetition.id}>
                  <ArtisticGate competition={currentCompetition}>
                    <CompetitionView
                      competition={currentCompetition}
                      onUpdate={handleUpdateCompetition}
                      requestPhase={requestedPhase ?? undefined}
                      onPhaseApplied={() => setRequestedPhase(null)}
                      onRemoteServerChange={(url, count) => {
                        setRemoteServerUrl(url);
                        setRemoteArenaCount(count);
                      }}
                      onOpenCompetition={openCompetitionById}
                      onOpenArenaPlanner={() => setShowArenaPlanner(true)}
                      onOpenRoadmap={() => setShowRoadmap(true)}
                    />
                  </ArtisticGate>
                </ScoreAuthorsProvider>
              </Suspense>
            </CompetitionErrorBoundary>
          )}
        </main>

        {/* Fenêtre détachée : sa seule épreuve, pas de création ni de palette (ADR-0061) */}
        {showNewCompetitionModal && !isDetachedWindow && (
          <Suspense fallback={null}>
            <NewCompetitionModal
              onClose={() => {
                setShowNewCompetitionModal(false);
                setNewCompetitionDayId(null);
              }}
              onCreate={creationHandler(handleCreateCompetition, newCompetitionDayId, () =>
                setNewCompetitionDayId(null)
              )}
            />
          </Suspense>
        )}

        {showReportIssueModal && (
          <Suspense fallback={null}>
            <ReportIssueModal onClose={() => setShowReportIssueModal(false)} />
          </Suspense>
        )}

        {showAboutModal && (
          <Suspense fallback={null}>
            <AboutModal onClose={() => setShowAboutModal(false)} />
          </Suspense>
        )}

        <PrintDialogHost />

        {showSettingsModal && (
          <Suspense fallback={null}>
            <SettingsModal
              onClose={() => setShowSettingsModal(false)}
              onSave={handleSettingsSave}
            />
          </Suspense>
        )}

        {showWikiModal && (
          <Suspense fallback={null}>
            <WikiModal
              onClose={() => setShowWikiModal(false)}
              initialArticleId={wikiTarget?.article}
              initialAnchor={wikiTarget?.anchor}
            />
          </Suspense>
        )}

        {showWifiQR && (
          <Suspense fallback={null}>
            <WifiQRModal onClose={() => setShowWifiQR(false)} />
          </Suspense>
        )}

        {showArenaPlanner && (
          <Suspense fallback={null}>
            <ArenaPlannerModal
              onClose={() => setShowArenaPlanner(false)}
              competitionId={view === 'competition' ? (currentCompetition?.id ?? null) : null}
            />
          </Suspense>
        )}

        {showRoadmap && (
          <Suspense fallback={null}>
            <RoadmapModal onClose={() => setShowRoadmap(false)} competition={currentCompetition} />
          </Suspense>
        )}

        {showTVRemote && currentCompetition && (
          <Suspense fallback={null}>
            <XiaomiRemotePanel
              competitionId={currentCompetition.id}
              serverUrl={remoteServerUrl ?? ''}
              arenaCount={remoteArenaCount}
              onClose={() => setShowTVRemote(false)}
            />
          </Suspense>
        )}

        {showCommandPalette && !isDetachedWindow && (
          <Suspense fallback={null}>
            <CommandPalette
              competitions={competitions}
              onClose={() => setShowCommandPalette(false)}
              onSelectCompetition={id => {
                setShowCommandPalette(false);
                void openCompetitionById(id);
              }}
              onNewCompetition={() => {
                setShowCommandPalette(false);
                setShowNewCompetitionModal(true);
              }}
              onOpenSettings={section => {
                setShowCommandPalette(false);
                if (section) saveActiveSection(section);
                setShowSettingsModal(true);
              }}
              onRunCommand={handleRunCommand}
            />
          </Suspense>
        )}

        {/* Overlay d'aide raccourcis clavier (autonome : touche « ? », Échap pour fermer) */}
        <Suspense fallback={null}>
          <KeyboardShortcutsHelp />
        </Suspense>

        {showTrainingModal && (
          <Suspense fallback={null}>
            <TrainingLauncherModal
              onClose={() => setShowTrainingModal(false)}
              onLaunch={handleLaunchTraining}
              isLoading={trainingLaunching}
            />
          </Suspense>
        )}

        {showDemoModal && (
          <Suspense fallback={null}>
            <DemoLauncherModal
              onClose={() => setShowDemoModal(false)}
              onLaunch={weapon => void handleLaunchDemo(weapon)}
              isLoading={trainingLaunching}
            />
          </Suspense>
        )}

        {trainingActive && showTrainingPanel && (
          <Suspense fallback={null}>
            <TrainingPanel
              serverUrl={trainingServerUrl}
              strips={trainingStrips}
              weapon={trainingWeapon}
              onClose={() => setShowTrainingPanel(false)}
              onStop={handleStopTraining}
              onOpenSettings={() => {
                setShowTrainingPanel(false);
                setShowSettingsModal(true);
              }}
            />
          </Suspense>
        )}
      </div>
    </WikiHelpProvider>
  );
  // Appels du DT : un état pour le panneau et le badge des cartes d'accueil (docs/adr/0062 §4)
  return <DtCallsProvider competitionIds={dtCallIds}>{content}</DtCallsProvider>;
};

const App: React.FC = () => {
  // Plateforme au-dessus de la traduction : la langue initiale vient du bureau (ADR-0030)
  return (
    <PlatformProvider>
      <TranslationProvider>
        <ToastProvider>
          <ConfirmProvider>
            <OperationProvider>
              {DETACHED_DAY_ID ? (
                <Suspense fallback={null}>
                  <DetachedDayApp dayId={DETACHED_DAY_ID} />
                </Suspense>
              ) : (
                <AppContent detachedId={DETACHED_ID} />
              )}
            </OperationProvider>
          </ConfirmProvider>
        </ToastProvider>
      </TranslationProvider>
    </PlatformProvider>
  );
};

export default App;
