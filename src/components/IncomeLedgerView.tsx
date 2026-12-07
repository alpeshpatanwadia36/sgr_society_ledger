import React, { useMemo, useState } from 'react';
import {
  CalendarRange,
  Download,
  Edit3,
  Landmark,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_COLOR_SWATCHES,
  getIncomeCategoryColor,
  INCOME_CREDIT_MODES,
  SCHEMA_LIMITS,
  SOCIETY_INCOME_SOURCES,
  type FinancialYear,
  type FyQuarter,
  type IncomeCategoryItem,
  type IncomeCreditMode,
  type SocietyIncome,
  type SocietyIncomeSource,
} from '../types/society';
import {
  downloadCsv,
  formatDisplayDate,
  formatINR,
  getDefaultDateForFy,
  getFiscalQuartersForFy,
  getFyBounds,
} from '../utils/financialYear';
import {
  deleteSocietyIncome,
  saveIncomeCategory,
  saveSocietyIncome,
} from '../services/societyService';

interface IncomeLedgerViewProps {
  activeFy: FinancialYear | null;
  incomes: SocietyIncome[];
  incomeCategories: IncomeCategoryItem[];
  isAdminView: boolean;
  currentUid: string;
  externalModalOpen: boolean;
  onCloseExternalModal: () => void;
  onManageCategories: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const IncomeLedgerView: React.FC<IncomeLedgerViewProps> = ({
  activeFy,
  incomes,
  incomeCategories,
  isAdminView,
  currentUid,
  externalModalOpen,
  onCloseExternalModal,
  onManageCategories,
  onNotify,
}) => {
  const [quarterFilter, setQuarterFilter] = useState<FyQuarter | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<SocietyIncomeSource | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingIncome, setEditingIncome] = useState<SocietyIncome | null>(null);
  const [localModalOpen, setLocalModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Quick-add income source inside modal
  const [showQuickSource, setShowQuickSource] = useState(false);
  const [quickSourceName, setQuickSourceName] = useState('');
  const [savingQuickSource, setSavingQuickSource] = useState(false);

  // Form state
  const [source, setSource] = useState<SocietyIncomeSource>('FD');
  const [creditDate, setCreditDate] = useState('');
  const [creditMode, setCreditMode] = useState<IncomeCreditMode>('Bank Credit');
  const [title, setTitle] = useState('');
  const [bankOrPayer, setBankOrPayer] = useState('');
  const [fdAccountNo, setFdAccountNo] = useState('');
  const [grossAmount, setGrossAmount] = useState('');
  const [tdsDeducted, setTdsDeducted] = useState('0');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fyId = activeFy?.fyId ?? 'FY2026-27';
  const fyBounds = useMemo(() => getFyBounds(fyId), [fyId]);
  const quarters = useMemo(() => getFiscalQuartersForFy(fyId), [fyId]);

  const getDisplaySource = (raw: string): string => {
    const trimmed = raw.trim();
    if (trimmed === 'FD Interest') return 'FD';
    return trimmed || 'Other Income';
  };

  // Active income sources for recording new income (falls back to standard defaults if none configured yet)
  const formSources = useMemo(() => {
    const activeCustom = incomeCategories.filter((c) => c.isActive).map((c) => c.name);
    const base = incomeCategories.length > 0 ? activeCustom : [...SOCIETY_INCOME_SOURCES];
    const set = new Set<string>(base);
    if (editingIncome?.source) {
      set.add(getDisplaySource(editingIncome.source));
    }
    if (source && !set.has(source) && incomeCategories.some((c) => c.name === source)) {
      set.add(source);
    }
    return Array.from(set);
  }, [incomeCategories, editingIncome, source]);

  // Filter dropdown includes configured categories + any historical sources present on records
  const filterSources = useMemo(() => {
    const set = new Set<string>();
    if (incomeCategories.length > 0) {
      incomeCategories.forEach((c) => set.add(c.name));
    } else {
      SOCIETY_INCOME_SOURCES.forEach((s) => set.add(s));
    }
    incomes.forEach((i) => set.add(getDisplaySource(i.source)));
    return Array.from(set);
  }, [incomeCategories, incomes]);

  const defaultSource = formSources[0] ?? 'FD';

  const isModalOpen = localModalOpen || externalModalOpen;

  const isFdSource = (src: string) => {
    const lower = src.trim().toLowerCase();
    return lower === 'fd' || lower === 'fd interest' || lower.startsWith('fd ');
  };

  const openCreateModal = (presetQuarter?: {
    quarter: FyQuarter;
    rangeLabel: string;
    creditDate: string;
  }) => {
    setEditingIncome(null);
    setShowQuickSource(false);
    setQuickSourceName('');
    const fdPreferred = formSources.find((s) => isFdSource(s)) ?? defaultSource;
    setSource(presetQuarter ? fdPreferred : defaultSource);
    setCreditDate(presetQuarter ? presetQuarter.creditDate : getDefaultDateForFy(fyId));
    setCreditMode('Bank Credit');
    setTitle(
      presetQuarter ? `${presetQuarter.quarter} Quarterly FD Interest (${presetQuarter.rangeLabel})` : ''
    );
    setBankOrPayer('');
    setFdAccountNo('');
    setGrossAmount('');
    setTdsDeducted('0');
    setReferenceNo('');
    setNotes('');
    setLocalModalOpen(true);
  };

  const openEditModal = (inc: SocietyIncome) => {
    setEditingIncome(inc);
    setShowQuickSource(false);
    setQuickSourceName('');
    setSource(getDisplaySource(inc.source));
    setCreditDate(inc.creditDate);
    setCreditMode(inc.creditMode);
    setTitle(inc.title);
    setBankOrPayer(inc.bankOrPayer);
    setFdAccountNo(inc.fdAccountNo);
    setGrossAmount(String(inc.grossAmount));
    setTdsDeducted(String(inc.tdsDeducted));
    setReferenceNo(inc.referenceNo);
    setNotes(inc.notes);
    setLocalModalOpen(true);
  };

  const closeModal = () => {
    setLocalModalOpen(false);
    setEditingIncome(null);
    setShowQuickSource(false);
    setQuickSourceName('');
    onCloseExternalModal();
  };

  const handleQuickAddSource = async () => {
    const trimmed = quickSourceName.trim();
    if (trimmed.length < SCHEMA_LIMITS.categoryNameMin) {
      onNotify('error', 'Income source name must be at least 2 characters.');
      return;
    }
    const existing = incomeCategories.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setSource(existing.name);
      setShowQuickSource(false);
      setQuickSourceName('');
      onNotify('info', `Selected existing income source "${existing.name}".`);
      return;
    }

    setSavingQuickSource(true);
    try {
      const color =
        CATEGORY_COLOR_SWATCHES[incomeCategories.length % CATEGORY_COLOR_SWATCHES.length];
      await saveIncomeCategory({
        name: trimmed,
        color,
        isActive: true,
        createdBy: currentUid,
      });
      setSource(trimmed);
      setShowQuickSource(false);
      setQuickSourceName('');
      onNotify('success', `Added income source "${trimmed}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add income source.');
    } finally {
      setSavingQuickSource(false);
    }
  };

  React.useEffect(() => {
    if (externalModalOpen && !editingIncome) {
      setShowQuickSource(false);
      setQuickSourceName('');
      setSource(defaultSource);
      setCreditDate(getDefaultDateForFy(fyId));
      setCreditMode('Bank Credit');
      setTitle('');
      setBankOrPayer('');
      setFdAccountNo('');
      setGrossAmount('');
      setTdsDeducted('0');
      setReferenceNo('');
      setNotes('');
    }
  }, [externalModalOpen, editingIncome, fyId, defaultSource]);

  // Summary metrics
  const totalNetIncome = useMemo(
    () => incomes.reduce((sum, i) => sum + i.netAmount, 0),
    [incomes]
  );

  const fdIncomes = useMemo(
    () => incomes.filter((i) => isFdSource(getDisplaySource(i.source))),
    [incomes]
  );

  const totalFdInterestNet = useMemo(
    () => fdIncomes.reduce((sum, i) => sum + i.netAmount, 0),
    [fdIncomes]
  );

  const totalAnnualMaintenanceNet = useMemo(
    () =>
      incomes
        .filter((i) => getDisplaySource(i.source).toLowerCase() === 'annual maintenance')
        .reduce((sum, i) => sum + i.netAmount, 0),
    [incomes]
  );

  const totalOtherSourcesNet = useMemo(
    () =>
      incomes
        .filter((i) => {
          const src = getDisplaySource(i.source);
          return !isFdSource(src) && src.toLowerCase() !== 'annual maintenance';
        })
        .reduce((sum, i) => sum + i.netAmount, 0),
    [incomes]
  );

  const totalTds = useMemo(
    () => incomes.reduce((sum, i) => sum + i.tdsDeducted, 0),
    [incomes]
  );

  const quarterlyFdSummary = useMemo(() => {
    return quarters.map((q) => {
      const items = fdIncomes.filter((i) => i.fyQuarter === q.quarter);
      const net = items.reduce((sum, i) => sum + i.netAmount, 0);
      return {
        ...q,
        count: items.length,
        netAmount: net,
      };
    });
  }, [quarters, fdIncomes]);

  const filteredIncomes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incomes
      .filter((i) => {
        if (quarterFilter !== 'all' && i.fyQuarter !== quarterFilter) return false;
        if (sourceFilter !== 'all' && getDisplaySource(i.source) !== sourceFilter) {
          return false;
        }
        if (q) {
          const hay = `${i.title} ${i.bankOrPayer} ${i.fdAccountNo} ${i.referenceNo} ${i.source}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.creditDate.localeCompare(a.creditDate));
  }, [incomes, quarterFilter, sourceFilter, searchQuery]);

  const filteredNetTotal = useMemo(
    () => filteredIncomes.reduce((sum, i) => sum + i.netAmount, 0),
    [filteredIncomes]
  );

  const previewNet = useMemo(() => {
    const g = Number(grossAmount) || 0;
    const t = Number(tdsDeducted) || 0;
    return Math.max(0, Math.round((g - t) * 100) / 100);
  }, [grossAmount, tdsDeducted]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFy) return;
    setSubmitting(true);
    try {
      await saveSocietyIncome({
        incomeId: editingIncome?.incomeId,
        financialYearId: activeFy.fyId,
        creditDate,
        source,
        title,
        bankOrPayer,
        fdAccountNo,
        grossAmount: Number(grossAmount),
        tdsDeducted: Number(tdsDeducted || 0),
        creditMode,
        referenceNo,
        notes,
        createdBy: currentUid,
      });
      onNotify(
        'success',
        editingIncome ? 'Society income record updated.' : 'Society income recorded to account.'
      );
      closeModal();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save income record.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (incomeId: string) => {
    setDeletingId(incomeId);
    try {
      await deleteSocietyIncome(incomeId);
      onNotify('success', 'Income record removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete income record.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `society-income-${fyId}.csv`,
      [
        'Credit Date',
        'Quarter',
        'Source',
        'Description',
        'Bank / Payer',
        'FD / Account No',
        'Mode',
        'Reference',
        'Gross (INR)',
        'TDS (INR)',
        'Net Credited (INR)',
      ],
      filteredIncomes.map((i) => [
        i.creditDate,
        i.fyQuarter,
        i.source,
        i.title,
        i.bankOrPayer,
        i.fdAccountNo,
        i.creditMode,
        i.referenceNo,
        i.grossAmount,
        i.tdsDeducted,
        i.netAmount,
      ])
    );
    onNotify('info', `Exported ${filteredIncomes.length} society income entries to CSV.`);
  };

  if (!activeFy) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <Landmark className="w-7 h-7 text-slate-300 mx-auto" />
        <h3 className="mt-3 text-base font-semibold text-slate-900">
          Select or create a financial year
        </h3>
        <p className="mt-1 text-sm text-slate-500">
          Society FD interest and other account inflows are organized by April 1 – March 31 financial years.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* 4-Card Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Net Income · {activeFy.label}
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {formatINR(totalNetIncome, true)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">{incomes.length}</span> credits to society account
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">FD Income (FY)</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatINR(totalFdInterestNet, true)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">
              {quarterlyFdSummary.filter((q) => q.count > 0).length} / 4
            </span>{' '}
            quarters logged
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Annual Maintenance</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatINR(totalAnnualMaintenanceNet, true)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Society account maintenance credits
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Other &amp; Custom Sources</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatINR(totalOtherSourcesNet, true)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {totalTds > 0 ? (
              <>
                TDS deducted:{' '}
                <span className="font-mono tabular-nums text-slate-700">
                  {formatINR(totalTds, true)}
                </span>
              </>
            ) : (
              `${filterSources.length} configured income ${filterSources.length === 1 ? 'source' : 'sources'}`
            )}
          </div>
        </div>
      </div>

      {/* Quarterly FD Interest Schedule (Every 3 Months: Jun, Sep, Dec, Mar) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Quarterly FD Interest Schedule (Every 3 Months)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Log FD interest on the actual date credited to the society bank account — typically 30 Jun (Q1), 30 Sep (Q2), 31 Dec (Q3), and 31 Mar (Q4).
            </p>
          </div>
          {!isAdminView && (
            <span className="text-xs text-slate-500">
              Read-only transparency ledger
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {quarterlyFdSummary.map((q) => {
            const isSelected = quarterFilter === q.quarter;
            return (
              <div
                key={q.quarter}
                className={`border rounded-lg p-3.5 transition-colors ${
                  isSelected
                    ? 'border-emerald-700 bg-emerald-50/40'
                    : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setQuarterFilter((prev) => (prev === q.quarter ? 'all' : q.quarter))
                    }
                    className="text-xs font-semibold text-slate-900 hover:text-emerald-800 cursor-pointer"
                  >
                    {q.quarter} · {q.rangeLabel}
                  </button>
                  <span className="text-[11px] font-mono text-slate-500">
                    {formatDisplayDate(q.creditDate).slice(0, 6)}
                  </span>
                </div>

                <div className="mt-2 text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {formatINR(q.netAmount, true)}
                </div>

                <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                  <span
                    className={
                      q.count > 0 ? 'text-emerald-700 font-medium' : 'text-slate-400'
                    }
                  >
                    {q.count > 0
                      ? `${q.count} FD ${q.count === 1 ? 'credit' : 'credits'}`
                      : 'Not logged yet'}
                  </span>
                  {isAdminView && (
                    <button
                      type="button"
                      onClick={() =>
                        openCreateModal({
                          quarter: q.quarter,
                          rangeLabel: q.rangeLabel,
                          creditDate: q.creditDate,
                        })
                      }
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
                    >
                      + Log {q.quarter}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Filter Toolbar & Income Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search bank, FD no., description..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
              />
            </div>

            <select
              aria-label="Filter by quarter"
              value={quarterFilter}
              onChange={(e) => setQuarterFilter(e.target.value as FyQuarter | 'all')}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:bg-white focus:border-emerald-700"
            >
              <option value="all">All Quarters</option>
              {quarters.map((q) => (
                <option key={q.quarter} value={q.quarter}>
                  {q.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by income source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SocietyIncomeSource | 'all')}
              className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:bg-white focus:border-emerald-700"
            >
              <option value="all">All Income Sources</option>
              {filterSources.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="text-xs text-slate-500 hidden sm:block">
              Showing{' '}
              <span className="font-mono font-medium text-slate-800">
                {filteredIncomes.length}
              </span>{' '}
              ·{' '}
              <span className="font-mono tabular-nums font-semibold text-emerald-700">
                {formatINR(filteredNetTotal, true)}
              </span>
            </div>

            {isAdminView && (
              <button
                type="button"
                onClick={onManageCategories}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Tag className="w-3.5 h-3.5" />
                Manage Sources
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredIncomes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>

            {isAdminView && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Record Income
              </button>
            )}
          </div>
        </div>

        {filteredIncomes.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <Landmark className="w-7 h-7 text-slate-300 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              No society income entries recorded yet
            </h3>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              {quarterFilter !== 'all' || sourceFilter !== 'all' || searchQuery
                ? 'Try clearing your quarter, source, or search filters.'
                : 'Record FD interest credits, Annual Maintenance deposits, or Other Income credited to the society account.'}
            </p>
            {isAdminView && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Record First Income
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">Credit Date</th>
                  <th className="py-3 px-4">Source & Description</th>
                  <th className="py-3 px-4 whitespace-nowrap">Bank / FD Account</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Gross (₹)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">TDS (₹)</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Net Credited (₹)</th>
                  {isAdminView && (
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredIncomes.map((inc) => (
                  <tr key={inc.incomeId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono tabular-nums text-xs text-slate-700">
                        {formatDisplayDate(inc.creditDate)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {inc.fyQuarter} · {inc.monthLabel}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{inc.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                          <span
                            className="w-2 h-2 rounded-xs shrink-0"
                            style={{
                              backgroundColor: getIncomeCategoryColor(
                                getDisplaySource(inc.source),
                                incomeCategories
                              ),
                            }}
                          />
                          {getDisplaySource(inc.source)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span>{inc.creditMode}</span>
                        {inc.referenceNo && (
                          <>
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">
                              ·
                            </span>
                            <span className="font-mono">{inc.referenceNo}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700">
                      <div className="font-medium text-slate-800">{inc.bankOrPayer}</div>
                      {inc.fdAccountNo && (
                        <div className="font-mono text-slate-500 mt-0.5">{inc.fdAccountNo}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums text-xs text-slate-600">
                      {formatINR(inc.grossAmount, true)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums text-xs text-slate-500">
                      {inc.tdsDeducted > 0 ? formatINR(inc.tdsDeducted, true) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap font-mono tabular-nums font-semibold text-emerald-700">
                      {formatINR(inc.netAmount, true)}
                    </td>
                    {isAdminView && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(inc)}
                            title="Edit income"
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(inc.incomeId)}
                            disabled={deletingId === inc.incomeId}
                            title="Delete income"
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 bg-slate-50/70">
                  <td colSpan={5} className="py-3 px-4 text-xs font-medium text-slate-600">
                    Filtered Total ({filteredIncomes.length} entries)
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-semibold text-emerald-700">
                    {formatINR(filteredNetTotal, true)}
                  </td>
                  {isAdminView && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Admin Record / Edit Income Modal */}
      {isAdminView && isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editingIncome ? 'Edit Society Income' : 'Record Society Income / FD Interest'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeFy.label} · Allowed credit dates {fyBounds.startDate} to {fyBounds.endDate}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Income Source
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowQuickSource((prev) => !prev)}
                      className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 cursor-pointer"
                    >
                      {showQuickSource ? 'Cancel' : '+ New Source'}
                    </button>
                  </div>
                  {showQuickSource ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        minLength={SCHEMA_LIMITS.categoryNameMin}
                        maxLength={SCHEMA_LIMITS.categoryNameMax}
                        value={quickSourceName}
                        onChange={(e) => setQuickSourceName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddSource();
                          }
                        }}
                        placeholder="e.g., Parking Fees"
                        className="flex-1 min-w-0 px-2.5 py-2 text-sm bg-white border border-emerald-600 rounded-lg focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingQuickSource}
                        onClick={handleQuickAddSource}
                        className="px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg shrink-0 cursor-pointer"
                      >
                        {savingQuickSource ? '...' : 'Add'}
                      </button>
                    </div>
                  ) : (
                    <select
                      value={source}
                      onChange={(e) => setSource(e.target.value as SocietyIncomeSource)}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    >
                      {formSources.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Credit Mode
                  </label>
                  <select
                    value={creditMode}
                    onChange={(e) => setCreditMode(e.target.value as IncomeCreditMode)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  >
                    {INCOME_CREDIT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isFdSource(source) && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-2">
                    <CalendarRange className="w-3.5 h-3.5 text-emerald-700" />
                    Quick Quarterly FD Credit Preset (Every 3 Months)
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {quarters.map((q) => (
                      <button
                        key={q.quarter}
                        type="button"
                        onClick={() => {
                          setCreditDate(q.creditDate);
                          if (!title.trim() || title.includes('Quarterly FD Interest')) {
                            setTitle(`${q.quarter} Quarterly FD Interest (${q.rangeLabel})`);
                          }
                        }}
                        className={`px-2 py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer ${
                          creditDate === q.creditDate
                            ? 'bg-emerald-700 text-white border-emerald-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-700'
                        }`}
                      >
                        {q.quarter} · {formatDisplayDate(q.creditDate).slice(0, 6)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Credit Date
                  </label>
                  <input
                    type="date"
                    required
                    min={fyBounds.startDate}
                    max={fyBounds.endDate}
                    value={creditDate}
                    onChange={(e) => setCreditDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Gross Amount (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={SCHEMA_LIMITS.maxExpenseAmount}
                    step="0.01"
                    value={grossAmount}
                    onChange={(e) => setGrossAmount(e.target.value)}
                    placeholder="e.g., 18500"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    TDS Deducted (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={SCHEMA_LIMITS.maxExpenseAmount}
                    step="0.01"
                    value={tdsDeducted}
                    onChange={(e) => setTdsDeducted(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              {Number(grossAmount) > 0 && (
                <div className="text-xs text-slate-600 flex items-center justify-between bg-emerald-50/60 border border-emerald-200/70 rounded-lg px-3 py-2">
                  <span>Net Amount Credited to Society Bank Account</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-800">
                    {formatINR(previewNet, true)}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Description
                </label>
                <input
                  type="text"
                  required
                  minLength={SCHEMA_LIMITS.titleMin}
                  maxLength={SCHEMA_LIMITS.titleMax}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    isFdSource(source)
                      ? 'e.g., Q1 Quarterly FD Interest — Corpus Fund FD'
                      : source.toLowerCase() === 'annual maintenance'
                        ? 'e.g., Annual Maintenance Collection Deposit'
                        : `e.g., ${source} Credit`
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Bank / Payer Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.vendorNameMax}
                    value={bankOrPayer}
                    onChange={(e) => setBankOrPayer(e.target.value)}
                    placeholder="e.g., State Bank of India"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    FD Receipt / Account No. (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={SCHEMA_LIMITS.invoiceRefMax}
                    value={fdAccountNo}
                    onChange={(e) => setFdAccountNo(e.target.value)}
                    placeholder="e.g., FD-40291882"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Bank Reference / Passbook Entry Ref (Optional)
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.referenceNoMax}
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="e.g., INT-CR-2026Q1"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={SCHEMA_LIMITS.expenseNotesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., 7.1% p.a. quarterly payout credited to SBI Society Savings A/c..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700 resize-none"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting
                    ? 'Saving...'
                    : editingIncome
                      ? 'Save Changes'
                      : 'Record Income'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
