/**
 * BPM - Escrime - Mode Club (#1872) : contrat de prêt de matériel imprimable
 * (qui prête, à qui, quoi, quand, retour prévu, état, zones de signature).
 * Licensed under GPL-3.0
 */
import type { ClubLoan } from '../types/club';
import { escapeHtml } from './escapeHtml';

export interface LoanContractLabels {
  title: string;
  intro: string;
  lender: string;
  /** Nom du prêteur affiché (le club) */
  lenderName: string;
  borrower: string;
  item: string;
  quantity: string;
  lentAt: string;
  dueDate: string;
  condition: string;
  notes: string;
  signLender: string;
  signBorrower: string;
  printedOn: string;
  /** Libellés d'état (clés : good, worn, damaged…) */
  condition_label: (code: string) => string;
  /** Formate une date AAAA-MM-JJ ou ISO */
  formatDate: (iso: string) => string;
  /** Valeur affichée si le tireur a été effacé ou la date absente */
  none: string;
}

/** Échappement HTML des données saisies (noms, remarques) : règle commune (#2204) */
export const escapeLoanHtml = escapeHtml;

/**
 * Prêts couverts par un même contrat : prêts en cours du même tireur, prêtés le même jour avec la
 * même échéance (un prêt groupé crée une fiche de prêt par matériel, un seul contrat les regroupe).
 */
export function loansOfSameContract(loan: ClubLoan, loans: readonly ClubLoan[]): ClubLoan[] {
  if (loan.returnedAt || !loan.memberId) return [loan];
  const day = loan.lentAt.slice(0, 10);
  const same = loans.filter(
    l =>
      !l.returnedAt &&
      l.memberId === loan.memberId &&
      l.lentAt.slice(0, 10) === day &&
      (l.dueDate ?? '') === (loan.dueDate ?? '')
  );
  return same.some(l => l.id === loan.id) ? same : [loan, ...same];
}

/**
 * Page HTML A4 du contrat de prêt, prête pour la boîte d'impression. Plusieurs prêts (prêt groupé)
 * = un seul contrat : emprunteur, dates et remarques communes, tableau du matériel.
 */
export function buildLoanContractHtml(
  loanOrLoans: ClubLoan | readonly ClubLoan[],
  labels: LoanContractLabels,
  today: string
): string {
  const loans: readonly ClubLoan[] = Array.isArray(loanOrLoans)
    ? (loanOrLoans as readonly ClubLoan[])
    : [loanOrLoans as ClubLoan];
  const loan = loans[0];
  const row = (label: string, value: string) =>
    `<tr><th>${escapeLoanHtml(label)}</th><td>${escapeLoanHtml(value)}</td></tr>`;
  const due = loan.dueDate ? labels.formatDate(loan.dueDate) : labels.none;
  const notes = [...new Set(loans.map(l => l.notes ?? '').filter(Boolean))].join(' · ');
  const single = loans.length === 1;
  const itemRows = single
    ? `${row(labels.item, loan.itemName)}
    ${row(labels.quantity, String(loan.quantity))}`
    : '';
  const itemTable = single
    ? ''
    : `<table class="items">
    <tr><th>${escapeLoanHtml(labels.item)}</th><th>${escapeLoanHtml(labels.quantity)}</th><th>${escapeLoanHtml(labels.condition)}</th></tr>
    ${loans
      .map(
        l =>
          `<tr><td>${escapeLoanHtml(l.itemName)}</td><td>${escapeLoanHtml(String(l.quantity))}</td><td>${escapeLoanHtml(labels.condition_label(l.conditionOut))}</td></tr>`
      )
      .join('\n    ')}
  </table>`;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>${escapeLoanHtml(labels.title)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 24px; font-size: 13px; }
  h1 { font-size: 20px; margin: 0 0 8px; }
  p.intro { margin: 0 0 16px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
  th, td { border: 1px solid #999; padding: 8px 10px; text-align: left; vertical-align: top; }
  th { width: 32%; background: #f2f2f2; }
  table.items th { width: auto; }
  .sign { display: flex; gap: 32px; margin-top: 48px; }
  .sign div { flex: 1; }
  .sign-line { border-bottom: 1px solid #111; height: 72px; margin-bottom: 6px; }
  .printed { margin-top: 24px; color: #555; font-size: 11px; }
</style></head>
<body>
  <h1>${escapeLoanHtml(labels.title)}</h1>
  <p class="intro">${escapeLoanHtml(labels.intro)}</p>
  <table>
    ${row(labels.lender, labels.lenderName)}
    ${row(labels.borrower, loan.memberName ?? labels.none)}
    ${itemRows}
    ${row(labels.lentAt, labels.formatDate(loan.lentAt))}
    ${row(labels.dueDate, due)}
    ${single ? row(labels.condition, labels.condition_label(loan.conditionOut)) : ''}
    ${row(labels.notes, notes)}
  </table>
  ${itemTable}
  <div class="sign">
    <div><div class="sign-line"></div>${escapeLoanHtml(labels.signLender)}</div>
    <div><div class="sign-line"></div>${escapeLoanHtml(labels.signBorrower)}</div>
  </div>
  <p class="printed">${escapeLoanHtml(labels.printedOn)} ${escapeLoanHtml(today)}</p>
</body></html>`;
}
