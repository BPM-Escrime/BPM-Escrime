/**
 * BPM - Escrime - Arbre d'un tableau d'équipes (#2381)
 * Vue « Tableau complet » du tableau d'équipes, à côté de la liste des rencontres (TeamTableauView) :
 * une colonne par tour, cartes compactes (équipes, rang, score cumulé, relais en cours) aux
 * classes des cartes de l'individuel (MatchCard), connecteurs en coude. Les cases sont résolues
 * par le domaine (resolveTeamTableauSlot) : exempts, branches vides, cases en attente avec
 * l'équipe déjà qualifiée. Petite finale sous la finale, dans sa colonne (FIE, Engarde, Fencing
 * Time). Clic sur une carte : saisie des relais du parent.
 * Licensed under GPL-3.0
 */

import React, { useMemo } from 'react';
import type { TeamMatchRow, TeamRow } from '../../../shared/domain/teams/team.types';
import {
  resolveTeamTableauSlot,
  type ResolvedTeamSlot,
} from '../../../shared/domain/teams/teamCalculations';
import type { TeamWithdrawalDTO } from '../../hooks/useTeamCompetition';
import { useTranslation } from '../../contexts/TranslationContext';
import {
  TEAM_CARD_HEIGHT,
  TEAM_COL_WIDTH,
  cardTop,
  columnLeft,
  treeBox,
  treeConnectors,
  treeRounds,
} from './teamTreeLayout';

interface Props {
  /** Taille du tableau (puissance de 2) */
  size: number;
  /** Équipes par emplacement du premier tour (null : exempt) */
  slotTeams: (TeamRow | null)[];
  /** Rencontres du tableau par `${round}-${position}` */
  byKey: Map<string, TeamMatchRow>;
  teamById: Map<string, TeamRow>;
  /** Libellé d'un tour (nombre de rencontres) */
  roundLabel: (round: number) => string;
  /** Petite finale du tableau principal (case t1-1, docs/adr/0044) */
  thirdPlace?: TeamMatchRow | null;
  /** Rang de l'équipe au tableau (tête de série) */
  seedOf: (teamId: string) => number | undefined;
  codeOf: (m: TeamMatchRow) => string | undefined;
  withdrawn?: Record<string, TeamWithdrawalDTO>;
  highlightedId?: string | null;
  onOpen: (match: TeamMatchRow) => void;
  testId?: string;
}

type StatusKey = 'done' | 'ready' | 'waiting';

interface CardProps {
  match: TeamMatchRow | null;
  teamA: TeamRow | null;
  teamB: TeamRow | null;
  seedOf: (teamId: string) => number | undefined;
  code?: string;
  highlighted: boolean;
  withdrawn: Record<string, TeamWithdrawalDTO>;
  onOpen: (match: TeamMatchRow) => void;
  position: React.CSSProperties;
}

/** Carte compacte d'une rencontre : classes des cartes de l'individuel (MatchCard) */
const TeamTreeCard: React.FC<CardProps> = ({
  match,
  teamA,
  teamB,
  seedOf,
  code,
  highlighted,
  withdrawn,
  onOpen,
  position,
}) => {
  const { t } = useTranslation();
  const finished = match?.status === 'finished';
  const started = !!match && match.status !== 'not_started';
  const winnerId = finished ? match?.winnerId : null;
  const statusKey: StatusKey = finished ? 'done' : teamA && teamB ? 'ready' : 'waiting';
  const statusLabel = t(`matchCard.status_${statusKey}`);
  // Équipe retirée : rencontre non jouée refusée (o.99.8), comme la liste
  const refused = !!match && !finished && !!(withdrawn[match.teamAId] || withdrawn[match.teamBId]);
  const canOpen = !!match && !refused;
  const total = match?.bouts.length ?? 0;
  const current =
    match?.status === 'in_progress'
      ? (match.bouts.find(b => b.status !== 'finished')?.boutOrder ?? null)
      : null;
  const name = (team: TeamRow | null) => team?.name ?? t('matchCard.slot_empty');
  const winnerName = winnerId ? (winnerId === teamA?.id ? teamA?.name : teamB?.name) : undefined;

  const side = (team: TeamRow | null, score: number | undefined) => {
    const isWinner = !!winnerId && team?.id === winnerId;
    const isLoser = !!winnerId && !!team && team.id !== winnerId;
    const seed = team ? seedOf(team.id) : undefined;
    const w = team ? withdrawn[team.id] : undefined;
    return (
      <div
        className={`match-fencer${isWinner ? ' match-fencer-winner' : ''}${isLoser ? ' match-fencer-loser' : ''}${team ? '' : ' match-fencer-empty'}`}
      >
        <div className="match-fencer-info">
          {isWinner && (
            <span className="match-winner-mark" aria-hidden="true">
              ✓
            </span>
          )}
          <div className="match-fencer-details">
            <span className="match-fencer-name" title={team?.name}>
              {team ? team.name : <span aria-hidden="true">—</span>}
            </span>
            {w ? (
              <span className="match-fencer-club team-tree-withdrawn">
                {t(w.reason === 'exclusion' ? 'teams.statusExcluded' : 'teams.statusAbandoned')}
              </span>
            ) : (
              team?.club &&
              team.club !== team.name && <span className="match-fencer-club">{team.club}</span>
            )}
          </div>
          {seed !== undefined && (
            <span className="match-fencer-seed" title={t('matchCard.seed', { n: seed })}>
              #{seed}
            </span>
          )}
        </div>
        {started && score !== undefined && (
          <span className={`match-score ${isWinner ? 'match-score-winner' : 'match-score-loser'}`}>
            {score}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="team-tree-slot" style={position} data-match-id={match?.id}>
      <div
        className={`match-card match-card--badges team-tree-card${canOpen ? ' match-card-clickable' : ''}${finished ? ' match-card-done' : ''}${highlighted ? ' match-card--found' : ''}`}
        onClick={canOpen && match ? () => onOpen(match) : undefined}
      >
        {canOpen && match && (
          <button
            type="button"
            className="match-card-hit"
            aria-label={`${code ? `${t('matchCard.code', { code })}, ` : ''}${statusLabel}${winnerName ? `, ${t('matchCard.winner_is', { name: winnerName })}` : ''} — ${name(teamA)} ${t('poolView.cell_vs')} ${name(teamB)}${started ? ` : ${match.scoreBoutsA}-${match.scoreBoutsB}` : ''}`}
          />
        )}
        <span className="match-card-head">
          {code && (
            <span className="match-code" title={t('matchCard.code', { code })}>
              {code}
            </span>
          )}
          <span
            className={`match-status-dot match-status-dot--${statusKey}`}
            role="img"
            aria-label={statusLabel}
            title={statusLabel}
          />
        </span>
        {current !== null && (
          <span className="team-tree-relay">{t('teams.relayProgress', { current, total })}</span>
        )}
        {side(teamA, match?.scoreBoutsA)}
        <div className="match-divider" />
        {side(teamB, match?.scoreBoutsB)}
      </div>
    </div>
  );
};

/** Position absolue d'une case (calculée, pas de style écrit dans le JSX) */
const placeAt = (left: number, top: number): React.CSSProperties => ({
  left,
  top,
  width: TEAM_COL_WIDTH,
  height: TEAM_CARD_HEIGHT,
});

/** Bande de la largeur d'une colonne (titre de tour, titre de la petite finale) */
const columnAt = (left: number, top?: number): React.CSSProperties => ({
  left,
  top,
  width: TEAM_COL_WIDTH,
});

/** Dimensions de l'arbre */
const sized = (width: number, height?: number): React.CSSProperties => ({ width, height });

const TeamTableauTree: React.FC<Props> = ({
  size,
  slotTeams,
  byKey,
  teamById,
  roundLabel,
  thirdPlace,
  seedOf,
  codeOf,
  withdrawn = {},
  highlightedId,
  onOpen,
  testId,
}) => {
  const { t } = useTranslation();
  const rounds = treeRounds(size);

  // Cases résolues par le domaine, une fois par rendu des données
  const slots = useMemo(() => {
    const map = new Map<string, ResolvedTeamSlot>();
    for (const round of rounds)
      for (let p = 0; p < round; p++)
        map.set(
          `${round}-${p}`,
          resolveTeamTableauSlot(round, p, size, slotTeams, byKey, teamById)
        );
    return map;
  }, [rounds, size, slotTeams, byKey, teamById]);
  const slotAt = (round: number, p: number) => slots.get(`${round}-${p}`)!;

  /** Équipe sortie d'une case : exempt, ou vainqueur d'une rencontre terminée */
  const advancing = (round: number, p: number): TeamRow | null => {
    const s = slotAt(round, p);
    if (s.isBye) return s.team;
    if (s.match?.status === 'finished' && s.match.winnerId)
      return teamById.get(s.match.winnerId) ?? null;
    return null;
  };
  /** Équipes d'une case : rencontre tirée, sinon celles déjà qualifiées (case en attente) */
  const occupants = (round: number, p: number): [TeamRow | null, TeamRow | null] => {
    const s = slotAt(round, p);
    if (s.match)
      return [teamById.get(s.match.teamAId) ?? null, teamById.get(s.match.teamBId) ?? null];
    if (s.teamA || s.teamB) return [s.teamA, s.teamB];
    if (round === size / 2) return [slotTeams[p * 2] ?? null, slotTeams[p * 2 + 1] ?? null];
    return [advancing(round * 2, p * 2), advancing(round * 2, p * 2 + 1)];
  };

  const box = treeBox(size, !!thirdPlace);
  const connectors = treeConnectors(
    size,
    (r, p) => advancing(r, p) !== null,
    (r, p) => {
      const s = slotAt(r, p);
      return !(s.isBye && !s.team);
    }
  );

  const progress = (round: number) => {
    let done = 0;
    let total = 0;
    for (let p = 0; p < round; p++) {
      const s = slotAt(round, p);
      if (s.isBye) continue;
      total++;
      if (s.match?.status === 'finished') done++;
    }
    return { done, total };
  };

  return (
    <div className="team-tree-scroll" data-testid={testId}>
      <div className="team-tree-heads" style={sized(box.width)}>
        {rounds.map(round => {
          const { done, total } = progress(round);
          return (
            <div key={round} className="team-tree-head" style={columnAt(columnLeft(size, round))}>
              {roundLabel(round)}
              {total > 0 && (
                <span
                  className={
                    done === total ? 'team-tree-progress is-complete' : 'team-tree-progress'
                  }
                >
                  {' '}
                  · {done}/{total}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="team-tree-body" style={sized(box.width, box.height)}>
        <svg className="team-tree-lines" width={box.width} height={box.height} aria-hidden="true">
          {connectors.map(c => (
            <path
              key={c.key}
              d={c.d}
              className={c.decided ? 'team-tree-line is-decided' : 'team-tree-line'}
            />
          ))}
        </svg>
        {rounds.map(round =>
          Array.from({ length: round }, (_, p) => {
            const s = slotAt(round, p);
            const pos = placeAt(columnLeft(size, round), cardTop(size, round, p));
            if (s.isBye) {
              if (!s.team) return null; // branche vide : rien à afficher
              return (
                <div
                  key={`${round}-${p}`}
                  className="team-tree-slot team-tree-bye-slot"
                  style={pos}
                >
                  <div className="team-tree-bye" data-testid="team-tree-bye">
                    <span className="team-tree-bye-name">{s.team.name}</span>
                    {seedOf(s.team.id) !== undefined && (
                      <span className="match-fencer-seed">#{seedOf(s.team.id)}</span>
                    )}
                    <span className="team-tree-bye-label">{t('matchCard.bye')}</span>
                  </div>
                </div>
              );
            }
            const [teamA, teamB] = occupants(round, p);
            return (
              <TeamTreeCard
                key={`${round}-${p}`}
                match={s.match}
                teamA={teamA}
                teamB={teamB}
                seedOf={seedOf}
                code={s.match ? codeOf(s.match) : undefined}
                highlighted={!!s.match && highlightedId === s.match.id}
                withdrawn={withdrawn}
                onOpen={onOpen}
                position={pos}
              />
            );
          })
        )}
        {thirdPlace && box.thirdPlaceTop !== null && (
          <div data-testid="team-third-place">
            <div
              className="team-tree-third-title"
              style={columnAt(columnLeft(size, 1), box.thirdPlaceTop - 26)}
            >
              {t('tableau.round_third_place')}
            </div>
            <TeamTreeCard
              match={thirdPlace}
              teamA={teamById.get(thirdPlace.teamAId) ?? null}
              teamB={teamById.get(thirdPlace.teamBId) ?? null}
              seedOf={seedOf}
              code={codeOf(thirdPlace)}
              highlighted={highlightedId === thirdPlace.id}
              withdrawn={withdrawn}
              onOpen={onOpen}
              position={placeAt(columnLeft(size, 1), box.thirdPlaceTop)}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default TeamTableauTree;
