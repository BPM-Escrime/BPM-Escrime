/**
 * BPM - Escrime - État et actions de la gestion des arbitres
 * Licensed under GPL-3.0
 */

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Referee,
  Match,
  Pool,
  Competition,
  MatchStatus,
  type RefereeingSettings,
} from '../../../shared/types';
import {
  resolveRefereeing,
  type ResolvedRefereeing,
} from '../../../shared/domain/referees/refereeingSettings';
import {
  keptRefereeIds,
  matchRefereeList,
  type MatchRefereeEntry,
} from '../../../shared/domain/referees/matchRefereeList';
import { useBpmClient } from '../../api/BpmClientContext';
import { refereeFromDTO, registerRefereeInput, splitRefereeName } from '../../api/refereeMapping';
import { RefereeManager, RefereeRotationConfig } from '../../../shared/services/refereeManager';
import {
  autoAssignReferees,
  AutoAssignShortage,
} from '../../../shared/domain/referees/refereeAutoAssign';
import {
  NeutralityRules,
  neutralityConflicts,
} from '../../../shared/domain/referees/refereeMatching';
import { parseEngardeRefereeFile } from '../../../shared/utils/fileParser';
import { computeRefereeMatchStats, TableauMatchLike } from '../../../shared/utils/refereeStats';
import { useToast } from '../Toast';
import { useTranslation } from '../../hooks/useTranslation';
import { useBusyElsewhere } from '../../hooks/useBusyElsewhere';
import { useRefereeAbsences } from '../../hooks/useRefereeAbsences';
import { useDurationSources } from '../../hooks/useDurationSources';
import { absentForSlot, slotOfPools } from '../../../shared/domain/availability/refereeSlots';
import { exportFileName } from '../../../shared/utils/fileNames';
import { fileLabel } from '../../../shared/utils/pdfExport/fileLabels';

export interface RefereeManagerProps {
  competition: Competition;
  referees: Referee[];
  pools: Pool[];
  matches: Match[];
  /** Matchs de poule de tous les tours (statistiques) ; défaut : matches */
  statsPoolMatches?: Match[];
  /** Matchs de tableau + consolantes (statistiques) */
  statsTableauMatches?: TableauMatchLike[];
  onRefereesChange: (referees: Referee[]) => void;
  /** « extras » : arbitres avec leur rôle des matchs pourvus d’un assistant ou d’une vidéo */
  onAssignmentsChange: (
    assignments: Map<string, Referee>,
    extras?: Map<string, MatchRefereeEntry[]>
  ) => void;
}

export function useRefereeManager({
  competition,
  referees,
  pools,
  matches,
  statsPoolMatches,
  statsTableauMatches,
  onRefereesChange,
  onAssignmentsChange,
}: RefereeManagerProps) {
  const { t } = useTranslation();
  // Journée multi-épreuves (#1714) : occupation dans les autres épreuves
  const busyElsewhere = useBusyElsewhere(competition.id);
  // Arrivée, départ et pauses des arbitres de la journée (docs/adr/0068)
  const absences = useRefereeAbsences(competition.id);
  const durations = useDurationSources();
  const client = useBpmClient();
  const { showToast } = useToast();
  // Réglages d'affectation enregistrés dans l'épreuve (docs/adr/0014), lus aussi par le MCP
  const saved = resolveRefereeing(competition.settings?.refereeing);
  const savedKey = JSON.stringify(saved);
  const toConfig = (r: ResolvedRefereeing): RefereeRotationConfig => ({
    maxConsecutiveMatches: r.maxConsecutiveMatches,
    minRestTimeMinutes: r.minRestTimeMinutes,
    avoidSameClub: r.neutrality.club,
    balanceAssignment: r.balance,
  });
  const [config, setConfig] = useState<RefereeRotationConfig>(() => toConfig(saved));
  const [assignments, setAssignments] = useState<Map<string, Referee>>(new Map());
  // Affectation optimale (#1959) : neutralité réglable, verrous manuels, diagnostic
  const [neutrality, setNeutrality] = useState<NeutralityRules>(() => saved.neutrality);
  // Réglages relus (autre poste, MCP) : l'écran suit
  useEffect(() => {
    const next = resolveRefereeing(competition.settings?.refereeing);
    setConfig(toConfig(next));
    setNeutrality(next.neutrality);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- savedKey résume competition.settings.refereeing : relu quand le réglage enregistré change
  }, [savedKey]);
  /** Enregistre un réglage par le moteur (fusion côté moteur) ; l'écran affiche l'échec */
  const saveRefereeing = (patch: RefereeingSettings) => {
    client
      .call('setRefereeingSettings', { competitionId: competition.id, ...patch })
      .catch((e: unknown) =>
        showToast(
          t('refereeManager.settings_save_failed', {
            message: e instanceof Error ? e.message : String(e),
          }),
          'error'
        )
      );
  };
  const [lockedMatchIds, setLockedMatchIds] = useState<Set<string>>(new Set());
  const [shortages, setShortages] = useState<AutoAssignShortage[] | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [activeTab, setActiveTab] = useState<'referees' | 'assignments' | 'history' | 'stats'>(
    'referees'
  );
  const [newReferee, setNewReferee] = useState({
    name: '',
    club: '',
    license: '',
    category: '',
    nationality: 'FRA',
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addError, setAddError] = useState('');
  const [importStatus, setImportStatus] = useState<{ count: number; errors: string[] } | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [historyRows, setHistoryRows] = useState<
    Array<{
      matchId: string;
      matchNumber: number;
      poolName: string | null;
      fencerAName: string;
      fencerBName: string;
      scoreA: number | null;
      scoreB: number | null;
      status: string;
      refereeId: string | null;
      refereeName: string | null;
    }>
  >([]);

  const loadHistory = useCallback(async () => {
    try {
      const rows = await client.query('listRefereeMatches', { competitionId: competition.id });
      setHistoryRows(rows);
    } catch {
      /* silencieux */
    }
  }, [client, competition.id]);

  useEffect(() => {
    const initial = new Map<string, Referee>();
    for (const m of matches) {
      if (m.referee) initial.set(m.id, m.referee);
    }
    setAssignments(initial);
  }, [matches]);

  useEffect(() => {
    if (activeTab === 'history') loadHistory();
  }, [activeTab, loadHistory]);

  // Instance recréée à chaque assignation auto : l'historique interne (compteur de matchs
  // consécutifs, assignedMatches) d'un run précédent bloquait tous les arbitres au run suivant.
  const [manager, setManager] = useState(
    () =>
      new RefereeManager(
        referees.map(r => ({ ...r })),
        config
      )
  );
  useEffect(() => {
    setManager(
      new RefereeManager(
        referees.map(r => ({ ...r })),
        config
      )
    );
  }, [referees, config]);

  /** Arbitres absents sur le créneau : poules à affecter, même règle que la commande */
  const absentNow = () => {
    const pending = new Set(pendingMatches.map(m => m.id));
    const targets = pools.filter(p => p.matches?.some(m => pending.has(m.id)));
    return absentForSlot(
      absences,
      {
        id: competition.id,
        weapon: competition.weapon,
        gender: competition.gender,
        category: competition.category,
        poolMaxScore: competition.settings?.defaultPoolMaxScore,
        tableauMaxScore: competition.settings?.defaultTableMaxScore,
      },
      slotOfPools(targets.map(p => p.matches?.length ?? 0)),
      Date.now(),
      durations
    );
  };

  const handleAutoAssign = () => {
    // Copies : le service mute les arbitres (assignedMatches, status) — ne pas toucher l'état React
    const fresh = new RefereeManager(
      referees.map(r => ({ ...r })),
      config
    );
    // Matchs déjà arbitrés : rotation équitable
    const matchesToday = new Map<string, number>();
    for (const m of statsPoolMatches ?? matches) {
      if (m.status === MatchStatus.FINISHED && m.referee?.id) {
        matchesToday.set(m.referee.id, (matchesToday.get(m.referee.id) ?? 0) + 1);
      }
    }
    // Assistant et vidéo selon le réglage de l’épreuve (docs/adr/0084 §3, §4)
    const { roles } = resolveRefereeing(competition.settings?.refereeing, competition.settings);
    const result = autoAssignReferees(pendingMatches, pools, referees, {
      neutrality: { ...neutrality, club: config.avoidSameClub },
      balance: config.balanceAssignment,
      lockedMatchIds,
      current: assignments,
      // Occupés ailleurs, ou absents sur le créneau : même règle que la commande (docs/adr/0068)
      // Gardés sur un match du tour : jamais reposés ailleurs (docs/adr/0084 §6)
      busyElsewhere: new Set([
        ...Object.keys(busyElsewhere),
        ...absentNow(),
        ...keptRefereeIds(pendingMatches, roles, lockedMatchIds),
      ]),
      matchesToday,
      roles,
    });
    // Matchs en attente non couverts : sans arbitre (signalés dans le diagnostic)
    const newAssignments = new Map(assignments);
    for (const m of pendingMatches) newAssignments.delete(m.id);
    const extras = new Map<string, MatchRefereeEntry[]>();
    for (const m of pendingMatches) {
      const ref = result.assignments.get(m.id);
      if (ref) {
        newAssignments.set(m.id, ref);
        fresh.recordExternalAssignment(ref.id, m);
      }
      // Match verrouillé : ses autres arbitres restent ceux posés à la main
      if (lockedMatchIds.has(m.id)) continue;
      const list = matchRefereeList(
        m,
        roles,
        ref?.id,
        (result.roleAssignments.get(m.id) ?? []).map(e => ({
          refereeId: e.referee.id,
          role: e.role,
        }))
      );
      if (list) extras.set(m.id, list);
    }
    setShortages(result.shortages);
    setManager(fresh);
    setAssignments(newAssignments);
    // Écrit par le moteur (assignMatches) via onAssignmentsChange
    onAssignmentsChange(newAssignments, extras);
  };

  const handleManualAssign = (matchId: string, refereeId: string) => {
    const referee = referees.find(r => r.id === refereeId);
    if (referee) {
      const newAssignments = new Map(assignments);
      newAssignments.set(matchId, referee);
      setLockedMatchIds(prev => new Set(prev).add(matchId));
      setAssignments(newAssignments);
      onAssignmentsChange(newAssignments);
    }
  };

  const getRefereeStats = (refereeId: string) => {
    return manager.getRefereeStats(refereeId);
  };

  const rotationReport = useMemo(() => {
    return manager.generateRotationReportDetailed();
  }, [manager, assignments]);

  // Conflit de neutralité : même règle que le moteur d'affectation (docs/adr/0014)
  const getConflictWarning = (match: Match, referee: Referee): string | null => {
    const reasons = neutralityConflicts(
      referee,
      {
        id: match.id,
        clubs: [match.fencerA?.club, match.fencerB?.club],
        nationalities: [match.fencerA?.nationality, match.fencerB?.nationality],
        regions: [match.fencerA?.region, match.fencerB?.region],
      },
      { ...neutrality, club: config.avoidSameClub }
    );
    if (reasons.length === 0) return null;
    return t('refereeManager.conflict_warning', {
      reasons: reasons.map(r => t(`refereeManager.reason_${r}`)).join(', '),
    });
  };

  const handleExportFile = useCallback(() => {
    if (referees.length === 0) return;
    const lines = referees.map(r => {
      const sexe = r.gender === 'F' ? 'F' : 'M';
      return [
        r.lastName,
        r.firstName,
        sexe,
        r.category ?? '',
        r.club ?? '',
        r.region ?? '',
        r.nationality,
      ].join(';');
    });
    const content = 'NOM;Prenom;Sexe;Categorie;Club;Region;Nationalite\n' + lines.join('\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName([fileLabel.referees(), competition.title], 'csv');
    a.click();
    URL.revokeObjectURL(url);
  }, [referees, competition.title]);

  const handleImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const content = await file.text();
      const parsed = parseEngardeRefereeFile(content);
      const errors: string[] = [...parsed.errors];
      const created: typeof referees = [];
      if (parsed.referees.length > 0) {
        try {
          const r = await client.call('registerReferees', {
            competitionId: competition.id,
            referees: parsed.referees.map(registerRefereeInput),
          });
          created.push(...r.referees.map(refereeFromDTO));
        } catch (err) {
          errors.push((err as { message?: string } | null)?.message ?? 'Erreur import');
        }
      }
      if (created.length > 0) onRefereesChange([...referees, ...created]);
      setImportStatus({ count: created.length, errors });
      if (fileInputRef.current) fileInputRef.current.value = '';
    },
    [client, competition.id, referees, onRefereesChange]
  );

  const matchStats = useMemo(
    () =>
      computeRefereeMatchStats(referees, statsPoolMatches ?? matches, statsTableauMatches ?? []),
    [referees, statsPoolMatches, matches, statsTableauMatches]
  );

  // Pointage depuis l'application (même effet que l'appel distant, #1016)
  const toggleRefereeCheckin = async (referee: Referee) => {
    const status: Referee['status'] =
      referee.status === 'unavailable' ? 'available' : 'unavailable';
    try {
      await client.call('setRefereeAvailability', {
        competitionId: competition.id,
        refereeIds: [referee.id],
        available: status === 'available',
      });
      onRefereesChange(referees.map(r => (r.id === referee.id ? { ...r, status } : r)));
    } catch {
      /* silencieux */
    }
  };

  // Ajout / modification d'un arbitre (bouton ou touche Entrée, #1826)
  const submitReferee = async () => {
    if (!newReferee.name.trim()) {
      setAddError('Le nom est obligatoire');
      return;
    }
    try {
      if (editingId) {
        const updates = {
          name: newReferee.name.trim(),
          club: newReferee.club,
          license: newReferee.license,
          category: newReferee.category,
          nationality: newReferee.nationality || 'FRA',
        };
        const { firstName, lastName } = splitRefereeName(updates.name);
        await client.call('updateRefereeDetails', {
          competitionId: competition.id,
          refereeId: editingId,
          details: {
            firstName,
            lastName,
            club: updates.club || null,
            license: updates.license || null,
            category: updates.category || null,
            nationality: updates.nationality,
          },
        });
        onRefereesChange(
          referees.map(r =>
            r.id === editingId
              ? {
                  ...r,
                  firstName,
                  lastName,
                  club: updates.club || undefined,
                  license: updates.license || undefined,
                  category: updates.category || undefined,
                  nationality: updates.nationality,
                }
              : r
          )
        );
        setEditingId(null);
      } else {
        const r = await client.call('registerReferees', {
          competitionId: competition.id,
          referees: [
            registerRefereeInput({
              ...splitRefereeName(newReferee.name),
              club: newReferee.club,
              license: newReferee.license,
              category: newReferee.category,
              nationality: newReferee.nationality || 'FRA',
            }),
          ],
        });
        onRefereesChange([...referees, ...r.referees.map(refereeFromDTO)]);
      }
      setNewReferee({
        name: '',
        club: '',
        license: '',
        category: '',
        nationality: 'FRA',
      });
      setAddError('');
    } catch (e) {
      setAddError((e as { message?: string } | null)?.message ?? 'Erreur');
    }
  };

  // Tout pointer : même comportement que l'onglet Appel (#1826)
  const uncheckedReferees = referees.filter(r => r.status === 'unavailable');
  const checkInAllReferees = async () => {
    if (uncheckedReferees.length === 0) return;
    const ids = new Set(uncheckedReferees.map(r => r.id));
    try {
      await client.call('setRefereeAvailability', {
        competitionId: competition.id,
        refereeIds: [...ids],
        available: true,
      });
    } catch {
      return;
    }
    {
      onRefereesChange(
        referees.map(r => (ids.has(r.id) ? { ...r, status: 'available' as const } : r))
      );
    }
  };

  const pendingMatches = useMemo(
    () =>
      matches.filter(
        m =>
          m.status !== MatchStatus.FINISHED &&
          m.status !== MatchStatus.CANCELLED &&
          !!m.fencerA &&
          !!m.fencerB
      ),
    [matches]
  );

  const cancelEdit = () => {
    setEditingId(null);
    setAddError('');
    setNewReferee({
      name: '',
      club: '',
      license: '',
      category: '',
      nationality: 'FRA',
    });
  };

  const startEdit = (ref: Referee) => {
    setEditingId(ref.id);
    setAddError('');
    setNewReferee({
      name: `${ref.firstName} ${ref.lastName}`.trim(),
      club: ref.club ?? '',
      license: ref.license ?? '',
      category: ref.category ?? '',
      nationality: ref.nationality ?? 'FRA',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteReferee = async (ref: Referee) => {
    try {
      await client.call('unregisterReferee', {
        competitionId: competition.id,
        refereeId: ref.id,
      });
      onRefereesChange(referees.filter(r => r.id !== ref.id));
    } catch (err) {
      // Refus du moteur (arbitre d'un match en cours) : message affiché
      showToast((err as Error).message, 'error');
    }
  };

  const unlockMatch = (matchId: string) =>
    setLockedMatchIds(prev => {
      const next = new Set(prev);
      next.delete(matchId);
      return next;
    });

  return {
    t,
    busyElsewhere,
    absences,
    config,
    setConfig,
    assignments,
    neutrality,
    setNeutrality,
    saveRefereeing,
    lockedMatchIds,
    unlockMatch,
    shortages,
    showReport,
    setShowReport,
    activeTab,
    setActiveTab,
    newReferee,
    setNewReferee,
    editingId,
    addError,
    importStatus,
    fileInputRef,
    historyRows,
    loadHistory,
    handleAutoAssign,
    handleManualAssign,
    getRefereeStats,
    rotationReport,
    getConflictWarning,
    handleExportFile,
    handleImportFile,
    matchStats,
    toggleRefereeCheckin,
    submitReferee,
    cancelEdit,
    startEdit,
    deleteReferee,
    uncheckedReferees,
    checkInAllReferees,
    pendingMatches,
  };
}

export type RefereeManagerState = ReturnType<typeof useRefereeManager>;
