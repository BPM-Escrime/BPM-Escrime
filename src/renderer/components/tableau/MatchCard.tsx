import { TipButton } from '../Tooltip';
import { ScoreAuthorNote } from '../../hooks/useScoreAuthors';
import React from 'react';
import { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { translateStatic } from '../../contexts/TranslationContext';
import { useStripAvailability } from '../../hooks/useStripAvailability';
import { focusNeighbourCard, isNavKey } from './matchCardNav';
import { PenLine, Pencil, Plus } from 'lucide-react';
import { Icon } from '../common/Icon';
import { BASE_MATCH_HEIGHT } from './tableauLayout';
import { PlannedTime, usePlannedAt } from '../../../features/matchSchedule/MatchSchedule';

interface MatchCardProps {
  match: TableauMatch;
  verticalPosition?: number;
  viewMode: 'full' | 'pending';
  baseMatchHeight: number;
  onMatchClick?: (match: TableauMatch) => void;
  onArenaClick?: (matchId: string) => void;
  onRefereeClick?: (matchId: string) => void;
  onSignaturesClick?: (match: TableauMatch) => void;
  readOnly?: boolean;
  /** Rang de sortie de poules par tireur (#1119) ; sinon classement d'entrée */
  seedRanks?: Map<string, number>;
  /** Code court du match (#2476) : pastille en haut à gauche */
  code?: string;
  /** Match trouvé par la recherche de code (#2476) : mis en évidence */
  highlighted?: boolean;
}

/** Carte dans un emplacement de hauteur fixe (arbre du tableau) : le remplit, coupe le débord */
const CARD_FILL: React.CSSProperties = { height: '100%', overflow: 'hidden' };

const MatchCard: React.FC<MatchCardProps> = ({
  match,
  verticalPosition,
  viewMode,
  baseMatchHeight,
  onMatchClick,
  onArenaClick,
  onRefereeClick,
  onSignaturesClick,
  readOnly = false,
  seedRanks,
  code,
  highlighted = false,
}) => {
  const arenaUnavailable = useStripAvailability(
    s => !!match.arena && s.unavailable.includes(match.arena)
  );
  const canEdit = !readOnly && !!(match.fencerA && match.fencerB && !match.isBye) && !!onMatchClick;
  const hasScore = match.scoreA !== null && match.scoreB !== null;

  let winner = match.winner;
  if (!winner && hasScore) {
    if (match.scoreA! > match.scoreB!) winner = match.fencerA;
    else if (match.scoreB! > match.scoreA!) winner = match.fencerB;
  }

  const isMatchComplete = winner !== null;
  const hasBothFencers = !!(match.fencerA && match.fencerB && !match.isBye);
  const isInProgress = hasBothFencers && !isMatchComplete;

  const winnerA = !!winner && winner.id === match.fencerA?.id;
  const winnerB = !!winner && winner.id === match.fencerB?.id;

  const handleArenaClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onArenaClick?.(match.id);
  };

  const handleRefereeClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onRefereeClick?.(match.id);
  };

  const handleSignaturesClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSignaturesClick?.(match);
  };

  const matchReferees = match.referees?.length
    ? match.referees
    : match.referee
      ? [match.referee]
      : [];

  const seedOf = (f: typeof match.fencerA) => (f ? (seedRanks?.get(f.id) ?? f.ranking) : undefined);
  const seedA = seedOf(match.fencerA);
  const seedB = seedOf(match.fencerB);

  const fencerName = (f: typeof match.fencerA) =>
    f ? `${f.lastName} ${f.firstName.charAt(0)}.` : '—';

  // État du match : couleur + forme (plein, anneau, creux), jamais la couleur seule (RGAA 3.1, #2471)
  const statusKey = isMatchComplete ? 'done' : isInProgress ? 'ready' : 'waiting';
  const statusLabel = translateStatic(`matchCard.status_${statusKey}`);
  /** Nom lu par les lecteurs d'écran : place vide → « à déterminer » (au lieu de « — ») */
  const fencerSpoken = (f: typeof match.fencerA) =>
    f ? fencerName(f) : translateStatic('matchCard.slot_empty');

  const posStyle: React.CSSProperties =
    verticalPosition !== undefined
      ? {
          position: 'absolute' as const,
          top: `${verticalPosition}px`,
          left: 0,
          right: 0,
          height: `${BASE_MATCH_HEIGHT}px`,
        }
      : { position: 'relative' as const, marginBottom: '0.375rem' };

  // Badges (piste/arbitre ou signatures) affichés : bandeau réservé en haut de carte (#1440)
  const showAssignBadges = canEdit && !isMatchComplete && !!(onArenaClick || onRefereeClick);
  const showSignatures = hasBothFencers && isMatchComplete && !!onSignaturesClick;
  // Heure prévue (#2473, docs/adr/0070) : dans le bandeau, les badges se décalent ; seulement
  // pour un match ni joué ni commencé (score entamé), sans attendre la relecture suivante
  const notStarted = !isMatchComplete && match.scoreA === null && match.scoreB === null;
  const planned = usePlannedAt(match.id) !== null && notStarted;

  // Badges (boutons) hors de la carte cliquable : pas de contrôle imbriqué dans un bouton
  // (RGAA 7.1, axe nested-interactive, #2471) ; posés au même endroit par .match-card-slot
  return (
    <div
      className={`match-card-slot${code ? ' match-card-slot--coded' : ''}${planned ? ' match-card-slot--planned' : ''}`}
      style={posStyle}
      data-match-id={match.id}
    >
      <div
        className={`match-card ${canEdit ? 'match-card-clickable' : ''} ${isMatchComplete ? 'match-card-done' : ''}${showAssignBadges || showSignatures || code || planned ? ' match-card--badges' : ''}${highlighted ? ' match-card--found' : ''}`}
        style={verticalPosition !== undefined ? CARD_FILL : undefined}
        // Clic n'importe où sur la carte (souris) ; le bouton ci-dessous y remonte (clavier)
        onClick={canEdit && onMatchClick ? () => onMatchClick(match) : undefined}
      >
        {/* Saisie : bouton couvrant la carte, nommé en clair (état, vainqueur, tireurs, score).
            Sans texte visible propre : pas d'écart entre libellé visible et nom (RGAA, #2471) */}
        {canEdit && (
          <button
            type="button"
            className="match-card-hit"
            aria-label={
              // État en tête : le nom finit toujours par le score quand il existe (tests, lecteurs)
              `${code ? `${translateStatic('matchCard.code', { code })}, ` : ''}${statusLabel}${winner ? `, ${translateStatic('matchCard.winner_is', { name: fencerName(winner) })}` : ''} — ${fencerSpoken(match.fencerA)} ${translateStatic('poolView.cell_vs')} ${fencerSpoken(match.fencerB)}${hasScore ? ` : ${match.scoreA}-${match.scoreB}` : ''}`
            }
            onKeyDown={e => {
              if (isNavKey(e.key) && focusNeighbourCard(e.currentTarget, e.key)) e.preventDefault();
            }}
          />
        )}
        {/* Code court (#2476) puis point d'état, en haut à gauche */}
        <span className="match-card-head">
          {code && (
            <span className="match-code" title={translateStatic('matchCard.code', { code })}>
              {code}
            </span>
          )}
          <PlannedTime matchId={match.id} open={notStarted} />
          {hasScore && <ScoreAuthorNote matchId={match.id} />}
          <span
            className={`match-status-dot match-status-dot--${statusKey}`}
            role="img"
            aria-label={statusLabel}
            title={statusLabel}
          />
        </span>

        {/* Fencer A */}
        <div
          className={`match-fencer ${winnerA ? 'match-fencer-winner' : ''} ${isMatchComplete && !winnerA && match.fencerA ? 'match-fencer-loser' : ''} ${!match.fencerA ? 'match-fencer-empty' : ''}`}
        >
          <div className="match-fencer-info">
            {winnerA && (
              <span className="match-winner-mark" aria-hidden="true">
                ✓
              </span>
            )}
            <div className="match-fencer-details">
              <span className="match-fencer-name">
                {match.fencerA ? (
                  fencerName(match.fencerA)
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{translateStatic('matchCard.slot_empty')}</span>
                  </>
                )}
                {winnerA && (
                  <span className="sr-only">, {translateStatic('matchCard.winner')}</span>
                )}
                {isMatchComplete && !winnerA && match.fencerA && (
                  <span className="sr-only">, {translateStatic('matchCard.loser')}</span>
                )}
              </span>
              {match.fencerA?.club && (
                <span className="match-fencer-club">{match.fencerA.club}</span>
              )}
            </div>
            {seedA && (
              <span
                className="match-fencer-seed"
                title={translateStatic('matchCard.seed', { n: seedA })}
                aria-label={translateStatic('matchCard.seed', { n: seedA })}
              >
                #{seedA}
              </span>
            )}
          </div>
          {hasScore && (
            <span className={`match-score ${winnerA ? 'match-score-winner' : 'match-score-loser'}`}>
              {match.scoreA}
            </span>
          )}
        </div>

        {/* Divider */}
        <div className="match-divider" />

        {/* Fencer B */}
        <div
          className={`match-fencer ${winnerB ? 'match-fencer-winner' : ''} ${isMatchComplete && !winnerB && match.fencerB ? 'match-fencer-loser' : ''} ${!match.fencerB ? 'match-fencer-empty' : ''}`}
        >
          <div className="match-fencer-info">
            {winnerB && (
              <span className="match-winner-mark" aria-hidden="true">
                ✓
              </span>
            )}
            <div className="match-fencer-details">
              <span className="match-fencer-name">
                {match.fencerB ? (
                  fencerName(match.fencerB)
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{translateStatic('matchCard.slot_empty')}</span>
                  </>
                )}
                {winnerB && (
                  <span className="sr-only">, {translateStatic('matchCard.winner')}</span>
                )}
                {isMatchComplete && !winnerB && match.fencerB && (
                  <span className="sr-only">, {translateStatic('matchCard.loser')}</span>
                )}
              </span>
              {match.fencerB?.club && (
                <span className="match-fencer-club">{match.fencerB.club}</span>
              )}
            </div>
            {seedB && (
              <span
                className="match-fencer-seed"
                title={translateStatic('matchCard.seed', { n: seedB })}
                aria-label={translateStatic('matchCard.seed', { n: seedB })}
              >
                #{seedB}
              </span>
            )}
          </div>
          {hasScore && (
            <span className={`match-score ${winnerB ? 'match-score-winner' : 'match-score-loser'}`}>
              {match.scoreB}
            </span>
          )}
        </div>

        {/* Bye */}
        {match.isBye && <div className="match-bye">{translateStatic('matchCard.bye')}</div>}

        {/* CTA bar — mode liste seulement */}
        {canEdit && viewMode !== 'full' && (
          <div className={`match-cta ${hasScore ? 'match-cta-edit' : 'match-cta-enter'}`}>
            {hasScore ? (
              <>
                <Icon icon={Pencil} /> {translateStatic('poolRanking.edit')}
              </>
            ) : (
              <>
                <Icon icon={Plus} /> {translateStatic('matchCard.enter_score')}
              </>
            )}
          </div>
        )}
      </div>
      {/* Arena + Referee badges */}
      {showAssignBadges && (
        <div className="match-badges match-badges--assign">
          {onArenaClick && (
            <button
              className={`match-badge-btn ${match.arena ? 'match-badge-btn--active' : ''}${arenaUnavailable ? ' is-unavailable' : ''}`}
              data-tour="match-arena"
              onClick={handleArenaClick}
              title={
                match.arena
                  ? translateStatic('matchCard.strip_n', { n: match.arena })
                  : translateStatic('matchCard.assign_strip')
              }
            >
              {match.arena
                ? translateStatic('matchCard.strip_n', { n: match.arena })
                : translateStatic('matchCard.strip_label')}
            </button>
          )}
          {onRefereeClick && (
            <button
              className={`match-badge-btn ${matchReferees.length > 0 ? 'match-badge-btn--active' : ''}`}
              data-tour="match-referee"
              onClick={handleRefereeClick}
              title={
                matchReferees.length > 0
                  ? translateStatic(
                      matchReferees.length > 1 ? 'matchCard.referees' : 'matchCard.referee',
                      { list: matchReferees.map(r => `${r.lastName} ${r.firstName}`).join(', ') }
                    )
                  : translateStatic('poolView.assign_referee')
              }
            >
              {/* Nom des arbitres sélectionnés (#1826) */}
              {matchReferees.length > 0
                ? matchReferees.map(r => r.lastName).join(' / ')
                : translateStatic('matchCard.referee_label')}
            </button>
          )}
        </div>
      )}
      {/* Consultation des signatures (match terminé) */}
      {showSignatures && (
        <div className="match-badges">
          <TipButton
            className="match-badge-btn"
            onClick={handleSignaturesClick}
            tip={translateStatic('matchCard.signatures')}
            aria-label={translateStatic('matchCard.signatures')}
          >
            <Icon icon={PenLine} />
          </TipButton>
        </div>
      )}
    </div>
  );
};

export default React.memo(MatchCard);
