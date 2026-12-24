/**
 * BPM - Escrime - Mode Club (#1872) : espace permanent du club, ouvert comme un
 * onglet de compétition. Sous-onglets Identité / Membres / Maîtres d'armes / Séances /
 * Statistiques / Exercices / Matériel.
 * Licensed under GPL-3.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  Dumbbell,
  GraduationCap,
  Package,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Users,
  Drama,
} from 'lucide-react';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { exportClubBackup } from './clubBackup';
import { ClubSyncModal } from './ClubSyncModal';
import { ClubPicker } from './ClubPicker';
import { ClubIdentityCard } from './ClubIdentityCard';
import { ClubBirthdayCake } from './ClubBirthdayCake';
import { useClubBirthdayCake } from './useClubBirthdayCake';
import { membersWithBirthdaySoon } from '../../../shared/domain/club/birthdays';
import type { ClubSettings, ClubSyncState } from '../../../shared/types/club';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { Button } from '../common/Button';
import { ClubMembersPanel } from './ClubMembersPanel';
import { ClubSessionsPanel } from './ClubSessionsPanel';
import { ClubCoachesPanel } from './ClubCoachesPanel';
import { ClubSessionMenu } from './ClubSessionMenu';
import { ClubStatsPanel } from './ClubStatsPanel';
import { ClubChoreographiesPanel } from './ClubChoreographiesPanel';
import { ClubExercisesPanel } from './ClubExercisesPanel';
import { ClubInventoryPanel } from './ClubInventoryPanel';
import { ClubTour } from './ClubTour';
import type { ClubTourStepId } from './clubTourFlags';
import { markCardsPrinted, readCardsPrinted, restartClubTour } from './clubTourFlags';
import { loanDueLevel, localIsoDate } from '../../../shared/utils/clubInventory';
import { localToday } from '../../../shared/utils/birthDate';

type ClubTab =
  | 'identity'
  | 'members'
  | 'coaches'
  | 'sessions'
  | 'stats'
  | 'exercises'
  | 'choreographies'
  | 'inventory';

const TABS: { id: ClubTab; icon: React.ReactNode; labelKey: string }[] = [
  { id: 'identity', icon: <Shield size={15} aria-hidden="true" />, labelKey: 'club.tab_identity' },
  { id: 'members', icon: <Users size={15} aria-hidden="true" />, labelKey: 'club.tab_members' },
  {
    id: 'coaches',
    icon: <GraduationCap size={15} aria-hidden="true" />,
    labelKey: 'clubCoach.tab',
  },
  {
    id: 'sessions',
    icon: <CalendarDays size={15} aria-hidden="true" />,
    labelKey: 'club.tab_sessions',
  },
  { id: 'stats', icon: <BarChart3 size={15} aria-hidden="true" />, labelKey: 'club.tab_stats' },
  {
    id: 'exercises',
    icon: <Dumbbell size={15} aria-hidden="true" />,
    labelKey: 'clubExercises.tab',
  },
  {
    id: 'choreographies',
    icon: <Drama size={15} aria-hidden="true" />,
    labelKey: 'choreo.tab',
  },
  {
    id: 'inventory',
    icon: <Package size={15} aria-hidden="true" />,
    labelKey: 'clubInventory.tab',
  },
];

interface ClubViewProps {
  /** Club affiché ; null = choix ou création d'un club */
  clubId: string | null;
  onSelectClub: (clubId: string | null) => void;
}

export const ClubView: React.FC<ClubViewProps> = ({ clubId, onSelectClub }) => {
  if (!clubId) return <ClubPicker onSelect={onSelectClub} />;
  return <ClubSpace key={clubId} clubId={clubId} onSelectClub={onSelectClub} />;
};

const ClubSpace: React.FC<{
  clubId: string;
  onSelectClub: (clubId: string | null) => void;
}> = ({ clubId, onSelectClub }) => {
  const { t } = useTranslation();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const api = useClubApi();
  const [tab, setTab] = useState<ClubTab>('members');
  const [settings, setSettings] = useState<ClubSettings>({ name: '', stripCount: 1 });
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [membersCount, setMembersCount] = useState<number | null>(null);
  // Anniversaires à ± 3 jours, affichés par un gâteau dans l'en-tête (#2681)
  const [birthdaysSoon, setBirthdaysSoon] = useState<string[]>([]);
  const birthdayCake = useClubBirthdayCake();
  const [cardsPrinted, setCardsPrinted] = useState(readCardsPrinted);
  // Synchronisation menu global ↔ onglet Séances (chacun recharge quand l'autre modifie)
  const [menuRevision, setMenuRevision] = useState(0);
  const [syncOpen, setSyncOpen] = useState(false);
  // État de synchro du club : colore le bouton (vert = synchro active et connectée)
  const [syncState, setSyncState] = useState<ClubSyncState>('off');
  const [panelRevision, setPanelRevision] = useState(0);
  const bumpMenu = useCallback(() => setMenuRevision(r => r + 1), []);
  const bumpPanel = useCallback(() => setPanelRevision(r => r + 1), []);
  // Séance affichée dans l'onglet Séances (plusieurs séances ouvertes possibles)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const showSession = useCallback((id: string) => {
    setActiveSessionId(id);
    setTab('sessions');
  }, []);

  // Parcours guidé : l'onglet suit l'étape (nom et logo → Identité ; membres, cartes → Membres)
  const showTourStep = useCallback((step: ClubTourStepId) => {
    setTab(step === 'identity' || step === 'logo' ? 'identity' : 'members');
  }, []);

  const loadSettings = useCallback(async () => {
    const club = await api.getClub(clubId);
    // Club supprimé ou inconnu : retour au choix du club
    if (!club) {
      onSelectClub(null);
      return;
    }
    setSettings(club);
    setSettingsLoaded(true);
  }, [api, clubId, onSelectClub]);

  const deleteClub = async () => {
    const ok = await confirm({
      message: t('clubs.delete_confirm', { name: settings.name }),
      confirmLabel: t('actions.delete'),
    });
    if (!ok) return;
    await api.deleteClub(clubId);
    onSelectClub(null);
  };

  const saveBackup = async () => {
    try {
      if (await exportClubBackup(clubId, settings.name, t)) {
        showToast(t('clubs.backup_saved', { name: settings.name }), 'success');
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const loadSyncState = useCallback(async () => {
    try {
      setSyncState((await api.syncStatus(clubId)).state);
    } catch {
      /* état indisponible : le bouton garde son dernier état */
    }
  }, [api, clubId]);

  const onCardsPrinted = useCallback(() => {
    markCardsPrinted();
    setCardsPrinted(true);
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  // Reprise d'un fichier modifié sur un autre poste : recharger le club et ses panneaux
  useEffect(() => {
    let off: (() => void) | undefined;
    try {
      off = api.onSynced(id => {
        if (id !== clubId) return;
        void loadSettings();
        bumpPanel();
        void loadSyncState();
      });
    } catch {
      /* hors Electron : pas d'avis de synchro */
    }
    return () => off?.();
  }, [api, clubId, loadSettings, bumpPanel, loadSyncState]);

  // Alertes d'échéance des prêts (J-7, J-3, retard) : à l'ouverture du club seulement
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const loans = await api.listLoans(clubId, { open: true });
        if (cancelled) return;
        const today = localIsoDate();
        const count = { week: 0, soon: 0, overdue: 0 };
        for (const l of loans) {
          const level = loanDueLevel(l, today);
          if (level !== 'none') count[level]++;
        }
        if (count.overdue > 0)
          showToast(t('clubInventory.alert_overdue', { count: count.overdue }), 'error');
        if (count.soon > 0)
          showToast(t('clubInventory.alert_due_3', { count: count.soon }), 'warning');
        if (count.week > 0)
          showToast(t('clubInventory.alert_due_7', { count: count.week }), 'info');
      } catch {
        /* hors Electron : pas de prêts */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une fois par ouverture du club
  }, [clubId]);

  // Anniversaires proches : relus à l'ouverture, à chaque changement de vue et de liste
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await api.listMembers(clubId, false);
        if (cancelled) return;
        setBirthdaysSoon(
          membersWithBirthdaySoon(list, localToday()).map(m => `${m.firstName} ${m.lastName}`)
        );
      } catch {
        /* hors Electron : pas de gâteau */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, clubId, tab, panelRevision]);

  // Couleur du bouton Synchronisation : relue à l'ouverture et toutes les 30 s (cycle de synchro)
  useEffect(() => {
    void loadSyncState();
    const timer = setInterval(() => void loadSyncState(), 30_000);
    return () => clearInterval(timer);
  }, [loadSyncState]);

  return (
    <div className="club-view">
      <header className="club-header">
        {settings.logo ? (
          <img className="club-header-logo" src={settings.logo} alt="" />
        ) : (
          <Shield className="club-header-logo club-header-logo--empty" aria-hidden="true" />
        )}
        <div className="club-grow">
          <div className="club-title-group">
            <h1 className="club-header-title">{settings.name || t('club.default_name')}</h1>
            {birthdayCake && birthdaysSoon.length > 0 && (
              <ClubBirthdayCake
                title={t('club.birthday_soon', { names: birthdaysSoon.join(', ') })}
              />
            )}
          </div>
          <p className="club-header-sub">{t('club.subtitle')}</p>
        </div>
        <ClubSessionMenu
          clubId={clubId}
          revision={menuRevision}
          onChanged={bumpPanel}
          onPrepare={() => setTab('sessions')}
          onShow={showSession}
        />
        <Button
          variant="ghost"
          icon={<Sparkles size={15} aria-hidden="true" />}
          onClick={() => {
            setTab('members');
            restartClubTour();
          }}
        >
          {t('clubTour.restart')}
        </Button>
        <Button
          variant={
            syncState === 'synced' ? 'success' : syncState === 'off' ? 'secondary' : 'danger'
          }
          icon={<RefreshCw size={15} aria-hidden="true" />}
          title={t('clubs.sync_button_help')}
          onClick={() => setSyncOpen(true)}
        >
          {t('clubs.sync_button')}
        </Button>
        <Button
          icon={<Save size={15} aria-hidden="true" />}
          title={t('clubs.backup_export_help')}
          onClick={() => void saveBackup()}
        >
          {t('clubs.backup_export')}
        </Button>
        <Button
          icon={<ArrowLeftRight size={15} aria-hidden="true" />}
          onClick={() => onSelectClub(null)}
        >
          {t('clubs.switch')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<Trash2 size={14} aria-hidden="true" />}
          aria-label={t('clubs.delete')}
          title={t('clubs.delete')}
          onClick={() => void deleteClub()}
        />
      </header>

      {syncOpen && (
        <ClubSyncModal
          clubId={clubId}
          onChanged={() => {
            bumpPanel();
            void loadSyncState();
          }}
          onClose={() => {
            setSyncOpen(false);
            void loadSyncState();
          }}
        />
      )}

      <nav className="club-nav" aria-label={t('club.nav_label')}>
        {TABS.map(item => (
          <Button
            key={item.id}
            variant={tab === item.id ? 'primary' : 'ghost'}
            icon={item.icon}
            className={`club-nav-tab club-nav-tab--${item.id}`}
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => setTab(item.id)}
          >
            {t(item.labelKey)}
          </Button>
        ))}
      </nav>

      <section className="club-content">
        {tab === 'identity' && (
          <ClubIdentityCard clubId={clubId} settings={settings} onSettingsChange={setSettings} />
        )}
        {tab === 'members' && (
          <ClubMembersPanel
            clubId={clubId}
            settings={settings}
            onMembersLoaded={setMembersCount}
            onCardsPrinted={onCardsPrinted}
          />
        )}
        {tab === 'coaches' && <ClubCoachesPanel clubId={clubId} />}
        {tab === 'sessions' && (
          <ClubSessionsPanel
            clubId={clubId}
            settings={settings}
            revision={panelRevision}
            onChanged={bumpMenu}
            activeSessionId={activeSessionId}
            onActiveChange={setActiveSessionId}
          />
        )}
        {tab === 'stats' && <ClubStatsPanel clubId={clubId} settings={settings} />}
        {tab === 'exercises' && <ClubExercisesPanel clubId={clubId} />}
        {tab === 'choreographies' && <ClubChoreographiesPanel clubId={clubId} />}
        {tab === 'inventory' && (
          <ClubInventoryPanel clubId={clubId} clubName={settings.name} clubLogo={settings.logo} />
        )}
      </section>

      <ClubTour
        ready={settingsLoaded && membersCount !== null}
        hasName={settings.name.trim() !== ''}
        hasLogo={!!settings.logo}
        membersCount={membersCount ?? 0}
        cardsPrinted={cardsPrinted}
        onStep={showTourStep}
      />
    </div>
  );
};

export default ClubView;
