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
 * Deux vues (#2381), comme l'individuel : « Tableau complet » (arbre, TeamTableauTree, petite
 * finale sous la finale, tableaux de classement en arbres repliables sous le principal ; clic sur
 * une carte → saisie des relais dans une modale) et « Liste des rencontres » (vue d'origine).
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
import TeamTableauTree from './tableau/TeamTableauTree';
import { Modal } from './common/Modal';
import { CollapseToggle } from './common/CollapseToggle';
import { Icon } from './common/Icon';
import { ChartColumn, ClipboardList } from 'lucide-react';

/** Vue du tableau d'équipes : arbre complet ou liste des rencontres (#2381) */
export type TeamTableauViewMode = 'tree' | 'list';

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
  const [viewMode, setViewMode] = useState<TeamTableauViewMode>('tree');
  /** Rencontre ouverte dans la modale de saisie (vue en arbre) */
  const [openMatchId, setOpenMatchId] = useState<string | null>(null);
  /** Tableaux de classement repliés (vue en arbre) */
  const [collapsedTables, setCollapsedTables] = useState<Set<string>>(() => new Set());
  /** Rang au tableau (tête de série) : ordre de placement du moteur */
  const seedById = useMemo(
    () => new Map(rankedTeams.map((team, i) => [team.id, i + 1])),
    [rankedTeams]
  );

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

  /** Vue en arbre : ouvre la saisie des relais de la rencontre dans la modale */
  const openMatch = (m: TeamMatchRow) => {
    setOpenMatchId(m.id);
    if (scoringMatchId !== m.id) onToggleScoring(m.id);
  };
  const closeMatch = () => {
    if (openMatchId && scoringMatchId === openMatchId) onToggleScoring(openMatchId);
    setOpenMatchId(null);
  };
  const allMatches = [...tableauMatches, ...classificationTables.flatMap(c => c.matches)];
  const opened = openMatchId ? allMatches.find(m => m.id === openMatchId) : undefined;

  /** Recherche par code (#2476) : message, ou null (saisie ouverte) */
  const handleCodeSearch = (input: string): string | null => {
    const res = findByMatchCode(input, allMatches, codeOf);
    if (res.kind === 'malformed') return t('tableauView.code_malformed', { code: res.code });
    if (res.kind === 'unknown') return t('tableauView.code_unknown', { code: res.code });
    const m = res.item;
    setFoundId(m.id);
    // Tableau de classement replié : déplié pour montrer la rencontre
    const owner = classificationTables.find(c => c.matches.some(x => x.id === m.id));
    if (owner && collapsedTables.has(owner.id)) {
      const next = new Set(collapsedTables);
      next.delete(owner.id);
      setCollapsedTables(next);
    }
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(`[data-match-id="${CSS.escape(m.id)}"]`)
        ?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    );
    if (withdrawn?.[m.teamAId] || withdrawn?.[m.teamBId]) return null;
    if (viewMode === 'tree') setOpenMatchId(m.id);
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
  const roundLabel = (round: number) =>
    ROUND_LABEL_KEYS[round]
      ? t(ROUND_LABEL_KEYS[round])
      : t('teams.roundGeneric', { count: round });
  const placesOf = (c: { firstPlace: number; size: number }) =>
    t('teams.classificationPlaces', { first: c.firstPlace, last: c.firstPlace + c.size - 1 });
  const sortedTables = [...classificationTables].sort((a, b) => a.firstPlace - b.firstPlace);
  const seedOf = (id: string) => seedById.get(id);
  const toggleTable = (id: string) => {
    const next = new Set(collapsedTables);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsedTables(next);
  };
  const tableAnchor = (id: string) => `team-tree-${id}`;

  const listView = (
    <>
      {renderRounds(tableSize, placements, matchesByKey, 'main', roundLabel)}
      {thirdPlace && (
        <div data-testid="team-third-place">
          <h3 className="text-sm font-semibold text-gray-700 mb-2">
            {t('tableau.round_third_place')}
          </h3>
          {renderMatch(thirdPlace)}
        </div>
      )}
      {classificationTables.map(c => {
        const places = placesOf(c);
        return (
          <div key={c.id} data-testid="team-classification-table" className="space-y-6">
            <h3 className="text-sm font-semibold text-gray-800">{places}</h3>
            {renderRounds(
              c.size,
              c.placement.map(id => (id && teamById.get(id)) || null),
              new Map(c.matches.map(m => [`${m.round}-${m.position}`, m])),
              c.id,
              round => (c.size === 2 ? places : roundLabel(round))
            )}
          </div>
        );
      })}
    </>
  );

  const treeView = (
    <>
      {sortedTables.length > 0 && (
        <nav className="team-tree-nav" aria-label={t('teams.jumpTo')}>
          <a href={`#${tableAnchor('main')}`}>{t('teams.mainTable')}</a>
          {sortedTables.map(c => (
            <a key={c.id} href={`#${tableAnchor(c.id)}`}>
              {placesOf(c)}
            </a>
          ))}
        </nav>
      )}
      <div id={tableAnchor('main')}>
        <TeamTableauTree
          size={tableSize}
          slotTeams={placements}
          byKey={matchesByKey}
          teamById={teamById}
          roundLabel={roundLabel}
          thirdPlace={thirdPlace}
          seedOf={seedOf}
          codeOf={codeOf}
          withdrawn={withdrawn}
          highlightedId={foundId}
          onOpen={openMatch}
          testId="team-tree-main"
        />
      </div>
      {sortedTables.map(c => {
        const places = placesOf(c);
        const collapsed = collapsedTables.has(c.id);
        const final = c.matches.find(m => m.round === 1 && m.position === 0);
        const done = c.matches.length > 0 && c.matches.every(m => m.status === 'finished');
        return (
          <section
            key={c.id}
            id={tableAnchor(c.id)}
            className="team-tree-section"
            data-testid="team-classification-table"
          >
            <div className="team-tree-section-head">
              <CollapseToggle collapsed={collapsed} onToggle={() => toggleTable(c.id)} />
              <h3>{places}</h3>
              {done && final?.winnerId && (
                <span className="text-xs text-gray-600">
                  {t('teams.matchWon', { team: teamById.get(final.winnerId)?.name ?? '—' })}
                </span>
              )}
            </div>
            {!collapsed && (
              <div className="team-tree-section-body">
                <TeamTableauTree
                  size={c.size}
                  slotTeams={c.placement.map(id => (id && teamById.get(id)) || null)}
                  byKey={new Map(c.matches.map(m => [`${m.round}-${m.position}`, m]))}
                  teamById={teamById}
                  roundLabel={round =>
                    round === 1
                      ? t('teams.classificationPlaces', {
                          first: c.firstPlace,
                          last: c.firstPlace + 1,
                        })
                      : roundLabel(round)
                  }
                  seedOf={seedOf}
                  codeOf={codeOf}
                  withdrawn={withdrawn}
                  highlightedId={foundId}
                  onOpen={openMatch}
                />
              </div>
            )}
          </section>
        );
      })}
      {opened && (
        <Modal
          title={`${codeOf(opened) ? `${codeOf(opened)} · ` : ''}${teamById.get(opened.teamAId)?.name ?? '—'} – ${teamById.get(opened.teamBId)?.name ?? '—'}`}
          onClose={closeMatch}
          size="xl"
          scroll
        >
          {renderMatch(opened)}
        </Modal>
      )}
    </>
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-end items-center gap-2">
        {competitionId && <MatchCodeSearch onSearch={handleCodeSearch} resetToken={searchReset} />}
        <button
          type="button"
          onClick={() => {
            closeMatch();
            setViewMode(viewMode === 'tree' ? 'list' : 'tree');
          }}
          className={`tt-toggle${viewMode === 'list' ? ' is-active' : ''}`}
          title={viewMode === 'tree' ? t('teams.matchList') : t('tableauToolbar.full_bracket')}
          data-testid="team-tableau-view-toggle"
        >
          {viewMode === 'tree' ? (
            <>
              <Icon icon={ClipboardList} /> {t('teams.matchList')}
            </>
          ) : (
            <>
              <Icon icon={ChartColumn} /> {t('tableauToolbar.bracket')}
            </>
          )}
        </button>
        <button
          onClick={onGenerate}
          className="text-xs px-3 py-1.5 rounded border border-gray-300 text-gray-600 hover:bg-gray-100"
        >
          ↻ {t('teams.tableauRegenerate')}
        </button>
      </div>
      {viewMode === 'tree' ? treeView : listView}
    </div>
  );
};

export default TeamTableauView;
