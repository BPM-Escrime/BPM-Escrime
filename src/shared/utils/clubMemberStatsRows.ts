/**
 * BPM - Escrime - Mode Club (#1872) : statistiques détaillées d'un membre en lignes de tableur
 * (CSV, Excel). Bilan, zones de touche et du corps, cartons, progression, face-à-face, combats,
 * assiduité et remarques. Pur (docs/adr/0002) : libellés fournis par l'appelant.
 * Licensed under GPL-3.0
 */
import type { ClubMemberReport } from '../types/club';
import { BODY_ZONE_CODES, emptyBodyZoneCounts, touchZonesOf } from '../domain/club/bodyZones';

export type StatsRow = (string | number)[];

/** Traducteur : clé i18n (+ paramètres) → texte */
export type StatsT = (key: string, params?: Record<string, string | number>) => string;

export interface MemberStatsExport {
  name: string;
  periodLabel: string;
  report: ClubMemberReport;
  /** Nom d'un adversaire d'après son identifiant */
  opponentName: (id: string) => string;
  remarks?: Array<{ date: string; label?: string; text: string }>;
}

const pct = (r: number) => `${Math.round(r * 100)} %`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const duration = (s?: number) =>
  s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';

/** Colonnes communes (bilan d'une période) */
const statHeaders = (t: StatsT): string[] => [
  t('clubStats.col_bouts'),
  t('pdf.col_v'),
  t('pdf.col_d'),
  t('clubStats.col_draws'),
  t('clubStats.col_win_rate'),
  t('pdf.col_td'),
  t('pdf.col_tr'),
  t('pdf.col_index'),
  t('clubStats.col_avg_duration'),
  t('clubStats.col_sessions'),
];

const statCells = (s: ClubMemberReport['stats']): StatsRow => [
  s.bouts,
  s.victories,
  s.defeats,
  s.draws,
  pct(s.winRate),
  s.touchesScored,
  s.touchesReceived,
  signed(s.indice),
  duration(s.avgDurationSeconds),
  s.sessions,
];

/**
 * Lignes du fichier : une section par bloc (titre, en-têtes, données, ligne vide). Une section
 * sans donnée est omise ; zones, cartons et salves seulement si des combats les ont relevés.
 */
export function memberStatsToRows(data: MemberStatsExport, t: StatsT): StatsRow[] {
  const { report } = data;
  const s = report.stats;
  const rows: StatsRow[] = [[data.name], [t('clubStats.period'), data.periodLabel], []];
  const section = (title: string, header: StatsRow, body: StatsRow[]) => {
    if (body.length === 0) return;
    rows.push([title], header, ...body, []);
  };

  section(t('clubStats.section_summary'), statHeaders(t), [statCells(s)]);

  if (s.bouts > 0) {
    const given = touchZonesOf(s.zonesScored, s.corpsScored);
    const received = touchZonesOf(s.zonesReceived, s.corpsReceived);
    section(
      t('fencerDetail.touch_split'),
      ['', t('fencerDetail.touches_given'), t('fencerDetail.touches_received')],
      (['A', 'B', 'C'] as const).map(z => [z, given[z], received[z]])
    );

    const corpsGiven = s.corpsScored ?? emptyBodyZoneCounts();
    const corpsReceived = s.corpsReceived ?? emptyBodyZoneCounts();
    section(
      t('clubStats.body_zones_title'),
      ['', t('fencerDetail.touches_given'), t('fencerDetail.touches_received')],
      BODY_ZONE_CODES.filter(z => corpsGiven[z] + corpsReceived[z] > 0).map(z => [
        t(`bodyZone.${z}`),
        corpsGiven[z],
        corpsReceived[z],
      ])
    );

    // Salves (ADR-0056) et cartons (ADR-0094) : seulement si des combats les ont relevés
    section(
      t('clubStats.col_salves'),
      [t('clubStats.col_bouts'), t('clubStats.col_salves')],
      s.salveBouts > 0 ? [[s.salveBouts, s.salves]] : []
    );
    section(
      t('clubStats.col_cards'),
      [t('clubStats.col_bouts'), t('clubStats.col_cards')],
      s.cardBouts > 0
        ? [
            [
              s.cardBouts,
              t('clubStats.cards_detail', {
                white: s.cards.B,
                yellow: s.cards.J,
                red: s.cards.R,
                black: s.cards.N,
                p: s.cards.P,
              }),
            ],
          ]
        : []
    );
  }

  section(
    t('clubStats.progression'),
    [t('clubStats.col_period'), ...statHeaders(t)],
    report.progression.map(p => [p.period.key, ...statCells(p.stats)])
  );

  section(
    t('clubStats.head_to_head'),
    [
      t('clubStats.col_opponent'),
      t('clubStats.col_bouts'),
      t('pdf.col_v'),
      t('pdf.col_d'),
      t('clubStats.col_draws'),
      t('pdf.col_td'),
      t('pdf.col_tr'),
    ],
    report.headToHead.map(h => [
      data.opponentName(h.opponentId),
      h.bouts,
      h.victories,
      h.defeats,
      h.draws,
      h.touchesScored,
      h.touchesReceived,
    ])
  );

  const result = { V: 'timeline_win', D: 'timeline_loss', N: 'timeline_draw' } as const;
  section(
    t('clubStats.col_bouts'),
    [
      t('pdf.col_date'),
      t('clubStats.col_opponent'),
      t('clubStats.col_result'),
      t('pdf.col_td'),
      t('pdf.col_tr'),
      t('pdf.col_index'),
      t('clubStats.timeline_form', { n: report.timeline?.window ?? 0 }),
      `${t('pdf.col_index')} (${report.timeline?.window ?? 0})`,
    ],
    (report.timeline?.form ?? []).map(p => [
      p.date,
      data.opponentName(p.opponentId),
      t(`clubStats.${result[p.result]}`),
      p.touchesScored,
      p.touchesReceived,
      signed(p.touchesScored - p.touchesReceived),
      pct(p.rollingWinRate),
      Math.round(p.rollingIndice * 10) / 10,
    ])
  );

  section(
    t('clubStats.section_attendance'),
    [
      t('pdf.col_date'),
      t('clubStats.session'),
      t('status.checked_in'),
      t('clubStats.col_bouts'),
      t('pdf.col_v'),
      t('pdf.col_d'),
      t('clubStats.col_draws'),
      t('pdf.col_index'),
      t('clubFeedback.remarks'),
    ],
    (report.timeline?.sessions ?? []).map(x => [
      x.date,
      x.label ?? '',
      x.present ? t('actions.yes') : t('actions.no'),
      x.bouts,
      x.victories,
      x.defeats,
      x.draws,
      signed(x.indice),
      x.remark ?? '',
    ])
  );

  section(
    t('clubFeedback.remarks'),
    [t('pdf.col_date'), t('clubStats.session'), t('clubFeedback.remarks')],
    (data.remarks ?? []).map(r => [r.date, r.label ?? '', r.text])
  );

  // Pas de ligne vide en fin de fichier
  while (rows.length > 0 && rows[rows.length - 1].length === 0) rows.pop();
  return rows;
}
