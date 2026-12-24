/**
 * BPM - Escrime - Mode Club : inventaire du matériel (achats, garanties, états,
 * emplacements) et prêts aux tireurs (retours, retards, historique). Export CSV.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Upload,
  HandCoins,
  Lock,
  Pencil,
  Plus,
  Printer,
  Tags,
  Trash2,
  Undo2,
  Unlock,
  Download,
} from 'lucide-react';
import type {
  ClubItem,
  ClubItemCategory,
  ClubItemBrandDef,
  ClubItemCategoryDef,
  ClubItemInput,
  ClubLoan,
  ClubMember,
} from '../../../shared/types/club';
import {
  ITEM_CATEGORIES,
  WARRANTY_ALERT_DAYS,
  computeInventorySummary,
  localIsoDate,
  loanDueLevel,
  type LoanDueLevel,
} from '../../../shared/utils/clubInventory';
import {
  buildLoanContractHtml,
  loansOfSameContract,
  type LoanContractLabels,
} from '../../../shared/utils/clubLoanContract';
import { toCsv } from '../../../shared/utils/clubInventory';
import {
  buildLoanMatrix,
  buildLoanMatrixHtml,
  buildMemberLoanSheetsHtml,
  groupOpenLoansByMember,
  loanCategories,
  type LoanSheetLabels,
  type MemberLoans,
} from '../../../shared/utils/clubLoanSummary';
import {
  itemsToRows,
  normKey,
  parseDelimited,
  rowsToItems,
} from '../../../shared/utils/clubInventoryIO';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { ToggleChip } from '../common/ToggleChip';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { usePlatform } from '../../platform/PlatformContext';
import { pdfDataUrlToPrintHtml } from '../print/pdfToPrintHtml';
import { ClubListModal } from './ClubListModal';
import { ClubExchangeMenu } from './ClubExchangeMenu';
import { ClubItemEditor } from './ClubItemEditor';
import { ClubLoanModal } from './ClubLoanModal';
import { ClubGroupLoanModal } from './ClubGroupLoanModal';
import { openInventoryFile, saveSpreadsheetFile, saveTextFile } from './clubFiles';
import {
  INVENTORY_COLUMNS,
  INVENTORY_COLUMN_LABEL,
  fmtDate,
  fmtMoney,
  type InventoryColumn,
  inventoryCell,
  loadInventoryColumns,
  saveInventoryColumns,
  loadInventoryOrder,
  saveInventoryOrder,
  moveColumn,
} from './InventoryColumns';
import { ColumnsMenu } from './ColumnsMenu';

/** Ligne d'un prêt en cours : orangée à J-3, rouge en retard (J-7 : alerte seulement) */
const LOAN_ROW_CLASS: Record<LoanDueLevel, string | undefined> = {
  none: undefined,
  week: undefined,
  soon: 'club-row-due-soon',
  overdue: 'club-row-overdue',
};

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

type LendTarget = { item: ClubItem } | null;
type ReturnTarget = { loan: ClubLoan } | null;

export const ClubInventoryPanel: React.FC<{
  clubId: string;
  clubName?: string;
  clubLogo?: string;
}> = ({ clubId, clubName: ownName, clubLogo }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  // Prêteur des contrats : le nom du club, sinon le nom par défaut affiché partout (#2918)
  const clubName = ownName?.trim() || t('club.default_name');
  const platform = usePlatform();
  const { confirm } = useConfirm();
  const api = useClubApi();
  const [items, setItems] = useState<ClubItem[]>([]);
  const [loans, setLoans] = useState<ClubLoan[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ClubItemCategory | 'all'>('all');
  const [showRetired, setShowRetired] = useState(false);
  const [editing, setEditing] = useState<{ item: ClubItem | null } | null>(null);
  const [categories, setCategories] = useState<ClubItemCategoryDef[]>([]);
  const [showCategories, setShowCategories] = useState(false);
  const [brands, setBrands] = useState<ClubItemBrandDef[]>([]);
  const [showBrands, setShowBrands] = useState(false);
  /** Inventaire verrouillé : consultation et export seulement */
  const [locked, setLocked] = useState(false);
  const [lending, setLending] = useState<LendTarget>(null);
  const [returning, setReturning] = useState<ReturnTarget>(null);
  const [showHistory, setShowHistory] = useState(false);
  // Liste repliable et sélection multiple (fiches en cartes, retours 19/11 #1872)
  const [listOpen, setListOpen] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [groupLending, setGroupLending] = useState(false);
  /** Colonnes affichées du tableau du matériel (le nom l'est toujours) */
  const [cols, setCols] = useState<Set<InventoryColumn>>(loadInventoryColumns);
  const [order, setOrder] = useState<InventoryColumn[]>(loadInventoryOrder);
  const [dragged, setDragged] = useState<InventoryColumn | null>(null);
  const shownCols = order.filter(c => cols.has(c));
  const reorder = (column: InventoryColumn, target: InventoryColumn) => {
    if (column === target) return;
    const next = moveColumn(order, column, target);
    saveInventoryOrder(next);
    setOrder(next);
  };
  const toggleCol = (c: InventoryColumn) =>
    setCols(prev => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      saveInventoryColumns(next);
      return next;
    });

  const load = useCallback(async () => {
    const [i, l, m, c, b, lk] = await Promise.all([
      api.listItems(clubId, true),
      api.listLoans(clubId),
      api.listMembers(clubId),
      api.listCategories(clubId),
      api.listBrands(clubId),
      api.getInventoryLock(clubId),
    ]);
    setBrands(b);
    setLocked(lk);
    setItems(i);
    setLoans(l);
    setMembers(m);
    setCategories(c);
  }, [api, clubId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openLoans = useMemo(() => loans.filter(l => !l.returnedAt), [loans]);
  const closedLoans = useMemo(() => loans.filter(l => !!l.returnedAt), [loans]);
  const today = localIsoDate();
  const summary = useMemo(
    () => computeInventorySummary(items, openLoans, today),
    [items, openLoans, today]
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      i =>
        (showRetired || !i.retired) &&
        (category === 'all' || i.category === category) &&
        (!q ||
          `${i.name} ${i.brand ?? ''} ${i.model ?? ''} ${i.serialNumber ?? ''} ${i.location ?? ''}`
            .toLowerCase()
            .includes(q))
    );
  }, [items, search, category, showRetired]);

  /** Nom des catégories du club, par clé `custom:<id>` */
  const customLabels = Object.fromEntries(categories.map(c => [c.key, c.name]));
  const labelOf = (c: ClubItemCategory): string =>
    c.startsWith('custom:')
      ? (customLabels[c] ?? t('clubInventory.cat_other'))
      : t(`clubInventory.cat_${c}`);

  /** Marque, modèle, n° de série sous le nom quand leur colonne est masquée */
  const nameDetails = (i: ClubItem): string =>
    [
      !cols.has('brand') && i.brand,
      !cols.has('model') && i.model,
      !cols.has('serial') && i.serialNumber && `S/N ${i.serialNumber}`,
    ]
      .filter(Boolean)
      .join(' · ');

  /** Facture PDF : pages rendues en images, puis boîte d'impression intégrée (aperçu) */
  const openInvoice = (i: ClubItem) => {
    if (!i.invoicePdf) return;
    pdfDataUrlToPrintHtml(i.invoicePdf, `${t('clubInventory.invoice_pdf')} — ${i.name}`)
      .then(html => platform.print(html))
      .catch(() => showToast(t('clubInventory.invoice_pdf_open_failed'), 'error'));
  };

  const cellCtx = { t, cols, today, labelOf, openInvoice };

  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    try {
      await fn();
      if (okMsg) showToast(okMsg, 'success');
    } catch (e) {
      showToast(errText(e), 'error');
    }
    await load();
  };

  const saveItem = async (data: ClubItemInput) => {
    if (editing?.item) {
      await api.updateItem(editing.item.id, data);
    } else {
      await api.createItem(clubId, data);
    }
    await load();
  };

  const saveItemSeries = async (data: ClubItemInput, count: number) => {
    const created = await api.createItemSeries(clubId, data, count);
    showToast(t('clubInventory.series_done', { count: created.length }), 'success');
    await load();
  };

  const toggleLock = async () => {
    try {
      setLocked(await api.setInventoryLock(clubId, !locked));
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  const removeItem = async (item: ClubItem) => {
    const ok = await confirm({
      message: t('clubInventory.delete_confirm', { name: item.name }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) await run(() => api.deleteItem(item.id), t('clubInventory.deleted'));
  };

  const toggleSelect = (id: string) =>
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  /** Supprime les fiches sélectionnées ; celles encore prêtées sont ignorées */
  const removeSelected = async () => {
    const targets = items.filter(i => selected.has(i.id));
    const deletable = targets.filter(i => i.lentQuantity === 0);
    if (deletable.length === 0) return;
    const ok = await confirm({
      message: t('clubInventory.delete_selected_confirm', { count: deletable.length }),
      confirmLabel: t('actions.delete'),
    });
    if (!ok) return;
    let failed = 0;
    for (const item of deletable) {
      try {
        await api.deleteItem(item.id);
      } catch {
        failed++;
      }
    }
    setSelected(new Set());
    if (failed > 0)
      showToast(t('clubInventory.delete_selected_partial', { count: failed }), 'error');
    else showToast(t('clubInventory.deleted'), 'success');
    await load();
  };

  const toggleRetired = (item: ClubItem) =>
    run(
      () => api.updateItem(item.id, { retired: !item.retired }),
      t(item.retired ? 'clubInventory.restored' : 'clubInventory.retired_done')
    );

  const removeLoan = async (loan: ClubLoan) => {
    const ok = await confirm({
      message: t('clubInventory.delete_loan_confirm', { name: loan.itemName }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) await run(() => api.deleteLoan(loan.id));
  };

  const exportFile = async (kind: 'csv' | 'xlsx') => {
    const rows = itemsToRows(visible, customLabels);
    try {
      const name = `inventaire-${today}.${kind}`;
      const title = t('clubInventory.export');
      const done =
        kind === 'csv'
          ? await saveTextFile(name, toCsv(rows), title, 'csv')
          : await saveSpreadsheetFile(name, rows, title);
      if (done) {
        showToast(t('clubInventory.exported', { n: visible.length }), 'success');
      }
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  const importFile = async () => {
    try {
      const file = await openInventoryFile(t('clubInventory.import'));
      if (!file) return;
      const customKeys = new Map(categories.map(c => [normKey(c.name), c.key] as const));
      const { items, errors } = rowsToItems(parseDelimited(file.content), customKeys);
      if (items.length === 0) {
        showToast(t('clubInventory.import_empty'), 'error');
        return;
      }
      const details = errors
        .slice(0, 5)
        .map(e => t('clubInventory.import_line_error', { line: e.line, message: e.message }))
        .join('\n');
      const ok = await confirm({
        message: [
          t('clubInventory.import_confirm', { created: items.length, errors: errors.length }),
          details,
        ]
          .filter(Boolean)
          .join('\n\n'),
        confirmLabel: t('clubInventory.import_action'),
      });
      if (!ok) return;
      const r = await api.importItems(clubId, items);
      showToast(
        t('clubInventory.import_done', { created: r.created, skipped: r.skipped }),
        'success'
      );
      await load();
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  /** Contrat de prêt imprimable (qui, à qui, quoi, quand, signatures) */
  const printContract = (l: ClubLoan | ClubLoan[]) => {
    const labels: LoanContractLabels = {
      title: t('clubInventory.contract_title'),
      intro: t('clubInventory.contract_intro'),
      lender: t('clubInventory.contract_lender'),
      lenderName: clubName,
      borrower: t('clubInventory.contract_borrower'),
      item: t('clubInventory.contract_item'),
      quantity: t('clubInventory.contract_quantity'),
      lentAt: t('clubInventory.contract_lent_at'),
      dueDate: t('clubInventory.contract_due'),
      condition: t('clubInventory.contract_condition'),
      notes: t('clubInventory.contract_notes'),
      signLender: t('clubInventory.contract_sign_lender'),
      signBorrower: t('clubInventory.contract_sign_borrower'),
      printedOn: t('clubInventory.contract_printed_on'),
      condition_label: c => t(`clubInventory.cond_${c}`),
      formatDate: fmtDate,
      none: '—',
    };
    const html = buildLoanContractHtml(
      Array.isArray(l) ? l : loansOfSameContract(l, loans),
      labels,
      localIsoDate()
    );
    platform.print(html).catch((e: Error) => showToast(e.message, 'error'));
  };

  /** Prêts en cours regroupés par élève (#2903) */
  const memberGroups = useMemo(() => groupOpenLoansByMember(loans, items), [loans, items]);

  const sheetLabels = (): LoanSheetLabels => ({
    title: t('clubInventory.by_member_sheet_title'),
    club: clubName,
    logo: clubLogo,
    item: t('clubInventory.name'),
    category: t('clubInventory.category'),
    number: t('clubInventory.by_member_number'),
    quantity: t('clubInventory.quantity'),
    lentAt: t('clubInventory.lent_at'),
    dueDate: t('clubInventory.due_date'),
    printedOn: t('clubInventory.contract_printed_on'),
    noLoan: t('clubInventory.no_loans'),
    deletedName: t('clubInventory.deleted_member'),
    none: '—',
    signLender: t('clubInventory.contract_sign_lender'),
    signBorrower: t('clubInventory.contract_sign_borrower'),
    categoryLabel: labelOf,
    formatDate: fmtDate,
  });

  const printSheets = (groups: MemberLoans[]) => {
    if (groups.length === 0) return;
    platform
      .print(buildMemberLoanSheetsHtml(groups, sheetLabels(), today))
      .catch((e: Error) => showToast(e.message, 'error'));
  };

  const loanMatrix = () => {
    const cats = loanCategories(memberGroups, ITEM_CATEGORIES, labelOf);
    return buildLoanMatrix(
      memberGroups,
      cats,
      labelOf,
      t('clubInventory.borrower'),
      t('clubInventory.deleted_member')
    );
  };

  const exportMatrix = async (kind: 'pdf' | 'csv' | 'xlsx') => {
    const rows = loanMatrix();
    try {
      if (kind === 'pdf') {
        await platform.print(
          buildLoanMatrixHtml(
            rows,
            t('clubInventory.by_member_matrix_title'),
            t('clubInventory.contract_printed_on'),
            today
          )
        );
        return;
      }
      const name = `prets-par-eleve-${today}.${kind}`;
      const title = t('clubInventory.by_member_export');
      const done =
        kind === 'csv'
          ? await saveTextFile(name, toCsv(rows), title, 'csv')
          : await saveSpreadsheetFile(name, rows, title);
      if (done) showToast(t('clubInventory.by_member_exported'), 'success');
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  const loanRow = (l: ClubLoan, open: boolean) => (
    <tr key={l.id} className={LOAN_ROW_CLASS[loanDueLevel(l, today)]}>
      <td>{l.itemName}</td>
      <td>
        {l.memberName ?? <span className="club-muted">{t('clubInventory.deleted_member')}</span>}
      </td>
      <td>{l.quantity}</td>
      <td>{fmtDate(l.lentAt)}</td>
      <td>
        {l.dueDate ? fmtDate(l.dueDate) : '—'}
        {l.overdue && (
          <span className="club-badge club-badge--warn"> {t('clubInventory.overdue')}</span>
        )}
      </td>
      {open ? (
        <td>{t(`clubInventory.cond_${l.conditionOut}`)}</td>
      ) : (
        <td>
          {fmtDate(l.returnedAt)}
          {l.conditionIn && ` · ${t(`clubInventory.cond_${l.conditionIn}`)}`}
        </td>
      )}
      <td className="club-actions">
        <div className="club-row club-row--end club-row-buttons">
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('clubInventory.print_contract')}
            title={t('clubInventory.print_contract')}
            icon={<Printer size={14} aria-hidden="true" />}
            onClick={() => printContract(l)}
          />
          {open ? (
            <Button
              size="sm"
              variant="primary"
              disabled={locked}
              icon={<Undo2 size={14} aria-hidden="true" />}
              onClick={() => setReturning({ loan: l })}
            >
              {t('clubInventory.return_action')}
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              aria-label={t('actions.delete')}
              disabled={locked}
              icon={<Trash2 size={14} aria-hidden="true" />}
              onClick={() => void removeLoan(l)}
            />
          )}
        </div>
      </td>
    </tr>
  );

  return (
    <div className="club-members">
      <section className="club-card" aria-labelledby="club-inventory-title">
        <div className="club-row club-row--between">
          <div className="club-title-group">
            <h2 id="club-inventory-title" className="club-card-title">
              {t('clubInventory.title', { n: summary.lines })}
            </h2>
            <Button
              variant="primary"
              icon={<Plus size={15} aria-hidden="true" />}
              disabled={locked}
              onClick={() => setEditing({ item: null })}
            >
              {t('clubInventory.add')}
            </Button>
            {locked && (
              <span className="club-badge club-badge--warn">{t('clubInventory.locked_badge')}</span>
            )}
          </div>
          <div className="club-row club-row-buttons">
            <Button
              icon={<Tags size={15} aria-hidden="true" />}
              disabled={locked}
              onClick={() => setShowCategories(true)}
            >
              {t('clubInventory.categories_button')}
            </Button>
            <Button
              icon={<Tags size={15} aria-hidden="true" />}
              disabled={locked}
              onClick={() => setShowBrands(true)}
            >
              {t('clubInventory.brands_button')}
            </Button>
            <Button
              icon={<Download size={15} aria-hidden="true" />}
              disabled={locked}
              onClick={() => void importFile()}
            >
              {t('clubInventory.import')}
            </Button>
            <ClubExchangeMenu
              label={t('club.export_menu')}
              icon={<Upload size={15} aria-hidden="true" />}
              disabled={visible.length === 0}
              items={[
                {
                  key: 'csv',
                  label: t('clubInventory.export'),
                  onSelect: () => void exportFile('csv'),
                },
                {
                  key: 'xlsx',
                  label: t('clubInventory.export_excel'),
                  onSelect: () => void exportFile('xlsx'),
                },
              ]}
            />
            <Button
              variant={locked ? 'warning' : 'ghost'}
              icon={
                locked ? (
                  <Lock size={15} aria-hidden="true" />
                ) : (
                  <Unlock size={15} aria-hidden="true" />
                )
              }
              aria-pressed={locked}
              onClick={() => void toggleLock()}
            >
              {t(locked ? 'clubInventory.unlock_button' : 'clubInventory.lock_button')}
            </Button>
          </div>
        </div>

        <dl className="club-kpis club-kpis--tiles" data-testid="club-inventory-summary">
          <div>
            <dt>{t('clubInventory.units')}</dt>
            <dd>{summary.units}</dd>
          </div>
          <div>
            <dt>{t('clubInventory.lent_units')}</dt>
            <dd>{summary.lentUnits}</dd>
          </div>
          <div>
            <dt>{t('clubInventory.value', { n: summary.valued })}</dt>
            <dd>{fmtMoney(summary.value)}</dd>
          </div>
          <div className={summary.overdueLoans > 0 ? 'is-alert' : undefined}>
            <dt>{t('clubInventory.overdue_loans')}</dt>
            <dd>{summary.overdueLoans}</dd>
          </div>
          <div className={summary.warrantyAlerts > 0 ? 'is-alert' : undefined}>
            <dt>{t('clubInventory.warranty_alerts', { days: WARRANTY_ALERT_DAYS })}</dt>
            <dd>{summary.warrantyAlerts}</dd>
          </div>
        </dl>

        <div className="club-row club-row--align-end club-inventory-toolbar">
          <label className="form-label club-grow">
            {t('clubInventory.search')}
            <input
              className="form-input"
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('clubInventory.search_placeholder')}
            />
          </label>
          <label className="form-label">
            {t('clubInventory.category')}
            <select
              className="form-input"
              value={category}
              onChange={e => setCategory(e.target.value as ClubItemCategory | 'all')}
            >
              <option value="all">{t('clubInventory.all_categories')}</option>
              <optgroup label={t('clubInventory.categories_group_standard')}>
                {ITEM_CATEGORIES.map(c => (
                  <option key={c} value={c}>
                    {t(`clubInventory.cat_${c}`)}
                  </option>
                ))}
              </optgroup>
              {categories.length > 0 && (
                <optgroup label={t('clubInventory.categories_group_custom')}>
                  {categories.map(c => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <ToggleChip pressed={showRetired} onToggle={setShowRetired}>
            {t('clubInventory.show_retired')}
          </ToggleChip>
          <ColumnsMenu
            label={t('clubInventory.columns')}
            title={t('clubInventory.columns_title')}
            columns={INVENTORY_COLUMNS}
            visible={cols}
            labelOf={c => t(INVENTORY_COLUMN_LABEL[c])}
            onToggle={toggleCol}
          />
        </div>

        <div className="club-row">
          <Button
            className="club-list-toggle"
            aria-expanded={listOpen}
            icon={
              listOpen ? (
                <ChevronUp size={16} aria-hidden="true" />
              ) : (
                <ChevronDown size={16} aria-hidden="true" />
              )
            }
            onClick={() => setListOpen(o => !o)}
          >
            {t(listOpen ? 'clubInventory.list_fold' : 'clubInventory.list_unfold')}
          </Button>
        </div>
        {selected.size > 0 && (
          <div className="club-row club-selection-bar" role="region" aria-live="polite">
            <span>{t('clubInventory.selected_count', { count: selected.size })}</span>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              {t('clubInventory.clear_selection')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={
                locked ||
                !items.some(i => selected.has(i.id) && !i.retired && i.availableQuantity > 0)
              }
              icon={<HandCoins size={14} aria-hidden="true" />}
              onClick={() => setGroupLending(true)}
            >
              {t('clubInventory.lend_selection')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={locked}
              icon={<Trash2 size={14} aria-hidden="true" />}
              onClick={() => void removeSelected()}
            >
              {t('clubInventory.delete_selected')}
            </Button>
          </div>
        )}
        {!listOpen ? null : visible.length === 0 ? (
          <EmptyState
            title={t('clubInventory.no_items')}
            description={t('clubInventory.no_items_desc')}
          />
        ) : (
          <div className="table-scroll">
            <table className="table club-inventory-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">{t('clubInventory.image')}</span>
                  </th>
                  <th scope="col">{t('clubInventory.name')}</th>
                  {shownCols.map((c, idx) => (
                    <th
                      key={c}
                      scope="col"
                      className="club-col-draggable"
                      draggable
                      tabIndex={0}
                      title={t('clubInventory.column_drag_hint')}
                      onDragStart={e => {
                        e.dataTransfer?.setData('text/plain', c);
                        setDragged(c);
                      }}
                      onDragOver={e => e.preventDefault()}
                      onDrop={e => {
                        e.preventDefault();
                        if (dragged) reorder(dragged, c);
                        setDragged(null);
                      }}
                      onDragEnd={() => setDragged(null)}
                      onKeyDown={e => {
                        // Clavier : Alt + flèche déplace la colonne
                        const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
                        const target = shownCols[idx + step];
                        if (!e.altKey || !step || !target) return;
                        e.preventDefault();
                        reorder(c, target);
                      }}
                    >
                      {t(INVENTORY_COLUMN_LABEL[c])}
                    </th>
                  ))}
                  <th scope="col">
                    <span className="sr-only">{t('actions.edit')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map(i => (
                  <tr
                    key={i.id}
                    className={
                      [
                        i.retired ? 'club-row-archived' : '',
                        selected.has(i.id) ? 'club-row-selected' : '',
                      ]
                        .filter(Boolean)
                        .join(' ') || undefined
                    }
                  >
                    <td className="club-item-image-cell">
                      {i.image && <img className="club-item-image" src={i.image} alt={i.name} />}
                    </td>
                    <td
                      className="club-select-cell"
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected.has(i.id)}
                      onClick={() => toggleSelect(i.id)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleSelect(i.id);
                        }
                      }}
                    >
                      <strong>{i.name}</strong>
                      {nameDetails(i) && <div className="club-muted">{nameDetails(i)}</div>}
                      {i.retired && (
                        <span className="club-badge">{t('clubInventory.status_retired')}</span>
                      )}
                    </td>
                    {shownCols.map(c => (
                      <td key={c}>{inventoryCell(i, c, cellCtx)}</td>
                    ))}
                    <td className="club-actions">
                      <div className="club-row club-row--end club-row-buttons">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('clubInventory.lend_action')}
                          title={t('clubInventory.lend_action')}
                          disabled={locked || i.retired || i.availableQuantity === 0}
                          icon={<HandCoins size={14} aria-hidden="true" />}
                          onClick={() => setLending({ item: i })}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('actions.edit')}
                          icon={<Pencil size={14} aria-hidden="true" />}
                          disabled={locked}
                          onClick={() => setEditing({ item: i })}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t(
                            i.retired ? 'clubInventory.restore' : 'clubInventory.retire'
                          )}
                          title={t(i.retired ? 'clubInventory.restore' : 'clubInventory.retire')}
                          icon={
                            i.retired ? (
                              <Undo2 size={14} aria-hidden="true" />
                            ) : (
                              <Archive size={14} aria-hidden="true" />
                            )
                          }
                          disabled={locked}
                          onClick={() => void toggleRetired(i)}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('actions.delete')}
                          disabled={locked || i.lentQuantity > 0}
                          icon={<Trash2 size={14} aria-hidden="true" />}
                          onClick={() => void removeItem(i)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="club-card" aria-labelledby="club-loans-title">
        <h2 id="club-loans-title" className="club-card-title">
          {t('clubInventory.loans_title', { n: openLoans.length })}
        </h2>
        {openLoans.length === 0 ? (
          <p className="club-muted">{t('clubInventory.no_loans')}</p>
        ) : (
          <div className="table-scroll">
            <table className="table club-inventory-table">
              <thead>
                <tr>
                  <th scope="col">{t('clubInventory.name')}</th>
                  <th scope="col">{t('clubInventory.borrower')}</th>
                  <th scope="col">{t('clubInventory.quantity')}</th>
                  <th scope="col">{t('clubInventory.lent_at')}</th>
                  <th scope="col">{t('clubInventory.due_date')}</th>
                  <th scope="col">{t('clubInventory.condition_out')}</th>
                  <th scope="col">
                    <span className="sr-only">{t('actions.edit')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>{openLoans.map(l => loanRow(l, true))}</tbody>
            </table>
          </div>
        )}

        <Button
          variant="ghost"
          icon={<BookOpen size={15} aria-hidden="true" />}
          aria-expanded={showHistory}
          onClick={() => setShowHistory(v => !v)}
        >
          {t('clubInventory.history_title', { n: closedLoans.length })}
        </Button>
        {showHistory &&
          (closedLoans.length === 0 ? (
            <p className="club-muted">{t('clubInventory.no_history')}</p>
          ) : (
            <div className="table-scroll">
              <table className="table club-inventory-table">
                <thead>
                  <tr>
                    <th scope="col">{t('clubInventory.name')}</th>
                    <th scope="col">{t('clubInventory.borrower')}</th>
                    <th scope="col">{t('clubInventory.quantity')}</th>
                    <th scope="col">{t('clubInventory.lent_at')}</th>
                    <th scope="col">{t('clubInventory.due_date')}</th>
                    <th scope="col">{t('clubInventory.returned_at')}</th>
                    <th scope="col">
                      <span className="sr-only">{t('actions.delete')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>{closedLoans.map(l => loanRow(l, false))}</tbody>
              </table>
            </div>
          ))}
      </section>

      <section className="club-card" aria-labelledby="club-loans-by-member-title">
        <div className="club-row club-row--between">
          <h2 id="club-loans-by-member-title" className="club-card-title">
            {t('clubInventory.by_member_title', { n: memberGroups.length })}
          </h2>
          <ClubExchangeMenu
            label={t('clubInventory.by_member_export')}
            icon={<Upload size={15} aria-hidden="true" />}
            disabled={memberGroups.length === 0}
            items={[
              {
                key: 'sheets',
                label: t('clubInventory.by_member_sheets_pdf'),
                onSelect: () => printSheets(memberGroups),
              },
              {
                key: 'matrix-pdf',
                label: t('clubInventory.by_member_matrix_pdf'),
                onSelect: () => void exportMatrix('pdf'),
              },
              {
                key: 'matrix-csv',
                label: t('clubInventory.by_member_matrix_csv'),
                onSelect: () => void exportMatrix('csv'),
              },
              {
                key: 'matrix-xlsx',
                label: t('clubInventory.by_member_matrix_xlsx'),
                onSelect: () => void exportMatrix('xlsx'),
              },
            ]}
          />
        </div>
        {memberGroups.length === 0 ? (
          <p className="club-muted">{t('clubInventory.no_loans')}</p>
        ) : (
          <div className="table-scroll">
            <table className="table club-inventory-table" data-testid="club-loans-by-member">
              <thead>
                <tr>
                  <th scope="col">{t('clubInventory.borrower')}</th>
                  <th scope="col">{t('clubInventory.category')}</th>
                  <th scope="col">{t('clubInventory.by_member_number')}</th>
                  <th scope="col">{t('clubInventory.quantity')}</th>
                  <th scope="col">{t('clubInventory.due_date')}</th>
                  <th scope="col">
                    <span className="sr-only">{t('clubInventory.by_member_sheet_pdf')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {memberGroups.map(g =>
                  g.lines.map((l, idx) => (
                    <tr key={l.loanId}>
                      {idx === 0 && (
                        <th scope="row" rowSpan={g.lines.length}>
                          {g.memberName ?? (
                            <span className="club-muted">{t('clubInventory.deleted_member')}</span>
                          )}
                        </th>
                      )}
                      <td>{labelOf(l.category)}</td>
                      <td>{l.number}</td>
                      <td>{l.quantity}</td>
                      <td>{l.dueDate ? fmtDate(l.dueDate) : '—'}</td>
                      {idx === 0 && (
                        <td rowSpan={g.lines.length}>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={t('clubInventory.by_member_sheet_pdf')}
                            title={t('clubInventory.by_member_sheet_pdf')}
                            icon={<Printer size={14} aria-hidden="true" />}
                            onClick={() => printSheets([g])}
                          />
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <ClubItemEditor
          item={editing.item}
          customCategories={categories}
          brands={brands.map(b => b.name)}
          onSave={saveItem}
          onSaveSeries={saveItemSeries}
          existingNames={items.map(i => i.name)}
          onClose={() => setEditing(null)}
        />
      )}
      {showCategories && (
        <ClubListModal
          title={t('clubInventory.categories_title')}
          help={t('clubInventory.categories_help')}
          newLabel={t('clubInventory.categories_new')}
          placeholder={t('clubInventory.categories_placeholder')}
          emptyText={t('clubInventory.categories_empty')}
          inUseHint={t('clubInventory.categories_in_use')}
          countLabel={n => t('clubInventory.categories_count', { n })}
          deleteMessage={name => t('clubInventory.categories_delete_confirm', { name })}
          items={categories.map(c => ({ id: c.id, name: c.name, itemCount: c.itemCount }))}
          readOnly={locked}
          onCreate={name => api.createCategory(clubId, name)}
          onRename={(id, name) => api.renameCategory(id, name)}
          onDelete={id => api.deleteCategory(id)}
          onChanged={load}
          onClose={() => setShowCategories(false)}
        />
      )}
      {showBrands && (
        <ClubListModal
          title={t('clubInventory.brands_title')}
          help={t('clubInventory.brands_help')}
          newLabel={t('clubInventory.brands_new')}
          placeholder={t('clubInventory.brands_placeholder')}
          emptyText={t('clubInventory.brands_empty')}
          inUseHint={t('clubInventory.categories_in_use')}
          countLabel={n => t('clubInventory.categories_count', { n })}
          deleteMessage={name => t('clubInventory.brands_delete_confirm', { name })}
          items={brands.map(b => ({ id: b.id, name: b.name, itemCount: b.itemCount }))}
          readOnly={locked}
          onCreate={name => api.createBrand(clubId, name)}
          onRename={(id, name) => api.renameBrand(id, name)}
          onDelete={id => api.deleteBrand(id)}
          onChanged={load}
          onClose={() => setShowBrands(false)}
        />
      )}
      {lending && (
        <ClubLoanModal
          mode="lend"
          item={lending.item}
          members={members.filter(m => m.active)}
          openLoans={openLoans}
          onClose={() => setLending(null)}
          onLend={async data => {
            await api.lendItem({ itemId: lending.item.id, ...data });
            await load();
          }}
        />
      )}
      {groupLending && (
        <ClubGroupLoanModal
          items={items.filter(i => selected.has(i.id))}
          members={members.filter(m => m.active)}
          // Annulation : la sélection est conservée
          onClose={() => setGroupLending(false)}
          onLend={async data => {
            const { itemId, ...rest } = data;
            return api.lendItem({ itemId, ...rest });
          }}
          onDone={async lent => {
            setGroupLending(false);
            setSelected(new Set());
            await load();
            // Un seul contrat pour tout le matériel prêté
            if (lent.length > 0) printContract(lent);
          }}
        />
      )}
      {returning && (
        <ClubLoanModal
          mode="return"
          loan={returning.loan}
          onClose={() => setReturning(null)}
          onReturn={async data => {
            await api.returnLoan(returning.loan.id, data);
            await load();
          }}
        />
      )}
    </div>
  );
};
