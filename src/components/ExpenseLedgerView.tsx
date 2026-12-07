import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  Image as ImageIcon,
  Loader2,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Strikethrough,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CATEGORY_COLOR_SWATCHES,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_MODES,
  getCategoryColor,
  SCHEMA_LIMITS,
  type ExpenseCategory,
  type ExpenseCategoryItem,
  type ExpensePaymentMode,
  type ExpenseReceiptAttachment,
  type FinancialYear,
  type SocietyExpense,
} from '../types/society';
import {
  downloadCsv,
  formatDisplayDate,
  formatINR,
  getDefaultDateForFy,
  getFiscalMonthsForFy,
  getFyBounds,
} from '../utils/financialYear';
import {
  compressReceiptImage,
  deleteSocietyExpense,
  fetchExpenseReceipt,
  saveExpenseCategory,
  saveSocietyExpense,
  toggleSocietyExpenseExcluded,
  type ReceiptUploadPayload,
} from '../services/societyService';

interface ExpenseLedgerViewProps {
  activeFy: FinancialYear | null;
  expenses: SocietyExpense[];
  expenseCategories: ExpenseCategoryItem[];
  isAdminView: boolean;
  canAddExpense: boolean;
  currentUid: string;
  selectedMonthFilter: number | 'all';
  onMonthFilterChange: (month: number | 'all') => void;
  externalModalOpen: boolean;
  onCloseExternalModal: () => void;
  onManageCategories: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const ExpenseLedgerView: React.FC<ExpenseLedgerViewProps> = ({
  activeFy,
  expenses,
  expenseCategories,
  isAdminView,
  canAddExpense,
  currentUid,
  selectedMonthFilter,
  onMonthFilterChange,
  externalModalOpen,
  onCloseExternalModal,
  onManageCategories,
  onNotify,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingExpense, setEditingExpense] = useState<SocietyExpense | null>(null);
  const [localModalOpen, setLocalModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingStrikeId, setTogglingStrikeId] = useState<string | null>(null);

  // Quick-add category inside expense modal
  const [showQuickCategory, setShowQuickCategory] = useState(false);
  const [quickCategoryName, setQuickCategoryName] = useState('');
  const [savingQuickCategory, setSavingQuickCategory] = useState(false);

  // Form states
  const [expenseDate, setExpenseDate] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Security');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<ExpensePaymentMode>('Cash');
  const [isExcluded, setIsExcluded] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Optional receipt upload states (inside modal)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingReceipt, setPendingReceipt] = useState<ReceiptUploadPayload | null>(null);
  const [existingReceipt, setExistingReceipt] = useState<ExpenseReceiptAttachment | null>(null);
  const [loadingExistingReceipt, setLoadingExistingReceipt] = useState(false);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const [compressingReceipt, setCompressingReceipt] = useState(false);

  // On-demand receipt viewer modal (for both Admins & Members)
  const [viewerExpense, setViewerExpense] = useState<SocietyExpense | null>(null);
  const [viewerReceipt, setViewerReceipt] = useState<ExpenseReceiptAttachment | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);

  const fyId = activeFy?.fyId ?? 'FY2026-27';
  const fyBounds = useMemo(() => getFyBounds(fyId), [fyId]);
  const fiscalMonths = useMemo(() => getFiscalMonthsForFy(fyId), [fyId]);

  // Active categories for recording new expenses (falls back to standard defaults if none created yet)
  const formCategories = useMemo(() => {
    const activeCustom = expenseCategories.filter((c) => c.isActive).map((c) => c.name);
    const base = expenseCategories.length > 0 ? activeCustom : [...EXPENSE_CATEGORIES];
    const set = new Set<string>(base);
    if (editingExpense?.category) {
      set.add(editingExpense.category);
    }
    if (category && !set.has(category) && base.length > 0) {
      if (expenseCategories.some((c) => c.name === category)) {
        set.add(category);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [expenseCategories, editingExpense, category]);

  // Filter dropdown includes configured categories + any historical categories on expenses
  const filterCategories = useMemo(() => {
    const set = new Set<string>();
    if (expenseCategories.length > 0) {
      expenseCategories.forEach((c) => set.add(c.name));
    } else {
      EXPENSE_CATEGORIES.forEach((c) => set.add(c));
    }
    expenses.forEach((e) => set.add(e.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [expenseCategories, expenses]);

  const defaultCategory = formCategories[0] ?? '';

  const isDrawerOpen = localModalOpen || externalModalOpen;

  const resetReceiptState = () => {
    setPendingReceipt(null);
    setExistingReceipt(null);
    setLoadingExistingReceipt(false);
    setRemoveReceipt(false);
    setCompressingReceipt(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const openCreateDrawer = () => {
    setEditingExpense(null);
    setExpenseDate(getDefaultDateForFy(fyId));
    setCategory(defaultCategory);
    setTitle('');
    setAmount('');
    setPaymentMode('Cash');
    setIsExcluded(false);
    setShowQuickCategory(false);
    setQuickCategoryName('');
    resetReceiptState();
    setLocalModalOpen(true);
  };

  const openEditDrawer = (exp: SocietyExpense) => {
    if (!isAdminView) return;
    setEditingExpense(exp);
    setExpenseDate(exp.expenseDate);
    setCategory(exp.category);
    setTitle(exp.title);
    setAmount(String(exp.amount));
    setPaymentMode(exp.paymentMode === 'Cheque' ? 'Cheque' : 'Cash');
    setIsExcluded(Boolean(exp.isExcluded));
    setShowQuickCategory(false);
    setQuickCategoryName('');
    resetReceiptState();
    setLocalModalOpen(true);

    if (exp.hasReceipt) {
      setLoadingExistingReceipt(true);
      void fetchExpenseReceipt(exp.expenseId)
        .then((att) => {
          setExistingReceipt(att);
        })
        .catch(() => {
          setExistingReceipt(null);
        })
        .finally(() => {
          setLoadingExistingReceipt(false);
        });
    }
  };

  const closeDrawer = () => {
    setLocalModalOpen(false);
    setEditingExpense(null);
    setIsExcluded(false);
    setShowQuickCategory(false);
    setQuickCategoryName('');
    resetReceiptState();
    onCloseExternalModal();
  };

  // Sync default fields when opened externally via top bar CTA
  React.useEffect(() => {
    if (externalModalOpen && !editingExpense) {
      setExpenseDate(getDefaultDateForFy(fyId));
      setCategory(defaultCategory);
      setTitle('');
      setAmount('');
      setPaymentMode('Cash');
      setIsExcluded(false);
      setShowQuickCategory(false);
      setQuickCategoryName('');
      resetReceiptState();
    }
  }, [externalModalOpen, editingExpense, fyId, defaultCategory]);

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressingReceipt(true);
    try {
      const compressed = await compressReceiptImage(file);
      setPendingReceipt(compressed);
      setRemoveReceipt(false);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Could not process the selected receipt image.'
      );
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } finally {
      setCompressingReceipt(false);
    }
  };

  const handleClearReceipt = () => {
    setPendingReceipt(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (editingExpense?.hasReceipt) {
      setRemoveReceipt(true);
    }
  };

  const openReceiptViewer = async (exp: SocietyExpense) => {
    setViewerExpense(exp);
    setViewerReceipt(null);
    setViewerError(null);
    setViewerLoading(true);
    try {
      const attachment = await fetchExpenseReceipt(exp.expenseId);
      if (!attachment) {
        setViewerError('Receipt image could not be found for this expense.');
      } else {
        setViewerReceipt(attachment);
      }
    } catch (err) {
      setViewerError(
        err instanceof Error ? err.message : 'Unable to load the payment receipt image.'
      );
    } finally {
      setViewerLoading(false);
    }
  };

  const closeReceiptViewer = () => {
    setViewerExpense(null);
    setViewerReceipt(null);
    setViewerError(null);
    setViewerLoading(false);
  };

  const handleQuickAddCategory = async () => {
    const trimmed = quickCategoryName.trim();
    if (trimmed.length < SCHEMA_LIMITS.categoryNameMin) {
      onNotify('error', 'Category name must be at least 2 characters.');
      return;
    }
    const duplicate = expenseCategories.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setCategory(duplicate.name);
      setShowQuickCategory(false);
      setQuickCategoryName('');
      onNotify('info', `Selected existing category "${duplicate.name}".`);
      return;
    }

    setSavingQuickCategory(true);
    try {
      const nextColor =
        CATEGORY_COLOR_SWATCHES[expenseCategories.length % CATEGORY_COLOR_SWATCHES.length];
      await saveExpenseCategory({
        name: trimmed,
        color: nextColor,
        isActive: true,
        createdBy: currentUid,
      });
      setCategory(trimmed);
      setShowQuickCategory(false);
      setQuickCategoryName('');
      onNotify('success', `Category "${trimmed}" added.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to create category.');
    } finally {
      setSavingQuickCategory(false);
    }
  };

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses
      .filter((e) => {
        if (selectedMonthFilter !== 'all' && e.fyMonthIndex !== selectedMonthFilter) {
          return false;
        }
        if (categoryFilter !== 'all' && e.category !== categoryFilter) {
          return false;
        }
        if (q) {
          const hay = `${e.title} ${e.category} ${e.paymentMode}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [expenses, selectedMonthFilter, categoryFilter, searchQuery]);

  const filteredTotal = useMemo(
    () =>
      filteredExpenses.reduce((sum, e) => (e.isExcluded ? sum : sum + e.amount), 0),
    [filteredExpenses]
  );

  const filteredExcludedCount = useMemo(
    () => filteredExpenses.filter((e) => e.isExcluded).length,
    [filteredExpenses]
  );

  const filteredActiveCount = filteredExpenses.length - filteredExcludedCount;

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFy || !canAddExpense) return;
    if (editingExpense && !isAdminView) return;
    setSubmitting(true);
    try {
      await saveSocietyExpense({
        expenseId: editingExpense?.expenseId,
        financialYearId: activeFy.fyId,
        expenseDate,
        category,
        title,
        amount: Number(amount),
        paymentMode,
        hasReceipt: editingExpense?.hasReceipt,
        isExcluded,
        receiptAttachment: pendingReceipt,
        removeReceipt,
        createdBy: currentUid,
      });
      onNotify(
        'success',
        editingExpense
          ? 'Expense record updated.'
          : isExcluded
            ? 'Reference entry recorded (struck out from expense totals).'
            : 'Society expense recorded.'
      );
      closeDrawer();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStrikeout = async (exp: SocietyExpense) => {
    if (!isAdminView) return;
    const nextExcluded = !exp.isExcluded;
    setTogglingStrikeId(exp.expenseId);
    try {
      await toggleSocietyExpenseExcluded(exp.expenseId, nextExcluded);
      onNotify(
        'success',
        nextExcluded
          ? `Struck out "${exp.title}" — kept as entry only and excluded from expense totals.`
          : `Restored "${exp.title}" to active expense totals.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update strikeout status.');
    } finally {
      setTogglingStrikeId(null);
    }
  };

  const handleDelete = async (expenseId: string) => {
    if (!isAdminView) return;
    setDeletingId(expenseId);
    try {
      await deleteSocietyExpense(expenseId);
      onNotify('success', 'Expense entry removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete expense.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `society-expenses-${fyId}.csv`,
      ['Date', 'Month', 'Category', 'Description', 'Payment Mode', 'Status', 'Receipt Attached', 'Amount (INR)'],
      filteredExpenses.map((e) => [
        e.expenseDate,
        e.monthLabel,
        e.category,
        e.title,
        e.paymentMode,
        e.isExcluded ? 'Struck Out (Entry Only)' : 'Expense',
        e.hasReceipt ? 'Yes' : 'No',
        e.amount,
      ])
    );
    onNotify('info', `Exported ${filteredExpenses.length} expense entries to CSV.`);
  };

  // Preview image currently shown in the form (new upload takes priority over existing saved receipt)
  const activePreviewUrl = pendingReceipt?.dataUrl ?? (!removeReceipt ? existingReceipt?.dataUrl : undefined);
  const activePreviewName =
    pendingReceipt?.fileName ?? (!removeReceipt ? existingReceipt?.fileName : undefined);

  if (!activeFy) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <Receipt className="w-7 h-7 text-slate-300 mx-auto" />
        <h3 className="mt-3 text-base font-semibold text-slate-900">
          Select or create a financial year
        </h3>
        <p className="mt-1 text-sm text-slate-500">
          Society expenses are organized strictly by April 1 – March 31 financial years.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Month-wise Apr -> Mar Segmented Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="text-xs font-medium text-slate-600">
            Fiscal Month Filter · {activeFy.label} ({formatDisplayDate(activeFy.startDate)} –{' '}
            {formatDisplayDate(activeFy.endDate)})
          </div>
          {!isAdminView && (
            <span className="text-xs text-slate-500">
              {canAddExpense
                ? 'Treasurer access · Add new expenses (editing and deletion require Admin)'
                : 'Read-only transparency ledger · Managed by Society Committee'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => onMonthFilterChange('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              selectedMonthFilter === 'all'
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Months
          </button>
          {fiscalMonths.map((m) => {
            const active = selectedMonthFilter === m.fyMonthIndex;
            const hasEntries = expenses.some((e) => e.fyMonthIndex === m.fyMonthIndex);
            return (
              <button
                key={m.fyMonthIndex}
                type="button"
                onClick={() => onMonthFilterChange(m.fyMonthIndex)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : hasEntries
                      ? 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                      : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                }`}
              >
                {m.shortName}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Toolbar + Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search description, category, mode..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as ExpenseCategory | 'all')}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:bg-white focus:border-emerald-700"
            >
              <option value="all">All Categories</option>
              {filterCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="text-xs text-slate-500 hidden sm:block">
              Showing <span className="font-mono font-medium text-slate-800">{filteredActiveCount}</span>
              {filteredExcludedCount > 0 && (
                <span className="text-slate-400"> (+{filteredExcludedCount} entry-only)</span>
              )}{' '}
              ·{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatINR(filteredTotal)}
              </span>
            </div>

            {isAdminView && (
              <button
                type="button"
                onClick={onManageCategories}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5" />
                Categories
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredExpenses.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>

            {canAddExpense && (
              <button
                type="button"
                onClick={openCreateDrawer}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Record Expense
              </button>
            )}
          </div>
        </div>

        {filteredExpenses.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <Receipt className="w-7 h-7 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              No expense entries match this view
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {selectedMonthFilter !== 'all' || categoryFilter !== 'all' || searchQuery
                ? 'Try clearing your month, category, or search filters.'
                : 'Record society bills, repairs, and utilities for this financial year.'}
            </p>
            {canAddExpense && (
              <button
                type="button"
                onClick={openCreateDrawer}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log First Expense
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category</th>
                  <th className="py-3 px-4 whitespace-nowrap">Payment Mode</th>
                  <th className="py-3 px-4 whitespace-nowrap">Receipt</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Amount (₹)</th>
                  {isAdminView && (
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredExpenses.map((exp) => {
                  const struck = Boolean(exp.isExcluded);
                  return (
                    <tr
                      key={exp.expenseId}
                      className={`transition-colors ${
                        struck ? 'bg-slate-50/80 hover:bg-slate-100/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td
                        className={`py-3 px-4 whitespace-nowrap font-mono tabular-nums text-xs ${
                          struck ? 'line-through text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {formatDisplayDate(exp.expenseDate)}
                      </td>
                      <td className="py-3 px-4">
                        <div
                          className={`font-medium ${
                            struck ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {exp.title}
                        </div>
                        {struck && (
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Entry only · Not counted in expenses
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 whitespace-nowrap text-xs ${
                          struck ? 'line-through text-slate-400' : 'text-slate-700'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-xs shrink-0 ${struck ? 'opacity-40' : ''}`}
                            style={{
                              backgroundColor: getCategoryColor(exp.category, expenseCategories),
                            }}
                          />
                          {exp.category}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 whitespace-nowrap text-xs ${
                          struck ? 'line-through text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {exp.paymentMode}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {exp.hasReceipt ? (
                          <button
                            type="button"
                            onClick={() => openReceiptViewer(exp)}
                            className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 font-medium cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            View
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums font-semibold ${
                          struck ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {formatINR(exp.amount)}
                      </td>
                      {isAdminView && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleStrikeout(exp)}
                              disabled={togglingStrikeId === exp.expenseId}
                              title={
                                struck
                                  ? 'Restore as active expense'
                                  : 'Strike out (keep as entry only, exclude from totals)'
                              }
                              className={`p-1.5 rounded-md transition-colors disabled:opacity-40 cursor-pointer ${
                                struck
                                  ? 'text-emerald-700 hover:bg-emerald-50'
                                  : 'text-slate-500 hover:text-amber-700 hover:bg-amber-50'
                              }`}
                            >
                              {struck ? (
                                <RotateCcw className="w-4 h-4" />
                              ) : (
                                <Strikethrough className="w-4 h-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditDrawer(exp)}
                              title="Edit expense"
                              className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(exp.expenseId)}
                              disabled={deletingId === exp.expenseId}
                              title="Delete expense"
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/70">
                  <td colSpan={5} className="py-3 px-4 text-xs font-medium text-slate-600">
                    Filtered Expense Total ({filteredActiveCount} counted
                    {filteredExcludedCount > 0 ? ` · ${filteredExcludedCount} struck out excluded` : ''})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-semibold text-slate-900">
                    {formatINR(filteredTotal)}
                  </td>
                  {isAdminView && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Admin & Treasurer Expense Entry Modal */}
      {canAddExpense && (!editingExpense || isAdminView) && isDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editingExpense ? 'Edit Society Expense' : 'Record Society Expense'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeFy.label} · Allowed dates {fyBounds.startDate} to {fyBounds.endDate}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Expense Date
                  </label>
                  <input
                    type="date"
                    required
                    min={fyBounds.startDate}
                    max={fyBounds.endDate}
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Amount (₹ INR)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={SCHEMA_LIMITS.maxExpenseAmount}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="e.g., 12500"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">Category</label>
                    {isAdminView && (
                      <button
                        type="button"
                        onClick={() => setShowQuickCategory((prev) => !prev)}
                        className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        {showQuickCategory ? 'Cancel' : '+ New Category'}
                      </button>
                    )}
                  </div>
                  {isAdminView && showQuickCategory ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={SCHEMA_LIMITS.categoryNameMax}
                        value={quickCategoryName}
                        onChange={(e) => setQuickCategoryName(e.target.value)}
                        placeholder="e.g., DG Fuel"
                        className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                      <button
                        type="button"
                        disabled={savingQuickCategory}
                        onClick={handleQuickAddCategory}
                        className="px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        {savingQuickCategory ? '...' : 'Add'}
                      </button>
                    </div>
                  ) : (
                    <select
                      required
                      value={category}
                      onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    >
                      {formCategories.length === 0 ? (
                        <option value="">Create a category first</option>
                      ) : (
                        formCategories.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))
                      )}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as ExpensePaymentMode)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  >
                    {EXPENSE_PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Expense Description
                </label>
                <input
                  type="text"
                  required
                  minLength={SCHEMA_LIMITS.titleMin}
                  maxLength={SCHEMA_LIMITS.titleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Monthly Security Guard Salary or Streetlight Repair"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              {/* Strikeout Option: Keep as Reference Entry Only */}
              <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isExcluded}
                  onChange={(e) => setIsExcluded(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
                />
                <span className="text-xs leading-relaxed">
                  <span className="font-medium text-slate-800 block">
                    Strike out entry (exclude from expense totals)
                  </span>
                  <span className="text-slate-500">
                    Keep this row visible in the ledger as a struck-out reference entry without counting it in dashboard expenses, category totals, or reports.
                  </span>
                </span>
              </label>

              {/* Optional Payment Receipt Image Upload */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-slate-700">
                    Payment Receipt Image <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleReceiptFileChange}
                  className="hidden"
                />

                {compressingReceipt || loadingExistingReceipt ? (
                  <div className="flex items-center gap-2.5 px-3.5 py-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 text-xs text-slate-600">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700 shrink-0" />
                    <span>
                      {compressingReceipt
                        ? 'Compressing payment receipt image...'
                        : 'Loading attached receipt...'}
                    </span>
                  </div>
                ) : activePreviewUrl ? (
                  <div className="flex items-center gap-3.5 p-3 border border-slate-200 rounded-lg bg-slate-50/70">
                    <img
                      src={activePreviewUrl}
                      alt="Payment receipt preview"
                      className="w-16 h-16 object-cover rounded-md border border-slate-200 bg-white shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-800 truncate">
                        {activePreviewName ?? 'Attached payment receipt'}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {pendingReceipt ? 'Ready to save with this expense' : 'Currently attached'}
                      </p>
                      <div className="mt-2 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          onClick={handleClearReceipt}
                          className="text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-4 border border-dashed border-slate-300 hover:border-emerald-600 hover:bg-emerald-50/40 rounded-lg transition-colors text-slate-600 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-slate-400" />
                    <span className="text-xs font-medium text-slate-700">
                      Upload Payment Receipt
                    </span>
                    <span className="text-[11px] text-slate-400">
                      JPG, PNG or WebP
                    </span>
                  </button>
                )}
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || compressingReceipt}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : editingExpense
                      ? 'Save Changes'
                      : 'Record Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Receipt Preview Modal */}
      {viewerExpense && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={closeReceiptViewer}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  {viewerExpense.title}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {formatDisplayDate(viewerExpense.expenseDate)} · {viewerExpense.category} ·{' '}
                  {viewerExpense.paymentMode} · {formatINR(viewerExpense.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={closeReceiptViewer}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 bg-slate-50 flex-1 overflow-y-auto flex items-center justify-center min-h-[260px]">
              {viewerLoading ? (
                <div className="flex items-center gap-2.5 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  <span>Loading payment receipt...</span>
                </div>
              ) : viewerError ? (
                <p className="text-xs text-slate-500 text-center">{viewerError}</p>
              ) : viewerReceipt ? (
                <img
                  src={viewerReceipt.dataUrl}
                  alt={`Payment receipt for ${viewerExpense.title}`}
                  className="max-h-[62vh] w-auto max-w-full object-contain rounded-lg border border-slate-200 bg-white"
                />
              ) : null}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 truncate">
                {viewerReceipt?.fileName ?? 'Payment Receipt'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {viewerReceipt && (
                  <a
                    href={viewerReceipt.dataUrl}
                    download={viewerReceipt.fileName || 'payment-receipt.jpg'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={closeReceiptViewer}
                  className="px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
