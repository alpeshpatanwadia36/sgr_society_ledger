import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Building2,
  CalendarRange,
  FileDown,
  Landmark,
  Maximize2,
  Minimize2,
  Plus,
  Receipt,
} from 'lucide-react';
import {
  getCategoryColor,
  getIncomeCategoryColor,
  SOCIETY_INCOME_SOURCES,
  type ExpenseCategory,
  type ExpenseCategoryItem,
  type FinancialYear,
  type IncomeCategoryItem,
  type SocietyExpense,
  type SocietyIncome,
} from '../types/society';
import {
  formatCompactINR,
  formatDisplayDate,
  formatINR,
  getFiscalMonthsForFy,
} from '../utils/financialYear';
import { exportDashboardPdf } from '../utils/exportDashboardPdf';

interface DashboardOverviewProps {
  activeFy: FinancialYear | null;
  allFinancialYears: FinancialYear[];
  expenses: SocietyExpense[];
  allFyExpenses: SocietyExpense[];
  incomes: SocietyIncome[];
  allFyIncomes: SocietyIncome[];
  expenseCategories: ExpenseCategoryItem[];
  incomeCategories: IncomeCategoryItem[];
  isAdminView: boolean;
  isActualAdmin: boolean;
  canAddExpense: boolean;
  canViewLedgers: boolean;
  isFullScreen: boolean;
  loading: boolean;
  onToggleFullScreen: () => void;
  onSelectFy: (fyId: string) => void;
  onNavigateAdmin: () => void;
  onOpenNewExpense: () => void;
  onDrilldownMonth: (fyMonthIndex: number) => void;
  onNavigateIncome: () => void;
  onNavigateExpenses: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  activeFy,
  allFinancialYears,
  expenses: rawExpenses,
  allFyExpenses: rawAllFyExpenses,
  incomes,
  allFyIncomes,
  expenseCategories,
  incomeCategories,
  isAdminView: _isAdminView,
  isActualAdmin,
  canAddExpense,
  canViewLedgers,
  isFullScreen,
  loading,
  onToggleFullScreen,
  onSelectFy,
  onNavigateAdmin,
  onOpenNewExpense,
  onDrilldownMonth,
  onNavigateIncome,
  onNavigateExpenses,
  onNotify,
}) => {
  const [incomeListScope, setIncomeListScope] = useState<'active' | 'all'>('active');
  const [expenseListScope, setExpenseListScope] = useState<'active' | 'all'>('active');
  const [exportingPdf, setExportingPdf] = useState(false);
  const fyId = activeFy?.fyId ?? 'FY2026-27';
  const fiscalMonths = useMemo(() => getFiscalMonthsForFy(fyId), [fyId]);

  // Struck-out entries are recorded for ledger reference only and never counted as expenses
  const expenses = useMemo(() => rawExpenses.filter((e) => !e.isExcluded), [rawExpenses]);
  const allFyExpenses = useMemo(
    () => rawAllFyExpenses.filter((e) => !e.isExcluded),
    [rawAllFyExpenses]
  );

  const totalSpent = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const annualBudget = activeFy?.annualBudget ?? 0;
  const monthlyBudgetTarget = annualBudget > 0 ? Math.round(annualBudget / 12) : 0;
  const budgetUtilization = annualBudget > 0 ? Math.round((totalSpent / annualBudget) * 100) : 0;

  const totalSocietyIncome = useMemo(
    () => incomes.reduce((sum, i) => sum + i.netAmount, 0),
    [incomes]
  );

  const netCashflow = totalSocietyIncome - totalSpent;

  // Monthly Apr -> Mar dataset
  const monthlyChartData = useMemo(() => {
    return fiscalMonths.map((m) => {
      const monthSpend = expenses
        .filter((e) => e.fyMonthIndex === m.fyMonthIndex)
        .reduce((s, e) => s + e.amount, 0);
      const monthSocietyIncome = incomes
        .filter((i) => i.fyMonthIndex === m.fyMonthIndex)
        .reduce((s, i) => s + i.netAmount, 0);
      return {
        fyMonthIndex: m.fyMonthIndex,
        month: m.shortName,
        fullLabel: m.monthLabel,
        expense: monthSpend,
        income: monthSocietyIncome,
        budget: monthlyBudgetTarget,
      };
    });
  }, [fiscalMonths, expenses, incomes, monthlyBudgetTarget]);

  // Category aggregation (with voucher count) for selected Financial Year
  const categoryBreakdown = useMemo(() => {
    const map = new Map<ExpenseCategory, { amount: number; count: number }>();
    for (const exp of expenses) {
      const prev = map.get(exp.category) ?? { amount: 0, count: 0 };
      map.set(exp.category, { amount: prev.amount + exp.amount, count: prev.count + 1 });
    }
    return Array.from(map.entries())
      .map(([category, stats]) => ({
        category,
        amount: stats.amount,
        count: stats.count,
        share: totalSpent > 0 ? (stats.amount / totalSpent) * 100 : 0,
        color: getCategoryColor(category, expenseCategories),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [expenses, totalSpent, expenseCategories]);

  // Sorted Financial Years (chronological) for multi-year category list mode
  const sortedFinancialYears = useMemo(
    () => [...allFinancialYears].sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [allFinancialYears]
  );

  // Society Income by Category (Active FY)
  const incomeCategoryBreakdown = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>();
    const activeConfigured =
      incomeCategories.length > 0
        ? incomeCategories.filter((c) => c.isActive).map((c) => c.name)
        : [...SOCIETY_INCOME_SOURCES];
    for (const src of activeConfigured) {
      map.set(src, { amount: 0, count: 0 });
    }
    for (const inc of incomes) {
      const key = inc.source === 'FD Interest' ? 'FD' : inc.source;
      const prev = map.get(key) ?? { amount: 0, count: 0 };
      map.set(key, { amount: prev.amount + inc.netAmount, count: prev.count + 1 });
    }
    return Array.from(map.entries())
      .map(([source, stats]) => ({
        source,
        amount: stats.amount,
        count: stats.count,
        share: totalSocietyIncome > 0 ? (stats.amount / totalSocietyIncome) * 100 : 0,
        color: getIncomeCategoryColor(source, incomeCategories),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [incomes, totalSocietyIncome, incomeCategories]);

  // Multi-FY Society Income by Category (when viewing All FYs)
  const multiFyIncomeMatrix = useMemo(() => {
    const activeConfigured =
      incomeCategories.length > 0
        ? incomeCategories.filter((c) => c.isActive).map((c) => c.name)
        : [...SOCIETY_INCOME_SOURCES];
    const sources = new Set<string>(activeConfigured);
    for (const inc of allFyIncomes) {
      sources.add(inc.source === 'FD Interest' ? 'FD' : inc.source);
    }
    const fyTotals: Record<string, number> = {};
    for (const fy of sortedFinancialYears) fyTotals[fy.fyId] = 0;

    let grandTotal = 0;
    const rows = Array.from(sources).map((source) => {
      const byFy: Record<string, number> = {};
      let rowTotal = 0;
      for (const fy of sortedFinancialYears) {
        const amt = allFyIncomes
          .filter(
            (i) =>
              i.financialYearId === fy.fyId &&
              (i.source === source || (source === 'FD' && i.source === 'FD Interest'))
          )
          .reduce((s, i) => s + i.netAmount, 0);
        byFy[fy.fyId] = amt;
        fyTotals[fy.fyId] += amt;
        rowTotal += amt;
      }
      grandTotal += rowTotal;
      return {
        source,
        byFy,
        total: rowTotal,
        color: getIncomeCategoryColor(source, incomeCategories),
      };
    });

    rows.sort((a, b) => b.total - a.total);
    return { rows, fyTotals, grandTotal };
  }, [allFyIncomes, sortedFinancialYears, incomeCategories]);

  // Multi-FY Society Expenses by Category (when viewing All FYs)
  const multiFyExpenseMatrix = useMemo(() => {
    const categories = new Set<string>();
    for (const exp of allFyExpenses) categories.add(exp.category);
    const fyTotals: Record<string, number> = {};
    for (const fy of sortedFinancialYears) fyTotals[fy.fyId] = 0;

    let grandTotal = 0;
    const rows = Array.from(categories).map((category) => {
      const byFy: Record<string, number> = {};
      let rowTotal = 0;
      for (const fy of sortedFinancialYears) {
        const amt = allFyExpenses
          .filter((e) => e.financialYearId === fy.fyId && e.category === category)
          .reduce((s, e) => s + e.amount, 0);
        byFy[fy.fyId] = amt;
        fyTotals[fy.fyId] += amt;
        rowTotal += amt;
      }
      grandTotal += rowTotal;
      return {
        category,
        byFy,
        total: rowTotal,
        color: getCategoryColor(category, expenseCategories),
      };
    });

    rows.sort((a, b) => b.total - a.total);
    return { rows, fyTotals, grandTotal };
  }, [allFyExpenses, sortedFinancialYears, expenseCategories]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!activeFy && allFinancialYears.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto my-8">
        <CalendarRange className="w-8 h-8 text-emerald-700 mx-auto" />
        <h2 className="mt-4 text-lg font-semibold text-slate-900">
          No financial years configured yet
        </h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          {isActualAdmin
            ? 'Open your first April 1 – March 31 financial year in Society Setup to start tracking society income and expenses.'
            : 'Your society committee has not opened a financial year ledger yet. Once opened, monthly society income and expense reports will appear here.'}
        </p>
        {isActualAdmin && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onNavigateAdmin}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create First Financial Year
            </button>
          </div>
        )}
      </div>
    );
  }

  const handleExportSinglePdf = () => {
    if (!activeFy) return;
    setExportingPdf(true);
    try {
      const fileName = exportDashboardPdf({
        activeFy,
        sortedFinancialYears,
        totalSpent,
        expenseCount: expenses.length,
        annualBudget,
        budgetUtilization,
        monthlyBudgetTarget,
        totalSocietyIncome,
        incomeCount: incomes.length,
        netCashflow,
        incomeScope: incomeListScope,
        expenseScope: expenseListScope,
        incomeRows: incomeCategoryBreakdown.map((item) => ({
          label: item.source,
          count: item.count,
          share: item.share,
          amount: item.amount,
          color: item.color,
        })),
        expenseRows: categoryBreakdown.map((item) => ({
          label: item.category,
          count: item.count,
          share: item.share,
          amount: item.amount,
          color: item.color,
        })),
        multiFyIncome: {
          rows: multiFyIncomeMatrix.rows.map((r) => ({
            label: r.source,
            byFy: r.byFy,
            total: r.total,
            color: r.color,
          })),
          fyTotals: multiFyIncomeMatrix.fyTotals,
          grandTotal: multiFyIncomeMatrix.grandTotal,
        },
        multiFyExpense: {
          rows: multiFyExpenseMatrix.rows.map((r) => ({
            label: r.category,
            byFy: r.byFy,
            total: r.total,
            color: r.color,
          })),
          fyTotals: multiFyExpenseMatrix.fyTotals,
          grandTotal: multiFyExpenseMatrix.grandTotal,
        },
        monthlyChartData: monthlyChartData.map((m) => ({
          month: m.month,
          fullLabel: m.fullLabel,
          expense: m.expense,
        })),
      });
      onNotify('success', `Exported full dashboard to ${fileName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to export dashboard PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dashboard Quick Action Bar: Full Screen Data View + One-Click Single-Page PDF Export */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {isFullScreen && (
            <div className="flex items-center gap-2 pr-3 border-r border-slate-200">
              <Building2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="text-sm font-bold text-slate-900 whitespace-nowrap">
                Shyam Gopika Residency
              </span>
            </div>
          )}

          {isFullScreen && allFinancialYears.length > 0 ? (
            <div className="flex items-center gap-2">
              <select
                aria-label="Select Financial Year"
                value={activeFy?.fyId ?? ''}
                onChange={(e) => onSelectFy(e.target.value)}
                className="px-2.5 py-1 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-emerald-700"
              >
                {allFinancialYears.map((fy) => (
                  <option key={fy.fyId} value={fy.fyId}>
                    {fy.label} {fy.status === 'closed' ? '(Closed)' : ''}
                  </option>
                ))}
              </select>
              {activeFy && (
                <span className="text-xs font-mono text-slate-500 hidden sm:inline">
                  {formatDisplayDate(activeFy.startDate)} – {formatDisplayDate(activeFy.endDate)}
                </span>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-600 truncate">
              <span className="font-semibold text-slate-900">{activeFy?.label}</span>
              {activeFy && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-slate-300">
                    ·
                  </span>
                  <span className="font-mono text-slate-500">
                    {formatDisplayDate(activeFy.startDate)} – {formatDisplayDate(activeFy.endDate)}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleFullScreen}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {isFullScreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                Exit Full Screen
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                Full Screen
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportSinglePdf}
            disabled={!activeFy || exportingPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            {exportingPdf ? 'Exporting...' : 'Export PDF'}
          </button>
        </div>
      </div>

      {/* Top 3-KPI Ledger Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            Total Expenses · {activeFy?.label}
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatINR(totalSpent)}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
            <span className="font-mono tabular-nums">{expenses.length} vouchers</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                budgetUtilization > 100
                  ? 'text-red-700 font-medium'
                  : budgetUtilization > 85
                    ? 'text-amber-700 font-medium'
                    : 'text-emerald-700 font-medium'
              }
            >
              {annualBudget > 0 ? `${budgetUtilization}% of budget` : 'No budget set'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              Society Income · {activeFy?.label}
            </span>
            {canViewLedgers && (
              <button
                type="button"
                onClick={onNavigateIncome}
                className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
              >
                Ledger
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {formatINR(totalSocietyIncome)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">{incomes.length}</span>{' '}
            {incomes.length === 1 ? 'credit' : 'credits'} ·{' '}
            {incomeCategoryBreakdown.filter((c) => c.count > 0).length} active{' '}
            {incomeCategoryBreakdown.filter((c) => c.count > 0).length === 1
              ? 'source'
              : 'sources'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">
            {netCashflow >= 0 ? 'Net Account Surplus' : 'Net Account Deficit'}
          </div>
          <div
            className={`mt-2 text-2xl font-semibold font-mono tabular-nums ${
              netCashflow >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {netCashflow < 0 ? `−${formatINR(Math.abs(netCashflow))}` : formatINR(netCashflow)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            Society income minus total expenses
          </div>
        </div>
      </div>

      {/* Financial Year-wise Category List Row: Society Income (Left) + Society Expenses (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left Widget: Society Income by Category (List-wise with Total) */}
        <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Society Income by Category
                {incomeListScope === 'active' && activeFy ? ` · ${activeFy.label}` : ' · All Financial Years'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Category-wise society income breakdown and total
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {sortedFinancialYears.length > 1 && (
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md text-xs">
                  <button
                    type="button"
                    onClick={() => setIncomeListScope('active')}
                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                      incomeListScope === 'active'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {activeFy?.label ?? 'Active FY'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncomeListScope('all')}
                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                      incomeListScope === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Year-wise
                  </button>
                </div>
              )}
              {canViewLedgers && (
                <button
                  type="button"
                  onClick={onNavigateIncome}
                  className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
                >
                  Ledger
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {incomeListScope === 'all' && sortedFinancialYears.length > 1 ? (
            <div className="flex-1 overflow-x-auto flex flex-col justify-between">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">Income Category</th>
                    {sortedFinancialYears.map((fy) => (
                      <th key={fy.fyId} className="py-2.5 px-3 text-right whitespace-nowrap">
                        {fy.label}
                      </th>
                    ))}
                    <th className="py-2.5 px-5 text-right whitespace-nowrap">Total (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {multiFyIncomeMatrix.rows.map((row) => (
                    <tr key={row.source} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-medium text-slate-800 whitespace-nowrap">
                        <span className="inline-flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          {row.source}
                        </span>
                      </td>
                      {sortedFinancialYears.map((fy) => (
                        <td
                          key={fy.fyId}
                          className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap"
                        >
                          {formatINR(row.byFy[fy.fyId] ?? 0)}
                        </td>
                      ))}
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                        {formatINR(row.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50/80 text-sm">
                    <td className="py-3 px-5 font-semibold text-slate-900">Total Society Income</td>
                    {sortedFinancialYears.map((fy) => (
                      <td
                        key={fy.fyId}
                        className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-800 whitespace-nowrap"
                      >
                        {formatINR(multiFyIncomeMatrix.fyTotals[fy.fyId] ?? 0)}
                      </td>
                    ))}
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                      {formatINR(multiFyIncomeMatrix.grandTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : incomes.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 px-6 text-center">
              <Landmark className="w-6 h-6 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">
                No society income recorded for {activeFy?.label ?? 'this financial year'}
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-x-auto flex flex-col justify-between">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">Income Category</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Entries</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Share</th>
                    <th className="py-2.5 px-5 text-right whitespace-nowrap">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {incomeCategoryBreakdown.map((item) => (
                    <tr key={item.source} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-medium text-slate-800">
                        <span className="inline-flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          {item.source}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600">
                        {item.count}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-500">
                        {item.share.toFixed(1)}%
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                        {formatINR(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50/80 text-sm">
                    <td className="py-3 px-5 font-semibold text-slate-900">
                      Total Society Income
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-700">
                      {incomes.length}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-600">
                      100%
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                      {formatINR(totalSocietyIncome)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Right Widget: Financial Year-wise Expenses by Category (List-wise with Total) */}
        <div className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Expenses by Category
                {expenseListScope === 'active' && activeFy ? ` · ${activeFy.label}` : ' · All Financial Years'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Financial year-wise expense breakdown by category and total
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {sortedFinancialYears.length > 1 && (
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md text-xs">
                  <button
                    type="button"
                    onClick={() => setExpenseListScope('active')}
                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                      expenseListScope === 'active'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {activeFy?.label ?? 'Active FY'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExpenseListScope('all')}
                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                      expenseListScope === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Year-wise
                  </button>
                </div>
              )}
              {canViewLedgers && (
                <button
                  type="button"
                  onClick={onNavigateExpenses}
                  className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
                >
                  Ledger
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {expenseListScope === 'all' && sortedFinancialYears.length > 1 ? (
            multiFyExpenseMatrix.rows.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 px-6 text-center">
                <Receipt className="w-6 h-6 text-slate-300" />
                <p className="mt-2 text-sm text-slate-500">
                  No expenses logged across financial years yet
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-x-auto flex flex-col justify-between">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-5">Expense Category</th>
                      {sortedFinancialYears.map((fy) => (
                        <th key={fy.fyId} className="py-2.5 px-3 text-right whitespace-nowrap">
                          {fy.label}
                        </th>
                      ))}
                      <th className="py-2.5 px-5 text-right whitespace-nowrap">Total (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {multiFyExpenseMatrix.rows.map((row) => (
                      <tr key={row.category} className="hover:bg-slate-50/70">
                        <td className="py-3 px-5 font-medium text-slate-800 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2.5">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: row.color }}
                            />
                            {row.category}
                          </span>
                        </td>
                        {sortedFinancialYears.map((fy) => (
                          <td
                            key={fy.fyId}
                            className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap"
                          >
                            {formatINR(row.byFy[fy.fyId] ?? 0)}
                          </td>
                        ))}
                        <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatINR(row.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50/80 text-sm">
                      <td className="py-3 px-5 font-semibold text-slate-900">
                        Total Expenses
                      </td>
                      {sortedFinancialYears.map((fy) => (
                        <td
                          key={fy.fyId}
                          className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-800 whitespace-nowrap"
                        >
                          {formatINR(multiFyExpenseMatrix.fyTotals[fy.fyId] ?? 0)}
                        </td>
                      ))}
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {formatINR(multiFyExpenseMatrix.grandTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          ) : categoryBreakdown.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 px-6 text-center">
              <Receipt className="w-6 h-6 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">
                No expenses recorded for {activeFy?.label ?? 'this financial year'}
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-x-auto flex flex-col justify-between">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">Expense Category</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Vouchers</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Share</th>
                    <th className="py-2.5 px-5 text-right whitespace-nowrap">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {categoryBreakdown.map((item) => (
                    <tr key={item.category} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-medium text-slate-800">
                        <span className="inline-flex items-center gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: item.color }}
                          />
                          {item.category}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-600">
                        {item.count}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-slate-500">
                        {item.share.toFixed(1)}%
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50/80 text-sm">
                    <td className="py-3 px-5 font-semibold text-slate-900">
                      Total Expenses
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-700">
                      {expenses.length}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs font-semibold text-slate-600">
                      100%
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {formatINR(totalSpent)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Chart Row: Full-width Monthly Society Expenses */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Society Expenses · {activeFy?.label}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              1 April {activeFy?.startDate.slice(0, 4)} to 31 March {activeFy?.endDate.slice(0, 4)}
              {canViewLedgers ? ' · Click any month bar to inspect itemized expenses' : ''}
            </p>
          </div>
          {canAddExpense && (
            <button
              type="button"
              onClick={onOpenNewExpense}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Expense
            </button>
          )}
        </div>

        <div className="mt-5 h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={monthlyChartData}
              margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 12, fill: '#475569' }}
                axisLine={{ stroke: '#cbd5e1' }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={formatCompactINR}
                tick={{ fontSize: 11, fill: '#64748b', fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
                width={62}
              />
              <Tooltip
                formatter={(value) => [formatINR(Number(value ?? 0)), 'Monthly Spend']}
                labelFormatter={(_, payload) =>
                  String(payload?.[0]?.payload?.fullLabel ?? '')
                }
                contentStyle={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  fontSize: '12px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.06)',
                }}
              />
              {monthlyBudgetTarget > 0 && (
                <ReferenceLine
                  y={monthlyBudgetTarget}
                  stroke="#b45309"
                  strokeDasharray="4 4"
                  label={{
                    value: `Monthly Budget ${formatCompactINR(monthlyBudgetTarget)}`,
                    position: 'insideTopRight',
                    fill: '#b45309',
                    fontSize: 11,
                  }}
                />
              )}
              <Bar
                dataKey="expense"
                name="Monthly Expense"
                fill="#047857"
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
                className={canViewLedgers ? 'cursor-pointer' : undefined}
                onClick={
                  canViewLedgers
                    ? (entry) => {
                        const idx = (entry?.payload as { fyMonthIndex?: number } | undefined)
                          ?.fyMonthIndex;
                        if (typeof idx === 'number') {
                          onDrilldownMonth(idx);
                        }
                      }
                    : undefined
                }
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
