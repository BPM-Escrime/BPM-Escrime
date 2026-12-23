/**
 * BPM - Escrime - Préparation des poules : arbitres (ADR-0053) (#2200)
 * Licensed under GPL-3.0
 */
import { useState, useEffect, useMemo } from 'react';
import type { Pool, Referee, RefereeingSettings } from '../../../shared/types';
import { withPicks, type PoolRefereePick } from '../pool/refereePicks';
import { useTranslation } from '../../hooks/useTranslation';
import { useToast } from '../Toast';
import { useBpmClient } from '../../api/BpmClientContext';
import { loadCompetitionReferees } from '../../api/refereeMapping';
import { poolComposition } from '../../hooks/usePoolsLaunch';
import { neutralityConflicts } from '../../../shared/domain/referees/refereeMatching';
import { useBusyElsewhere } from '../../hooks/useBusyElsewhere';
import { useRefereeAbsences } from '../../hooks/useRefereeAbsences';
import { presenceText } from '../DayUnavailabilityPanel';
import { formatAssignment } from '../eventDayFormat';
import { resolveRefereeing } from '../../../shared/domain/referees/refereeingSettings';

interface PrepRefereesOptions {
  competitionId: string | undefined;
  refereeingSettings?: RefereeingSettings;
  pools: Pool[];
  setPools: (pools: Pool[]) => void;
  saveToHistory: () => void;
  /** Poules telles qu'envoyées au lancement (pistes des poules dédoublées) */
  launched: () => Pool[];
}

export function usePrepReferees({
  competitionId,
  refereeingSettings,
  pools,
  setPools,
  saveToHistory,
  launched,
}: PrepRefereesOptions) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const client = useBpmClient();
  const [competitionReferees, setCompetitionReferees] = useState<Referee[]>([]);
  const [proposing, setProposing] = useState(false);
  useEffect(() => {
    if (!competitionId) return;
    let cancelled = false;
    loadCompetitionReferees(client, competitionId)
      .then(refs => {
        if (!cancelled) setCompetitionReferees(refs);
      })
      .catch(() => {
        if (!cancelled) setCompetitionReferees([]);
      });
    return () => {
      cancelled = true;
    };
  }, [client, competitionId]);
  const neutrality = useMemo(
    () => resolveRefereeing(refereeingSettings).neutrality,
    [refereeingSettings]
  );

  const setPoolReferees = (poolIndex: number, picks: PoolRefereePick[]) => {
    saveToHistory();
    setPools(pools.map((p, i) => (i === poolIndex ? withPicks(p, picks) : p)));
  };

  // Arbitres occupés sur une autre épreuve de la journée (#1714) : avertissement, comme le moteur
  // au lancement (refereeConflicts busy_elsewhere, amendement de l'ADR-0053)
  const busyElsewhere = useBusyElsewhere(competitionId);
  // Arrivée, départ, pauses des arbitres (docs/adr/0068) : signalés, comme le moteur au lancement
  const absences = useRefereeAbsences(competitionId);

  /** Critères de neutralité qu'un arbitre ne respecte pas sur la poule (même règle que le moteur) */
  const refereeConflictReasons = (pool: Pool, referee: Referee) => {
    const current = competitionReferees.find(r => r.id === referee.id) ?? referee;
    return neutralityConflicts(
      current,
      {
        id: pool.id,
        clubs: pool.fencers.map(f => f.club),
        nationalities: pool.fencers.map(f => f.nationality),
        regions: pool.fencers.map(f => f.region),
      },
      neutrality
    );
  };

  /** Avertissements d'un arbitre sur la poule : neutralité et occupé ailleurs (jamais bloquant) */
  const refereeWarning = (pool: Pool, referee: Referee): string | undefined => {
    const parts: string[] = [];
    const reasons = refereeConflictReasons(pool, referee)
      .map(r => t(`refereeManager.reason_${r}`))
      .join(', ');
    if (reasons) parts.push(t('pools.prep_referee_conflict', { reasons }));
    if (busyElsewhere[referee.id]) {
      parts.push(
        t('eventDay.busy_elsewhere', {
          where: busyElsewhere[referee.id].map(a => formatAssignment(a, t)).join(', '),
        })
      );
    }
    const presence = absences[referee.id] ? presenceText(absences[referee.id], t) : null;
    if (presence) parts.push(presence);
    return parts.length ? parts.join(' · ') : undefined;
  };

  // Modale de choix des arbitres : celle de la poule lancée (PoolRefereeModal, #2487)
  const [refereeModalIndex, setRefereeModalIndex] = useState<number | null>(null);
  const refereeModalPool = refereeModalIndex != null ? pools[refereeModalIndex] : undefined;

  // Proposition du moteur sur les poules du brouillon (aperçu, rien n'est écrit : ADR-0053)
  const handleProposeReferees = async () => {
    if (!competitionId || pools.length === 0) return;
    setProposing(true);
    try {
      const out = await client.call('assignReferees', {
        competitionId,
        // Pistes des poules dédoublées comprises : un créneau par piste (docs/adr/0074 §5)
        composition: poolComposition(launched()),
        dryRun: true,
      });
      // Un principal par poule, ou par piste d'une poule dédoublée, et ses assistants si le
      // réglage des rôles le demande : chacun garde son rôle et sa piste (docs/adr/0084 §3, §5)
      const byNumber = new Map<number, PoolRefereePick[]>();
      for (const a of out.assignments) {
        const referee = competitionReferees.find(r => r.id === a.refereeId);
        if (!referee || a.role === 'V') continue;
        byNumber.set(a.poolNumber, [
          ...(byNumber.get(a.poolNumber) ?? []),
          { referee, role: a.role, strip: a.strip },
        ]);
      }
      let applied = 0;
      const next = pools.map(p => {
        const chosen = byNumber.get(p.number) ?? [];
        if (chosen.length === 0 || p.referees?.length) return p;
        applied++;
        return withPicks(p, chosen);
      });
      if (applied > 0) {
        saveToHistory();
        setPools(next);
        showToast(t('pools.prep_referee_proposed', { count: applied }), 'success');
      }
      out.warnings.forEach(w => showToast(w, 'warning'));
    } catch (e) {
      showToast(
        t('pools.prep_referee_propose_failed', {
          message: (e as Error).message ?? (e as { code?: string }).code ?? '',
        }),
        'error'
      );
    } finally {
      setProposing(false);
    }
  };

  return {
    competitionReferees,
    proposing,
    setPoolReferees,
    refereeWarning,
    refereeModalIndex,
    setRefereeModalIndex,
    refereeModalPool,
    handleProposeReferees,
  };
}
