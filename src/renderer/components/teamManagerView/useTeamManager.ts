/**
 * BPM - Escrime - État et logique du gestionnaire d'équipes (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import { useMemo, useState } from 'react';
import { Competition, Fencer, Weapon } from '../../../shared/types';
import { TeamRow } from '../../../shared/domain/teams/team.types';
import { getLaserArenaBoutCap } from '../../../shared/domain/teams/laserArenaCalculations';
import {
  hasTeamPools,
  generalRelayTargetRule,
  teamFormulaOf,
} from '../../../shared/domain/teams/teamMatchRule';
import { teamAllPlacesOf } from '../../../shared/domain/teams/teamMatchCode';
import { engineDrawRequired } from '../../../shared/domain/tableau/tableauDraw';
import { tableauDrawOf } from '../../../shared/domain/formula/formulaV2';
import { DEFAULT_DRAW_CHOICE, drawChoiceRequest } from '../tableau/TableauDrawChoice';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { useTranslation } from '../../hooks/useTranslation';
import { useTeamCompetition } from '../../hooks/useTeamCompetition';
import { ipcErrorText } from '../../services/ipcError';
import { useRemoteApi } from '../../api/remoteApi';
import type { TeamViewMode } from '../TeamManagerView';
import { NO_TABLES } from './teamManagerUtils';
import { useTeamRoster } from './useTeamRoster';
import { useTeamRelays } from './useTeamRelays';
import { useTeamExports } from './useTeamExports';

interface Options {
  competition: Competition;
  fencers: Fencer[];
  view: TeamViewMode;
  onNavigate?: (view: TeamViewMode) => void;
}

export function useTeamManager({ competition, fencers, view, onNavigate }: Options) {
  const teamSize = competition.settings?.minTeamSize ?? 3;
  const reserveCount = competition.settings?.teamReserveCount ?? 1;
  // Règle générale des relais ; formule d'équipe : cible = palier × nombre de relais (ADR-0044
  // amendée le 2026-12-11), lue en mode « points » du Sabre Laser ; ailleurs, cible figée des relais
  const targetRule = useMemo(() => generalRelayTargetRule(competition), [competition]);
  const isEpee = competition.weapon === Weapon.EPEE;
  const isLaserPoints = competition.weapon === Weapon.LASER && targetRule.mode === 'points';
  // Format arène Sabre Laser (assauts indépendants plafonnés à 5 touches/3min,
  // score = total de points) — distinct du relais FIE classique ci-dessus,
  // qui reste le comportement par défaut pour tous les autres cas.
  const isLaserArena = competition.settings?.teamFormat === 'laser-arena';
  // Formule d'équipe (docs/adr/0044) : poules ou tableau seul ; règle de rencontre du tableau
  const teamFormula = teamFormulaOf(competition);
  const teamPools = hasTeamPools(competition);
  const boutCap = getLaserArenaBoutCap();
  const competitionId = competition.id;
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const { t } = useTranslation();
  const remote = useRemoteApi();
  const {
    teams,
    poolMatches: matches,
    tableauMatches,
    poolRanking,
    relayCards,
    teamCards,
    passivityCards,
    withdrawn,
    finalRanking,
    tableauSeeds,
    tableauPlacement: placementIds,
    classificationTables = NO_TABLES,
    loading,
    run,
  } = useTeamCompetition(competitionId);
  // Tirage du tableau (ADR-0045 amendée le 2026-11-29) : machine (graine facultative) ou manuel ;
  // arène Sabre Laser : strict, rien à choisir
  const [drawChoice, setDrawChoice] = useState(DEFAULT_DRAW_CHOICE);
  const teamEngineDraw =
    !isLaserArena &&
    engineDrawRequired(tableauDrawOf(competition.settings), !!teamFormula && !teamPools);

  const roster = useTeamRoster(competitionId, run);

  // Rencontres des tableaux de classement (docs/adr/0046) : même saisie que le tableau
  // Lettres des tableaux de classement des codes courts (#2476) : formule de l'épreuve
  const codeOptions = useMemo(() => teamAllPlacesOf(competition), [competition]);
  const allMatches = useMemo(
    () => [...matches, ...tableauMatches, ...classificationTables.flatMap(c => c.matches)],
    [matches, tableauMatches, classificationTables]
  );
  const teamName = (id: string) => teams.find(team => team.id === id)?.name ?? '—';

  // ── Lookup helpers ────────────────────────────────────────────────────────────
  const fencerById = new Map(fencers.map(f => [f.id, f]));

  const fencerName = (id: string) => {
    const f = fencerById.get(id);
    return f ? `${f.lastName} ${f.firstName ?? ''}`.trim() : id.slice(0, 8);
  };

  const relays = useTeamRelays({
    competition,
    run,
    allMatches,
    isLaserArena,
    boutCap,
    teamName,
    fencerName,
  });

  // ── Tirer les poules (moteur : relais FIE tous contre tous, arène 8 ou 12 équipes) ──
  const handleGeneratePool = async () => {
    if (teams.length < 2) return;
    const replace = matches.length > 0;
    if (replace && !(await confirm(t('teams.confirmRegenerate')))) return;
    const out = await run('generateTeamPools', { competitionId, ...(replace ? { replace } : {}) });
    if (out) onNavigate?.('pool');
  };

  // ── Tirer le tableau (action explicite : plus de création à l'ouverture) ──────
  const handleGenerateTableau = async () => {
    const replace = tableauMatches.length > 0;
    if (replace && !(await confirm(t('teams.confirmRegenerate')))) return;
    // Choix du DT avant le tirage : graine saisie ou saisie manuelle (ADR-0045 amendée)
    const request = teamEngineDraw && !replace ? drawChoiceRequest(drawChoice) : {};
    if (!request) {
      showToast(t('tableauDraw.seed_invalid'), 'error');
      return;
    }
    const out = await run('generateTeamTableau', {
      competitionId,
      ...(replace ? { replace } : {}),
      ...request,
    });
    // Formule d'équipe sans poules : le tableau suit l'appel (docs/adr/0044)
    if (out && !teamPools) onNavigate?.('tableau');
  };

  // ── Envoyer une rencontre sur une arène pour saisie tablette temps réel ──────
  const handleAssignArena = async (matchId: string, arenaId: string) => {
    const result = await remote.setTeamArenaMatch(competition.id, arenaId, matchId, isLaserPoints);
    if (!result.success) {
      showToast(
        ipcErrorText(
          t,
          result,
          "Impossible d'assigner cette rencontre à l'arène (serveur distant démarré ?)."
        ),
        'error'
      );
    }
  };

  // Classement de poule du moteur (relais FIE par victoires, arène par points)
  const teamById = new Map(teams.map(team => [team.id, team]));
  const rankings = poolRanking
    .map(r => ({ ...r, team: teamById.get(r.teamId) }))
    .filter((r): r is typeof r & { team: TeamRow } => !!r.team);
  // Placement affiché du tableau (exempts, cases en attente) : têtes de série du tableau tiré
  // par le moteur, ou, avant le tirage, classement d'entrée coupé par la qualification
  // (teams.tableauSeeds, docs/adr/0044), jamais recalculé ici ; tableau tiré : équipes par
  // emplacement (teams.tableauPlacement, docs/adr/0045)
  const tableauPlacement = placementIds ?? tableauSeeds;
  const bracketSeeding = tableauPlacement.flatMap(id => teamById.get(id) ?? []);
  // Classement final du moteur (docs/adr/0044) : équipes dans l'ordre, rang du moteur
  const finalRows = finalRanking.rows
    .map(r => ({ rank: r.rank, team: teamById.get(r.teamId) }))
    .filter((r): r is { rank: number; team: TeamRow } => !!r.team);
  const finalRankingView = { rows: finalRows, provisional: finalRanking.provisional };

  const exports = useTeamExports({
    competition,
    view,
    teams,
    matches,
    tableauMatches,
    classificationTables,
    bracketSeeding,
    finalRows,
    finalRankingView,
    fencerById,
    fencerName,
    isLaserArena,
    targetRule,
    codeOptions,
  });

  // Choix du tirage avant de valider le tableau d'équipes (ADR-0045 amendée le 2026-11-29)
  const showDrawChoice =
    teamEngineDraw &&
    tableauMatches.length === 0 &&
    teams.length >= 2 &&
    (view === 'tableau' || (view === 'teams' && !teamPools));

  return {
    loading,
    teams,
    matches,
    tableauMatches,
    classificationTables,
    withdrawn,
    relayCards,
    teamCards,
    passivityCards,
    run,
    teamSize,
    reserveCount,
    targetRule,
    isEpee,
    isLaserPoints,
    isLaserArena,
    teamPools,
    boutCap,
    codeOptions,
    teamName,
    fencerName,
    fencerById,
    teamById,
    rankings,
    bracketSeeding,
    tableauPlacement,
    byEntryRank: !!teamFormula && !teamPools,
    finalRows,
    provisional: finalRanking.provisional,
    drawChoice,
    setDrawChoice,
    showDrawChoice,
    handleGeneratePool,
    handleGenerateTableau,
    handleAssignArena,
    roster,
    relays,
    exports,
  };
}
