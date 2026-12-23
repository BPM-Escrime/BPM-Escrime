/**
 * BPM - Escrime - Mode Club (#1872) : séances. Ouverture, pointage des présents,
 * combats libres sur les pistes (appariement manuel ou scan webcam), scores, fermeture.
 * Licensed under GPL-3.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  CalendarDays,
  CalendarPlus,
  Eye,
  List,
  ClipboardList,
  FileDown,
  Lock,
  MessageSquare,
  Settings2,
  Link2,
  UserCheck,
  Pencil,
  Play,
  Shuffle,
  Trophy,
  Printer,
  Share2,
  Download,
  QrCode,
  Radio,
  ScanLine,
  Trash2,
  Unlock,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ClubBout,
  ClubCoach,
  ClubDateRange,
  ClubMember,
  ClubSession,
  ClubSessionFeedback,
  ClubSessionInput,
  ClubRecurrence,
  ClubScheduleOptions,
  ClubSettings,
} from '../../../shared/types/club';
import { inAgeRange, type AgeRange } from '../../../shared/utils/clubAge';
import { localIsoDate } from '../../../shared/utils/clubStats';
import { AgeCategoryFilter, AgeRangeSelect, ageRangeText } from './ClubAgeRange';
import { ClubAttendanceModal } from './ClubAttendanceModal';
import { ClubPoolModal } from './ClubPoolModal';
import {
  nextClubPoolBout,
  planClubPool,
  type ClubPoolPair,
} from '../../../shared/domain/clubPool/clubPool';
import { ClubFoldSection } from './ClubFoldSection';
import { ClubLobbyQr } from './ClubLobbyQr';
import { ClubRemoteSettingsModal } from './ClubRemoteSettingsModal';
import { ClubStripLinksModal } from './ClubStripLinksModal';
import {
  ALL_INTERFACES,
  TRAINING_SERVER_ID,
  loadClubRemoteSettings,
  restartNeeded,
  saveClubRemoteSettings,
  type ClubRemoteSettings,
} from './clubRemoteSettings';
import { ClubSessionFeedbackModal } from './ClubSessionFeedback';
import { ClubWeaponChips, clubWeaponLabel, sessionWeaponsLabel } from './ClubWeaponSelect';
import { MiniCalendar, type DayMark } from './MiniCalendar';
import { openTextFile, saveTextFile } from './clubFiles';
import {
  ClubShareError,
  buildPlanFile,
  parsePlanFile,
  shareFileName,
} from '../../../shared/utils/clubShare';
import { exportClubPlanToPDF, printClubPlan } from '../../../shared/utils/pdfExport/clubPlanPdf';
import { Weapon } from '../../../shared/types';
import {
  ARTISTIC_CODE,
  isRemoteScorable,
  type ClubWeaponCode,
} from '../../../shared/utils/clubWeapon';
import { formatMinutes, planAsMessage, planDuration } from '../../../shared/utils/clubPlan';
import { getPref } from '../../services/preferences';
import { ClubPlanExportModal } from './ClubPlanExportModal';
import { ClubSessionPlanner } from './ClubSessionPlanner';
import { ClubScheduleModal } from './ClubScheduleModal';
import { ClubCoachPicker, coachNames } from './ClubCoachPicker';
import { ClubSessionPlanCard } from './ClubSessionPlanCard';
import { activeSession, openClubSession, openSessions } from './clubSessionSwitch';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { ClubScanModal } from './ClubScanModal';
import ArenaQrCodesModal from '../ArenaQrCodesModal';
import { remoteAvailable, useRemoteApi } from '../../api/remoteApi';
import { useTrainingApi } from '../../api/trainingApi';

interface RemoteState {
  active: boolean;
  url: string | null;
  strips: number;
}

/** Date du jour, locale au poste (AAAA-MM-JJ) */
const today = () => localIsoDate(new Date());
/** Séance pour la catégorie choisie : plage du cours contenant la catégorie ('' = toutes) */
const forCategory = (s: ClubSession, cat: string) => !cat || inAgeRange(cat, s);
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const isLive = (b: ClubBout) => b.status === 'pending' || b.status === 'in_progress';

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

/** Combat en cours sur une piste : saisie du score par le maître d'armes */
const LiveBout: React.FC<{
  bout: ClubBout;
  name: (id: string | null) => string;
  onFinish: (scoreA: number, scoreB: number) => void;
  onCancel: () => void;
}> = ({ bout, name, onFinish, onCancel }) => {
  const { t } = useTranslation();
  const [a, setA] = useState(bout.scoreA);
  const [b, setB] = useState(bout.scoreB);
  return (
    <div className="club-bout-live">
      <label className="club-bout-side">
        <span className="font-medium">{name(bout.memberAId)}</span>
        <input
          className="form-input club-score-input"
          type="number"
          min={0}
          max={99}
          value={a}
          onChange={e => setA(Number(e.target.value))}
        />
      </label>
      <span className="club-vs">VS</span>
      <label className="club-bout-side">
        <span className="font-medium">{name(bout.memberBId)}</span>
        <input
          className="form-input club-score-input"
          type="number"
          min={0}
          max={99}
          value={b}
          onChange={e => setB(Number(e.target.value))}
        />
      </label>
      <Button variant="success" size="sm" onClick={() => onFinish(a, b)}>
        {t('clubSession.finish')}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={<X size={14} aria-hidden="true" />}
        aria-label={t('clubSession.cancel_bout')}
        title={t('clubSession.cancel_bout')}
        onClick={onCancel}
      />
    </div>
  );
};

/** Piste libre : appariement manuel parmi les présents */
const FreeStrip: React.FC<{
  candidates: ClubMember[];
  strip: number;
  onLaunch: (a: string, b: string) => void;
}> = ({ candidates, strip, onLaunch }) => {
  const { t } = useTranslation();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const options = (exclude: string) =>
    candidates
      .filter(m => m.id !== exclude)
      .map(m => (
        <option key={m.id} value={m.id}>
          {m.lastName} {m.firstName}
        </option>
      ));
  // Aucun présent pointé : le menu le dit au lieu de rester vide
  const none = candidates.length === 0;
  const placeholder = t(none ? 'clubSession.no_attendee' : 'clubSession.choose_fencer');
  // Tirage au sort : deux pointés distincts remplissent les menus (lancement manuel ensuite)
  const draw = () => {
    if (candidates.length < 2) return;
    const i = Math.floor(Math.random() * candidates.length);
    let j = Math.floor(Math.random() * (candidates.length - 1));
    if (j >= i) j += 1;
    setA(candidates[i].id);
    setB(candidates[j].id);
  };
  return (
    <div className="club-bout-free">
      <select
        className="form-input"
        value={a}
        disabled={none}
        aria-label={t('clubSession.fencer_n', { n: 1, strip })}
        onChange={e => setA(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options(b)}
      </select>
      <span className="club-vs">VS</span>
      <select
        className="form-input"
        value={b}
        disabled={none}
        aria-label={t('clubSession.fencer_n', { n: 2, strip })}
        onChange={e => setB(e.target.value)}
      >
        <option value="">{placeholder}</option>
        {options(a)}
      </select>
      <Button
        variant="ghost"
        size="sm"
        icon={<Shuffle size={14} aria-hidden="true" />}
        disabled={candidates.length < 2}
        onClick={draw}
      >
        {t('clubSession.random_draw')}
      </Button>
      <Button
        variant="primary"
        size="sm"
        icon={<Play size={14} aria-hidden="true" />}
        disabled={!a || !b}
        onClick={() => onLaunch(a, b)}
      >
        {t('clubSession.launch')}
      </Button>
    </div>
  );
};

export const ClubSessionsPanel: React.FC<ClubSessionsPanelProps> = ({
  clubId,
  settings,
  revision = 0,
  onChanged,
  activeSessionId = null,
  onActiveChange,
}) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const api = useClubApi();
  const remoteServer = useRemoteApi();
  const training = useTrainingApi();

  const [sessions, setSessions] = useState<ClubSession[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [coaches, setCoaches] = useState<ClubCoach[]>([]);
  const [openCoachIds, setOpenCoachIds] = useState<string[]>([]);
  const [bouts, setBouts] = useState<ClubBout[]>([]);
  const [label, setLabel] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const [remote, setRemote] = useState<RemoteState>({ active: false, url: null, strips: 0 });
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [linksStrip, setLinksStrip] = useState<number | null>(null);
  const [planner, setPlanner] = useState<{
    session: ClubSession | null;
    prefill?: Omit<ClubSessionInput, 'date'>;
  } | null>(null);
  const [feedbackFor, setFeedbackFor] = useState<ClubSession | null>(null);
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [openRange, setOpenRange] = useState<AgeRange>({});
  const [switchTo, setSwitchTo] = useState('');
  // Vue liste (ouverture, séances prévues et passées) alors que des séances sont ouvertes
  const [listMode, setListMode] = useState(false);
  const [listCategory, setListCategory] = useState('');
  const [remoteCfg, setRemoteCfg] = useState<ClubRemoteSettings>(loadClubRemoteSettings);
  // Mot de passe commun des pistes : en mémoire seulement, jamais enregistré
  const [arenaPassword, setArenaPassword] = useState('');
  const [remoteSettingsOpen, setRemoteSettingsOpen] = useState(false);
  const [interfaces, setInterfaces] = useState<{ name: string; address: string }[]>([]);
  const [openDate, setOpenDate] = useState(today);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  // Arme de la séance à ouvrir : celle du club par défaut
  const [weaponChoice, setWeaponChoice] = useState<ClubWeaponCode[] | undefined>(undefined);
  const openWeapons = weaponChoice ?? (settings.weapon ? [settings.weapon] : []);
  // Arme des combats lancés : choix parmi celles de la séance quand elle en a plusieurs (ADR-0086)
  const [boutWeaponChoice, setBoutWeaponChoice] = useState<Weapon | ''>('');
  // Poule d'entraînement : combats restant à lancer (en mémoire), lancés sur les pistes libres
  const [poolOpen, setPoolOpen] = useState(false);
  const [poolQueue, setPoolQueue] = useState<ClubPoolPair[]>([]);
  const poolLaunching = useRef(false);

  const current = activeSession(sessions, activeSessionId);
  const opened = openSessions(sessions);

  const load = useCallback(async () => {
    const [list, mem, coachList] = await Promise.all([
      api.listSessions(clubId),
      api.listMembers(clubId),
      api.listCoaches(clubId, true),
    ]);
    setSessions(list);
    setMembers(mem);
    setCoaches(coachList);
    const open = activeSession(list, activeSessionId);
    setBouts(open ? await api.listBouts({ sessionId: open.id, includeUnfinished: true }) : []);
    setRemote(await api.remoteStatus());
  }, [api, clubId, activeSessionId]);

  useEffect(() => {
    void load();
  }, [load, revision]);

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

  const currentId = current?.id ?? null;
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

  // Autre séance affichée : la file de la poule ne la suit pas
  useEffect(() => setPoolQueue([]), [currentId]);

  // Piste libre et combat de la file sans tireur occupé : lancement automatique
  useEffect(() => {
    if (!current || listMode || poolQueue.length === 0 || poolLaunching.current) return;
    const liveBouts = bouts.filter(isLive);
    const usedStrips = new Set(liveBouts.map(b => b.strip));
    const strip = Array.from({ length: current.stripCount }, (_, i) => i + 1).find(
      n => !usedStrips.has(n)
    );
    if (strip === undefined) return;
    const busy = new Set(liveBouts.flatMap(b => [b.memberAId ?? '', b.memberBId ?? '']));
    const idx = nextClubPoolBout(poolQueue, busy);
    if (idx < 0) return;
    const [a, b] = poolQueue[idx];
    const weapons = current.weapons.filter(isRemoteScorable);
    const weapon =
      weapons.length > 1 ? (weapons.find(w => w === boutWeaponChoice) ?? weapons[0]) : undefined;
    poolLaunching.current = true;
    setPoolQueue(q => q.filter((_, i) => i !== idx));
    void (async () => {
      try {
        const created = await api.createBout({
          sessionId: current.id,
          memberAId: a,
          memberBId: b,
          strip,
          ...(weapon ? { weapon } : {}),
        });
        await api.startBout(created.id);
        if (remote.active && (await api.pushBout(created.id)) === 'busy') {
          showToast(t('clubSession.remote_busy'), 'warning');
        }
      } catch (e) {
        setPoolQueue([]);
        showToast(errText(e), 'error');
      } finally {
        poolLaunching.current = false;
        await load();
      }
    })();
  }, [
    poolQueue,
    bouts,
    current,
    listMode,
    boutWeaponChoice,
    remote.active,
    api,
    load,
    showToast,
    t,
  ]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      showToast(errText(e), 'error');
    }
    await load();
    onChanged?.();
  };

  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
  const name = (id: string | null) => {
    const m = id ? byId.get(id) : undefined;
    return m ? `${m.lastName} ${m.firstName}` : '?';
  };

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
  /** Intitulé + catégories du cours + maîtres d'armes + série */
  const coachText = (s: ClubSession) => {
    const names = coachNames(s.coachIds ?? [], coaches);
    return names ? t('clubCoach.by', { names }) : '';
  };
  const sessionLabel = (s: ClubSession) =>
    [
      s.startTime ?? '',
      s.label ?? '',
      ageRangeText(s, t),
      coachText(s),
      s.seriesId ? t('clubPlan.series_badge') : '',
    ]
      .filter(Boolean)
      .join(' · ');

  const savePlan = (data: ClubSessionInput, recurrence?: ClubRecurrence) => {
    const target = planner?.session;
    setPlanner(null);
    const input = { ...data, planned: true, stripCount: settings.stripCount };
    void run(async () => {
      if (target) await api.updateSession(target.id, data);
      else if (recurrence) {
        const created = await api.createSeries(clubId, input, recurrence);
        showToast(t('clubPlan.series_created', { count: created.length }), 'success');
      } else await api.createSession(clubId, input);
    });
  };

  /** Séances sur jours d'ouverture (une série), puis fermetures (suppression des prévues) */
  const generateSchedule = (data: ClubSessionInput, options: ClubScheduleOptions) => {
    setScheduleOpen(false);
    void run(async () => {
      const res = await api.generateSessions(
        clubId,
        { ...data, planned: true, stripCount: settings.stripCount },
        options
      );
      showToast(
        t('clubSchedule.created', { count: res.created.length, skipped: res.skipped }),
        'success'
      );
    });
  };

  const closePeriod = async (periods: ClubDateRange[], count: number) => {
    setScheduleOpen(false);
    if (count === 0) return;
    const ok = await confirm({
      message: t('clubSchedule.close_confirm', { count, periods: periods.length }),
      confirmLabel: t('actions.delete'),
    });
    if (!ok) return;
    void run(async () => {
      const n = await api.deletePlannedInPeriods(clubId, periods);
      showToast(t('clubSchedule.deleted', { count: n }), 'success');
    });
  };

  const removePlanned = async (s: ClubSession) => {
    const ok = await confirm({
      message: t('clubPlan.delete_confirm', { date: s.date }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) await run(() => api.deleteSession(s.id));
  };

  /** Supprime une séance passée (et ses combats) après confirmation */
  const removePast = async (s: ClubSession) => {
    const ok = await confirm({
      message: t('clubSession.delete_past_confirm', { date: s.date }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) await run(() => api.deleteSession(s.id));
  };

  const saveFeedback = (
    s: ClubSession,
    feedback: ClubSessionFeedback,
    perMember: Record<string, string>
  ) => {
    setFeedbackFor(null);
    void run(async () => {
      await api.updateSession(s.id, { feedback });
      for (const memberId of s.attendeeIds) {
        const text = (perMember[memberId] ?? '').trim();
        if (text !== (s.memberFeedback[memberId] ?? '')) {
          await api.setMemberFeedback(s.id, memberId, text);
        }
      }
      showToast(t('clubFeedback.saved'), 'success');
    });
  };

  const [exportFor, setExportFor] = useState<ClubSession | null>(null);

  const feedbackModal = feedbackFor && (
    <ClubSessionFeedbackModal
      session={feedbackFor}
      members={members}
      onSave={(fb, per) => saveFeedback(feedbackFor, fb, per)}
      onClose={() => setFeedbackFor(null)}
    />
  );

  /** Plan de cours : export PDF ou impression, avec l'identité du club */
  const planOutput = async (s: ClubSession, mode: 'pdf' | 'print') => {
    const opts = {
      clubName: settings.name,
      logo: settings.logo,
      weaponLabel: sessionWeaponsLabel(s, t) || undefined,
    };
    try {
      if (mode === 'pdf') await exportClubPlanToPDF(s, opts);
      else await printClubPlan(s, opts);
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  const exportModal = exportFor && (
    <ClubPlanExportModal
      onPdf={() => void planOutput(exportFor, 'pdf')}
      onJson={() => void exportPlan(exportFor)}
      onClose={() => setExportFor(null)}
    />
  );

  /** Plan partageable (fichier JSON sans date, présents ni bilan) */
  const exportPlan = async (s: ClubSession) => {
    try {
      if (
        await saveTextFile(shareFileName('plan', s.label), buildPlanFile(s), t('clubPlan.export'))
      ) {
        showToast(t('clubPlan.plan_exported'), 'success');
      }
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  /** Plan de cours en message, envoyé au webhook réglé dans les paramètres (ADR-0102) */
  const sharePlan = async (s: ClubSession) => {
    const url = getPref('webhookUrl').trim();
    if (!url) {
      showToast(t('clubPlan.webhook_missing'), 'error');
      return;
    }
    const text = planAsMessage(
      s,
      { title: t('clubPlan.plan'), objectives: t('clubPlan.objectives') },
      settings.name
    );
    const result = await remoteServer.sendWebhookMessage(url, text);
    if (result.success) showToast(t('clubPlan.webhook_sent'), 'success');
    else showToast(t('clubPlan.webhook_failed'), 'error');
  };

  /** Plan reçu d'un autre utilisateur : ouvert dans l'éditeur pour choisir la date */
  const importPlan = async () => {
    try {
      const text = await openTextFile(t('clubPlan.import_plan'));
      if (text === null) return;
      setPlanner({ session: null, prefill: parsePlanFile(text) });
    } catch (e) {
      showToast(e instanceof ClubShareError ? t(`clubShare.error_${e.code}`) : errText(e), 'error');
    }
  };

  /** Jours ayant déjà une séance, marqués dans les calendriers */
  const dayMarks: Record<string, DayMark> = {};
  for (const s of sessions)
    if (!dayMarks[s.date] || s.status === 'open')
      dayMarks[s.date] = s.status === 'archived' ? 'closed' : s.status;

  const scheduleModal = scheduleOpen && (
    <ClubScheduleModal
      coaches={coaches}
      sessions={sessions}
      today={today()}
      stripCount={settings.stripCount}
      onClose={() => setScheduleOpen(false)}
      onGenerate={generateSchedule}
      onClosePeriod={(periods, count) => void closePeriod(periods, count)}
    />
  );
  const plannerModal = planner && (
    <ClubSessionPlanner
      clubId={clubId}
      session={planner.session}
      series={
        planner.session?.seriesId
          ? sessions.filter(s => s.seriesId === planner.session?.seriesId)
          : []
      }
      prefill={planner.prefill}
      defaultDate={today()}
      defaultWeapon={settings.weapon}
      coaches={coaches}
      marks={dayMarks}
      onSave={savePlan}
      onClose={() => setPlanner(null)}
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
        {opened.length > 0 && (
          <ClubFoldSection
            id="club-opened"
            tone="green"
            title={t('clubSessionMenu.opened_list', { count: opened.length })}
          >
            <table className="table">
              <tbody>
                {opened.map(s => (
                  <tr key={s.id}>
                    <td className="font-medium">{s.date}</td>
                    <td>{sessionLabel(s)}</td>
                    <td className="club-actions">
                      <Button
                        size="sm"
                        variant="primary"
                        icon={<Eye size={14} aria-hidden="true" />}
                        onClick={() => showSession(s.id)}
                      >
                        {t('clubSessionMenu.show')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ClubFoldSection>
        )}
        <ClubFoldSection id="club-open" tone="blue" title={t('clubSession.open_title')}>
          <div className="club-open-form">
            <div className="form-label">
              <MiniCalendar
                value={openDate}
                today={today()}
                marks={dayMarks}
                label={t('clubPlan.date')}
                onChange={setOpenDate}
              />
            </div>
            <div className="club-open-fields">
              <label className="form-label">
                {t('clubSession.label')}
                <input
                  className="form-input"
                  value={label}
                  maxLength={100}
                  placeholder={t('clubSession.label_ph')}
                  onChange={e => setLabel(e.target.value)}
                />
              </label>
              <div className="club-row">
                <ClubWeaponChips value={openWeapons} onChange={setWeaponChoice} />
                <AgeRangeSelect value={openRange} onChange={setOpenRange} />
              </div>
              <ClubCoachPicker coaches={coaches} value={openCoachIds} onChange={setOpenCoachIds} />
              <div className="club-open-actions">
                <Button
                  variant="primary"
                  data-tour="club-open-session"
                  icon={<CalendarPlus size={15} aria-hidden="true" />}
                  onClick={() =>
                    void run(async () => {
                      const created = await api.createSession(clubId, {
                        date: openDate,
                        label,
                        weapons: openWeapons,
                        stripCount: settings.stripCount,
                        ageFrom: openRange.ageFrom,
                        ageTo: openRange.ageTo,
                        coachIds: openCoachIds,
                      });
                      setLabel('');
                      setOpenCoachIds([]);
                      showSession(created.id);
                    })
                  }
                >
                  {t('clubSession.open')}
                </Button>
              </div>
            </div>
          </div>
        </ClubFoldSection>
        <ClubFoldSection
          id="club-planned"
          tone="violet"
          title={t('clubPlan.future', { count: future.length })}
          actions={
            <>
              <div className="club-course-filter">
                <AgeCategoryFilter
                  value={listCategory}
                  onChange={setListCategory}
                  label={t('clubAge.course_for')}
                />
              </div>
              <Button
                icon={<Download size={15} aria-hidden="true" />}
                onClick={() => void importPlan()}
              >
                {t('clubPlan.import_plan')}
              </Button>
              <Button
                icon={<CalendarDays size={15} aria-hidden="true" />}
                onClick={() => setScheduleOpen(true)}
              >
                {t('clubSchedule.open_btn')}
              </Button>
              <Button
                data-tour="club-plan-session"
                icon={<ClipboardList size={15} aria-hidden="true" />}
                onClick={() => setPlanner({ session: null })}
              >
                {t('clubPlan.prepare')}
              </Button>
            </>
          }
        >
          {future.length === 0 ? (
            <p className="club-muted">{t('clubPlan.none_planned')}</p>
          ) : (
            <table className="table">
              <tbody>
                {future.map(s => (
                  <tr key={s.id}>
                    <td className="font-medium">{s.date}</td>
                    <td>{sessionLabel(s)}</td>
                    <td className="text-sm text-muted">
                      {t('clubPlan.summary', {
                        count: s.plan.length,
                        duration: formatMinutes(planDuration(s.plan)),
                      })}
                    </td>
                    <td className="club-actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Pencil size={14} aria-hidden="true" />}
                        onClick={() => setPlanner({ session: s })}
                      >
                        {t('clubPlan.edit')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<FileDown size={14} aria-hidden="true" />}
                        aria-label={t('clubPlan.export')}
                        title={t('clubPlan.export')}
                        onClick={() => setExportFor(s)}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Share2 size={14} aria-hidden="true" />}
                        aria-label={t('clubPlan.share_webhook')}
                        title={t('clubPlan.share_webhook')}
                        onClick={() => void sharePlan(s)}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Printer size={14} aria-hidden="true" />}
                        aria-label={t('clubPlan.print')}
                        title={t('clubPlan.print')}
                        onClick={() => void planOutput(s, 'print')}
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        icon={<Play size={14} aria-hidden="true" />}
                        onClick={() =>
                          void run(async () => {
                            await api.startSession(s.id);
                            showSession(s.id);
                          })
                        }
                      >
                        {t('clubPlan.start')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 size={14} aria-hidden="true" />}
                        aria-label={t('actions.delete')}
                        title={t('actions.delete')}
                        onClick={() => void removePlanned(s)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </ClubFoldSection>
        <ClubFoldSection
          id="club-past"
          tone="slate"
          title={t('clubSession.past_count', { count: past.length })}
        >
          {past.length === 0 ? (
            <EmptyState title={t('clubSession.none')} />
          ) : (
            <table className="table">
              <tbody>
                {past.map(s => (
                  <tr key={s.id}>
                    <td className="font-medium">{s.date}</td>
                    <td>
                      {sessionLabel(s)}
                      {s.status === 'planned' && (
                        <span className="club-tag">{t('clubSession.not_held')}</span>
                      )}
                    </td>
                    <td className="text-sm text-muted">
                      {s.status === 'planned'
                        ? t('clubPlan.summary', {
                            count: s.plan.length,
                            duration: formatMinutes(planDuration(s.plan)),
                          })
                        : t('clubSession.present_count', { count: s.attendeeIds.length })}
                      {s.feedback?.rating ? ` · ${'★'.repeat(s.feedback.rating)}` : ''}
                    </td>
                    <td className="club-actions">
                      {s.status === 'planned' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Play size={14} aria-hidden="true" />}
                          onClick={() =>
                            void run(async () => {
                              await api.startSession(s.id);
                              showSession(s.id);
                            })
                          }
                        >
                          {t('clubPlan.start')}
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<MessageSquare size={14} aria-hidden="true" />}
                            onClick={() => setFeedbackFor(s)}
                          >
                            {t('clubFeedback.button')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Unlock size={14} aria-hidden="true" />}
                            onClick={() =>
                              void run(async () => {
                                await api.reopenSession(s.id);
                                showSession(s.id);
                              })
                            }
                          >
                            {t('clubSession.reopen')}
                          </Button>
                        </>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Archive size={14} aria-hidden="true" />}
                        onClick={() => void run(() => api.archiveSession(s.id))}
                      >
                        {t('clubSession.archive')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 size={14} aria-hidden="true" />}
                        aria-label={t('actions.delete')}
                        title={t('actions.delete')}
                        onClick={() =>
                          void (s.status === 'planned' ? removePlanned(s) : removePast(s))
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </ClubFoldSection>
        <ClubFoldSection
          id="club-archived"
          tone="stone"
          title={t('clubSession.archived_count', { count: archived.length })}
        >
          {archived.length === 0 ? (
            <p className="club-muted">{t('clubSession.none_archived')}</p>
          ) : (
            <table className="table">
              <tbody>
                {archived.map(s => (
                  <tr key={s.id}>
                    <td className="font-medium">{s.date}</td>
                    <td>
                      {sessionLabel(s)}
                      {!s.closedAt && <span className="club-tag">{t('clubSession.not_held')}</span>}
                    </td>
                    <td className="text-sm text-muted">
                      {s.closedAt
                        ? t('clubSession.present_count', { count: s.attendeeIds.length })
                        : ''}
                      {s.feedback?.rating ? ` · ${'★'.repeat(s.feedback.rating)}` : ''}
                    </td>
                    <td className="club-actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<ArchiveRestore size={14} aria-hidden="true" />}
                        onClick={() => void run(() => api.unarchiveSession(s.id))}
                      >
                        {t('clubSession.unarchive')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 size={14} aria-hidden="true" />}
                        aria-label={t('actions.delete')}
                        title={t('actions.delete')}
                        onClick={() => void removePast(s)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </ClubFoldSection>
        {plannerModal}
        {scheduleModal}
        {feedbackModal}
        {exportModal}
      </div>
    );
  }

  /** Combat lancé : envoyé à la tablette de sa piste si la saisie distante est active */
  const pushToTablet = async (boutId: string) => {
    if (!remote.active) return;
    const r = await api.pushBout(boutId);
    if (r === 'busy') showToast(t('clubSession.remote_busy'), 'warning');
  };

  /** Thème des écrans et mot de passe commun des pistes, sur le serveur en cours */
  const applyScreens = async (theme: ClubRemoteSettings['theme'], pwd: string, strips: number) => {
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

  // Armes de compétition de la séance ; l'arme principale est celle d'un combat par défaut
  const boutWeapons = current.weapons.filter(isRemoteScorable);
  const boutWeapon: Weapon | undefined =
    boutWeapons.length > 1
      ? (boutWeapons.find(w => w === boutWeaponChoice) ?? boutWeapons[0])
      : undefined;
  const present = new Set(current.attendeeIds);
  const candidates = members.filter(m => present.has(m.id));
  const live = bouts.filter(isLive);
  const finished = bouts.filter(b => b.status === 'finished').reverse();
  const strips = Array.from({ length: current.stripCount }, (_, i) => i + 1);

  /** Annule un combat terminé : il quitte les résultats et toutes les statistiques */
  const cancelFinished = async (b: ClubBout) => {
    const ok = await confirm({
      message: t('clubSession.cancel_bout_confirm'),
      confirmLabel: t('clubSession.cancel_bout'),
    });
    if (ok) await run(() => api.cancelBout(b.id));
  };

  const closeSession = async () => {
    const ok = await confirm({
      message: t('clubSession.close_confirm', { count: live.length }),
      confirmLabel: t('clubSession.close'),
    });
    if (!ok) return;
    await run(() => api.closeSession(current.id));
    // Fin de séance : proposer le bilan
    setFeedbackFor({ ...current, status: 'closed' });
  };

  /** Autres séances : ouvertes, prévues (par date) puis passées récentes */
  const switchTargets = [
    ...opened.filter(s => s.id !== current.id),
    ...sessions.filter(s => s.status === 'planned').sort((a, b) => a.date.localeCompare(b.date)),
    ...sessions
      .filter(s => s.status === 'closed')
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10),
  ];

  /** Bascule sans fermer la séance en cours : elle reste ouverte jusqu'à sa fermeture */
  const switchSession = async () => {
    const target = sessions.find(s => s.id === switchTo);
    if (!target) return;
    setSwitchTo('');
    await run(async () => {
      await openClubSession(api, target);
      showSession(target.id);
    });
  };

  return (
    <div className="club-members">
      <section className="club-card club-card--green">
        <div className="club-row club-row--between">
          <h2 className="club-card-title">
            {t('clubSession.current', { date: current.date })}
            {current.label ? ` · ${current.label}` : ''}
            {ageRangeText(current, t) ? ` · ${ageRangeText(current, t)}` : ''}
            {coachText(current) ? ` · ${coachText(current)}` : ''}
            {sessionWeaponsLabel(current, t) ? ` · ${sessionWeaponsLabel(current, t)}` : ''}
          </h2>
          <Button
            variant="primary"
            data-tour="club-scan"
            icon={<ScanLine size={15} aria-hidden="true" />}
            onClick={() => setScanOpen(true)}
          >
            {t('clubSession.scan')}
          </Button>
          <Button
            icon={<UserCheck size={15} aria-hidden="true" />}
            data-tour="club-attendance"
            // Pulsation bleue tant que personne n'est pointé
            className={present.size === 0 ? 'club-pulse-blue' : undefined}
            onClick={() => setAttendanceOpen(true)}
          >
            {t('clubAttendance.button', { count: present.size })}
          </Button>
          <Button
            icon={<MessageSquare size={15} aria-hidden="true" />}
            onClick={() => setFeedbackFor(current)}
          >
            {t('clubFeedback.button')}
          </Button>
          <Button
            variant="ghost"
            icon={<List size={15} aria-hidden="true" />}
            onClick={() => setListMode(true)}
          >
            {t('clubSessionMenu.all_sessions')}
          </Button>
          <Button
            variant="danger"
            icon={<Lock size={15} aria-hidden="true" />}
            onClick={() => void closeSession()}
          >
            {t('clubSession.close')}
          </Button>
        </div>
        {switchTargets.length > 0 && (
          <div className="club-row">
            <select
              className="form-input"
              value={switchTo}
              aria-label={t('clubSessionMenu.switch_to')}
              onChange={e => setSwitchTo(e.target.value)}
            >
              <option value="">{t('clubSessionMenu.switch_to')}</option>
              {switchTargets.map(s => (
                <option key={s.id} value={s.id}>
                  {s.date}
                  {sessionLabel(s) ? ` · ${sessionLabel(s)}` : ''}
                  {s.status === 'closed' ? ` (${t('clubSessionMenu.past_tag')})` : ''}
                  {s.status === 'open' ? ` (${t('clubSessionMenu.open_tag')})` : ''}
                </option>
              ))}
            </select>
            <Button
              icon={<ArrowRightLeft size={15} aria-hidden="true" />}
              disabled={!switchTo}
              onClick={() => void switchSession()}
            >
              {t('clubSessionMenu.switch')}
            </Button>
          </div>
        )}
      </section>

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

      <ClubFoldSection id="club-strips" tone="orange" title={t('clubSession.strips')}>
        {boutWeapons.length > 1 && (
          <label className="form-label club-bout-weapon">
            {t('clubSession.bout_weapon')}
            <select
              className="form-input"
              value={boutWeapon ?? ''}
              onChange={e => setBoutWeaponChoice(e.target.value as Weapon | '')}
            >
              {boutWeapons.map(w => (
                <option key={w} value={w}>
                  {clubWeaponLabel(w, t)}
                </option>
              ))}
            </select>
          </label>
        )}
        {candidates.length < 2 && live.length === 0 && (
          <p className="club-muted">
            {members.length === 0 ? t('club.no_members_desc') : t('clubSession.need_two')}
          </p>
        )}
        <div className="club-row">
          <Button
            icon={<Trophy size={15} aria-hidden="true" />}
            disabled={candidates.length < 2}
            onClick={() => setPoolOpen(true)}
          >
            {t('clubSession.pool_button')}
          </Button>
          {poolQueue.length > 0 && (
            <>
              <span className="club-muted">
                {t('clubSession.pool_remaining', { count: poolQueue.length })}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setPoolQueue([])}>
                {t('clubSession.pool_stop')}
              </Button>
            </>
          )}
        </div>
        <ul className="club-strips">
          {strips.map(n => {
            const bout = live.find(b => b.strip === n);
            return (
              <li key={n} className="club-strip">
                <span className="club-strip-label">{t('clubSession.strip_n', { n })}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Link2 size={14} aria-hidden="true" />}
                  disabled={!remote.active || !remote.url}
                  aria-label={t('clubStrip.open', { n })}
                  title={remote.active ? t('clubStrip.open', { n }) : t('clubStrip.needs_remote')}
                  onClick={() => setLinksStrip(n)}
                />
                {bout ? (
                  <LiveBout
                    key={bout.id}
                    bout={bout}
                    name={name}
                    onFinish={(a, b) =>
                      void run(() => api.finishBout(bout.id, { scoreA: a, scoreB: b }))
                    }
                    onCancel={() =>
                      void run(async () => {
                        await api.cancelBout(bout.id);
                        await api.releaseBout(bout.id);
                      })
                    }
                  />
                ) : (
                  <FreeStrip
                    candidates={candidates}
                    strip={n}
                    onLaunch={(a, b) =>
                      void run(async () => {
                        const created = await api.createBout({
                          sessionId: current.id,
                          memberAId: a,
                          memberBId: b,
                          strip: n,
                          ...(boutWeapon ? { weapon: boutWeapon } : {}),
                        });
                        await api.startBout(created.id);
                        await pushToTablet(created.id);
                      })
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      </ClubFoldSection>

      <ClubFoldSection
        id="club-results"
        tone="rose"
        title={t('clubSession.results', { count: finished.length })}
      >
        {finished.length > 0 && (
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('clubSession.col_strip')}</th>
                <th scope="col">{t('clubSession.col_bout')}</th>
                <th scope="col">{t('clubSession.col_score')}</th>
                <th scope="col">
                  <span className="sr-only">{t('clubSession.cancel_bout')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {finished.map(b => (
                <tr key={b.id}>
                  <td className="text-sm text-muted">{b.strip ?? '-'}</td>
                  <td>
                    <span className={b.winnerId === b.memberAId ? 'font-medium' : undefined}>
                      {name(b.memberAId)}
                    </span>
                    {' – '}
                    <span className={b.winnerId === b.memberBId ? 'font-medium' : undefined}>
                      {name(b.memberBId)}
                    </span>
                  </td>
                  <td>
                    {b.scoreA} – {b.scoreB}
                  </td>
                  <td>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 size={14} aria-hidden="true" />}
                      aria-label={t('clubSession.cancel_bout')}
                      title={t('clubSession.cancel_bout')}
                      onClick={() => void cancelFinished(b)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ClubFoldSection>

      {plannerModal}
      {scheduleModal}
      {feedbackModal}
      {exportModal}
      {attendanceOpen && (
        <ClubAttendanceModal
          session={current}
          members={members}
          onToggle={(memberId, on) => void run(() => api.setAttendance(current.id, memberId, on))}
          onRangeChange={r =>
            void run(() =>
              api.updateSession(current.id, { ageFrom: r.ageFrom ?? null, ageTo: r.ageTo ?? null })
            )
          }
          onClose={() => setAttendanceOpen(false)}
        />
      )}
      {poolOpen && (
        <ClubPoolModal
          attendees={candidates}
          onClose={() => setPoolOpen(false)}
          onConfirm={ids => {
            setPoolOpen(false);
            setPoolQueue(planClubPool(ids));
          }}
        />
      )}
      {scanOpen && (
        <ClubScanModal
          session={current}
          onClose={() => setScanOpen(false)}
          onLaunched={boutId => void pushToTablet(boutId).finally(() => void load())}
        />
      )}
      {linksStrip !== null && remote.url && (
        <ClubStripLinksModal
          baseUrl={remote.url}
          strip={linksStrip}
          onClose={() => setLinksStrip(null)}
        />
      )}
      {qrOpen && remote.url && (
        <ArenaQrCodesModal
          arenas={strips.map(n => ({
            number: n,
            refereeUrl: `${remote.url}/arene${n}/arbitre`,
            matchOrderUrl: `${remote.url}/arene${n}/matchs`,
          }))}
          competitionTitle={settings.name}
          onClose={() => setQrOpen(false)}
        />
      )}
    </div>
  );
};
