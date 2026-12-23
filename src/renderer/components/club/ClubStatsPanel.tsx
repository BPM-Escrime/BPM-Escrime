/**
 * BPM - Escrime - Mode Club (#1872) : statistiques des membres par période
 * (séance, mois, trimestre, saison sportive, tout) — classement du club, puis fiche
 * d'un membre : bilan, progression et face-à-face.
 * Licensed under GPL-3.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, FileDown, FileSpreadsheet, FileUp } from 'lucide-react';
import type {
  ClubBoutFilter,
  ClubCompetitionResult,
  ClubMember,
  ClubMemberFeedback,
  ClubMemberReport,
  ClubMemberStats,
  ClubPeriodKind,
  ClubSession,
  ClubSettings,
} from '../../../shared/types/club';
import { periodOf } from '../../../shared/utils/clubStats';
import { totalCards } from '../../../shared/domain/club/boutCards';
import {
  inAgeRange,
  memberAgeCategory,
  rangesOverlap,
  type AgeRange,
} from '../../../shared/utils/clubAge';
import { AgeRangeSelect, ageRangeText } from './ClubAgeRange';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { Button } from '../common/Button';
import { TouchZoneHeatmap } from '../analytics/TouchZoneHeatmap';
import { BodyZoneFigure } from './BodyZoneFigure';
import { CLUB_WEAPONS, clubWeaponLabel } from './ClubWeaponSelect';
import { Weapon } from '../../../shared/types';
import { emptyBodyZoneCounts, touchZonesOf } from '../../../shared/domain/club/bodyZones';
import { EmptyState } from '../common/EmptyState';
import { ClubMemberTimeline } from './ClubMemberTimeline';
import { localToday } from '../../../shared/utils/birthDate';
import {
  exportClubLeaderboardToPDF,
  exportClubMemberSheetToPDF,
} from '../../../shared/utils/pdfExport/clubStatsPdf';
import { useToast } from '../Toast';
const ClubCompetitionImportModal = React.lazy(() =>
  import('./ClubCompetitionImportModal').then(m => ({ default: m.ClubCompetitionImportModal }))
);
import { memberStatsToRows } from '../../../shared/utils/clubMemberStatsRows';
import { toCsv } from '../../../shared/utils/clubInventory';
import { exportFileName } from '../../../shared/utils/fileNames';
import { saveSpreadsheetFile, saveTextFile } from './clubFiles';

type Scope = 'season' | 'quarter' | 'month' | 'session' | 'all';

const today = () => localToday();
const pct = (r: number) => `${Math.round(r * 100)} %`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
/**
 * Zones de touche A/B/C d'un mannequin : celles de la tablette (Sabre Laser) si comptées, sinon
 * déduites des zones du corps (ADR-0058)
 */
const touchSplit = (
  zones: { A: number; B: number; C: number } | undefined,
  corps: Parameters<typeof touchZonesOf>[1]
) => {
  const z = touchZonesOf(zones, corps);
  return { zoneA: z.A, zoneB: z.B, zoneC: z.C };
};

/** Filtre des combats pour la portée choisie */
export function scopeFilter(scope: Scope, sessionId: string, date = today()): ClubBoutFilter {
  if (scope === 'all') return {};
  if (scope === 'session') return sessionId ? { sessionId } : {};
  const p = periodOf(date, scope);
  return { from: p.from, to: p.to };
}

/** Durée m:ss ; « — » si inconnue */
const fmtDuration = (seconds?: number): string =>
  seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '—';

/** Colonnes statistiques communes (classement, progression) */
const StatCells: React.FC<{ s: ClubMemberStats }> = ({ s }) => (
  <>
    <td>{s.bouts}</td>
    <td>{s.victories}</td>
    <td>{s.defeats}</td>
    <td>{s.draws}</td>
    <td className="font-medium">{pct(s.winRate)}</td>
    <td>{s.touchesScored}</td>
    <td>{s.touchesReceived}</td>
    <td>{signed(s.indice)}</td>
    <td>{fmtDuration(s.avgDurationSeconds)}</td>
  </>
);

const StatHeaders: React.FC = () => {
  const { t } = useTranslation();
  return (
    <>
      <th scope="col">{t('clubStats.col_bouts')}</th>
      <th scope="col">{t('pdf.col_v')}</th>
      <th scope="col">{t('pdf.col_d')}</th>
      <th scope="col">{t('clubStats.col_draws')}</th>
      <th scope="col">{t('clubStats.col_win_rate')}</th>
      <th scope="col">{t('pdf.col_td')}</th>
      <th scope="col">{t('pdf.col_tr')}</th>
      <th scope="col">{t('pdf.col_index')}</th>
      <th scope="col">{t('clubStats.col_avg_duration')}</th>
    </>
  );
};

export const ClubStatsPanel: React.FC<{ clubId: string; settings?: ClubSettings }> = ({
  clubId,
  settings,
}) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useClubApi();
  const [scope, setScope] = useState<Scope>('season');
  const [sessionId, setSessionId] = useState('');
  const [sessions, setSessions] = useState<ClubSession[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [board, setBoard] = useState<ClubMemberStats[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [groupBy, setGroupBy] = useState<ClubPeriodKind>('month');
  const [report, setReport] = useState<ClubMemberReport | null>(null);
  const [remarks, setRemarks] = useState<ClubMemberFeedback[]>([]);
  // Catégories d'âge suivies (cours) : classement et séances de ces catégories
  const [range, setRange] = useState<AgeRange>({});
  // Origine des combats (ADR-0100) : tous, salle ou compétitions importées
  const [source, setSource] = useState<'' | 'club' | 'competition'>('');
  // Arme consultée (#2522) ; vide : toutes
  const [weapon, setWeapon] = useState<'' | Weapon>('');
  const olympic = weapon !== '' && weapon !== Weapon.LASER;
  const [importOpen, setImportOpen] = useState(false);
  const [results, setResults] = useState<ClubCompetitionResult[]>([]);

  const filter = useMemo(
    () => ({
      ...scopeFilter(scope, sessionId),
      clubId,
      ...(source ? { source } : {}),
      ...(weapon ? { weapon } : {}),
    }),
    [scope, sessionId, clubId, source, weapon]
  );

  useEffect(() => {
    void (async () => {
      const [list, mem] = await Promise.all([
        api.listSessions(clubId),
        api.listMembers(clubId, true),
      ]);
      setSessions(list);
      setMembers(mem);
      setSessionId(list[0]?.id ?? '');
    })();
  }, [api, clubId]);

  const loadBoard = useCallback(async () => {
    setBoard(await api.getLeaderboard(filter));
  }, [api, filter]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    if (!selected) return;
    void api.getMemberReport(selected, filter, groupBy).then(setReport);
  }, [api, selected, filter, groupBy]);

  useEffect(() => {
    if (!selected) return;
    void api.getMemberFeedback(selected).then(setRemarks);
  }, [api, selected]);

  useEffect(() => {
    if (!selected) return;
    void api
      .listCompetitionImports(clubId)
      .then(list =>
        setResults(
          list
            .flatMap(i => i.results ?? [])
            .filter(r => r.memberId === selected && (!weapon || r.weapon === weapon))
            .sort((a, b) => b.date.localeCompare(a.date))
        )
      )
      .catch(() => setResults([]));
  }, [api, clubId, selected, importOpen, weapon]);

  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
  const rows = useMemo(
    () =>
      board.filter(st => {
        const m = byId.get(st.memberId);
        return inAgeRange(m ? memberAgeCategory(m) : undefined, range);
      }),
    [board, byId, range]
  );
  const sessionChoices = sessions.filter(s => rangesOverlap(s, range));
  const name = (id: string) => {
    const m = byId.get(id);
    if (m) return `${m.lastName} ${m.firstName}`;
    // Adversaire extérieur d'une compétition importée (`ext:…`)
    const ext = report?.headToHead.find(h => h.opponentId === id)?.opponentName;
    return ext ?? '?';
  };

  /** Libellé de la période pour l'en-tête du PDF */
  const periodLabel = () =>
    weapon ? `${scopeLabel()} · ${clubWeaponLabel(weapon, t)}` : scopeLabel();
  const scopeLabel = () => {
    if (scope === 'all') return t('clubStats.scope_all');
    if (scope === 'session') {
      const s = sessions.find(x => x.id === sessionId);
      return s ? `${s.date}${s.label ? ` · ${s.label}` : ''}` : t('clubStats.scope_session');
    }
    return t(`clubStats.scope_${scope}`, { key: periodOf(today(), scope).key });
  };

  /** Classement affiché, ou fiche du membre ouvert, en PDF avec l'identité du club */
  const exportPdf = async () => {
    const opts = {
      clubName: settings?.name ?? '',
      logo: settings?.logo,
      periodLabel: periodLabel(),
    };
    try {
      if (selected && report) {
        await exportClubMemberSheetToPDF(
          { name: name(selected), report, opponentName: name, remarks },
          opts
        );
      } else {
        await exportClubLeaderboardToPDF(
          rows.map(st => ({ name: name(st.memberId), stats: st })),
          opts
        );
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  /** Statistiques détaillées du membre ouvert (bilan, zones, combats, assiduité) → CSV ou Excel */
  const exportDetail = async (kind: 'csv' | 'xlsx') => {
    if (!selected || !report) return;
    const rows = memberStatsToRows(
      { name: name(selected), periodLabel: periodLabel(), report, opponentName: name, remarks },
      t
    );
    const file = exportFileName(['stats-club', name(selected), periodLabel()], kind);
    const title = t('club.export_menu');
    try {
      if (kind === 'csv') await saveTextFile(file, toCsv(rows), title, 'csv');
      else await saveSpreadsheetFile(file, rows, title);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const exportButton = (
    <Button
      variant="ghost"
      icon={<FileDown size={15} aria-hidden="true" />}
      disabled={selected ? !report : rows.length === 0}
      onClick={() => void exportPdf()}
    >
      {t('clubStats.export_pdf')}
    </Button>
  );

  const scopeBar = (
    <div className="club-row">
      <label className="form-label">
        {t('clubStats.period')}
        <select
          className="form-input"
          value={scope}
          onChange={e => setScope(e.target.value as Scope)}
        >
          <option value="season">
            {t('clubStats.scope_season', { key: periodOf(today(), 'season').key })}
          </option>
          <option value="quarter">
            {t('clubStats.scope_quarter', { key: periodOf(today(), 'quarter').key })}
          </option>
          <option value="month">
            {t('clubStats.scope_month', { key: periodOf(today(), 'month').key })}
          </option>
          <option value="session">{t('clubStats.scope_session')}</option>
          <option value="all">{t('clubStats.scope_all')}</option>
        </select>
      </label>
      <AgeRangeSelect value={range} onChange={setRange} />
      <label className="form-label">
        {t('clubWeapon.label')}
        <select
          className="form-input"
          value={weapon}
          onChange={e => setWeapon(e.target.value as typeof weapon)}
        >
          <option value="">{t('clubStats.weapon_all')}</option>
          {CLUB_WEAPONS.map(w => (
            <option key={w} value={w}>
              {clubWeaponLabel(w, t)}
            </option>
          ))}
        </select>
      </label>
      <label className="form-label">
        {t('clubStats.source')}
        <select
          className="form-input"
          value={source}
          onChange={e => setSource(e.target.value as typeof source)}
        >
          <option value="">{t('clubStats.source_all')}</option>
          <option value="club">{t('clubStats.source_club')}</option>
          <option value="competition">{t('clubStats.source_competition')}</option>
        </select>
      </label>
      <Button
        variant="ghost"
        icon={<FileUp size={15} aria-hidden="true" />}
        onClick={() => setImportOpen(true)}
      >
        {t('clubCompetition.open')}
      </Button>
      {scope === 'session' && (
        <label className="form-label">
          {t('clubStats.session')}
          <select
            className="form-input"
            value={sessionId}
            onChange={e => setSessionId(e.target.value)}
          >
            {sessionChoices.map(s => (
              <option key={s.id} value={s.id}>
                {s.date}
                {s.label ? ` · ${s.label}` : ''}
                {ageRangeText(s, t) ? ` · ${ageRangeText(s, t)}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );

  if (selected) {
    return (
      <div className="club-members">
        {importOpen && (
          <React.Suspense fallback={null}>
            <ClubCompetitionImportModal
              clubId={clubId}
              members={members}
              onClose={() => setImportOpen(false)}
              onChanged={() => void loadBoard()}
            />
          </React.Suspense>
        )}
        <section className="club-card">
          <div className="club-row club-row--between">
            <h2 className="club-card-title">{name(selected)}</h2>
            <div className="club-row">
              {exportButton}
              <Button
                variant="ghost"
                icon={<FileSpreadsheet size={15} aria-hidden="true" />}
                disabled={!report}
                onClick={() => void exportDetail('csv')}
              >
                {t('club.export_csv')}
              </Button>
              <Button
                variant="ghost"
                icon={<FileSpreadsheet size={15} aria-hidden="true" />}
                disabled={!report}
                onClick={() => void exportDetail('xlsx')}
              >
                {t('club.export_excel')}
              </Button>
              <Button
                variant="ghost"
                icon={<ArrowLeft size={15} aria-hidden="true" />}
                onClick={() => {
                  setSelected(null);
                  setReport(null);
                }}
              >
                {t('clubStats.back')}
              </Button>
            </div>
          </div>
          {scopeBar}
          {report && (
            <dl className="club-kpis">
              <div>
                <dt>{t('clubStats.col_bouts')}</dt>
                <dd>{report.stats.bouts}</dd>
              </div>
              <div>
                <dt>{t('clubStats.col_win_rate')}</dt>
                <dd>{pct(report.stats.winRate)}</dd>
              </div>
              <div>
                <dt>{t('pdf.col_index')}</dt>
                <dd>{signed(report.stats.indice)}</dd>
              </div>
              <div>
                <dt>{t('clubStats.col_avg_duration')}</dt>
                <dd>{fmtDuration(report.stats.avgDurationSeconds)}</dd>
              </div>
              <div>
                <dt>{t('clubStats.col_sessions')}</dt>
                <dd>{report.stats.sessions}</dd>
              </div>
              {/* Salves du Sabre Laser (docs/adr/0056) : dès qu'un combat les a comptées */}
              {report.stats.salveBouts > 0 && (
                <div>
                  <dt>{t('clubStats.col_salves')}</dt>
                  <dd>
                    {report.stats.salves}{' '}
                    <small>
                      {t('clubStats.salves_per_bout', {
                        n: (report.stats.salves / report.stats.salveBouts).toFixed(1),
                      })}
                    </small>
                  </dd>
                </div>
              )}
              {/* Cartons (docs/adr/0094) : dès qu'un combat les a relevés */}
              {report.stats.cardBouts > 0 && (
                <div>
                  <dt>{t('clubStats.col_cards')}</dt>
                  <dd>
                    {totalCards(report.stats.cards)}{' '}
                    <small>
                      {t('clubStats.cards_detail', {
                        white: report.stats.cards.B,
                        yellow: report.stats.cards.J,
                        red: report.stats.cards.R,
                        black: report.stats.cards.N,
                        p: report.stats.cards.P,
                      })}
                    </small>
                  </dd>
                </div>
              )}
            </dl>
          )}
        </section>

        {report?.timeline && report.timeline.sessions.length + report.timeline.form.length > 0 && (
          <section className="club-card" aria-labelledby="club-timeline-title">
            <h2 id="club-timeline-title" className="club-card-title">
              {t('clubStats.timeline_title')}
            </h2>
            <ClubMemberTimeline timeline={report.timeline} opponentName={name} />
          </section>
        )}

        {/*
          Quatre mannequins, toujours montrés dès qu'il y a des combats : zones de touche A/B/C
          (tablette Sabre Laser, sinon déduites des zones du corps, ADR-0058) et zones du corps
          (docs/adr/0055), portées / reçues.
        */}
        {report && report.stats.bouts > 0 && (
          <>
            <section className="club-card" aria-labelledby="club-zones-title">
              <h2 id="club-zones-title" className="club-card-title">
                {t('fencerDetail.touch_split')}
              </h2>
              <div className="flex justify-center gap-8">
                <TouchZoneHeatmap
                  showPoints={weapon === Weapon.LASER}
                  label={t('fencerDetail.touches_given')}
                  {...touchSplit(report.stats.zonesScored, report.stats.corpsScored)}
                />
                <TouchZoneHeatmap
                  showPoints={weapon === Weapon.LASER}
                  label={t('fencerDetail.touches_received')}
                  variant="received"
                  {...touchSplit(report.stats.zonesReceived, report.stats.corpsReceived)}
                />
              </div>
            </section>

            <section className="club-card" aria-labelledby="club-body-zones-title">
              <h2 id="club-body-zones-title" className="club-card-title">
                {t('clubStats.body_zones_title')}
              </h2>
              <div className="flex justify-center gap-8">
                <BodyZoneFigure
                  olympic={olympic}
                  label={t('fencerDetail.touches_given')}
                  counts={report.stats.corpsScored ?? emptyBodyZoneCounts()}
                />
                <BodyZoneFigure
                  olympic={olympic}
                  label={t('fencerDetail.touches_received')}
                  variant="received"
                  counts={report.stats.corpsReceived ?? emptyBodyZoneCounts()}
                />
              </div>
            </section>
          </>
        )}

        <section className="club-card" aria-labelledby="club-progress-title">
          <div className="club-row club-row--between">
            <h2 id="club-progress-title" className="club-card-title">
              {t('clubStats.progression')}
            </h2>
            <label className="form-label">
              {t('clubStats.group_by')}
              <select
                className="form-input"
                value={groupBy}
                onChange={e => setGroupBy(e.target.value as ClubPeriodKind)}
              >
                <option value="day">{t('clubStats.by_day')}</option>
                <option value="month">{t('clubStats.by_month')}</option>
                <option value="quarter">{t('clubStats.by_quarter')}</option>
                <option value="season">{t('clubStats.by_season')}</option>
              </select>
            </label>
          </div>
          {!report || report.progression.length === 0 ? (
            <EmptyState title={t('clubStats.no_bouts')} />
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('clubStats.col_period')}</th>
                  <StatHeaders />
                </tr>
              </thead>
              <tbody>
                {report.progression.map(p => (
                  <tr key={p.period.key}>
                    <td className="font-medium">{p.period.key}</td>
                    <StatCells s={p.stats} />
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="club-card" aria-labelledby="club-remarks-title">
          <h2 id="club-remarks-title" className="club-card-title">
            {t('clubFeedback.remarks')}
          </h2>
          {remarks.length === 0 ? (
            <p className="club-muted">{t('clubFeedback.no_remarks')}</p>
          ) : (
            <ul className="club-remarks">
              {remarks.map(r => (
                <li key={r.sessionId}>
                  <span className="text-sm text-muted">
                    {r.date}
                    {r.label ? ` · ${r.label}` : ''}
                  </span>
                  <p className="club-objectives">{r.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {results.length > 0 && (
          <section className="club-card" aria-labelledby="club-palmares-title">
            <h2 id="club-palmares-title" className="club-card-title">
              {t('clubCompetition.palmares')}
            </h2>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('clubCompetition.col_date')}</th>
                  <th scope="col">{t('clubCompetition.col_competition')}</th>
                  <th scope="col">{t('clubCompetition.col_category')}</th>
                  <th scope="col">{t('clubCompetition.col_rank')}</th>
                </tr>
              </thead>
              <tbody>
                {results.map(r => (
                  <tr key={r.id}>
                    <td>{r.date}</td>
                    <td className="font-medium">{r.title}</td>
                    <td>{r.category ?? '-'}</td>
                    <td>
                      {r.rank ? `${r.rank} / ${r.participants}` : t('clubCompetition.unranked')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="club-card" aria-labelledby="club-h2h-title">
          <h2 id="club-h2h-title" className="club-card-title">
            {t('clubStats.head_to_head')}
          </h2>
          {report && report.headToHead.length > 0 && (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{t('clubStats.col_opponent')}</th>
                  <th scope="col">{t('clubStats.col_bouts')}</th>
                  <th scope="col">{t('pdf.col_v')}</th>
                  <th scope="col">{t('pdf.col_d')}</th>
                  <th scope="col">{t('clubStats.col_draws')}</th>
                  <th scope="col">{t('pdf.col_td')}</th>
                  <th scope="col">{t('pdf.col_tr')}</th>
                </tr>
              </thead>
              <tbody>
                {report.headToHead.map(h => (
                  <tr key={h.opponentId}>
                    <td className="font-medium">{name(h.opponentId)}</td>
                    <td>{h.bouts}</td>
                    <td>{h.victories}</td>
                    <td>{h.defeats}</td>
                    <td>{h.draws}</td>
                    <td>{h.touchesScored}</td>
                    <td>{h.touchesReceived}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="club-members">
      {importOpen && (
        <React.Suspense fallback={null}>
          <ClubCompetitionImportModal
            clubId={clubId}
            members={members}
            onClose={() => setImportOpen(false)}
            onChanged={() => void loadBoard()}
          />
        </React.Suspense>
      )}
      <section className="club-card" aria-labelledby="club-board-title">
        <div className="club-row club-row--between">
          <h2 id="club-board-title" className="club-card-title">
            {t('clubStats.leaderboard')}
          </h2>
          {exportButton}
        </div>
        {scopeBar}
        {rows.length === 0 ? (
          <EmptyState title={t('clubStats.no_bouts')} description={t('clubStats.no_bouts_desc')} />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{t('pdf.col_rank')}</th>
                <th scope="col">{t('fencerList.col_last_name')}</th>
                <th scope="col">{t('fencerList.col_first_name')}</th>
                <StatHeaders />
                <th scope="col">{t('clubStats.col_sessions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s, i) => {
                const m = byId.get(s.memberId);
                return (
                  <tr
                    key={s.memberId}
                    className="club-clickable"
                    tabIndex={0}
                    onClick={() => setSelected(s.memberId)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') setSelected(s.memberId);
                    }}
                  >
                    <td className="text-muted">{i + 1}</td>
                    <td className="font-medium">{m?.lastName ?? '?'}</td>
                    <td>{m?.firstName ?? ''}</td>
                    <StatCells s={s} />
                    <td className="text-sm text-muted">{s.sessions}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
};
