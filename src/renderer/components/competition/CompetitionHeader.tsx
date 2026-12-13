/**
 * BPM - Escrime - Competition Header Sub-component
 * Licensed under GPL-3.0
 */

import { readableHeaderColor } from '../../utils/readableHeaderColor';
import { Tooltip } from '../Tooltip';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  Menu,
  Info,
  ListOrdered,
  Scale,
  Swords,
  BarChart2,
  Share2,
  Monitor,
  Smartphone,
  ChevronDown,
  ChevronUp,
  Trophy,
  Upload,
  Radio,
  Globe,
} from 'lucide-react';
import { Competition, MatchStatus } from '../../../shared/types';
import Confetti from '../Confetti';
import CoachMark from '../CoachMark';
import { Phase } from '../../hooks/useCompetitionSession';
import { categoryLabel, weaponLabel, genderLabel } from '../../../shared/utils/categoryLabel';
import { formatDay, toBcp47 } from '../../../shared/utils/localeFormat';
import type { PropertiesTab } from '../CompetitionPropertiesModal';
import { ReasonButton } from '../common/ReasonButton';

interface MatchProgress {
  done: number;
  total: number;
  label: string;
}

interface CompetitionHeaderProps {
  competition: Competition;
  language: string;
  t: (key: string, params?: { [key: string]: string | number }) => string;
  matchProgress: MatchProgress | null;
  showConfetti: boolean;
  showActionsMenu: boolean;
  setShowActionsMenu: React.Dispatch<React.SetStateAction<boolean>>;
  actionsMenuRef: React.RefObject<HTMLDivElement | null>;
  currentPhase: Phase;
  pools: Array<{ matches: Array<{ status: MatchStatus }> }>;
  tableauMatches: Array<unknown>;
  fencersCount: number;
  checkedInCount: number;
  setShowFencerComparison: React.Dispatch<React.SetStateAction<boolean>>;
  setShowAnalytics: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSeasonRanking: React.Dispatch<React.SetStateAction<boolean>>;
  setShowQRCode: React.Dispatch<React.SetStateAction<boolean>>;
  setShowPresentation: React.Dispatch<React.SetStateAction<boolean>>;
  setShowKiosk: React.Dispatch<React.SetStateAction<boolean>>;
  setShowKioskDisplay: React.Dispatch<React.SetStateAction<boolean>>;
  /** Ouvre la fenêtre Propriétés sur l'onglet choisi (menu Actions, #2541) */
  onOpenProperties: (tab: PropertiesTab) => void;
  /** Aperçu de formule actif : pas d'onglet Formule dans les propriétés */
  formulaPreview?: boolean;
  setShowExportCenter: React.Dispatch<React.SetStateAction<boolean>>;
  /** Ouvre l'onglet Saisie distante / Piste (#1414) */
  onOpenRemote?: () => void;
  /** Publication GREG automatique (#1328), dans le menu d'actions (#2471) */
  gregAutoOn?: boolean;
  onGregAutoChange?: (on: boolean) => void;
  /** Poste client : publication GREG grisée, réservée au poste serveur (#2721) */
  publishOnServerOnly?: boolean;
}

const CompetitionHeaderComponent: React.FC<CompetitionHeaderProps> = ({
  competition,
  language,
  t,
  matchProgress,
  showConfetti,
  showActionsMenu,
  setShowActionsMenu,
  actionsMenuRef,
  currentPhase,
  pools,
  tableauMatches,
  fencersCount,
  checkedInCount,
  setShowFencerComparison,
  setShowAnalytics,
  setShowSeasonRanking,
  setShowQRCode,
  setShowPresentation,
  setShowKiosk,
  setShowKioskDisplay,
  onOpenProperties,
  formulaPreview = false,
  setShowExportCenter,
  onOpenRemote,
  gregAutoOn,
  onGregAutoChange,
  publishOnServerOnly,
}) => {
  const storageKey = `bellepoule-header-expanded-${competition.id}`;
  const [expanded, setExpanded] = useState(() => {
    try {
      return localStorage.getItem(storageKey) !== 'false';
    } catch {
      return true;
    }
  });

  const toggleExpanded = useCallback(() => {
    setExpanded(prev => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {
        /* noop */
      }
      return next;
    });
  }, [storageKey]);

  // Écrans : présentation et kiosque en poules, écran public dès qu'il y a des matchs
  const showPoolScreens = currentPhase === 'pools' && pools.length > 0;
  const showPublicScreen = pools.length > 0 || tableauMatches.length > 0;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuItems = () =>
    Array.from(
      dropdownRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? []
    );

  // Menu ouvert : focus sur la première entrée (#2541)
  useEffect(() => {
    if (showActionsMenu) menuItems()[0]?.focus();
  }, [showActionsMenu]);

  // Clavier du menu : flèches, Début / Fin, Échap rend le focus au bouton
  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const items = menuItems();
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const move: Record<string, number> = {
      ArrowDown: (i + 1) % items.length,
      ArrowUp: (i - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      setShowActionsMenu(false);
      if (e.key === 'Escape') triggerRef.current?.focus();
    } else if (e.key in move && items.length > 0) {
      e.preventDefault();
      items[move[e.key]]?.focus();
    }
  };

  const menuItem = (icon: React.ReactNode, label: string, onSelect: () => void) => (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      className="comp-header-dropdown-item"
      onClick={() => {
        onSelect();
        setShowActionsMenu(false);
      }}
    >
      {icon} {label}
    </button>
  );

  const menuGroup = (id: string, title: string, items: React.ReactNode) => (
    <div role="group" aria-labelledby={`comp-actions-${id}`} className="comp-header-dropdown-group">
      <div id={`comp-actions-${id}`} className="comp-header-dropdown-title" role="presentation">
        {title}
      </div>
      {items}
    </div>
  );

  return (
    <>
      <Confetti active={showConfetti} />
      <div
        className={`comp-header${expanded ? '' : ' comp-header-compact'}${showActionsMenu ? ' comp-header-menu-open' : ''}`}
        style={{ '--comp-color': readableHeaderColor(competition.color) } as React.CSSProperties}
      >
        <div className="comp-header-bg" />
        <div className="comp-header-content">
          {/* Infos — ligne compacte toujours visible */}
          <div className="comp-header-info">
            <div className="comp-header-pills">
              <span className="comp-header-pill">{weaponLabel(competition.weapon, t)}</span>
              <span className="comp-header-pill">{categoryLabel(competition.category, t)}</span>
              <span className="comp-header-pill">{genderLabel(competition.gender, t)}</span>
            </div>
            <h1 className="comp-header-title">{competition.title}</h1>
            <div className="comp-header-meta-row">
              {expanded && (
                <p className="comp-header-meta">
                  {formatDay(
                    competition.date,
                    {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    },
                    toBcp47(language)
                  )}
                  {competition.location && ` · ${competition.location}`}
                </p>
              )}
              {onOpenRemote && (
                <button
                  type="button"
                  className="comp-header-remote-btn"
                  data-tour="open-remote"
                  onClick={onOpenRemote}
                  aria-current={currentPhase === 'remote' ? 'page' : undefined}
                >
                  <Radio size={14} /> {t('competitionHeader.remote_button')}
                </button>
              )}
            </div>
          </div>

          {/* Stats + actions */}
          <div className="comp-header-right">
            {expanded && (
              <div className="comp-header-stats">
                <div className="comp-stat">
                  <span className="comp-stat-value">{fencersCount}</span>
                  <span className="comp-stat-label">{t('fencer.label')}</span>
                </div>
                <div className="comp-stat-sep" />
                <div className="comp-stat">
                  <span className="comp-stat-value">{checkedInCount}</span>
                  <span className="comp-stat-label">{t('fencer.present_label')}</span>
                </div>
                {matchProgress && (
                  <>
                    <div className="comp-stat-sep" />
                    <div className="comp-stat">
                      <span className="comp-stat-value">
                        {matchProgress.done}/{matchProgress.total}
                      </span>
                      <span className="comp-stat-label">{t('competitionHeader.matches')}</span>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Collapse toggle */}
            <Tooltip
              content={expanded ? t('competitionHeader.collapse') : t('competitionHeader.expand')}
            >
              <button
                className="comp-header-collapse-btn"
                onClick={toggleExpanded}
                aria-label={
                  expanded ? t('competitionHeader.collapse') : t('competitionHeader.expand')
                }
                aria-expanded={expanded}
              >
                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </Tooltip>

            {/* Menu actions : bouton libellé, entrées groupées (#2541) */}
            <div className="comp-header-actions" ref={actionsMenuRef}>
              <CoachMark
                id="actions-menu"
                dismissLabel={t('competitionNav.coach_dismiss')}
                message={t('competitionHeader.actions_hint')}
                position="left"
              >
                <button
                  ref={triggerRef}
                  type="button"
                  className="comp-header-actions-btn"
                  aria-haspopup="menu"
                  aria-expanded={showActionsMenu}
                  aria-controls={showActionsMenu ? 'comp-actions-menu' : undefined}
                  onClick={() => setShowActionsMenu(v => !v)}
                  onKeyDown={e => {
                    if (e.key === 'ArrowDown' && !showActionsMenu) {
                      e.preventDefault();
                      setShowActionsMenu(true);
                    }
                  }}
                >
                  <Menu size={16} aria-hidden="true" />
                  <span>{t('competitionHeader.actions')}</span>
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className="comp-header-actions-chevron"
                  />
                </button>
              </CoachMark>
              {showActionsMenu && (
                <div
                  ref={dropdownRef}
                  id="comp-actions-menu"
                  role="menu"
                  aria-label={t('competitionHeader.actions')}
                  className="comp-header-dropdown"
                  onKeyDown={onMenuKeyDown}
                >
                  {menuGroup(
                    'competition',
                    t('competitionHeader.group_competition'),
                    <>
                      {menuItem(
                        <Info size={14} aria-hidden="true" />,
                        t('properties.general_info'),
                        () => onOpenProperties('general')
                      )}
                      {!formulaPreview &&
                        menuItem(
                          <ListOrdered size={14} aria-hidden="true" />,
                          t('properties.formula'),
                          () => onOpenProperties('formula')
                        )}
                      {menuItem(
                        <Scale size={14} aria-hidden="true" />,
                        t('properties.refereeing'),
                        () => onOpenProperties('refereeing')
                      )}
                    </>
                  )}
                  {(showPoolScreens || showPublicScreen) &&
                    menuGroup(
                      'screens',
                      t('competitionHeader.group_screens'),
                      <>
                        {showPoolScreens && (
                          <>
                            {menuItem(
                              <Monitor size={14} aria-hidden="true" />,
                              t('competitionHeader.presentation'),
                              () => setShowPresentation(true)
                            )}
                            {menuItem(
                              <Smartphone size={14} aria-hidden="true" />,
                              t('competitionHeader.kiosk_mode'),
                              () => setShowKiosk(true)
                            )}
                          </>
                        )}
                        {showPublicScreen &&
                          menuItem(
                            <Monitor size={14} aria-hidden="true" />,
                            t('competitionHeader.kiosk_public'),
                            () => setShowKioskDisplay(true)
                          )}
                      </>
                    )}
                  {menuGroup(
                    'share',
                    t('competitionHeader.group_share'),
                    <>
                      {menuItem(
                        <Share2 size={14} aria-hidden="true" />,
                        t('competitionHeader.share'),
                        () => setShowQRCode(true)
                      )}
                      {menuItem(<Upload size={14} aria-hidden="true" />, t('actions.export'), () =>
                        setShowExportCenter(true)
                      )}
                      {onGregAutoChange && (
                        <ReasonButton
                          role="menuitemcheckbox"
                          tabIndex={-1}
                          aria-checked={!!gregAutoOn && !publishOnServerOnly}
                          disabledReason={publishOnServerOnly && t('client.publish_on_server')}
                          className="comp-header-dropdown-item"
                          onClick={() => {
                            onGregAutoChange(!gregAutoOn);
                            setShowActionsMenu(false);
                          }}
                        >
                          <Globe size={14} aria-hidden="true" /> {t('exportCenter.greg_auto_title')}
                          {' · '}
                          {gregAutoOn && !publishOnServerOnly ? 'ON' : 'OFF'}
                        </ReasonButton>
                      )}
                    </>
                  )}
                  {menuGroup(
                    'analysis',
                    t('competitionHeader.group_analysis'),
                    <>
                      {menuItem(
                        <Swords size={14} aria-hidden="true" />,
                        t('competition.comparisons'),
                        () => setShowFencerComparison(true)
                      )}
                      {menuItem(
                        <BarChart2 size={14} aria-hidden="true" />,
                        t('competition.analytics'),
                        () => setShowAnalytics(true)
                      )}
                      {competition.weapon === 'L' &&
                        menuItem(
                          <Trophy size={14} aria-hidden="true" />,
                          t('competitionHeader.season_quest'),
                          () => setShowSeasonRanking(true)
                        )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Barre de progression — visible seulement en mode étendu */}
        {expanded && matchProgress && matchProgress.total > 0 && (
          <div className="comp-header-progress">
            <div
              className="comp-header-progress-fill"
              style={{ width: `${(matchProgress.done / matchProgress.total) * 100}%` }}
            />
          </div>
        )}
      </div>
    </>
  );
};

const CompetitionHeader = React.memo(CompetitionHeaderComponent);
export default CompetitionHeader;
