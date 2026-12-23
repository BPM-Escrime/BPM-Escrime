/**
 * BPM - Escrime - Relais en cours et cartons (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import { useEffect, useRef, useState } from 'react';
import { CardReason, Competition } from '../../../shared/types';
import { TeamMatchRow, TeamBoutRow } from '../../../shared/domain/teams/team.types';
import {
  isLaserArenaBoutComplete,
  type LaserArenaBoutCap,
} from '../../../shared/domain/teams/laserArenaCalculations';
import {
  relayCap,
  relayOvershoot,
  relayCumulative,
  relayRuleOf,
  teamFormatOf,
} from '../../../shared/domain/teams/relay';
import { teamFormulaOf } from '../../../shared/domain/teams/teamMatchRule';
import { hasPassivityCards } from '../../../shared/domain/teams/passivityCards';
import type { CardHandlers, CardTarget, RelayHandlers } from '../TeamPoolView';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { useTranslation } from '../../hooks/useTranslation';
import { relayScoresOf, type Draft, type RunTeamCommand } from './teamManagerUtils';

interface Options {
  competition: Competition;
  run: RunTeamCommand;
  allMatches: TeamMatchRow[];
  isLaserArena: boolean;
  boutCap: LaserArenaBoutCap;
  teamName: (id: string) => string;
  fencerName: (id: string) => string;
}

export function useTeamRelays({
  competition,
  run,
  allMatches,
  isLaserArena,
  boutCap,
  teamName,
  fencerName,
}: Options) {
  const competitionId = competition.id;
  const format = teamFormatOf(competition.settings);
  const rule = relayRuleOf(competition.weapon, competition.settings);
  const teamFormula = teamFormulaOf(competition);
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const { t } = useTranslation();

  // Scoring
  const [scoringMatchId, setScoringMatchId] = useState<string | null>(null);
  // Touches du relais en cours, par relais (non persistées : seule la fin du relais l'est)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  // Égalité au dernier relais du tableau : vainqueur à désigner (draw_needs_winner)
  const [pendingTie, setPendingTie] = useState<{
    matchId: string;
    boutId: string;
    draft: Draft;
  } | null>(null);
  const sending = useRef(new Set<string>());

  // Carton individuel en cours de saisie (relais et tireur visés, motif)
  const [cardTarget, setCardTarget] = useState<CardTarget | null>(null);
  const [selectedReason, setSelectedReason] = useState<CardReason | ''>('');

  // Relais terminés ou rouverts par le moteur : leur compteur local tombe
  useEffect(() => {
    setDrafts(prev => {
      const open = new Map(
        allMatches.flatMap(m => m.bouts.filter(b => b.status !== 'finished').map(b => [b.id, b]))
      );
      const next = Object.fromEntries(Object.entries(prev).filter(([id]) => open.has(id)));
      return Object.keys(next).length === Object.keys(prev).length ? prev : next;
    });
  }, [allMatches]);

  // ── Relais en cours : touches comptées à l'écran, fin envoyée au moteur ───────
  const endRelay = async (matchId: string, bout: TeamBoutRow, draft: Draft, winner?: 'A' | 'B') => {
    if (sending.current.has(bout.id)) return;
    sending.current.add(bout.id);
    try {
      const out = await run(
        'recordRelayScore',
        {
          competitionId,
          matchId,
          relay: bout.boutOrder,
          scoreA: draft.scoreA,
          scoreB: draft.scoreB,
          ...(winner ? { winner } : {}),
        },
        ['draw_needs_winner']
      );
      if (out) setPendingTie(null);
    } catch {
      // Égalité au dernier relais du tableau : le moteur demande le vainqueur
      setPendingTie({ matchId, boutId: bout.id, draft });
    } finally {
      sending.current.delete(bout.id);
    }
  };

  // side='double' : touche double simultanée (épée uniquement, pas de priorité).
  // points : 1 par défaut, valeur de zone A/B/C (1/3/5) en Sabre Laser mode points, -1 pour
  // retirer une touche. Palier du relais atteint : fin du relais envoyée.
  const handleScoreBout = (bout: TeamBoutRow, side: 'A' | 'B' | 'double', points: number = 1) => {
    const match = allMatches.find(m => m.bouts.some(b => b.id === bout.id));
    if (!match || bout.status === 'finished' || sending.current.has(bout.id)) return;
    const cur = drafts[bout.id] ?? { scoreA: bout.scoreA, scoreB: bout.scoreB };
    const before = isLaserArena
      ? { scoreA: 0, scoreB: 0 }
      : relayCumulative(relayScoresOf(match), bout.boutOrder - 1);
    // Formule d'équipe : palier et cible figés dans les relais de la rencontre, comme le moteur
    // (docs/adr/0044) ; sinon réglages d'épreuve
    const step = match.bouts[0]?.maxScore ?? rule.stepSize;
    const matchRule =
      teamFormula && !isLaserArena
        ? { ...rule, stepSize: step, target: step * match.bouts.length }
        : rule;
    const cap = relayCap(bout.boutOrder, format, matchRule);
    // Relais en points (Sabre Laser) : la dernière touche peut dépasser le palier (cible C, #2188)
    const ceiling =
      !isLaserArena && matchRule.mode === 'points' ? cap + relayOvershoot(matchRule) : cap;
    const clamp = (v: number, prior: number) => Math.max(0, Math.min(v, ceiling - prior));
    const next: Draft = {
      scoreA: clamp(cur.scoreA + (side === 'B' ? 0 : points), before.scoreA),
      scoreB: clamp(cur.scoreB + (side === 'A' ? 0 : points), before.scoreB),
    };
    setDrafts(prev => ({ ...prev, [bout.id]: next }));
    setPendingTie(null);
    const complete = isLaserArena
      ? isLaserArenaBoutComplete(next.scoreA, next.scoreB, 0, boutCap)
      : before.scoreA + next.scoreA >= cap || before.scoreB + next.scoreB >= cap;
    if (complete && points > 0) void endRelay(match.id, bout, next);
  };

  const relayHandlers: RelayHandlers = {
    onEndRelay: (matchId, bout) =>
      void endRelay(matchId, bout, drafts[bout.id] ?? { scoreA: bout.scoreA, scoreB: bout.scoreB }),
    onReopenRelay: matchId => void run('reopenRelay', { competitionId, matchId }),
    pendingTieMatchId: pendingTie?.matchId ?? null,
    onResolveTie: winner => {
      if (!pendingTie) return;
      const bout = allMatches
        .find(m => m.id === pendingTie.matchId)
        ?.bouts.find(b => b.id === pendingTie.boutId);
      if (bout) void endRelay(pendingTie.matchId, bout, pendingTie.draft, winner);
    },
    onSubstitute: (matchId, teamId, outFencerId, inFencerId, final) =>
      void run('substituteTeamFencer', {
        competitionId,
        matchId,
        teamId,
        outFencerId,
        ...(inFencerId ? { inFencerId } : {}),
        // Remplacement définitif (raison médicale à l'écran, o.99.6.b, ADR-0044 amendée)
        ...(final ? { final: true } : {}),
      }),
    onWithdrawTeam: (matchId, teamId) => void handleWithdrawTeam(matchId, teamId),
  };

  // ── Abandon d'une équipe incomplète sans remplaçant (o.99.7.a) ───────────────
  const handleWithdrawTeam = async (matchId: string, teamId: string) => {
    if (!(await confirm(t('teams.confirmWithdrawTeam', { team: teamName(teamId) })))) return;
    const out = await run('withdrawTeam', { competitionId, matchId, teamId, reason: 'abandon' });
    if (out) showToast(t('teams.teamWithdrawnDone', { team: teamName(teamId) }), 'success');
  };

  // Relais en cours affichés avec le compteur de l'écran
  const withDrafts = (list: TeamMatchRow[]) =>
    list.map(m =>
      m.bouts.some(b => drafts[b.id])
        ? {
            ...m,
            bouts: m.bouts.map(b =>
              b.status !== 'finished' && drafts[b.id] ? { ...b, ...drafts[b.id] } : b
            ),
          }
        : m
    );

  // ── Cartons par le moteur (docs/adr/0028) : affichés après sa réponse ─────────
  const cardHandlers: CardHandlers = {
    // Carton E (arène Sabre Laser) ; sans type : escalade du moteur
    onAddTeamCard: (matchId, teamId, type) =>
      void run('giveTeamCard', { competitionId, matchId, teamId, ...(type ? { type } : {}) }).then(
        out => out && showToast(t('teams.cardGiven'), 'success')
      ),
    // Annulation : intervention du Directoire technique (t.139 ; t.164 : l'arbitre sanctionne, le DT
    // peut intervenir d'office), après confirmation
    onCancelCard: (matchId, cardId, kind) =>
      void (async () => {
        if (!(await confirm(t('teams.confirmCancelCard')))) return;
        const out =
          kind === 'team'
            ? await run('cancelTeamCard', { competitionId, matchId, cardId })
            : await run('cancelRelayCard', { competitionId, matchId, cardId });
        if (out) showToast(t('teams.cardCancelled'), 'success');
      })(),
    // Carton P : relais FIE des armes olympiques seulement, jamais en Sabre Laser (t.124)
    ...(format === 'fie-relay' && hasPassivityCards(competition.weapon)
      ? { onGivePassivityCard: (matchId: string) => void handleGivePassivityCard(matchId) }
      : {}),
  };

  // ── Carton P aux deux équipes : le moteur dit lequel (essai à blanc) ; le noir P décide la
  // rencontre (score cumulé des relais terminés, puis classement) : confirmation d'abord ──
  const handleGivePassivityCard = async (matchId: string) => {
    const input = { competitionId, matchId };
    const preview = await run('givePassivityCard', { ...input, dryRun: true });
    if (!preview) return;
    if (preview.card.type === 'black') {
      const winner = preview.winnerTeamId ? teamName(preview.winnerTeamId) : '—';
      const ok = await confirm({
        message: t('teams.confirmPassivityBlack', { team: winner }),
        confirmLabel: t('teams.passivityBlackConfirm'),
      });
      if (!ok) return;
    }
    const out = await run('givePassivityCard', input);
    if (!out) return;
    if (out.card.type === 'black' && out.winnerTeamId) {
      showToast(t('teams.passivityMatchDecided', { team: teamName(out.winnerTeamId) }), 'warning');
    } else {
      showToast(t('teams.passivityCardGiven'), 'success');
    }
  };

  // ── Carton individuel : type, points et exclusion décidés par le moteur (escalade sur la
  // rencontre, règlement de l'arme) ; noir : tireur exclu, équipe exclue en armes olympiques ──
  const handleAddCard = async (matchId: string) => {
    if (!cardTarget || !selectedReason) return;
    const bout = allMatches
      .find(m => m.id === matchId)
      ?.bouts.find(b => b.id === cardTarget.boutId);
    if (!bout) return;
    const side = bout.fencerAId === cardTarget.fencerId ? 'A' : 'B';
    const out = await run('giveRelayCard', {
      competitionId,
      matchId,
      relayId: bout.id,
      side,
      reason: selectedReason,
    });
    if (!out) return;
    setCardTarget(null);
    setSelectedReason('');
    if (out.withdrawnTeamId) {
      showToast(t('teams.teamExcludedToast', { team: teamName(out.withdrawnTeamId) }), 'warning');
    } else if (out.fencerWithdrawn) {
      showToast(t('teams.fencerExcludedToast', { name: fencerName(out.card.fencerId) }), 'warning');
    } else {
      showToast(t('teams.cardGiven'), 'success');
    }
  };

  return {
    scoringMatchId,
    setScoringMatchId,
    cardTarget,
    setCardTarget,
    selectedReason,
    setSelectedReason,
    handleScoreBout,
    relayHandlers,
    cardHandlers,
    handleAddCard,
    withDrafts,
  };
}
