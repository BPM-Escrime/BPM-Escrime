/**
 * BPM - Escrime - Mode Club (#2903) : matériel prêté regroupé par élève.
 * Fiche PDF par élève (HTML imprimable) et tableau élèves × types de matériel.
 * Fonctions pures : aucune lecture de base, libellés fournis par l'appelant.
 * Licensed under GPL-3.0
 */
import type { ClubItem, ClubItemCategory, ClubLoan } from '../types/club';
import { escapeHtml } from './escapeHtml';

/** Matériel prêté à un élève : une ligne par prêt en cours */
export interface MemberLoanLine {
  loanId: string;
  itemId: string;
  itemName: string;
  category: ClubItemCategory;
  /** Numéro du matériel : n° de série s'il existe, sinon nom de la fiche */
  number: string;
  quantity: number;
  lentAt: string;
  dueDate?: string;
  overdue: boolean;
}

export interface MemberLoans {
  /** Null : tireur effacé (RGPD) alors que le matériel est encore prêté */
  memberId: string | null;
  memberName: string | null;
  lines: MemberLoanLine[];
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Numéro affiché d'un matériel : n° de série, à défaut le nom de la fiche */
export const itemNumber = (item: Pick<ClubItem, 'name' | 'serialNumber'>): string =>
  item.serialNumber?.trim() || item.name;

/**
 * Prêts en cours regroupés par élève, élèves triés par nom (effacés en dernier), matériel trié
 * par catégorie puis numéro. Un prêt dont la fiche a disparu garde son nom et la catégorie « other ».
 */
export function groupOpenLoansByMember(
  loans: readonly ClubLoan[],
  items: readonly ClubItem[]
): MemberLoans[] {
  const byId = new Map(items.map(i => [i.id, i] as const));
  const groups = new Map<string, MemberLoans>();
  for (const l of loans) {
    if (l.returnedAt) continue;
    const key = l.memberId ?? '';
    let g = groups.get(key);
    if (!g) {
      g = { memberId: l.memberId, memberName: l.memberName, lines: [] };
      groups.set(key, g);
    }
    const item = byId.get(l.itemId);
    g.lines.push({
      loanId: l.id,
      itemId: l.itemId,
      itemName: l.itemName,
      category: item?.category ?? 'other',
      number: item ? itemNumber(item) : l.itemName,
      quantity: l.quantity,
      lentAt: l.lentAt,
      dueDate: l.dueDate,
      overdue: l.overdue,
    });
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.lines.sort(
      (a, b) => collator.compare(a.category, b.category) || collator.compare(a.number, b.number)
    );
  }
  return out.sort((a, b) => {
    if (!a.memberName !== !b.memberName) return a.memberName ? -1 : 1;
    return collator.compare(a.memberName ?? '', b.memberName ?? '');
  });
}

/** Colonnes du tableau : catégories réellement prêtées, dans l'ordre de `order` puis alphabétique */
export function loanCategories(
  groups: readonly MemberLoans[],
  order: readonly ClubItemCategory[],
  labelOf: (c: ClubItemCategory) => string
): ClubItemCategory[] {
  const used = new Set(groups.flatMap(g => g.lines.map(l => l.category)));
  const rank = (c: ClubItemCategory) => {
    const i = order.indexOf(c);
    return i < 0 ? order.length : i;
  };
  return [...used].sort((a, b) => rank(a) - rank(b) || collator.compare(labelOf(a), labelOf(b)));
}

/**
 * Tableau élèves × types : première ligne = en-têtes (nom, puis une colonne par type), une ligne
 * par élève, numéros du matériel prêté dans les cellules (séparés par « , » ; « ×N » si N > 1).
 */
export function buildLoanMatrix(
  groups: readonly MemberLoans[],
  categories: readonly ClubItemCategory[],
  labelOf: (c: ClubItemCategory) => string,
  headerName: string,
  deletedName: string
): string[][] {
  const rows: string[][] = [[headerName, ...categories.map(labelOf)]];
  for (const g of groups) {
    rows.push([
      g.memberName ?? deletedName,
      ...categories.map(c =>
        g.lines
          .filter(l => l.category === c)
          .map(l => (l.quantity > 1 ? `${l.number} ×${l.quantity}` : l.number))
          .join(', ')
      ),
    ]);
  }
  return rows;
}

export interface LoanSheetLabels {
  title: string;
  club: string;
  /** Logo du club (data URL image) ; ignoré sinon */
  logo?: string;
  item: string;
  category: string;
  number: string;
  quantity: string;
  lentAt: string;
  dueDate: string;
  printedOn: string;
  noLoan: string;
  deletedName: string;
  none: string;
  /** Zones de signature au bas de chaque fiche */
  signLender: string;
  signBorrower: string;
  categoryLabel: (c: ClubItemCategory) => string;
  formatDate: (iso: string) => string;
}

const IMG_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

const STYLE = `
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 24px; font-size: 13px; }
  section.sheet { page-break-after: always; }
  section.sheet:last-of-type { page-break-after: auto; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 16px; margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th, td { border: 1px solid #999; padding: 6px 10px; text-align: left; vertical-align: top; }
  th { background: #f2f2f2; }
  .sign { display: flex; gap: 32px; margin-top: 32px; break-inside: avoid; }
  .sign div { flex: 1; border: 1px solid #111; min-height: 100px; padding: 8px 10px; }
  .logo { float: right; max-height: 18mm; max-width: 30mm; object-fit: contain; }
  .printed { color: #555; font-size: 11px; }`;

/** Fiches d'élèves : une page A4 par élève, prête pour la boîte d'impression */
export function buildMemberLoanSheetsHtml(
  groups: readonly MemberLoans[],
  labels: LoanSheetLabels,
  today: string
): string {
  const e = escapeHtml;
  const logo =
    labels.logo && IMG_RE.test(labels.logo) ? `<img class="logo" src="${labels.logo}" alt="">` : '';
  const sheets = groups
    .map(g => {
      const body =
        g.lines.length === 0
          ? `<p>${e(labels.noLoan)}</p>`
          : `<table>
    <tr><th>${e(labels.category)}</th><th>${e(labels.number)}</th><th>${e(labels.item)}</th><th>${e(labels.quantity)}</th><th>${e(labels.lentAt)}</th><th>${e(labels.dueDate)}</th></tr>
    ${g.lines
      .map(
        l =>
          `<tr><td>${e(labels.categoryLabel(l.category))}</td><td>${e(l.number)}</td><td>${e(l.itemName)}</td><td>${e(String(l.quantity))}</td><td>${e(labels.formatDate(l.lentAt))}</td><td>${e(l.dueDate ? labels.formatDate(l.dueDate) : labels.none)}</td></tr>`
      )
      .join('\n    ')}
  </table>`;
      return `<section class="sheet">
  ${logo}
  <h1>${e(labels.title)}</h1>
  <h2>${e(g.memberName ?? labels.deletedName)} — ${e(labels.club)}</h2>
  ${body}
  <div class="sign">
    <div>${e(labels.signLender)}</div>
    <div>${e(labels.signBorrower)}</div>
  </div>
  <p class="printed">${e(labels.printedOn)} ${e(today)}</p>
</section>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>${e(labels.title)}</title>
<style>${STYLE}</style></head>
<body>
${sheets}
</body></html>`;
}

/** Tableau élèves × types en page HTML imprimable (paysage conseillé : beaucoup de colonnes) */
export function buildLoanMatrixHtml(
  rows: readonly (readonly string[])[],
  title: string,
  printedOn: string,
  today: string
): string {
  const e = escapeHtml;
  const [head, ...body] = rows;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>${e(title)}</title>
<style>${STYLE}
  @page { size: A4 landscape; }
  th, td { font-size: 11px; padding: 4px 6px; }</style></head>
<body>
  <h1>${e(title)}</h1>
  <table>
    <tr>${(head ?? []).map(h => `<th>${e(h)}</th>`).join('')}</tr>
    ${body.map(r => `<tr>${r.map((c, i) => (i === 0 ? `<th>${e(c)}</th>` : `<td>${e(c)}</td>`)).join('')}</tr>`).join('\n    ')}
  </table>
  <p class="printed">${e(printedOn)} ${e(today)}</p>
</body></html>`;
}
