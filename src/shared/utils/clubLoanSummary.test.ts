import { describe, it, expect } from 'vitest';
import type { ClubItem, ClubLoan } from '../types/club';
import {
  buildLoanMatrix,
  buildMemberLoanSheetsHtml,
  groupOpenLoansByMember,
  loanCategories,
} from './clubLoanSummary';

const item = (id: string, name: string, category: string, serialNumber?: string) =>
  ({ id, name, category, serialNumber }) as unknown as ClubItem;
const loan = (
  id: string,
  itemId: string,
  memberId: string | null,
  name: string | null,
  extra = {}
) =>
  ({
    id,
    itemId,
    itemName: itemId,
    memberId,
    memberName: name,
    quantity: 1,
    lentAt: '2026-12-01T10:00:00',
    overdue: false,
    ...extra,
  }) as unknown as ClubLoan;

const items = [
  item('i1', 'Masque-01', 'mask'),
  item('i2', 'Veste-03', 'jacket', 'V3'),
  item('i3', 'Masque-02', 'mask'),
];
const label = (c: string) => c.toUpperCase();

describe('clubLoanSummary', () => {
  const loans = [
    loan('l1', 'i2', 'm2', 'Zoé'),
    loan('l2', 'i1', 'm1', 'Alice'),
    loan('l3', 'i3', 'm1', 'Alice'),
    loan('l4', 'i1', 'm3', 'Bob', { returnedAt: '2026-12-02' }),
    loan('l5', 'i2', null, null),
  ];

  it('regroupe les prêts en cours par élève trié, effacés en dernier', () => {
    const g = groupOpenLoansByMember(loans, items);
    expect(g.map(x => x.memberName)).toEqual(['Alice', 'Zoé', null]);
    expect(g[0].lines.map(l => l.number)).toEqual(['Masque-01', 'Masque-02']);
    expect(g[1].lines[0].number).toBe('V3');
  });

  it('construit le tableau élèves × types', () => {
    const g = groupOpenLoansByMember(loans, items);
    const cats = loanCategories(g, ['mask', 'jacket'], label);
    expect(cats).toEqual(['mask', 'jacket']);
    const rows = buildLoanMatrix(g, cats, label, 'Élève', '—');
    expect(rows[0]).toEqual(['Élève', 'MASK', 'JACKET']);
    expect(rows[1]).toEqual(['Alice', 'Masque-01, Masque-02', '']);
    expect(rows[2]).toEqual(['Zoé', '', 'V3']);
  });

  const sheetLabels = {
    title: 'T',
    club: 'C',
    item: 'I',
    category: 'K',
    number: 'N',
    quantity: 'Q',
    lentAt: 'L',
    dueDate: 'D',
    printedOn: 'P',
    noLoan: '-',
    deletedName: 'X',
    none: '—',
    signLender: 'Signature prêteur',
    signBorrower: 'Signature emprunteur',
    categoryLabel: label,
    formatDate: (s: string) => s,
  };

  it('ajoute les zones de signature sur chaque fiche', () => {
    const g = groupOpenLoansByMember(loans, items);
    const html = buildMemberLoanSheetsHtml(g, sheetLabels, '2026-12-19');
    expect(html.match(/Signature prêteur/g)).toHaveLength(g.length);
    expect(html.match(/Signature emprunteur/g)).toHaveLength(g.length);
  });

  it('affiche le logo du club, refuse une source non image', () => {
    const g = groupOpenLoansByMember(loans, items);
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const withLogo = buildMemberLoanSheetsHtml(g, { ...sheetLabels, logo: png }, '2026-12-19');
    expect(withLogo).toContain(`src="${png}"`);
    const bad = { ...sheetLabels, logo: 'javascript:alert(1)' };
    expect(buildMemberLoanSheetsHtml(g, bad, '2026-12-19')).not.toContain('<img');
  });

  it('échappe le HTML des fiches', () => {
    const g = groupOpenLoansByMember([loan('l', 'i1', 'm', '<b>x</b>')], items);
    const html = buildMemberLoanSheetsHtml(g, sheetLabels, '2026-12-19');
    expect(html).not.toContain('<b>x</b>');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
