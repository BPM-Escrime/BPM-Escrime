/**
 * BPM - Escrime - Feuilles artistiques imprimées et PDF (docs/adr/0092).
 * Générateurs HTML purs : ordre de passage, classement, note détaillée par juge, procès-verbal des
 * cartons, bulletin d'un juge, feuille papier du juge, et dossier des quatre premières. Aucune règle
 * ici : les lignes viennent du rapport du domaine (`getArtisticReport`), déjà classées et limitées à
 * la portée ; tout texte passe par `escapeHtml`.
 * Licensed under GPL-3.0
 */

import {
  NOT_ASSESSED,
  type CellMark,
  type Mark,
  type PassMark,
} from '../../domain/artistic/artistic.types';
import type {
  ReportBallot,
  ReportJudge,
  ReportRow,
  ReportScope,
} from '../../domain/artistic/resultsReport';
import type { BlankMark, BlankProgram } from '../../domain/artistic/blankSheet';
import { exportFileName } from '../fileNames';
import { escapeHtml } from '../escapeHtml';
import { defaultPlatform } from '../../platform/platforms';
import { assembleBookHTML, exportBookPDF, type BookInput } from './bookPdf';
import { ARTISTIC_BOOK_SECTION_KINDS } from './bookToc';
import { BASE_CSS, pdfLang, pdfT, uiT } from './core';
import { printHTML, savePDF } from './output';

export type ArtisticSheetKind =
  'order' | 'ranking' | 'detail' | 'deliberation' | 'ballot' | 'blank';

export interface ArtisticReportData {
  readonly competitionTitle: string;
  readonly scope: ReportScope;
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

/** Noms du règlement sur les feuilles `ballot` et `blank`, fournis par l'écran (docs/adr/0092 § 5) */
export interface ArtisticBallotLabels {
  readonly criterion: (id: string) => string;
  readonly difficulty: (id: string) => string;
  /** Élément annoncé (docs/adr/0124) ; absent : phrase numérotée */
  readonly element: (performanceId: string, phraseId: string) => string | undefined;
  readonly cell: (id: string) => string;
  /** Cellule jouée ensuite, vers laquelle va la connexion */
  readonly nextCell: (performanceId: string, id: string) => string | undefined;
  readonly fault: (id: string) => string;
}

export interface ArtisticSheetOptions {
  /** Libellé d'un motif du catalogue des cartons (langue de l'interface) */
  readonly reasonLabel?: (code: string) => string;
  /** Nom d'un programme (langue de l'interface) ; absent : son code */
  readonly programLabel?: (program: string) => string;
  /** État d'une prestation, feuille `order` (langue de l'interface) ; absent : son code */
  readonly statusLabel?: (status: string) => string;
  /** Feuille `ballot` : juge dont on édite le bulletin ; absent : aucun bulletin */
  readonly judgeId?: string;
  readonly ballotLabels?: ArtisticBallotLabels;
  /** Feuille `detail` (avec son rang) ou `blank` limitée à cette prestation ; absent ou vide : toutes */
  readonly performanceId?: string;
  /** Feuille `blank` : ce que le règlement fait noter ; une par prestation, ou une sans prestation */
  readonly blank?: {
    readonly programs: readonly BlankProgram[];
    readonly withoutPerformance?: boolean;
  };
  /** Logo du poste (image en data URL) ; toute autre valeur est ignorée */
  readonly logo?: string | null;
  /** Date injectée (testable) */
  readonly now?: Date;
}

const e = escapeHtml;

/** Nombre sans arrondi caché : deux décimales pour l'affichage seulement ; null : tiret. */
const fmt = (n: number | null): string => (n === null ? '—' : String(Math.round(n * 100) / 100));

const blankName = () => uiT('artistic.sheet_blank', 'Feuille papier du juge');

const titleOf = (kind: ArtisticSheetKind): string =>
  ({
    order: pdfT('artistic_order_title', 'Ordre de passage'),
    ranking: pdfT('artistic_ranking_title', 'Classement artistique'),
    detail: pdfT('artistic_detail_title', 'Notes détaillées par juge'),
    deliberation: pdfT('artistic_deliberation_title', 'Procès-verbal des cartons'),
    ballot: pdfT('artistic_ballot_title', "Bulletin d'un juge"),
    blank: blankName(),
  })[kind];

const labelOf = (kind: ArtisticSheetKind): string =>
  ({
    order: pdfT('file_artistic_order', 'Ordre de passage'),
    ranking: pdfT('file_artistic_ranking', 'Classement artistique'),
    detail: pdfT('file_artistic_detail', 'Notes détaillées'),
    deliberation: pdfT('file_artistic_deliberation', 'PV cartons'),
    ballot: pdfT('file_artistic_ballot', 'Bulletin'),
    blank: blankName(),
  })[kind];

/** En-têtes N1 et N2, avec leur maximum quand le règlement les pondère. */
const noteHeads = ({ rules }: ArtisticReportData): [string, string] =>
  rules?.componentMax
    ? [`N1 /${rules.componentMax.n1}`, `N2 /${rules.componentMax.n2}`]
    : ['N1', 'N2'];

const th = (...labels: string[]) => `<tr>${labels.map(l => `<th>${e(l)}</th>`).join('')}</tr>`;
const td = (v: string) => `<td>${e(v)}</td>`;

function orderTable(report: ArtisticReportData, opts: ArtisticSheetOptions): string {
  const rows = [...report.rows].sort((a, b) => a.order - b.order);
  // À deux programmes, une liste par programme, dans l'ordre rendu par le rapport
  const programs = rows.length > 0 ? new Set(report.rows.map(r => r.program)) : [undefined];
  return [...programs]
    .map(
      program =>
        (program ? `<h2>${e(opts.programLabel?.(program) ?? program)}</h2>` : '') +
        orderList(
          rows.filter(r => r.program === program),
          opts
        )
    )
    .join('');
}

function orderList(rows: ArtisticReportData['rows'], opts: ArtisticSheetOptions): string {
  return `<table class="art"><thead>${th(
    pdfT('artistic_col_order', 'Passage'),
    pdfT('artistic_col_title', 'Prestation'),
    pdfT('artistic_col_participants', 'Participants'),
    pdfT('artistic_col_status', 'Statut')
  )}</thead><tbody>${rows
    .map(
      r =>
        `<tr>${td(String(r.order))}${td(r.title)}${td(r.participants.join(' + '))}${td(opts.statusLabel?.(r.status) ?? r.status)}</tr>`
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
  const only = opts.performanceId;
  const rows = only ? report.rows.filter(r => r.performanceId === only) : report.rows;
  // Prestation sortie de la portée depuis le choix
  if (only && rows.length === 0) return `<p>${e(pdfT('no_data', 'Aucune donnée à exporter'))}</p>`;
  return rows
    .map(r => {
      const rank = only
        ? `${e(pdfT('artistic_col_rank', 'Rang'))} : <b>${e(fmt(r.rank))}</b> — `
        : '';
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
                    judgeRemark(j, g.dropped)
                  )}</tr>`
              )
              .join('')}</tbody></table>`
        )
        .join('');
      return `<section class="perf"><h2>${e(`${r.order}. ${r.title}`)}</h2>${programs}<p>${rank}${e(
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

const artTable = (heads: readonly string[], rows: readonly (readonly string[])[]): string =>
  `<table class="art"><thead>${th(...heads)}</thead><tbody>${rows
    .map(r => `<tr>${r.map(td).join('')}</tr>`)
    .join('')}</tbody></table>`;

const keysOf = (records: ReadonlyArray<Readonly<Record<string, Mark>> | undefined>): string[] => [
  ...new Set(records.flatMap(r => Object.keys(r ?? {}))),
];

/** Phrases ou éléments annoncés (niveau en %), note par critère d'un règlement à grille de phrase */
function phrasesTable(
  performanceId: string,
  phrases: ReportBallot['phrases'],
  labels: ArtisticBallotLabels | undefined
): string {
  const criteria = keysOf(phrases.map(p => p.marks));
  const elements = phrases.map(p => labels?.element(performanceId, p.phraseId));
  const leveled = elements.every(x => x === undefined);
  return artTable(
    [
      pdfT('artistic_ballot_phrase', 'Phrase'),
      ...(leveled ? [pdfT('artistic_ballot_difficulty', 'Difficulté')] : []),
      ...criteria.map(c => labels?.criterion(c) ?? c),
      pdfT('artistic_ballot_mark', 'Note'),
    ],
    phrases.map((p, i) => [
      elements[i] ?? String(i + 1),
      ...(leveled ? [labels?.difficulty(p.difficulty) ?? p.difficulty] : []),
      ...criteria.map(c => fmt(p.marks?.[c] ?? null)),
      fmt(p.mark) +
        (elements[i] !== undefined && p.mark !== null ? ' %' : '') +
        (p.missing ? ` (${pdfT('artistic_ballot_missing', 'manquante')})` : ''),
    ])
  );
}

/** Kata : passes de chaque cellule au passage 1, critères et connexion au passage 2 */
function cellsTable(
  performanceId: string,
  cells: readonly CellMark[],
  labels: ArtisticBallotLabels | undefined
): string {
  const passCount = Math.max(0, ...cells.map(c => c.passes?.length ?? 0));
  const criteria = keysOf(cells.map(c => c.marks));
  const connected = cells.some(c => c.connection !== undefined);
  const connectionText = ({ cellId, connection }: CellMark): string => {
    if (connection === undefined) return '';
    const value =
      connection === NOT_ASSESSED
        ? pdfT('artistic_ballot_not_assessed', 'Non évalué')
        : fmt(connection);
    const next = labels?.nextCell(performanceId, cellId);
    return next ? `${value} → ${next}` : value;
  };
  const passText = (pass: PassMark | null | undefined): string => {
    if (pass === undefined) return '';
    if (pass === null) return '—';
    if (pass.missed) return pdfT('artistic_ballot_missed', 'Passe manquée');
    const faults = Object.entries(pass.faults ?? {}).filter(([, n]) => n > 0);
    return (
      faults.map(([id, n]) => `${labels?.fault(id) ?? id} ×${n}`).join(', ') ||
      pdfT('artistic_ballot_clean', 'Sans faute')
    );
  };
  return artTable(
    [
      pdfT('artistic_ballot_cell', 'Cellule'),
      ...Array.from({ length: passCount }, (_, i) =>
        pdfT('artistic_ballot_pass', 'Passe {{n}}', { n: String(i + 1) })
      ),
      ...criteria.map(c => labels?.criterion(c) ?? c),
      ...(connected ? [pdfT('artistic_ballot_connection', 'Connexion')] : []),
    ],
    cells.map(c => [
      labels?.cell(c.cellId) ?? c.cellId,
      ...Array.from({ length: passCount }, (_, i) => passText(c.passes?.[i])),
      ...criteria.map(k => fmt(c.marks?.[k] ?? null)),
      // Sans connexion déclarée : rien à noter, donc case vide et non tiret
      ...(connected ? [connectionText(c)] : []),
    ])
  );
}

const judgeRemark = (j: ReportJudge, dropped: readonly string[]): string =>
  [
    j.status === 'incomplete' ? pdfT('artistic_incomplete', 'Incomplète') : '',
    dropped.includes(j.judgeId) ? pdfT('artistic_dropped', 'Note écartée') : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** Bulletin d'un juge : ses notes seules, ni celles de ses pairs, ni carton, ni voix */
function ballotBlocks(report: ArtisticReportData, opts: ArtisticSheetOptions): string {
  const labels = opts.ballotLabels;
  const blocks = report.rows.flatMap(r => {
    const programs = r.programs.flatMap(g =>
      g.judges
        .filter(j => j.judgeId === opts.judgeId)
        .map(j => {
          const { phrases, criteria, cells = [] } = j.ballot;
          const marks = Object.entries(criteria);
          const name = opts.programLabel?.(g.program) ?? g.program;
          return [
            g.program === 'single' ? '' : `<h3>${e(name)}</h3>`,
            phrases.length > 0 ? phrasesTable(r.performanceId, phrases, labels) : '',
            marks.length > 0
              ? artTable(
                  [
                    pdfT('artistic_ballot_criterion', 'Critère'),
                    pdfT('artistic_ballot_mark', 'Note'),
                  ],
                  marks.map(([c, m]) => [labels?.criterion(c) ?? c, fmt(m)])
                )
              : '',
            cells.length > 0 ? cellsTable(r.performanceId, cells, labels) : '',
            artTable(
              [
                ...noteHeads(report),
                pdfT('artistic_col_total', 'Total'),
                pdfT('artistic_col_note', 'Remarque'),
              ],
              [[fmt(j.n1), fmt(j.n2), fmt(j.total), judgeRemark(j, g.dropped)]]
            ),
          ].join('');
        })
    );
    return programs.length > 0
      ? [
          `<section class="perf"><h2>${e(`${r.order}. ${r.title}`)}</h2>${programs.join('')}</section>`,
        ]
      : [];
  });
  return blocks.length > 0
    ? `<p>${e(pdfT('artistic_col_judge', 'Juge'))} : <b>${e(opts.judgeId ?? '')}</b></p>${blocks.join('')}`
    : `<p>${e(pdfT('artistic_ballot_none', 'Aucun bulletin de ce juge.'))}</p>`;
}

/** Lignes proposées quand le règlement ne fixe pas le nombre de phrases (mise en page seulement) */
const BLANK_PHRASES = 10;

const numbers = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

/** Tableau à remplir : en-têtes, première colonne imprimée, cases vides */
const blankTable = (heads: readonly string[], firsts: readonly string[]): string =>
  artTable(
    heads,
    firsts.map(first => [first, ...heads.slice(1).map(() => '')])
  );

/** Kata, passage 1 : une ligne par passe, une case par faute du règlement */
function blankPasses(
  { cells, faults }: NonNullable<BlankProgram['passes']>,
  labels: ArtisticBallotLabels | undefined
): string {
  const heads = [
    pdfT('artistic_ballot_cell', 'Cellule'),
    '',
    pdfT('artistic_ballot_clean', 'Sans faute'),
    ...faults.map(f => `${labels?.fault(f.id) ?? f.id} −${fmt(f.points)}`),
    pdfT('artistic_ballot_missed', 'Passe manquée'),
  ];
  const boxes = '<td></td>'.repeat(heads.length - 2);
  const bodies = cells
    .map(
      c =>
        `<tbody>${numbers(c.passCount)
          .map(
            n =>
              `<tr>${
                n === 1
                  ? `<th rowspan="${c.passCount}">${e(labels?.cell(c.id) ?? c.id)} /${fmt(c.max)}</th>`
                  : ''
              }${td(pdfT('artistic_ballot_pass', 'Passe {{n}}', { n: String(n) }))}${boxes}</tr>`
          )
          .join('')}</tbody>`
    )
    .join('');
  return `<table class="art passes"><thead>${th(...heads)}</thead>${bodies}</table>`;
}

/** Feuille papier du juge (docs/adr/0128 § 8) : le règlement et des cases vides, aucune note */
function blankSheets(report: ArtisticReportData, opts: ArtisticSheetOptions): string[] {
  const labels = opts.ballotLabels;
  const { programs = [], withoutPerformance } = opts.blank ?? {};
  const named = ({ id, max }: BlankMark) => `${labels?.criterion(id) ?? id} /${fmt(max)}`;
  const mark = pdfT('artistic_ballot_mark', 'Note');
  const line = (label: string) => `<span class="line">${e(label)} :</span>`;
  // Sur chaque programme : il tient sa page, et le juge y rend un bulletin à part
  const signature = `<p class="sign">${line(pdfT('artistic_col_judge', 'Juge'))}${line(
    pdfT('signature', 'Signature')
  )}</p>`;
  const tables = ({ phrases, criteria, passes, cells }: BlankProgram): string =>
    [
      phrases &&
        blankTable(
          [
            pdfT('artistic_ballot_phrase', 'Phrase'),
            ...(phrases.kind === 'phrase'
              ? [pdfT('artistic_ballot_difficulty', 'Difficulté')]
              : []),
            ...(phrases.criteria.length > 0
              ? phrases.criteria.map(named)
              : [`${mark} /${fmt(phrases.max)}${phrases.kind === 'element' ? ' %' : ''}`]),
          ],
          numbers(BLANK_PHRASES).map(String)
        ),
      criteria.length > 0 &&
        blankTable([pdfT('artistic_ballot_criterion', 'Critère'), mark], criteria.map(named)),
      passes && blankPasses(passes, labels),
      cells &&
        blankTable(
          [
            pdfT('artistic_ballot_cell', 'Cellule'),
            ...cells.criteria.map(named),
            ...(cells.connectionMax === null
              ? []
              : [
                  `${pdfT('artistic_ballot_connection', 'Connexion')} /${fmt(cells.connectionMax)}`,
                ]),
          ],
          cells.ids.map(id => labels?.cell(id) ?? id)
        ),
    ]
      .filter(Boolean)
      .join('');
  const sheet = (headOf: (program: string) => string): string =>
    programs
      .map(p => {
        const name =
          p.program === 'single' ? '' : ` — ${e(opts.programLabel?.(p.program) ?? p.program)}`;
        return `<section class="perf"><h2>${headOf(p.program)}${name}</h2>${signature}${tables(p)}</section>`;
      })
      .join('');
  if (withoutPerformance) return [sheet(() => line(pdfT('artistic_col_title', 'Prestation')))];
  const only = opts.performanceId;
  const ids = new Set(report.rows.map(r => r.performanceId).filter(id => !only || id === only));
  // À deux programmes, le rapport a une ligne par passage : même feuille, chacun son numéro
  return [...ids].map(id => {
    const rows = report.rows.filter(r => r.performanceId === id);
    return sheet(program => {
      const { order, title } = rows.find(r => r.program === program) ?? rows[0];
      return e(`${order}. ${title}`);
    });
  });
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
    report.provisional && kind !== 'order' && kind !== 'blank'
      ? `<p class="prov">${e(
          pdfT('artistic_provisional', 'Résultat provisoire : règles non confirmées.')
        )}</p>`
      : '';
  const scope =
    report.scope === 'published'
      ? pdfT('artistic_scope_published', 'Résultats publiés')
      : pdfT('artistic_scope_validated', 'Résultats validés');
  const unscoped = kind === 'order' || kind === 'blank';
  const body =
    kind === 'order'
      ? orderTable(report, opts)
      : kind === 'ranking'
        ? rankingTable(report)
        : kind === 'detail'
          ? detailBlocks(report, opts)
          : kind === 'deliberation'
            ? deliberationBlocks(report, opts)
            : kind === 'ballot'
              ? ballotBlocks(report, opts)
              : `<p>${e(pdfT('no_data', 'Aucune donnée à exporter'))}</p>`;
  const page = (content: string) => `<div class="doc-header">
    ${opts.logo?.startsWith('data:image/') ? `<img class="doc-header-logo" src="${e(opts.logo)}" alt="Logo" />` : ''}
    <div class="doc-header-left">
      <h1>${e(title)}</h1>
      <div class="subtitle">${e(report.competitionTitle)}${unscoped ? '' : ` — ${e(scope)}`}</div>
      ${rulesLine(report)}
    </div>
  </div>
  <div class="gold-bar"></div>
  ${provisional}
  ${content}
  <div class="doc-footer"><span>BPM - Escrime</span><span>${e(when)}</span></div>`;
  const sheets = kind === 'blank' ? blankSheets(report, opts) : [];
  const pages =
    sheets.length > 0
      ? sheets.map(x => `<section class="blank">${page(x)}</section>`).join('\n')
      : page(body);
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
    .blank + .blank { page-break-before: always; }
    .blank .art { table-layout: fixed; }
    .blank .art td { height: 8mm; border: 1px solid var(--gray-mid); }
    .blank .passes th { padding: 1mm; font-size: 7pt; hyphens: auto; overflow-wrap: break-word; border: 1px solid var(--gray-mid); }
    .blank .passes th:nth-child(2) { width: 14mm; }
    .blank .passes td { height: 5.4mm; padding: 0 1mm; font-size: 7.5pt; }
    .blank h2, .sign { display: flex; gap: 6mm; margin: 3mm 0; }
    .line { flex: 1; border-bottom: 1px solid var(--text); }
    .prov { color: var(--gray-dark); font-style: italic; margin-bottom: 3mm; }
  </style>
</head>
<body>
  ${pages}
</body>
</html>`;
}

export function artisticFileName(
  kind: ArtisticSheetKind,
  report: ArtisticReportData,
  judgeId = '',
  extension = 'pdf'
): string {
  const judge = kind === 'ballot' && judgeId ? [judgeId] : [];
  return exportFileName([labelOf(kind), ...judge, report.competitionTitle], extension, {
    fallback: 'Artistique',
  });
}

export async function exportArtisticToPDF(
  kind: ArtisticSheetKind,
  report: ArtisticReportData,
  opts: ArtisticSheetOptions = {}
): Promise<void> {
  await savePDF(
    generateArtisticHTML(kind, report, opts),
    artisticFileName(kind, report, opts.judgeId)
  );
}

export async function printArtisticHTML(
  kind: ArtisticSheetKind,
  report: ArtisticReportData,
  opts: ArtisticSheetOptions = {}
): Promise<void> {
  await printHTML(generateArtisticHTML(kind, report, opts));
}

const saveHTML = (content: string, suggestedName: string) =>
  defaultPlatform.saveFile({
    suggestedName,
    filters: [{ name: 'HTML', extensions: ['html'] }],
    content,
    mimeType: 'text/html;charset=utf-8',
  });

/** Même feuille, en page HTML autonome (docs/adr/0128 § 5) : document du DT, noms complets compris */
export async function saveArtisticHTML(
  kind: ArtisticSheetKind,
  report: ArtisticReportData,
  opts: ArtisticSheetOptions = {}
): Promise<void> {
  await saveHTML(
    generateArtisticHTML(kind, report, opts),
    artisticFileName(kind, report, opts.judgeId, 'html')
  );
}

/**
 * Dossier complet (docs/adr/0092 § 3, 0128 § 7) : page de garde, puis les mêmes feuilles que
 * seules. L'ordre de passage garde son rapport de portée « order » (0128 § 6).
 */
export async function outputArtisticBook(
  action: 'print' | 'pdf' | 'html',
  order: ArtisticReportData,
  results: ArtisticReportData,
  optsOf: (kind: ArtisticSheetKind) => ArtisticSheetOptions = () => ({})
): Promise<void> {
  const name = uiT('artistic.sheet_book', 'Dossier complet');
  const { competitionTitle } = results;
  const filename = exportFileName([name, competitionTitle], action === 'html' ? 'html' : 'pdf', {
    fallback: 'Artistique',
  });
  const book: BookInput = {
    items: ARTISTIC_BOOK_SECTION_KINDS.map(kind => ({
      kind,
      title: titleOf(kind),
      html: generateArtisticHTML(kind, kind === 'order' ? order : results, optsOf(kind)),
    })),
    competitionTitle,
    bookTitle: `${name} — ${competitionTitle}`,
    filename,
    logo: optsOf('order').logo ?? undefined,
  };
  if (action === 'pdf') return exportBookPDF(book);
  const html = assembleBookHTML({ ...book, chosen: book.items });
  await (action === 'print' ? printHTML(html) : saveHTML(html, filename));
}
