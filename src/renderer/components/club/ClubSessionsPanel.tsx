/**
 * BPM - Escrime - Mode Club (#1872) : séances. Ouverture, pointage des présents,
 * combats libres sur les pistes (appariement manuel ou scan webcam), scores, fermeture.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import type { ClubSession, ClubSettings } from '../../../shared/types/club';
import type { AgeRange } from '../../../shared/utils/clubAge';
import type { ClubWeaponCode } from '../../../shared/utils/clubWeapon';
import { useRemoteApi } from '../../api/remoteApi';
import { useTrainingApi } from '../../api/trainingApi';
import { useTranslation } from '../../hooks/useTranslation';
import { ClubSessionPlanCard } from './ClubSessionPlanCard';
import { ArchivedSessionsSection } from './clubSessions/ArchivedSessionsSection';
import { CurrentSessionModals } from './clubSessions/CurrentSessionModals';
import { OpenSessionSection } from './clubSessions/OpenSessionSection';
import { OpenedSessionsSection } from './clubSessions/OpenedSessionsSection';
import { PastSessionsSection } from './clubSessions/PastSessionsSection';
import { PlannedSessionsSection } from './clubSessions/PlannedSessionsSection';
import { RemoteSection } from './clubSessions/RemoteSection';
import { ResultsSection } from './clubSessions/ResultsSection';
import { SessionHeader } from './clubSessions/SessionHeader';
import { SessionModals } from './clubSessions/SessionModals';
import { StripsSection } from './clubSessions/StripsSection';
import {
  buildDayMarks,
  coachText as buildCoachText,
  forCategory,
  isLive,
  sessionLabelText,
  today,
} from './clubSessions/sessionUtils';
import { useClubPoolQueue } from './clubSessions/useClubPoolQueue';
import { useClubRemoteSession } from './clubSessions/useClubRemoteSession';
import { useClubSessionData } from './clubSessions/useClubSessionData';
import { useClubSessionPlanning } from './clubSessions/useClubSessionPlanning';

interface ClubSessionsPanelProps {
  clubId: string;
  settings: ClubSettings;
  /** Change quand le menu global a modifié les séances */
  revision?: number;
  /** Séances modifiées depuis l'onglet (menu global à recharger) */
  onChanged?: () => void;
  /** Séance affichée parmi les ouvertes (null : la plus récente) */
  activeSessionId?: string | null;
  onActiveChange?: (id: string | null) => void;
}

export const ClubSessionsPanel: React.FC<ClubSessionsPanelProps> = ({
  clubId,
  settings,
  revision = 0,
  onChanged,
  activeSessionId = null,
  onActiveChange,
}) => {
  const { t } = useTranslation();
  const remoteServer = useRemoteApi();
  const training = useTrainingApi();
  const { api, sessions, members, coaches, bouts, remote, current, opened, load, run, name } =
    useClubSessionData(clubId, revision, activeSessionId, onChanged);

  const [openCoachIds, setOpenCoachIds] = useState<string[]>([]);
  const [label, setLabel] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [linksStrip, setLinksStrip] = useState<number | null>(null);
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [openRange, setOpenRange] = useState<AgeRange>({});
  const [switchTo, setSwitchTo] = useState('');
  // Vue liste (ouverture, séances prévues et passées) alors que des séances sont ouvertes
  const [listMode, setListMode] = useState(false);
  const [listCategory, setListCategory] = useState('');
  const [openDate, setOpenDate] = useState(today);
  // Arme de la séance à ouvrir : celle du club par défaut
  const [weaponChoice, setWeaponChoice] = useState<ClubWeaponCode[] | undefined>(undefined);
  const openWeapons = weaponChoice ?? (settings.weapon ? [settings.weapon] : []);

  const currentId = current?.id ?? null;
  const {
    remoteBusy,
    remoteCfg,
    arenaPassword,
    remoteSettingsOpen,
    setRemoteSettingsOpen,
    interfaces,
    sessionActions,
  } = useClubRemoteSession({
    api,
    remoteServer,
    training,
    settings,
    currentId,
    bouts,
    remote,
    load,
  });
  const { boutWeaponChoice, setBoutWeaponChoice, poolOpen, setPoolOpen, poolQueue, setPoolQueue } =
    useClubPoolQueue({ api, current, currentId, listMode, bouts, remote, load });
  const planning = useClubSessionPlanning({ api, remoteServer, clubId, settings, run });
  const { setPlanner, setFeedbackFor, setExportFor, planOutput, sharePlan, removePast } = planning;

  // Futures : préparées à partir d'aujourd'hui ; passées : fermées, et préparées jamais tenues
  // dont la date est dépassée ; archivées à part (docs/adr/0057)
  const day = today();
  const listed = sessions.filter(s => forCategory(s, listCategory));
  const future = listed
    .filter(s => s.status === 'planned' && s.date >= day)
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = listed
    .filter(s => s.status === 'closed' || (s.status === 'planned' && s.date < day))
    .sort((a, b) => b.date.localeCompare(a.date));
  const archived = listed
    .filter(s => s.status === 'archived')
    .sort((a, b) => b.date.localeCompare(a.date));
  const coachText = (s: ClubSession) => buildCoachText(s, coaches, t);
  const sessionLabel = (s: ClubSession) => sessionLabelText(s, coaches, t);

  const dayMarks = buildDayMarks(sessions);

  const modals = (
    <SessionModals
      clubId={clubId}
      settings={settings}
      sessions={sessions}
      members={members}
      coaches={coaches}
      dayMarks={dayMarks}
      today={today}
      planning={planning}
    />
  );

  /** Affiche une séance ouverte */
  const showSession = (id: string) => {
    setListMode(false);
    onActiveChange?.(id);
  };

  if (!current || listMode) {
    return (
      <div className="club-members">
        <OpenedSessionsSection
          opened={opened}
          sessionLabel={sessionLabel}
          showSession={showSession}
        />
        <OpenSessionSection
          api={api}
          run={run}
          clubId={clubId}
          settings={settings}
          coaches={coaches}
          dayMarks={dayMarks}
          today={today}
          openDate={openDate}
          setOpenDate={setOpenDate}
          label={label}
          setLabel={setLabel}
          openWeapons={openWeapons}
          setWeaponChoice={setWeaponChoice}
          openRange={openRange}
          setOpenRange={setOpenRange}
          openCoachIds={openCoachIds}
          setOpenCoachIds={setOpenCoachIds}
          showSession={showSession}
        />
        <PlannedSessionsSection
          api={api}
          run={run}
          future={future}
          listCategory={listCategory}
          setListCategory={setListCategory}
          planning={planning}
          sessionLabel={sessionLabel}
          showSession={showSession}
        />
        <PastSessionsSection
          api={api}
          run={run}
          past={past}
          planning={planning}
          sessionLabel={sessionLabel}
          showSession={showSession}
        />
        <ArchivedSessionsSection
          api={api}
          run={run}
          archived={archived}
          sessionLabel={sessionLabel}
          removePast={removePast}
        />
        {modals}
      </div>
    );
  }

  const { pushToTablet, saveRemoteSettings, startRemote, stopRemote } = sessionActions(current);
  const present = new Set(current.attendeeIds);
  const candidates = members.filter(m => present.has(m.id));
  const live = bouts.filter(isLive);
  const finished = bouts.filter(b => b.status === 'finished').reverse();
  const strips = Array.from({ length: current.stripCount }, (_, i) => i + 1);

  return (
    <div className="club-members">
      <SessionHeader
        api={api}
        run={run}
        current={current}
        sessions={sessions}
        opened={opened}
        live={live}
        present={present}
        switchTo={switchTo}
        setSwitchTo={setSwitchTo}
        coachText={coachText}
        sessionLabel={sessionLabel}
        showSession={showSession}
        setScanOpen={setScanOpen}
        setAttendanceOpen={setAttendanceOpen}
        setListMode={setListMode}
        setFeedbackFor={setFeedbackFor}
      />

      <ClubSessionPlanCard
        key={current.id}
        session={current}
        onEdit={() => setPlanner({ session: current })}
        onExport={() => setExportFor(current)}
        onPrint={() => void planOutput(current, 'print')}
        onShare={() => void sharePlan(current)}
        onToggle={(itemId, done) =>
          void run(() =>
            api.updateSession(current.id, {
              plan: current.plan.map(it => (it.id === itemId ? { ...it, done } : it)),
            })
          )
        }
        onSaveNotes={notes => void run(() => api.updateSession(current.id, { notes }))}
      />

      <RemoteSection
        remote={remote}
        remoteBusy={remoteBusy}
        remoteCfg={remoteCfg}
        arenaPassword={arenaPassword}
        remoteSettingsOpen={remoteSettingsOpen}
        interfaces={interfaces}
        setRemoteSettingsOpen={setRemoteSettingsOpen}
        setQrOpen={setQrOpen}
        saveRemoteSettings={saveRemoteSettings}
        startRemote={startRemote}
        stopRemote={stopRemote}
      />

      <StripsSection
        api={api}
        run={run}
        current={current}
        members={members}
        candidates={candidates}
        live={live}
        strips={strips}
        remote={remote}
        boutWeaponChoice={boutWeaponChoice}
        setBoutWeaponChoice={setBoutWeaponChoice}
        poolQueue={poolQueue}
        setPoolQueue={setPoolQueue}
        setPoolOpen={setPoolOpen}
        setLinksStrip={setLinksStrip}
        name={name}
        pushToTablet={pushToTablet}
      />

      <ResultsSection api={api} run={run} finished={finished} name={name} />

      {modals}
      <CurrentSessionModals
        api={api}
        run={run}
        load={load}
        current={current}
        settings={settings}
        members={members}
        candidates={candidates}
        strips={strips}
        remote={remote}
        attendanceOpen={attendanceOpen}
        setAttendanceOpen={setAttendanceOpen}
        poolOpen={poolOpen}
        setPoolOpen={setPoolOpen}
        setPoolQueue={setPoolQueue}
        scanOpen={scanOpen}
        setScanOpen={setScanOpen}
        linksStrip={linksStrip}
        setLinksStrip={setLinksStrip}
        qrOpen={qrOpen}
        setQrOpen={setQrOpen}
        pushToTablet={pushToTablet}
      />
    </div>
  );
};
