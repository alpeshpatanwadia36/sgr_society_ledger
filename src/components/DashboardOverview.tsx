import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, CalendarRange, Plus, Receipt } from 'lucide-react';
import {
  getCategoryColor,
  type ExpenseCategory,
  type ExpenseCategoryItem,
  type FinancialYear,
  type SocietyExpense,
  type SocietyIncome,
} from '../types/society';
import {
  formatCompactINR,
  formatINR,
  getFiscalMonthsForFy,
} from '../utils/financialYear';

interface DashboardOverviewProps {
  activeFy: FinancialYear | null;
  allFinancialYears: FinancialYear[];
  expenses: SocietyExpense[];
  allFyExpenses: SocietyExpense[];
  incomes: SocietyIncome[];
  expenseCategories: ExpenseCategoryItem[];
  isAdminView: boolean;
  isActualAdmin: boolean;
  loading: boolean;
  onNavigateAdmin: () => void;
  onOpenNewExpense: () => void;
  onDrilldownMonth: (fyMonthIndex: number) => void;
  onNavigateIncome: () => void;
}

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
  activeFy,
  allFinancialYears,
  expenses,
  allFyExpenses,
  incomes,
  expenseCategories,
  isAdminView,
  isActualAdmin,
  loading,
  onNavigateAdmin,
  onOpenNewExpense,
  onDrilldownMonth,
  onNavigateIncome,
}) => {
  const fyId = activeFy?.fyId ?? 'FY2026-27';
  const fiscalMonths = useMemo(() => getFiscalMonthsForFy(fyId), [fyId]);

  const totalSpent = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount, 0),
    [expenses]
  );

  const activeMonthsCount = useMemo(() => {
    const monthsWithSpend = new Set(expenses.map((e) => e.fyMonthIndex));
    return Math.max(monthsWithSpend.size, 1);
  }, [expenses]);

  const monthlyAvgSpend = totalSpent / activeMonthsCount;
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

  // Category aggregation
  const categoryBreakdown = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const exp of expenses) {
      map.set(exp.category, (map.get(exp.category) ?? 0) + exp.amount);
    }
    return Array.from(map.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        share: totalSpent > 0 ? (amount / totalSpent) * 100 : 0,
        color: getCategoryColor(category, expenseCategories),
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [expenses, totalSpent, expenseCategories]);

  // Year-over-Year comparison across all FYs
  const yoyComparison = useMemo(() => {
    return [...allFinancialYears]
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((fy) => {
        const fySpend = allFyExpenses
          .filter((e) => e.financialYearId === fy.fyId)
          .reduce((s, e) => s + e.amount, 0);
        return {
          fyId: fy.fyId,
          label: fy.label,
          budget: fy.annualBudget,
          spent: fySpend,
        };
      });
  }, [allFinancialYears, allFyExpenses]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
          <div className="lg:col-span-4 h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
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

  return (
    <div className="space-y-6">
      {/* Top 4-KPI Ledger Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
          <div className="text-xs font-medium text-slate-500">
            Monthly Avg Spend (Apr–Mar)
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {formatINR(monthlyAvgSpend)}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
            <span>Target</span>
            <span className="font-mono tabular-nums text-slate-700">
              {monthlyBudgetTarget > 0 ? `${formatINR(monthlyBudgetTarget)}/mo` : '—'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">
              Society Income · {activeFy?.label}
            </span>
            <button
              type="button"
              onClick={onNavigateIncome}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
            >
              Ledger
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-700">
            {formatINR(totalSocietyIncome)}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums">{incomes.length}</span> credits · FD, Maintenance &amp; Other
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

      {/* Primary Charts Row: Monthly Expense Bar Chart (8 cols) + Category Donut (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Monthly Society Expenses · {activeFy?.label}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                1 April {activeFy?.startDate.slice(0, 4)} to 31 March {activeFy?.endDate.slice(0, 4)} · Click any month bar to inspect itemized expenses
              </p>
            </div>
            {isAdminView && (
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
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const idx = (entry?.payload as { fyMonthIndex?: number } | undefined)
                      ?.fyMonthIndex;
                    if (typeof idx === 'number') {
                      onDrilldownMonth(idx);
                    }
                  }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Expense Share by Category
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Distribution across {categoryBreakdown.length} active categories
            </p>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <Receipt className="w-6 h-6 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">No expenses logged for this FY</p>
            </div>
          ) : (
            <>
              <div className="h-48 w-full mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={76}
                      paddingAngle={2}
                    >
                      {categoryBreakdown.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatINR(Number(value ?? 0))}
                      contentStyle={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-2 divide-y divide-slate-100 overflow-y-auto max-h-48">
                {categoryBreakdown.map((item) => (
                  <div
                    key={item.category}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-slate-700 truncate">{item.category}</span>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                      <span className="text-slate-900 font-medium">{formatINR(item.amount)}</span>
                      <span className="text-slate-500 w-10 text-right">
                        {item.share.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Secondary Analytics Row: Monthly Cashflow (Income vs Expenses) + Year-over-Year Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Cashflow: Income vs. Expenses
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Compare society income (FD, Annual Maintenance, Other) against monthly expenses across April – March
            </p>
          </div>

          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyChartData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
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
                  formatter={(value, name) => [
                    formatINR(Number(value ?? 0)),
                    String(name ?? ''),
                  ]}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  dataKey="income"
                  name="Society Income"
                  fill="#047857"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={20}
                />
                <Bar
                  dataKey="expense"
                  name="Society Expenses"
                  fill="#475569"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={20}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              Year-over-Year Budget vs. Actual
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Annual expenditure comparison across configured financial years
            </p>
          </div>

          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={yoyComparison}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="label"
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
                  formatter={(value, name) => [
                    formatINR(Number(value ?? 0)),
                    String(name ?? ''),
                  ]}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                <Bar
                  dataKey="spent"
                  name="Actual Spend"
                  fill="#047857"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={42}
                />
                <Line
                  type="monotone"
                  dataKey="budget"
                  name="Annual Budget"
                  stroke="#b45309"
                  strokeWidth={2}
                  dot={{ r: 4, fill: '#b45309' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
