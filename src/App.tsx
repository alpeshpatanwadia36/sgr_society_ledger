/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  BarChart3,
  Building2,
  CalendarRange,
  CheckCircle2,
  Eye,
  Landmark,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  authorizeAndProvisionUser,
  normalizeEmail,
} from './services/societyService';
import type {
  AppView,
  ExpenseCategoryItem,
  FinancialYear,
  IncomeCategoryItem,
  MemberInvite,
  MemberProfile,
  SocietyExpense,
  SocietyIncome,
  ToastMessage,
  UserRole,
} from './types/society';
import { formatDisplayDate, getCurrentFyId } from './utils/financialYear';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DashboardOverview } from './components/DashboardOverview';
import { ExpenseLedgerView } from './components/ExpenseLedgerView';
import { IncomeLedgerView } from './components/IncomeLedgerView';
import { AdminManagementView } from './components/AdminManagementView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

function SocietyLedgerApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [resolvedRole, setResolvedRole] = useState<UserRole>('member');
  const [memberProfile, setMemberProfile] = useState<MemberProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);

  // Admin can preview Member experience without losing real admin authority
  const [previewMemberMode, setPreviewMemberMode] = useState(false);
  const isActualAdmin = resolvedRole === 'admin';
  const isTreasurer = resolvedRole === 'treasurer';
  const isAdminView = isActualAdmin && !previewMemberMode;
  const canAddExpense = isAdminView || (!previewMemberMode && isTreasurer);
  const canViewLedgers = isAdminView || (!previewMemberMode && isTreasurer);

  // Navigation & Global FY State
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [adminTab, setAdminTab] = useState<'members' | 'fy' | 'categories' | 'incomeCategories'>('members');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeFyId, setActiveFyId] = useState<string>(getCurrentFyId());
  const [expenseMonthFilter, setExpenseMonthFilter] = useState<number | 'all'>('all');

  // Top-bar quick actions & Full-screen dashboard mode
  const [openExpenseModal, setOpenExpenseModal] = useState(false);
  const [openIncomeModal, setOpenIncomeModal] = useState(false);
  const [isDashboardFullScreen, setIsDashboardFullScreen] = useState(false);

  // Firestore Collections State
  const [financialYears, setFinancialYears] = useState<FinancialYear[]>([]);
  const [allExpenses, setAllExpenses] = useState<SocietyExpense[]>([]);
  const [allIncomes, setAllIncomes] = useState<SocietyIncome[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategoryItem[]>([]);
  const [incomeCategories, setIncomeCategories] = useState<IncomeCategoryItem[]>([]);
  const [memberInvites, setMemberInvites] = useState<MemberInvite[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  // Toast Notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // 1. Auth Listener & Strict Email-Allowlist Authorization (Zero Public Registration)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setMemberProfile(null);
        setResolvedRole('member');
        setAccessDenied(false);
        setProfileLoading(false);
        return;
      }

      setProfileLoading(true);
      setAccessDenied(false);
      try {
        const result = await authorizeAndProvisionUser(firebaseUser);
        if (!result.authorized || !result.profile) {
          setAccessDenied(true);
          setMemberProfile(null);
          setResolvedRole('member');
        } else {
          setAccessDenied(false);
          setResolvedRole(result.role);
          setMemberProfile(result.profile);
        }
      } catch (err) {
        console.error('Authorization error:', err);
        setAccessDenied(true);
        setMemberProfile(null);
      } finally {
        setProfileLoading(false);
      }
    });

    return unsub;
  }, []);

  // 2. Live Financial Years & Expenses Listeners (gated on authorized session)
  const uid = user?.uid ?? null;
  const userEmailLower = user?.email ? normalizeEmail(user.email) : null;
  const isAuthorized = Boolean(memberProfile && !accessDenied);

  useEffect(() => {
    if (!authReady || !uid || !isAuthorized) return;

    setDataLoading(true);
    const fyQuery = query(
      collection(db, 'financialYears'),
      where('status', 'in', ['open', 'closed']),
      limit(30)
    );
    const unsubFy = onSnapshot(
      fyQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as FinancialYear)
          .sort((a, b) => b.startDate.localeCompare(a.startDate));
        setFinancialYears(list);
        setActiveFyId((prev) => {
          if (list.some((f) => f.fyId === prev)) return prev;
          return list[0]?.fyId ?? getCurrentFyId();
        });
        setDataLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'financialYears')
    );

    const expQuery = query(
      collection(db, 'expenses'),
      where('fyMonthIndex', '>=', 1),
      where('fyMonthIndex', '<=', 12),
      limit(400)
    );
    const unsubExp = onSnapshot(
      expQuery,
      (snap) => {
        setAllExpenses(snap.docs.map((d) => d.data() as SocietyExpense));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'expenses')
    );

    const catQuery = query(
      collection(db, 'expenseCategories'),
      where('isActive', 'in', [true, false]),
      limit(100)
    );
    const unsubCat = onSnapshot(
      catQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as ExpenseCategoryItem)
          .sort((a, b) => a.name.localeCompare(b.name));
        setExpenseCategories(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'expenseCategories')
    );

    const incCatQuery = query(
      collection(db, 'incomeCategories'),
      where('isActive', 'in', [true, false]),
      limit(100)
    );
    const unsubIncCat = onSnapshot(
      incCatQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as IncomeCategoryItem)
          .sort((a, b) => a.name.localeCompare(b.name));
        setIncomeCategories(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'incomeCategories')
    );

    const incQuery = query(
      collection(db, 'societyIncomes'),
      where('fyMonthIndex', '>=', 1),
      where('fyMonthIndex', '<=', 12),
      limit(400)
    );
    const unsubInc = onSnapshot(
      incQuery,
      (snap) => {
        setAllIncomes(snap.docs.map((d) => d.data() as SocietyIncome));
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'societyIncomes')
    );

    return () => {
      unsubFy();
      unsubExp();
      unsubCat();
      unsubIncCat();
      unsubInc();
    };
  }, [authReady, uid, isAuthorized]);

  // 3. Admin Member Allowlist Listener
  useEffect(() => {
    if (!authReady || !uid || !isAuthorized || !isActualAdmin) return;

    const invitesQuery = query(collection(db, 'memberInvites'), limit(300));
    const unsubInvites = onSnapshot(
      invitesQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as MemberInvite)
          .sort((a, b) => a.flatNumber.localeCompare(b.flatNumber));
        setMemberInvites(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'memberInvites')
    );

    return () => {
      unsubInvites();
    };
  }, [authReady, uid, isAuthorized, isActualAdmin]);

  // Redirect away from restricted tabs based on role or Member Preview toggle
  useEffect(() => {
    if (!isAdminView && activeView === 'admin') {
      setActiveView('overview');
    } else if (!canViewLedgers && (activeView === 'expenses' || activeView === 'income')) {
      setActiveView('overview');
    }
    if (activeView !== 'overview' && isDashboardFullScreen) {
      setIsDashboardFullScreen(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  }, [isAdminView, canViewLedgers, activeView, isDashboardFullScreen]);

  // Allow Escape key or native fullscreen exit to restore normal layout
  useEffect(() => {
    if (!isDashboardFullScreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsDashboardFullScreen(false);
      }
    };
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsDashboardFullScreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [isDashboardFullScreen]);

  const handleToggleDashboardFullScreen = useCallback(() => {
    setIsDashboardFullScreen((prev) => {
      const next = !prev;
      if (next) {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      return next;
    });
  }, []);

  const activeFy = useMemo(
    () => financialYears.find((f) => f.fyId === activeFyId) ?? null,
    [financialYears, activeFyId]
  );

  const activeFyExpenses = useMemo(
    () => allExpenses.filter((e) => e.financialYearId === activeFyId),
    [allExpenses, activeFyId]
  );

  const activeFyIncomes = useMemo(
    () => allIncomes.filter((i) => i.financialYearId === activeFyId),
    [allIncomes, activeFyId]
  );

  const handleDrilldownMonth = (fyMonthIndex: number) => {
    if (!canViewLedgers) return;
    setExpenseMonthFilter(fyMonthIndex);
    setActiveView('expenses');
  };

  // Loading state while auth / authorization checks run
  if (!authReady || (user && profileLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <div className="w-4 h-4 rounded-full border-2 border-emerald-700 border-t-transparent animate-spin" />
          <span>Verifying society access...</span>
        </div>
      </div>
    );
  }

  // Auth Gate or Strict Access Denied screen (no self-registration)
  if (!user || accessDenied || !memberProfile) {
    return <AuthGate user={user} accessDenied={Boolean(user && accessDenied)} />;
  }

  const navItems: {
    id: AppView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    requiresLedgerAccess?: boolean;
    adminOnly?: boolean;
  }[] = [
    { id: 'overview', label: 'Reports & Analytics', icon: BarChart3 },
    { id: 'expenses', label: 'Expense Ledger', icon: Receipt, requiresLedgerAccess: true },
    { id: 'income', label: 'Society Income', icon: Landmark, requiresLedgerAccess: true },
    { id: 'admin', label: 'Society Setup', icon: Settings2, adminOnly: true },
  ];

  const visibleNav = navItems.filter((item) => {
    if (item.adminOnly && !isAdminView) return false;
    if (item.requiresLedgerAccess && !canViewLedgers) return false;
    return true;
  });

  const viewTitles: Record<AppView, string> = {
    overview: 'Reports & Analytics',
    expenses: 'Society Expense Ledger',
    income: 'Society Income',
    admin: 'Society Setup & Authorized Access',
  };

  const fullScreenActive = isDashboardFullScreen && activeView === 'overview';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {!fullScreenActive && mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (256px) */}
      {!fullScreenActive && (
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Building2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <span className="text-sm font-bold tracking-tight text-slate-900 truncate">
              Shyam Gopika Residency
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Financial Year Switcher (Apr 1 – Mar 31) */}
        <div className="p-4 border-b border-slate-200">
          <label
            htmlFor="fy-switcher"
            className="flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2"
          >
            <CalendarRange className="w-3.5 h-3.5 text-emerald-700" />
            Financial Year (1 Apr – 31 Mar)
          </label>
          <select
            id="fy-switcher"
            value={activeFyId}
            onChange={(e) => {
              setActiveFyId(e.target.value);
              setExpenseMonthFilter('all');
            }}
            disabled={financialYears.length === 0}
            className="w-full px-3 py-2 text-sm font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-emerald-700"
          >
            {financialYears.length === 0 ? (
              <option value={activeFyId}>No FY Configured</option>
            ) : (
              financialYears.map((fy) => (
                <option key={fy.fyId} value={fy.fyId}>
                  {fy.label} {fy.status === 'closed' ? '(Closed)' : ''}
                </option>
              ))
            )}
          </select>
          {activeFy && (
            <p className="mt-1.5 text-[11px] font-mono text-slate-500">
              {formatDisplayDate(activeFy.startDate)} – {formatDisplayDate(activeFy.endDate)}
            </p>
          )}
        </div>

        {/* Workspace Navigation Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Admin Role View Preview Switcher */}
        {isActualAdmin && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70">
            <button
              type="button"
              onClick={() => setPreviewMemberMode((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-xs font-medium text-slate-700 hover:text-emerald-800 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-emerald-700" />
                {previewMemberMode ? 'Exit Member Preview' : 'Preview Member View'}
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                {previewMemberMode ? 'Member' : 'Admin'}
              </span>
            </button>
          </div>
        )}

        {/* Authenticated Resident Footer */}
        <div className="p-4 border-t border-slate-200">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">
                {memberProfile.fullName}
              </div>
              <div className="text-xs text-slate-500 truncate mt-0.5">
                Flat {memberProfile.flatNumber} ·{' '}
                <span
                  className={
                    isActualAdmin
                      ? 'text-emerald-700 font-medium'
                      : isTreasurer
                        ? 'text-sky-700 font-medium'
                        : 'text-slate-600 font-medium'
                  }
                >
                  {isActualAdmin ? 'Admin' : isTreasurer ? 'Treasurer' : 'Member'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => signOut(auth)}
              title="Sign out"
              className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Breadcrumb Header */}
        {!fullScreenActive && (
        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                {activeFy?.label ?? 'Financial Ledger'}
              </span>
              <span aria-hidden="true" className="text-slate-300 hidden sm:inline">
                /
              </span>
              <h1 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                {viewTitles[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="compact" />

            {previewMemberMode && (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
                <ShieldCheck className="w-3.5 h-3.5" />
                Viewing as Society Member
              </span>
            )}

            {canAddExpense && activeFy && (
              <button
                type="button"
                onClick={() => {
                  if (isAdminView && activeView === 'income') {
                    setOpenIncomeModal(true);
                  } else {
                    setActiveView('expenses');
                    setOpenExpenseModal(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {isAdminView && activeView === 'income' ? 'Record Income' : 'Record Expense'}
              </button>
            )}
          </div>
        </header>
        )}

        {/* Main Scrollable Viewport */}
        <main
          className={`flex-1 w-full mx-auto ${
            fullScreenActive ? 'p-4 sm:p-6 max-w-none' : 'p-4 sm:p-8 max-w-7xl'
          }`}
        >
          {activeView === 'overview' && (
            <DashboardOverview
              activeFy={activeFy}
              allFinancialYears={financialYears}
              expenses={activeFyExpenses}
              allFyExpenses={allExpenses}
              incomes={activeFyIncomes}
              allFyIncomes={allIncomes}
              expenseCategories={expenseCategories}
              incomeCategories={incomeCategories}
              isAdminView={isAdminView}
              isActualAdmin={isActualAdmin}
              canAddExpense={canAddExpense}
              canViewLedgers={canViewLedgers}
              isFullScreen={fullScreenActive}
              loading={dataLoading}
              onToggleFullScreen={handleToggleDashboardFullScreen}
              onSelectFy={(fyId) => {
                setActiveFyId(fyId);
                setExpenseMonthFilter('all');
              }}
              onNavigateAdmin={() => {
                setAdminTab('fy');
                setActiveView('admin');
              }}
              onOpenNewExpense={() => {
                setActiveView('expenses');
                setOpenExpenseModal(true);
              }}
              onDrilldownMonth={handleDrilldownMonth}
              onNavigateIncome={() => setActiveView('income')}
              onNavigateExpenses={() => setActiveView('expenses')}
              onNotify={notify}
            />
          )}

          {activeView === 'expenses' && canViewLedgers && (
            <ExpenseLedgerView
              activeFy={activeFy}
              expenses={activeFyExpenses}
              expenseCategories={expenseCategories}
              isAdminView={isAdminView}
              canAddExpense={canAddExpense}
              currentUid={user.uid}
              selectedMonthFilter={expenseMonthFilter}
              onMonthFilterChange={setExpenseMonthFilter}
              externalModalOpen={openExpenseModal}
              onCloseExternalModal={() => setOpenExpenseModal(false)}
              onManageCategories={() => {
                setAdminTab('categories');
                setActiveView('admin');
              }}
              onNotify={notify}
            />
          )}

          {activeView === 'income' && canViewLedgers && (
            <IncomeLedgerView
              activeFy={activeFy}
              incomes={activeFyIncomes}
              incomeCategories={incomeCategories}
              isAdminView={isAdminView}
              currentUid={user.uid}
              externalModalOpen={openIncomeModal}
              onCloseExternalModal={() => setOpenIncomeModal(false)}
              onManageCategories={() => {
                setAdminTab('incomeCategories');
                setActiveView('admin');
              }}
              onNotify={notify}
            />
          )}

          {activeView === 'admin' && isAdminView && (
            <AdminManagementView
              currentUid={user.uid}
              currentEmail={user.email ?? ''}
              activeTab={adminTab}
              onTabChange={setAdminTab}
              financialYears={financialYears}
              memberInvites={memberInvites}
              expenseCategories={expenseCategories}
              incomeCategories={incomeCategories}
              allExpenses={allExpenses}
              allIncomes={allIncomes}
              onSelectFy={(fyId) => {
                setActiveFyId(fyId);
                setExpenseMonthFilter('all');
                setActiveView('overview');
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-5 right-5 z-50 space-y-2 max-w-sm w-full px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 px-4 py-3 rounded-lg border text-xs font-medium shadow-sm ${
                t.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : t.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-white border-slate-200 text-slate-800'
              }`}
            >
              {t.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              )}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SocietyLedgerApp />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
