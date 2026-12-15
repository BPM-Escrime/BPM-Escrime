/**
 * BPM - Escrime - Competition List Component
 * Licensed under GPL-3.0
 */

import React from 'react';
import {
  CalendarDays,
  ChevronRight,
  Upload,
  Pin,
  FolderOpen,
  LayoutGrid,
  LayoutList,
  MapPin,
  Medal,
  PlayCircle,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { Competition } from '../../shared/types';
import { useTranslation } from '../hooks/useTranslation';
import { categoryLabel } from '../../shared/utils/categoryLabel';
import { usePagination } from '../hooks/usePagination';
import { filterCompetitions } from './competitionListSearch';
import { SearchDialogButton, SearchDialogButtonHandle } from './common/SearchDialogButton';
import {
  PINNED_KEY,
  RECENT_KEY,
  RECENT_MIN_COMPETITIONS,
  pickRecent,
  readIds,
  recordOpen,
  togglePinned,
} from './competitionListRecent';
import {
  applyFilters,
  availableValues,
  emptyFilters,
  FILTER_GROUPS,
  hasActiveFilters,
  readSort,
  SORT_OPTIONS,
  sortCompetitions,
  writeSort,
  type CompetitionSort,
  type FilterGroup,
} from './competitionListFilters';
import {
  canGroupByDay,
  groupByDay,
  readGroupByDay,
  writeGroupByDay,
  type CompetitionGroup,
} from './competitionListGroups';
import { CompetitionCardSkeleton } from './Skeleton';
import { ToggleChip } from './common/ToggleChip';
import { HostingStatus } from './app/ClientConnectionControl';
import type { EventDay } from '../../shared/types/eventDay';
import { useConfirm } from './ConfirmDialog';
import { formatDay } from '../../shared/utils/localeFormat';
import { restartGuidedTour } from './guidedTourFlags';
import EmptyState from './common/EmptyState';
import { BrandLogo } from './common/BrandLogo';
import { EventDayModal } from './EventDayModal';
import { Button } from './common/Button';
import { Icon } from './common/Icon';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { useCompetitionProgress } from '../hooks/useCompetitionProgress';
import { CompetitionDtCallBadge } from './CompetitionDtCallBadge';
import { CompetitionProgressLine } from './CompetitionProgressLine';

/** Couleur de l'arme sur la carte (#2699) : classe CSS, pas de style en ligne */
const weaponClass = (weapon: string): string =>
  `comp-weapon-${/^[EFSLC]$/.test(weapon) ? weapon : 'C'}`;

/** Date « AAAA-MM-JJ » d'une journée, à minuit local */
const dayDate = (iso: string): Date => new Date(`${iso}T00:00:00`);

interface CompetitionListProps {
  competitions: Competition[];
  isLoading: boolean;
  onSelect: (competition: Competition) => void;
  onDelete: (id: string) => void;
  /** Exporte la compétition en .bpm (#1117) */
  onExport?: (id: string) => void;
  /** dayId : création lancée depuis une Journée, épreuve rattachée à elle (#2369) */
  onNewCompetition: (dayId?: string) => void;
  /** Ouvre un fichier compétition existant (absent hors Electron) */
  onOpenFile?: () => void;
  /** Importe une compétition depuis un .bpm (absent hors Electron) */
  /** Démo autonome : matchs joués seuls + écrans distants (absent hors Electron) */
  onStartDemo?: () => void;
  /** Ouvre l'onglet Salle d'une journée (docs/adr/0067) ; absent : pas de bouton */
  onOpenDay?: (day: { id: string; name: string }) => void;
}

const CompetitionListComponent: React.FC<CompetitionListProps> = ({
  competitions,
  isLoading,
  onSelect,
  onDelete,
  onExport,
  onNewCompetition,
  onOpenFile,
  onStartDemo,
  onOpenDay,
}) => {
  const { t } = useTranslation();
  const { confirm } = useConfirm();
  const [showEventDays, setShowEventDays] = React.useState(false);
  // Avancement de chaque épreuve (#2533) : une requête pour toutes les cartes
  const progressById = useCompetitionProgress(competitions.length > 0, competitions.length);

  const handleDelete = async (competition: Competition) => {
    const ok = await confirm({
      message: t('competition.delete_confirm', { title: competition.title }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) onDelete(competition.id);
  };
  const [query, setQuery] = React.useState('');
  const searchRef = React.useRef<SearchDialogButtonHandle>(null);
  const [filters, setFilters] = React.useState(emptyFilters);
  const [sort, setSort] = React.useState<CompetitionSort>(readSort);
  const visibleCompetitions = React.useMemo(
    () => sortCompetitions(applyFilters(filterCompetitions(competitions, query), filters), sort),
    [competitions, query, filters, sort]
  );
  // Regroupement par journée (#2699) : journées relues à chaque changement de la liste
  const dayApi = useStationApi().eventDay;
  const [days, setDays] = React.useState<EventDay[]>([]);
  const [groupOn, setGroupOn] = React.useState(readGroupByDay);
  React.useEffect(() => {
    if (!stationAvailable() || showEventDays) return undefined;
    let cancelled = false;
    dayApi
      .list()
      .then(list => {
        if (!cancelled) setDays(list);
      })
      .catch(() => {
        // Journées illisibles (poste client sans droit…) : pas de regroupement
        if (!cancelled) setDays([]);
      });
    return () => {
      cancelled = true;
    };
  }, [dayApi, competitions, showEventDays]);
  const groupable = canGroupByDay(visibleCompetitions, days);
  const groups: CompetitionGroup[] | null =
    groupOn && groupable ? groupByDay(visibleCompetitions, days, sort) : null;
  const toggleFilter = (group: FilterGroup, value: string) =>
    setFilters(prev => ({
      ...prev,
      [group]: prev[group].includes(value)
        ? prev[group].filter(v => v !== value)
        : [...prev[group], value],
    }));
  const filterLabel = (group: FilterGroup, value: string): string => {
    switch (group) {
      case 'weapon': {
        const key = (
          { E: 'epee', F: 'foil', S: 'sabre', L: 'laser', C: 'custom' } as Record<string, string>
        )[value];
        return key ? t(`weapons.${key}`) : value;
      }
      case 'gender': {
        const key = ({ M: 'male', F: 'female', X: 'mixed' } as Record<string, string>)[value];
        return key ? t(`genders.${key}`) : value;
      }
      case 'category':
        return categoryLabel(value, t);
      default:
        return t(`competitionList.status_${value}`);
    }
  };
  const filtersActive = hasActiveFilters(filters);
  const [recentIds, setRecentIds] = React.useState(() => readIds(RECENT_KEY));
  const [pinnedIds, setPinnedIds] = React.useState(() => readIds(PINNED_KEY));
  const openCompetition = (competition: Competition) => {
    setRecentIds(recordOpen(competition.id));
    onSelect(competition);
  };
  const recentCompetitions = React.useMemo(
    () => pickRecent(competitions, recentIds, pinnedIds),
    [competitions, recentIds, pinnedIds]
  );
  const showRecent =
    !query &&
    !filtersActive &&
    competitions.length >= RECENT_MIN_COMPETITIONS &&
    recentCompetitions.length > 0;
  const {
    items: paginatedCompetitions,
    totalItems,
    pageSize,
    hasNext,
    hasPrev,
    goToNext,
    goToPrev,
    goToFirst,
    goToLast,
    setPageSize,
    pageSizeOptions,
    startIndex,
    endIndex,
  } = usePagination(visibleCompetitions, { defaultPageSize: 20 });

  // Raccourci « / » : ouvre la boîte de recherche (hors champs de saisie)
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      searchRef.current?.open();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (isLoading) {
    return (
      <div className="content">
        <div className="flex justify-between items-center mb-4">
          <h1 className="page-title">{t('app.title')}</h1>
        </div>
        <div className="competition-grid">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <CompetitionCardSkeleton key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (competitions.length === 0) {
    const steps = [
      {
        step: '1',
        Icon: Trophy,
        label: t('competitionList.s1_label'),
        desc: t('competitionList.s1_desc'),
      },
      {
        step: '2',
        Icon: Users,
        label: t('competitionList.s2_label'),
        desc: t('competitionList.s2_desc'),
      },
      {
        step: '3',
        Icon: LayoutGrid,
        label: t('competitionList.s3_label'),
        desc: t('competitionList.s3_desc'),
      },
      {
        step: '4',
        Icon: Medal,
        label: t('competitionList.s4_label'),
        desc: t('competitionList.s4_desc'),
      },
    ];
    return (
      <div className="content">
        <div className="competition-list-1">
          <div className="text-center">
            <span className="brand-logo-wrap" aria-hidden="true">
              <BrandLogo size={72} className="mb-4" />
            </span>
            <h1 className="competition-list-2">
              {t('competitionList.welcome', { app: t('app.title') })}
            </h1>
            <p className="competition-list-3">{t('competitionList.tagline')}</p>
          </div>

          <ol aria-label={t('competitionList.steps')} className="competition-list-4">
            {steps
              .map(({ step, Icon, label, desc }) => (
                <li key={step} className="competition-list-5">
                  <div aria-hidden="true" className="competition-list-6">
                    <Icon size={22} strokeWidth={1.75} />
                  </div>
                  <div className="competition-list-7">
                    {t('competitionList.step_n', { n: step })}
                  </div>
                  <div className="competition-list-8">{label}</div>
                  <div className="competition-list-9">{desc}</div>
                </li>
              ))
              .reduce<React.ReactNode[]>((acc, el, i) => {
                if (i > 0)
                  acc.push(
                    <li key={`arrow-${i}`} aria-hidden="true" className="competition-list-10">
                      <ChevronRight size={20} />
                    </li>
                  );
                acc.push(el);
                return acc;
              }, [])}
          </ol>

          <div className="competition-list-11">
            <Button
              variant="primary"
              size="lg"
              className="btn-icon-label"
              onClick={() => onNewCompetition()}
              style={{ padding: '0.75rem 2rem' }}
            >
              {/* Sans compétition : libellé seul, sans « + » (#1755) */}
              {t('menu.new_competition')}
            </Button>
            {onOpenFile && (
              <Button
                size="lg"
                className="btn-icon-label"
                onClick={onOpenFile}
                style={{ padding: '0.75rem 1.5rem' }}
                title={t('competitionList.open_file_title')}
              >
                <FolderOpen size={18} />
                {t('competitionList.open_file')}
              </Button>
            )}
          </div>

          {/* Parcours guidé (#1305) : réactivé même s'il a déjà été fermé */}
          <Button
            type="button"
            className="btn-icon-label"
            onClick={() => {
              restartGuidedTour();
              onNewCompetition();
            }}
          >
            <Sparkles size={16} />
            {t('competitionList.guided_start')}
          </Button>
          {onStartDemo && (
            <Button
              type="button"
              className="btn-icon-label"
              onClick={onStartDemo}
              title={t('demo.hint')}
            >
              <PlayCircle size={16} />
              {t('demo.button')}
            </Button>
          )}

          <p className="competition-list-12">
            {t('competitionList.tip_1')} <kbd>?</kbd> {t('competitionList.tip_2')} <kbd>Ctrl</kbd>+
            <kbd>K</kbd> {t('competitionList.tip_3')}
          </p>
        </div>
      </div>
    );
  }

  const formatDate = (date: Date): string => {
    return formatDay(date, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const scheduleText = (c: Competition): string => {
    const sch = c.settings?.schedule;
    if (!sch) return '';
    // Libellés des horaires de la création d'épreuve (federalImport.*)
    return (
      [
        ['check_in', sch.checkIn],
        ['scratch', sch.scratch],
        ['start', sch.start],
      ] as const
    )
      .filter(([, time]) => time)
      .map(([key, time]) => `${t(`federalImport.${key}`)} ${time}`)
      .join(' · ');
  };

  const renderCard = (competition: Competition) => (
    <div
      key={competition.id}
      className={`card competition-card ${weaponClass(competition.weapon)}`}
      onClick={() => openCompetition(competition)}
    >
      <div className="comp-card-inner">
        <div className="comp-card-top">
          <div className="competition-list-14">
            <h3 className="comp-card-title">{competition.title}</h3>
            <p className="comp-card-date">{formatDate(competition.date)}</p>
            {scheduleText(competition) && (
              <p className="comp-card-schedule">{scheduleText(competition)}</p>
            )}
          </div>
          <Button
            className="btn-icon comp-card-delete"
            onClick={e => {
              e.stopPropagation();
              setPinnedIds(togglePinned(competition.id));
            }}
            title={t('competitionList.pin')}
            aria-label={t('competitionList.pin')}
            aria-pressed={pinnedIds.includes(competition.id)}
          >
            <Pin size={16} fill={pinnedIds.includes(competition.id) ? 'currentColor' : 'none'} />
          </Button>
          {onExport && (
            <Button
              className="btn-icon comp-card-delete"
              onClick={e => {
                e.stopPropagation();
                onExport(competition.id);
              }}
              title={t('competition.export_bpm')}
              aria-label={t('competition.export_bpm')}
            >
              <Upload size={16} />
            </Button>
          )}
          <Button
            className="btn-icon comp-card-delete"
            onClick={e => {
              e.stopPropagation();
              void handleDelete(competition);
            }}
            title={t('actions.delete')}
          >
            <Icon icon={Trash2} />
          </Button>
        </div>

        <div className="comp-card-pills">
          <span className="comp-pill comp-pill-weapon">
            {filterLabel('weapon', competition.weapon)}
          </span>
          <span className="comp-pill">{categoryLabel(competition.category, t)}</span>
          <span className="comp-pill">{competition.gender}</span>
          {competition.location && (
            <span className="comp-pill comp-pill-location">
              <Icon icon={MapPin} /> {competition.location}
            </span>
          )}
        </div>

        <CompetitionDtCallBadge competitionId={competition.id} />
        <CompetitionProgressLine progress={progressById.get(competition.id) ?? null} />

        <div className="comp-card-footer">
          <span className="comp-card-fencers">
            {t('competitionList.fencers', {
              // Décompte de la base, tenu à jour à l'ouverture (#1994)
              n: competition.fencerCount ?? competition.fencers.length,
            })}
          </span>
          <span className="comp-card-open">{t('competitionList.open')}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="content">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h1 className="page-title">{t('app.title')}</h1>
          <HostingStatus />
        </div>
        <div className="competition-list-13">
          {onStartDemo && (
            <Button
              type="button"
              size="lg"
              className="btn-icon-label"
              onClick={onStartDemo}
              title={t('demo.hint')}
            >
              <PlayCircle size={18} />
              {t('demo.button')}
            </Button>
          )}
          {stationAvailable() && competitions.length > 0 && (
            <Button
              type="button"
              size="lg"
              className="btn-icon-label"
              onClick={() => setShowEventDays(true)}
              title={t('eventDay.button_title')}
            >
              <CalendarDays size={18} />
              {t('eventDay.button')}
            </Button>
          )}
          {onOpenFile && (
            <Button
              size="lg"
              className="btn-icon-label"
              onClick={onOpenFile}
              title={t('competitionList.open_file_title')}
            >
              <FolderOpen size={18} />
              {t('competitionList.open_file')}
            </Button>
          )}
          <Button variant="primary" size="lg" onClick={() => onNewCompetition()}>
            + {t('menu.new_competition')}
          </Button>
        </div>
      </div>

      <div className="competition-search">
        <SearchDialogButton
          ref={searchRef}
          value={query}
          onChange={setQuery}
          placeholder={t('competitionList.search_placeholder')}
          ariaLabel={t('competitionList.search_aria')}
        >
          {query && (
            <p className="competition-search-count" aria-live="polite">
              {t('competitionList.search_count', {
                shown: visibleCompetitions.length,
                total: competitions.length,
              })}
            </p>
          )}
        </SearchDialogButton>
        <select
          className="form-select competition-sort"
          value={sort}
          onChange={e => {
            const next = e.target.value as CompetitionSort;
            setSort(next);
            writeSort(next);
          }}
          aria-label={t('competitionList.sort_aria')}
        >
          {SORT_OPTIONS.map(o => (
            <option key={o} value={o}>
              {t(`competitionList.sort_${o}`)}
            </option>
          ))}
        </select>
        {groupable && (
          <ToggleChip
            pressed={groupOn}
            onToggle={next => {
              setGroupOn(next);
              writeGroupByDay(next);
            }}
          >
            <CalendarDays size={16} aria-hidden="true" />
            {t('competitionList.group_by_day')}
          </ToggleChip>
        )}
        {(query || filtersActive) && (
          <span className="competition-search-count" aria-live="polite">
            {t('competitionList.search_count', {
              shown: visibleCompetitions.length,
              total: competitions.length,
            })}
          </span>
        )}
      </div>
      <div className="competition-filters">
        {FILTER_GROUPS.map(group => {
          const values = availableValues(competitions, group);
          if (values.length < 2) return null;
          return (
            <div
              key={group}
              className="competition-filter-group"
              role="group"
              aria-label={t(`competitionList.filter_${group}`)}
            >
              {values.map(v => (
                <button
                  key={v}
                  type="button"
                  className={`competition-chip${filters[group].includes(v) ? ' is-active' : ''}`}
                  aria-pressed={filters[group].includes(v)}
                  onClick={() => toggleFilter(group, v)}
                >
                  {filterLabel(group, v)}
                </button>
              ))}
            </div>
          );
        })}
        {filtersActive && (
          <Button size="sm" onClick={() => setFilters(emptyFilters())}>
            {t('competitionList.filters_reset')}
          </Button>
        )}
      </div>
      {visibleCompetitions.length === 0 && (
        <EmptyState
          icon={<Search size={24} />}
          title={t('competitionList.search_empty')}
          className="competition-search-empty"
        />
      )}

      {showRecent && (
        <section className="competition-recent" aria-label={t('competitionList.recent_title')}>
          <h2 className="competition-recent-title">{t('competitionList.recent_title')}</h2>
          <div className="competition-recent-list">
            {recentCompetitions.map(c => (
              <button
                key={c.id}
                type="button"
                className={`competition-recent-item ${weaponClass(c.weapon)}`}
                onClick={() => openCompetition(c)}
              >
                {pinnedIds.includes(c.id) && <Pin size={14} aria-hidden="true" />}
                <span className="competition-recent-name">{c.title}</span>
                <span className="competition-recent-date">{formatDate(c.date)}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {groups ? (
        groups.map(group => (
          <section
            key={group.day?.id ?? 'outside'}
            className="competition-day-group"
            aria-label={group.day ? group.day.name : t('competitionList.group_outside')}
          >
            <h2 className="competition-day-title">
              {group.day ? group.day.name : t('competitionList.group_outside')}
              {group.day && (
                <span className="competition-day-date">{formatDate(dayDate(group.day.date))}</span>
              )}
              <span className="competition-day-count">
                {t('competitionList.group_count', { n: group.competitions.length })}
              </span>
              {group.day && onOpenDay && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="competition-day-room"
                  icon={<Icon icon={LayoutList} />}
                  onClick={() => group.day && onOpenDay({ id: group.day.id, name: group.day.name })}
                >
                  {t('dayRoom.open')}
                </Button>
              )}
            </h2>
            <div className="competition-grid">{group.competitions.map(renderCard)}</div>
          </section>
        ))
      ) : (
        <div className="competition-grid">{paginatedCompetitions.map(renderCard)}</div>
      )}

      {showEventDays && (
        <EventDayModal
          competitions={competitions}
          onClose={() => setShowEventDays(false)}
          onNewCompetition={dayId => onNewCompetition(dayId)}
          onOpenDay={
            onOpenDay
              ? day => {
                  setShowEventDays(false);
                  onOpenDay(day);
                }
              : undefined
          }
        />
      )}
      {!groups && totalItems > pageSize && (
        <div className="pagination-bar competition-list-15">
          <Button
            size="sm"
            onClick={goToFirst}
            disabledReason={!hasPrev && t('disabledReason.first_page')}
            title={t('competitionList.first_page')}
          >
            «
          </Button>
          <Button
            size="sm"
            onClick={goToPrev}
            disabledReason={!hasPrev && t('disabledReason.first_page')}
            title={t('competitionList.prev_page')}
          >
            ‹
          </Button>
          <span className="competition-list-16">
            {startIndex + 1}–{endIndex} / {totalItems}
          </span>
          <Button
            size="sm"
            onClick={goToNext}
            disabledReason={!hasNext && t('disabledReason.last_page')}
            title={t('competitionList.next_page')}
          >
            ›
          </Button>
          <Button
            size="sm"
            onClick={goToLast}
            disabledReason={!hasNext && t('disabledReason.last_page')}
            title={t('competitionList.last_page')}
          >
            »
          </Button>
          <select
            aria-label={t('competitionList.per_page', { n: pageSize })}
            className="form-select form-select-sm competition-list-17"
            value={pageSize}
            onChange={e => setPageSize(Number(e.target.value))}
          >
            {pageSizeOptions.map(s => (
              <option key={s} value={s}>
                {t('competitionList.per_page', { n: s })}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
};

const CompetitionList = React.memo(CompetitionListComponent);
export default CompetitionList;
