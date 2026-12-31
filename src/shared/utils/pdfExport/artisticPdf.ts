/**
 * BPM - Escrime - Feuilles artistiques imprimées et PDF (docs/adr/0092).
 * Générateurs HTML purs : ordre de passage, classement, note détaillée par juge, procès-verbal des
 * cartons. Aucune règle ici : les lignes viennent du rapport du domaine (`getArtisticReport`),
 * déjà classées et limitées à la portée ; tout texte passe par `escapeHtml`.
 * Licensed under GPL-3.0
 */

import type { ReportRow } from '../../domain/artistic/resultsReport';
import { exportFileName } from '../fileNames';
import { escapeHtml } from '../escapeHtml';
import { BASE_CSS, pdfLang, pdfT } from './core';
import { printHTML, savePDF } from './output';

export type ArtisticSheetKind = 'order' | 'ranking' | 'detail' | 'deliberation';

export interface ArtisticReportData {
  readonly competitionTitle: string;
  readonly scope: 'validated' | 'published';
  readonly provisional: boolean;
  /** Règlement générique : nom, révision et libellés de motifs d'un règlement personnalisé */
  readonly rules?: {
    readonly name: string;
    readonly revision: number | null;
    readonly reasonLabels: Readonly<Record<string, string>>;
    /** Somme pondérée : maximum de N1 et de N2, affiché en tête de colonne */
    readonly componentMax?: { readonly n1: number; readonly n2: number };
  } | null;
  readonly rows: ReadonlyArray<ReportRow & { readonly participants: readonly string[] }>;
}

export interface ArtisticSheetOptions {
  /** Libellé d'un motif du catalogue des cartons (langue de l'interface) */
  readonly reasonLabel?: (code: string) => string;
  /** Nom d'un programme (langue de l'interface) ; absent : son code */
  readonly programLabel?: (program: string) => string;
  /** Date injectée (testable) */
  readonly now?: Date;
}

const e = escapeHtml;

/** Nombre sans arrondi caché : deux décimales pour l'affichage seulement ; null : tiret. */
const fmt = (n: number | null): string => (n === null ? '—' : String(Math.round(n * 100) / 100));

const titleOf = (kind: ArtisticSheetKind): string =>
  ({
    order: pdfT('artistic_order_title', 'Ordre de passage'),
    ranking: pdfT('artistic_ranking_title', 'Classement artistique'),
    detail: pdfT('artistic_detail_title', 'Notes détaillées par juge'),
    deliberation: pdfT('artistic_deliberation_title', 'Procès-verbal des cartons'),
  })[kind];

const labelOf = (kind: ArtisticSheetKind): string =>
  ({
    order: pdfT('file_artistic_order', 'Ordre de passage'),
    ranking: pdfT('file_artistic_ranking', 'Classement artistique'),
    detail: pdfT('file_artistic_detail', 'Notes détaillées'),
    deliberation: pdfT('file_artistic_deliberation', 'PV cartons'),
  })[kind];

/** En-têtes N1 et N2, avec leur maximum quand le règlement les pondère. */
const noteHeads = ({ rules }: ArtisticReportData): [string, string] =>
  rules?.componentMax
    ? [`N1 /${rules.componentMax.n1}`, `N2 /${rules.componentMax.n2}`]
    : ['N1', 'N2'];

const th = (...labels: string[]) => `<tr>${labels.map(l => `<th>${e(l)}</th>`).join('')}</tr>`;
const td = (v: string) => `<td>${e(v)}</td>`;

function orderTable(report: ArtisticReportData): string {
  const rows = [...report.rows].sort((a, b) => a.order - b.order);
  return `<table class="art"><thead>${th(
    pdfT('artistic_col_order', 'Passage'),
    pdfT('artistic_col_title', 'Prestation'),
    pdfT('artistic_col_participants', 'Participants'),
    pdfT('artistic_col_status', 'Statut')
  )}</thead><tbody>${rows
    .map(
      r =>
        `<tr>${td(String(r.order))}${td(r.title)}${td(r.participants.join(' + '))}${td(r.status)}</tr>`
    )
    .join('')}</tbody></table>`;
}

function rankingTable(report: ArtisticReportData): string {
  return `<table class="art"><thead>${th(
    pdfT('artistic_col_rank', 'Rang'),
    pdfT('artistic_col_title', 'Prestation'),
    pdfT('artistic_col_participants', 'Participants'),
    ...noteHeads(report),
    pdfT('artistic_col_mean', 'Moyenne'),
    pdfT('artistic_col_penalty', 'Pénalités'),
    pdfT('artistic_col_final', 'Note finale'),
    pdfT('artistic_col_note', 'Remarque')
  )}</thead><tbody>${report.rows
    .map(r => {
      const note = [
        r.scoreStatus === 'eliminated' ? pdfT('artistic_eliminated', 'Éliminée') : '',
        r.scoreStatus === 'incomplete' ? pdfT('artistic_incomplete', 'Incomplète') : '',
        r.tieReason ? pdfT('artistic_tie', 'Départage : {{reason}}', { reason: r.tieReason }) : '',
        r.juryRequired ? pdfT('artistic_jury_required', 'Décision du jury requise') : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return `<tr>${td(r.rank === null ? '—' : String(r.rank))}${td(r.title)}${td(
        r.participants.join(' + ')
      )}${td(fmt(r.meanN1))}${td(fmt(r.meanN2))}${td(fmt(r.meanTotal))}${td(
        fmt(r.penaltyTotal)
      )}<td><b>${e(fmt(r.final))}</b></td>${td(note)}</tr>`;
    })
    .join('')}</tbody></table>`;
}

function detailBlocks(report: ArtisticReportData, opts: ArtisticSheetOptions): string {
  return report.rows
    .map(r => {
      const programs = r.programs
        .map(
          g =>
            `<table class="art"><caption>${e(r.title)} — ${e(
              opts.programLabel?.(g.program) ?? g.program
            )} · ${e(pdfT('artistic_col_mean', 'Moyenne'))} ${e(fmt(g.score))}</caption><thead>${th(
              pdfT('artistic_col_judge', 'Juge'),
              ...noteHeads(report),
              pdfT('artistic_col_total', 'Total'),
              pdfT('artistic_col_note', 'Remarque')
            )}</thead><tbody>${g.judges
              .map(
                j =>
                  `<tr>${td(j.judgeId)}${td(fmt(j.n1))}${td(fmt(j.n2))}${td(fmt(j.total))}${td(
                    [
                      j.status === 'incomplete' ? pdfT('artistic_incomplete', 'Incomplète') : '',
                      g.dropped.includes(j.judgeId) ? pdfT('artistic_dropped', 'Note écartée') : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  )}</tr>`
              )
              .join('')}</tbody></table>`
        )
        .join('');
      return `<section class="perf"><h2>${e(`${r.order}. ${r.title}`)}</h2>${programs}<p>${e(
        pdfT('artistic_col_penalty', 'Pénalités')
      )} : ${e(fmt(r.penaltyTotal))} — ${e(pdfT('artistic_col_final', 'Note finale'))} : <b>${e(
        fmt(r.final)
      )}</b></p></section>`;
    })
    .join('');
}

function deliberationBlocks(report: ArtisticReportData, opts: ArtisticSheetOptions): string {
  const reason = (code: string) =>
    report.rules?.reasonLabels[code] ?? opts.reasonLabel?.(code) ?? code;
  // Pénalités de durée et d'opposition décidées : motif du règlement, sans signalement de juge
  const timed = (r: ReportRow) => r.penalties.filter(p => p.reason !== undefined);
  const rows = report.rows.filter(r => r.incidents.length > 0 || timed(r).length > 0);
  if (rows.length === 0) {
    return `<p>${e(pdfT('artistic_no_incident', 'Aucun incident tranché.'))}</p>`;
  }
  return rows
    .map(
      r =>
        `<section class="perf"><h2>${e(`${r.order}. ${r.title}`)}</h2><table class="art"><thead>${th(
          pdfT('artistic_col_program', 'Programme'),
          pdfT('artistic_col_reason', 'Motif'),
          pdfT('artistic_col_card', 'Carton'),
          pdfT('artistic_col_time', 'Temps'),
          pdfT('artistic_col_reporters', 'Juges'),
          pdfT('artistic_col_decision', 'Décision'),
          pdfT('artistic_col_points', 'Points')
        )}</thead><tbody>${r.incidents
          .map(
            i =>
              `<tr>${td(opts.programLabel?.(i.program) ?? i.program)}${td(reason(i.reason))}${td(i.color)}${td(
                i.elapsedMs === null
                  ? '—'
                  : `${Math.floor(i.elapsedMs / 60000)}:${String(
                      Math.floor(i.elapsedMs / 1000) % 60
                    ).padStart(2, '0')}`
              )}${td(String(i.reporters))}${td(
                i.outcome === 'accepted'
                  ? i.eliminated
                    ? pdfT('artistic_eliminated', 'Éliminée')
                    : pdfT('artistic_accepted', 'Retenu')
                  : pdfT('artistic_rejected', 'Rejeté')
              )}${td(i.outcome === 'accepted' ? fmt(i.points) : '—')}</tr>`
          )
          .join('')}${timed(r)
          .map(
            p =>
              `<tr>${td('—')}${td(reason(p.reason!))}${td(p.color ?? '—')}${td('—')}${td('—')}${td(
                pdfT('artistic_accepted', 'Retenu')
              )}${td(fmt(p.points))}</tr>`
          )
          .join('')}</tbody></table></section>`
    )
    .join('');
}

/** Nom et révision du règlement, sur chaque feuille ; jamais « Officiel » pour un personnalisé. */
function rulesLine(report: ArtisticReportData): string {
  if (!report.rules) return '';
  const { name, revision } = report.rules;
  const text =
    revision === null
      ? pdfT('artistic_rules', 'Règlement : {{name}}', { name })
      : pdfT('artistic_rules_revision', 'Règlement : {{name}} — révision {{n}}', {
          name,
          n: String(revision),
        });
  return `<div class="subtitle">${e(text)}</div>`;
}

export function generateArtisticHTML(
  kind: ArtisticSheetKind,
  report: ArtisticReportData,
  opts: ArtisticSheetOptions = {}
): string {
  const title = titleOf(kind);
  const when = (opts.now ?? new Date()).toLocaleDateString(pdfLang());
  const provisional =
    report.provisional && kind !== 'order'
      ? `<p class="prov">${e(
          pdfT('artistic_provisional', 'Résultat provisoire : règles non confirmées.')
        )}</p>`
      : '';
  const scope =
    report.scope === 'published'
      ? pdfT('artistic_scope_published', 'Résultats publiés')
      : pdfT('artistic_scope_validated', 'Résultats validés');
  const body =
    kind === 'order'
      ? orderTable(report)
      : kind === 'ranking'
        ? rankingTable(report)
        : kind === 'detail'
          ? detailBlocks(report, opts)
          : deliberationBlocks(report, opts);
  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${e(title)}</title>
  <style>
    ${BASE_CSS}
    table.art { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 4mm; }
    .art th { background: var(--navy); color: var(--white); font-size: 8pt; padding: 2mm 3mm; text-align: left; }
    .art td { padding: 2mm 3mm; border-bottom: 1px solid var(--gray-light); }
    .art caption { text-align: left; font-weight: 700; padding: 1mm 0; }
    .perf { page-break-inside: avoid; margin-bottom: 4mm; }
    .prov { color: var(--gray-dark); font-style: italic; margin-bottom: 3mm; }
  </style>
</head>
<body>
  <div class="doc-header">
    <div class="doc-header-left">
      <h1>${e(title)}</h1>
      <div class="subtitle">${e(report.competitionTitle)}${kind === 'order' ? '' : ` — ${e(scope)}`}</div>
      ${rulesLine(report)}
    </div>
  </div>
  <div class="gold-bar"></div>
  ${provisional}
  ${body}
  <div class="doc-footer"><span>BPM - Escrime</span><span>${e(when)}</span></div>
</body>
</html>`;
}

export function artisticFileName(kind: ArtisticSheetKind, report: ArtisticReportData): string {
  return exportFileName([labelOf(kind), report.competitionTitle], 'pdf', {
    fallback: 'Artistique',
  });
}

export async function exportArtisticToPDF(
  kind: ArtisticSheetKind,
  report: ArtisticReportData,
  opts: ArtisticSheetOptions = {}
): Promise<void> {
  await savePDF(generateArtisticHTML(kind, report, opts), artisticFileName(kind, report));
}

export async function printArtisticHTML(
  kind: ArtisticSheetKind,
  report: ArtisticReportData,
  opts: ArtisticSheetOptions = {}
): Promise<void> {
  await printHTML(generateArtisticHTML(kind, report, opts));
}
