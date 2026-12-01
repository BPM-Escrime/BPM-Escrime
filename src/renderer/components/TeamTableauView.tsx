/**
 * BPM - Escrime - Tableau équipes (élimination directe)
 * Composant présentationnel : reconstruit l'arbre à partir de round/position
 * (pas d'arbre séparé à persister) et réutilise TeamPoolView pour la saisie
 * de score de chaque match réel (mêmes règles arme-aware : cible progressive,
 * touche double épée, zones Sabre Laser, cartons). Rencontres tirées et avancées par le
 * moteur (generateTeamTableau, recordRelayScore) : le tableau se tire par le bouton, jamais à
 * l'ouverture (docs/adr/0024, lot E3) ; exempts et cases en attente affichés d'après le
 * placement du classement de poule. Petite finale (case round 1, position 1, docs/adr/0044)
 * affichée après la finale, puis les tableaux de classement (« toutes les places »,
 * docs/adr/0046), titrés par leurs places, avec leurs exempts.
 * Licensed under GPL-3.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { teamRowCoder } from '../../shared/domain/teams/teamMatchCode';
import { findByMatchCode, type MatchCodeOptions } from '../../shared/domain/tableau/matchCode';
import MatchCodeSearch from './tableau/MatchCodeSearch';
import { CardReason } from '../../shared/types';
import { TeamRow, TeamMatchRow, TeamBoutRow } from '../../shared/domain/teams/team.types';
import {
  TeamTargetRule,
  calculateTableSize,
  placeRankedTeamsInTable,
  resolveTeamTableauSlot,
} from '../../shared/domain/teams/teamCalculations';
import { LaserArenaBoutCap } from '../../shared/domain/teams/laserArenaCalculations';
import TeamPoolView, { CardHandlers, CardTarget, RelayHandlers } from './TeamPoolView';
import type {
  PassivityCardDTO,
  RelayCardDTO,
  TeamCardDTO,
  TeamWithdrawalDTO,
} from '../hooks/useTeamCompetition';
import { useTranslation } from '../contexts/TranslationContext';

interface Props {
  teams: TeamRow[];
  rankedTeams: TeamRow[]; // placement du tableau (rankTeamsForTableau, comme le moteur)
  tableauMatches: TeamMatchRow[];
  weapon: string;
  targetRule: TeamTargetRule;
  isEpee: boolean;
  isLaserPoints: boolean;
  fencerName: (id: string) => string;
  scoringMatchId: string | null;
  onToggleScoring: (matchId: string) => void;
  onScoreBout: (bout: TeamBoutRow, side: 'A' | 'B' | 'double', points?: number) => void;
  relay: RelayHandlers;
  boutCards: Record<string, RelayCardDTO[]>;
  cardTarget: CardTarget | null;
  onSetCardTarget: (target: CardTarget | null) => void;
  selectedReason: CardReason | '';
  onSelectReason: (reason: CardReason | '') => void;
  onAddCard: (matchId: string) => void;
  onGenerate: () => void;
  isLaserArena?: boolean;
  boutCap?: LaserArenaBoutCap;
  matchCards?: Record<string, TeamCardDTO[]>;
  passivityCards?: Record<string, PassivityCardDTO[]>;
  cards?: CardHandlers;
  withdrawn?: Record<string, TeamWithdrawalDTO>;
  onAssignArena?: (matchId: string, arenaId: string) => void;
  /** Épreuve (table_id du tableau principal) : codes courts des rencontres (#2476) */
  competitionId?: string;
  /** « Toutes les places » et borne de la formule : lettres des tableaux de classement */
  codeOptions?: MatchCodeOptions;
  /** Tableaux de classement du moteur (docs/adr/0046) */
  classificationTables?: Array<{
    id: string;
    firstPlace: number;
    size: number;
    placement: (string | null)[];
    matches: TeamMatchRow[];
  }>;
}

const ROUND_LABEL_KEYS: Record<number, string> = {
  1: 'tableau.round_final',
  2: 'tableau.round_semifinals',
  4: 'teams.roundQuarterfinals',
  8: 'teams.roundOf16',
  16: 'teams.roundOf32',
  32: 'teams.roundOf64',
};

const TeamTableauView: React.FC<Props> = ({
  teams,
  rankedTeams,
  tableauMatches,
  weapon,
  targetRule,
  isEpee,
  isLaserPoints,
  fencerName,
  scoringMatchId,
  onToggleScoring,
  onScoreBout,
  relay,
  boutCards,
  cardTarget,
  onSetCardTarget,
  selectedReason,
  onSelectReason,
  onAddCard,
  onGenerate,
  isLaserArena,
  boutCap,
  matchCards,
  passivityCards,
  cards,
  withdrawn,
  onAssignArena,
  classificationTables = [],
  competitionId,
  codeOptions,
}) => {
  const { t } = useTranslation();

  // Codes courts (#2476) : tableau prévu (taille, équipes, toutes les places), stables
  const codeOf = useMemo(
    () =>
      competitionId
        ? teamRowCoder(competitionId, rankedTeams.length, codeOptions ?? {}, classificationTables)
        : () => undefined,
    [competitionId, rankedTeams.length, codeOptions, classificationTables]
  );

  const [foundId, setFoundId] = useState<string | null>(null);
  const [searchReset, setSearchReset] = useState(0);
  const searchOpened = useRef<string | null>(null);
  // Saisie ouverte par la recherche puis refermée : champ vidé, focus rendu
  useEffect(() => {
    if (!searchOpened.current || scoringMatchId === searchOpened.current) return;
    searchOpened.current = null;
    setSearchReset(n => n + 1);
  }, [scoringMatchId]);
  useEffect(() => {
    if (!foundId) return;
    const timer = setTimeout(() => setFoundId(null), 4000);
    return () => clearTimeout(timer);
  }, [foundId]);

  if (rankedTeams.length < 2) {
    return <div className="text-center text-gray-400 py-10">{t('teams.tableauNeedTwo')}</div>;
  }

  if (tableauMatches.length === 0) {
    return (
      <div className="text-center py-10">
        <p className="text-gray-400 mb-4">{t('teams.tableauNone')}</p>
        <button
          onClick={onGenerate}
          className="px-4 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700"
        >
          {t('teams.tableauGenerate', { count: rankedTeams.length })}
        </button>
      </div>
    );
  }

  const tableSize = calculateTableSize(rankedTeams.length);
  const placements = placeRankedTeamsInTable(rankedTeams, tableSize);
  const teamById = new Map(teams.map(team => [team.id, team]));
  const matchesByKey = new Map(tableauMatches.map(m => [`${m.round}-${m.position}`, m]));

  /** Rencontre réelle du tableau : saisie par la vue des rencontres (TeamPoolView) */
  const renderMatch = (match: TeamMatchRow) => (
    <TeamPoolView
      key={match.id}
      teams={teams}
      matches={[match]}
      weapon={weapon}
      targetRule={targetRule}
      isEpee={isEpee}
      isLaserPoints={isLaserPoints}
      fencerName={fencerName}
      scoringMatchId={scoringMatchId}
      onToggleScoring={onToggleScoring}
      onScoreBout={onScoreBout}
      relay={relay}
      boutCards={boutCards}
      cardTarget={cardTarget}
      onSetCardTarget={onSetCardTarget}
      selectedReason={selectedReason}
      onSelectReason={onSelectReason}
      onAddCard={onAddCard}
      emptyLabel=""
      isLaserArena={isLaserArena}
      boutCap={boutCap}
      matchCards={matchCards}
      passivityCards={passivityCards}
      cards={cards}
      withdrawn={withdrawn}
      onAssignArena={onAssignArena}
      codeOf={codeOf}
      highlightedId={foundId}
    />
  );

  /** Recherche par code (#2476) : message, ou null (saisie ouverte) */
  const handleCodeSearch = (input: string): string | null => {
    const all = [...tableauMatches, ...classificationTables.flatMap(c => c.matches)];
    const res = findByMatchCode(input, all, codeOf);
    if (res.kind === 'malformed') return t('tableauView.code_malformed', { code: res.code });
    if (res.kind === 'unknown') return t('tableauView.code_unknown', { code: res.code });
    const m = res.item;
    setFoundId(m.id);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`[data-match-id="${CSS.escape(m.id)}"]`)
        ?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    );
    if (withdrawn?.[m.teamAId] || withdrawn?.[m.teamBId]) return null;
    if (scoringMatchId !== m.id) onToggleScoring(m.id);
    searchOpened.current = m.id;
    return null;
  };
  /**
   * Tours d'un tableau (principal ou de classement) : rencontres saisissables, exempts et cases
   * en attente, d'après le placement et les rencontres du moteur
   */
  const renderRounds = (
    size: number,
    slotTeams: (TeamRow | null)[],
    byKey: Map<string, TeamMatchRow>,
    keyPrefix: string,
    label: (round: number) => string
  ) => {
    const list: number[] = [];
    for (let r = size / 2; r >= 1; r /= 2) list.push(r);
    return list.map(round => (
      <div key={`${keyPrefix}-${round}`}>
        <h3 className="text-sm font-semibold text-gray-700 mb-2">{label(round)}</h3>
        <div className="space-y-3">
          {Array.from({ length: round }, (_, position) => {
            const slot = resolveTeamTableauSlot(round, position, size, slotTeams, byKey, teamById);
            if (slot.isBye) {
              return (
                <div
                  key={position}
                  className="text-xs text-gray-500 px-3 py-2 bg-gray-50 border border-gray-200 rounded"
                >
                  {t('teams.bye', { team: slot.team?.name ?? '—' })}
                </div>
              );
            }
            if (!slot.match) {
              return (
                <div
                  key={position}
                  className="text-xs text-gray-400 italic px-3 py-2 border border-dashed border-gray-200 rounded"
                >
                  {t('teams.waitingPrevious')}
                </div>
              );
            }
            return renderMatch(slot.match);
          })}
        </div>
      </div>
    ));
  };

  // Petite finale (docs/adr/0044) : case round 1, position 1, tirée par le moteur
  const thirdPlace = matchesByKey.get('1-1');

  return (
    <div className="space-y-6">
      <div className="flex justify-end items-center gap-2">
        {competitionId && <MatchCodeSearch onSearch={handleCodeSearch} resetToken={searchReset} />}
        <button
          onClick={onGenerate}
          className="text-xs px-3 py-1.5 rounded border border-gray-300 text-gray-600 hover:bg-gray-100"
        >
          ↻ {t('teams.tableauRegenerate')}
        </button>
      </div>
      {renderRounds(tableSize, placements, matchesByKey, 'main', round =>
        ROUND_LABEL_KEYS[round]
          ? t(ROUND_LABEL_KEYS[round])
          : t('teams.roundGeneric', { count: round })
      )}
      {thirdPlace && (
        <div data-testid="team-third-place">
          <h3 className="text-sm font-semibold text-gray-700 mb-2">
            {t('tableau.round_third_place')}
          </h3>
          {renderMatch(thirdPlace)}
        </div>
      )}
      {classificationTables.map(c => {
        const places = t('teams.classificationPlaces', {
          first: c.firstPlace,
          last: c.firstPlace + c.size - 1,
        });
        return (
          <div key={c.id} data-testid="team-classification-table" className="space-y-6">
            <h3 className="text-sm font-semibold text-gray-800">{places}</h3>
            {renderRounds(
              c.size,
              c.placement.map(id => (id && teamById.get(id)) || null),
              new Map(c.matches.map(m => [`${m.round}-${m.position}`, m])),
              c.id,
              round =>
                c.size === 2
                  ? places
                  : ROUND_LABEL_KEYS[round]
                    ? t(ROUND_LABEL_KEYS[round])
                    : t('teams.roundGeneric', { count: round })
            )}
          </div>
        );
      })}
    </div>
  );
};

export default TeamTableauView;
