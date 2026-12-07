import React, { useMemo, useState } from 'react';
import {
  Ban,
  CalendarRange,
  CheckCircle2,
  Edit3,
  Landmark,
  Lock,
  MailPlus,
  Plus,
  Tag,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  CATEGORY_COLOR_SWATCHES,
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  INCOME_SOURCE_COLORS,
  SCHEMA_LIMITS,
  SOCIETY_INCOME_SOURCES,
  type ExpenseCategoryItem,
  type FinancialYear,
  type IncomeCategoryItem,
  type MemberInvite,
  type SocietyExpense,
  type SocietyIncome,
  type UserRole,
} from '../types/society';
import {
  formatDisplayDate,
  formatINR,
  getCurrentStartYear,
} from '../utils/financialYear';
import {
  createFinancialYear,
  deleteExpenseCategory,
  deleteIncomeCategory,
  deleteMemberInvite,
  normalizeEmail,
  saveExpenseCategory,
  saveIncomeCategory,
  saveMemberInvite,
  setMemberInviteStatus,
  updateFinancialYear,
  updateMemberInviteRole,
} from '../services/societyService';

export type AdminSetupTab = 'members' | 'fy' | 'categories' | 'incomeCategories';

interface AdminManagementViewProps {
  currentUid: string;
  currentEmail: string;
  activeTab: AdminSetupTab;
  onTabChange: (tab: AdminSetupTab) => void;
  financialYears: FinancialYear[];
  memberInvites: MemberInvite[];
  expenseCategories: ExpenseCategoryItem[];
  incomeCategories: IncomeCategoryItem[];
  allExpenses: SocietyExpense[];
  allIncomes: SocietyIncome[];
  onSelectFy: (fyId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AdminManagementView: React.FC<AdminManagementViewProps> = ({
  currentUid,
  currentEmail,
  activeTab,
  onTabChange,
  financialYears,
  memberInvites,
  expenseCategories,
  incomeCategories,
  allExpenses,
  allIncomes,
  onSelectFy,
  onNotify,
}) => {
  const tab = activeTab;
  const setTab = onTabChange;

  // Financial Year Form
  const [newFyStartYear, setNewFyStartYear] = useState<number>(getCurrentStartYear());
  const [newFyBudget, setNewFyBudget] = useState('1800000');
  const [creatingFy, setCreatingFy] = useState(false);

  // Authorized Member Email (Allowlist) Form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteFullName, setInviteFullName] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteWing, setInviteWing] = useState('A');
  const [inviteFlatNumber, setInviteFlatNumber] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('member');
  const [savingInvite, setSavingInvite] = useState(false);

  // Expense Category Form
  const [editingCategory, setEditingCategory] = useState<ExpenseCategoryItem | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [categoryColor, setCategoryColor] = useState<string>(CATEGORY_COLOR_SWATCHES[0]);
  const [savingCategory, setSavingCategory] = useState(false);
  const [addingDefaults, setAddingDefaults] = useState(false);

  // Income Source Category Form
  const [editingIncomeCat, setEditingIncomeCat] = useState<IncomeCategoryItem | null>(null);
  const [incomeCatName, setIncomeCatName] = useState('');
  const [incomeCatColor, setIncomeCatColor] = useState<string>(CATEGORY_COLOR_SWATCHES[0]);
  const [savingIncomeCat, setSavingIncomeCat] = useState(false);
  const [addingDefaultIncomeCats, setAddingDefaultIncomeCats] = useState(false);

  const categoryUsageCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const exp of allExpenses) {
      map.set(exp.category, (map.get(exp.category) ?? 0) + 1);
    }
    return map;
  }, [allExpenses]);

  const incomeCategoryUsageCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const inc of allIncomes) {
      map.set(inc.source, (map.get(inc.source) ?? 0) + 1);
    }
    return map;
  }, [allIncomes]);

  const resetCategoryForm = () => {
    setEditingCategory(null);
    setCategoryName('');
    setCategoryColor(
      CATEGORY_COLOR_SWATCHES[expenseCategories.length % CATEGORY_COLOR_SWATCHES.length]
    );
  };

  const handleEditCategoryClick = (cat: ExpenseCategoryItem) => {
    setEditingCategory(cat);
    setCategoryName(cat.name);
    setCategoryColor(cat.color);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = categoryName.trim();
    if (trimmed.length < SCHEMA_LIMITS.categoryNameMin) {
      onNotify('error', 'Category name must be at least 2 characters.');
      return;
    }

    const duplicate = expenseCategories.find(
      (c) =>
        c.name.trim().toLowerCase() === trimmed.toLowerCase() &&
        c.categoryId !== editingCategory?.categoryId
    );
    if (duplicate) {
      onNotify('error', `A category named "${duplicate.name}" already exists.`);
      return;
    }

    setSavingCategory(true);
    try {
      const result = await saveExpenseCategory({
        categoryId: editingCategory?.categoryId,
        name: trimmed,
        color: categoryColor,
        isActive: editingCategory ? editingCategory.isActive : true,
        createdBy: currentUid,
        previousName: editingCategory?.name,
      });

      if (editingCategory) {
        onNotify(
          'success',
          result.expensesSynced > 0
            ? `Updated "${trimmed}" and synced ${result.expensesSynced} existing expense vouchers.`
            : `Updated expense category "${trimmed}".`
        );
      } else {
        onNotify('success', `Added expense category "${trimmed}".`);
      }
      resetCategoryForm();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save expense category.');
    } finally {
      setSavingCategory(false);
    }
  };

  const handleToggleCategoryActive = async (cat: ExpenseCategoryItem) => {
    try {
      await saveExpenseCategory({
        categoryId: cat.categoryId,
        name: cat.name,
        color: cat.color,
        isActive: !cat.isActive,
        createdBy: currentUid,
      });
      onNotify(
        'success',
        cat.isActive
          ? `Archived "${cat.name}" (hidden from new expenses; historical records preserved).`
          : `Activated "${cat.name}" for new expense entries.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update category status.');
    }
  };

  const handleDeleteCategory = async (cat: ExpenseCategoryItem) => {
    try {
      await deleteExpenseCategory(cat.categoryId);
      if (editingCategory?.categoryId === cat.categoryId) {
        resetCategoryForm();
      }
      onNotify('success', `Deleted category "${cat.name}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete category.');
    }
  };

  const handleLoadCommonCategories = async () => {
    setAddingDefaults(true);
    try {
      const existingNames = new Set(
        expenseCategories.map((c) => c.name.trim().toLowerCase())
      );
      let added = 0;
      for (const name of EXPENSE_CATEGORIES) {
        if (existingNames.has(name.toLowerCase())) continue;
        await saveExpenseCategory({
          name,
          color: CATEGORY_COLORS[name] ?? CATEGORY_COLOR_SWATCHES[added % CATEGORY_COLOR_SWATCHES.length],
          isActive: true,
          createdBy: currentUid,
        });
        added += 1;
      }
      onNotify(
        'success',
        added > 0
          ? `Added ${added} standard society expense categories.`
          : 'All standard categories are already configured.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add categories.');
    } finally {
      setAddingDefaults(false);
    }
  };

  // Income Source Category Handlers
  const resetIncomeCategoryForm = () => {
    setEditingIncomeCat(null);
    setIncomeCatName('');
    setIncomeCatColor(
      CATEGORY_COLOR_SWATCHES[incomeCategories.length % CATEGORY_COLOR_SWATCHES.length]
    );
  };

  const handleEditIncomeCategoryClick = (cat: IncomeCategoryItem) => {
    setEditingIncomeCat(cat);
    setIncomeCatName(cat.name);
    setIncomeCatColor(cat.color);
  };

  const handleSaveIncomeCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = incomeCatName.trim();
    if (trimmed.length < SCHEMA_LIMITS.categoryNameMin) {
      onNotify('error', 'Income source name must be at least 2 characters.');
      return;
    }

    const duplicate = incomeCategories.find(
      (c) =>
        c.name.trim().toLowerCase() === trimmed.toLowerCase() &&
        c.categoryId !== editingIncomeCat?.categoryId
    );
    if (duplicate) {
      onNotify('error', `An income source named "${duplicate.name}" already exists.`);
      return;
    }

    setSavingIncomeCat(true);
    try {
      const result = await saveIncomeCategory({
        categoryId: editingIncomeCat?.categoryId,
        name: trimmed,
        color: incomeCatColor,
        isActive: editingIncomeCat ? editingIncomeCat.isActive : true,
        createdBy: currentUid,
        previousName: editingIncomeCat?.name,
      });

      if (editingIncomeCat) {
        onNotify(
          'success',
          result.incomesSynced > 0
            ? `Updated "${trimmed}" and synced ${result.incomesSynced} existing income entries.`
            : `Updated income source category "${trimmed}".`
        );
      } else {
        onNotify('success', `Added income source category "${trimmed}".`);
      }
      resetIncomeCategoryForm();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Unable to save income source category.'
      );
    } finally {
      setSavingIncomeCat(false);
    }
  };

  const handleToggleIncomeCategoryActive = async (cat: IncomeCategoryItem) => {
    try {
      await saveIncomeCategory({
        categoryId: cat.categoryId,
        name: cat.name,
        color: cat.color,
        isActive: !cat.isActive,
        createdBy: currentUid,
      });
      onNotify(
        'success',
        cat.isActive
          ? `Archived "${cat.name}" (hidden from new income entries; historical records preserved).`
          : `Activated "${cat.name}" for new society income entries.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update income source status.');
    }
  };

  const handleDeleteIncomeCategory = async (cat: IncomeCategoryItem) => {
    try {
      await deleteIncomeCategory(cat.categoryId);
      if (editingIncomeCat?.categoryId === cat.categoryId) {
        resetIncomeCategoryForm();
      }
      onNotify('success', `Deleted income source "${cat.name}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to delete income source.');
    }
  };

  const handleLoadDefaultIncomeCategories = async () => {
    setAddingDefaultIncomeCats(true);
    try {
      const existingNames = new Set(
        incomeCategories.map((c) => c.name.trim().toLowerCase())
      );
      let added = 0;
      for (const name of SOCIETY_INCOME_SOURCES) {
        if (existingNames.has(name.toLowerCase())) continue;
        await saveIncomeCategory({
          name,
          color:
            INCOME_SOURCE_COLORS[name] ??
            CATEGORY_COLOR_SWATCHES[added % CATEGORY_COLOR_SWATCHES.length],
          isActive: true,
          createdBy: currentUid,
        });
        added += 1;
      }
      onNotify(
        'success',
        added > 0
          ? `Added ${added} standard society income sources.`
          : 'All standard income sources are already configured.'
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add income sources.');
    } finally {
      setAddingDefaultIncomeCats(false);
    }
  };

  const handleCreateFy = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingFy(true);
    try {
      const created = await createFinancialYear({
        startYear: Number(newFyStartYear),
        annualBudget: Number(newFyBudget),
        monthlyBaseFee: 0,
        createdBy: currentUid,
      });
      onSelectFy(created.fyId);
      onNotify(
        'success',
        `Opened ${created.label} (${formatDisplayDate(created.startDate)} – ${formatDisplayDate(created.endDate)}).`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to create financial year.');
    } finally {
      setCreatingFy(false);
    }
  };

  const handleToggleFyStatus = async (fy: FinancialYear) => {
    const nextStatus = fy.status === 'open' ? 'closed' : 'open';
    try {
      await updateFinancialYear(fy.fyId, { status: nextStatus });
      onNotify('success', `${fy.label} marked as ${nextStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update financial year.');
    }
  };

  const handleAddAuthorizedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedWing = inviteWing.trim().toUpperCase();
    const resolvedFlatNo = inviteFlatNumber.trim().toUpperCase();

    if (!inviteEmail.trim() || !inviteFullName.trim() || !resolvedWing || !resolvedFlatNo) {
      onNotify('error', 'Enter member Gmail, full name, wing, and flat number.');
      return;
    }

    setSavingInvite(true);
    try {
      const savedEmail = await saveMemberInvite({
        email: inviteEmail,
        fullName: inviteFullName,
        phone: invitePhone,
        flatId: '',
        wing: resolvedWing,
        flatNumber: resolvedFlatNo,
        role: inviteRole,
        invitedBy: currentUid,
      });

      setInviteEmail('');
      setInviteFullName('');
      setInvitePhone('');
      setInviteFlatNumber('');
      setInviteRole('member');
      onNotify(
        'success',
        `Authorized ${savedEmail} — they can now sign in with Google directly.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to authorize member email.');
    } finally {
      setSavingInvite(false);
    }
  };

  const handleToggleInviteStatus = async (invite: MemberInvite) => {
    const nextStatus = invite.status === 'active' ? 'revoked' : 'active';
    try {
      await setMemberInviteStatus(invite, nextStatus);
      onNotify(
        'success',
        nextStatus === 'active'
          ? `Restored login access for ${invite.email}.`
          : `Revoked login access for ${invite.email}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update access status.');
    }
  };

  const getRoleDisplayLabel = (role: UserRole): string => {
    if (role === 'admin') return 'Society Admin';
    if (role === 'treasurer') return 'Treasurer';
    return 'Society Member';
  };

  const handleChangeInviteRole = async (invite: MemberInvite, nextRole: UserRole) => {
    if (invite.role === nextRole) return;
    try {
      await updateMemberInviteRole(invite, nextRole, currentUid);
      onNotify('success', `${invite.email} updated to ${getRoleDisplayLabel(nextRole)}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  const handleDeleteInvite = async (invite: MemberInvite) => {
    try {
      await deleteMemberInvite(invite);
      onNotify('success', `Removed ${invite.email} from authorized login list.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to remove email.');
    }
  };

  const currentEmailLower = normalizeEmail(currentEmail);

  return (
    <div className="space-y-6">
      {/* Segmented Admin Tabs */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
        <button
          type="button"
          onClick={() => setTab('members')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'members'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Authorized Member Emails ({memberInvites.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('fy')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'fy' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <CalendarRange className="w-3.5 h-3.5" />
          Financial Years (Apr–Mar)
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'categories'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          Expense Categories ({expenseCategories.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('incomeCategories')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
            tab === 'incomeCategories'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Landmark className="w-3.5 h-3.5" />
          Income Sources ({incomeCategories.length})
        </button>
      </div>

      {/* TAB 1: AUTHORIZED MEMBER EMAILS (STRICT ALLOWLIST) */}
      {tab === 'members' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900">
              Add Authorized Member Email
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Only Gmail addresses added here can sign in to the app. Unauthorized Google accounts
              are automatically blocked with no public sign-up.
            </p>

            <form onSubmit={handleAddAuthorizedEmail} className="mt-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Member Gmail Address
                </label>
                <input
                  type="email"
                  required
                  maxLength={SCHEMA_LIMITS.emailMax}
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="resident@gmail.com"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Member Full Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={SCHEMA_LIMITS.fullNameMax}
                  value={inviteFullName}
                  onChange={(e) => setInviteFullName(e.target.value)}
                  placeholder="e.g., Rahul Sharma"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Wing</label>
                  <input
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.wingMax}
                    value={inviteWing}
                    onChange={(e) => setInviteWing(e.target.value)}
                    placeholder="A"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Flat No.</label>
                  <input
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.flatNumberMax}
                    value={inviteFlatNumber}
                    onChange={(e) => setInviteFlatNumber(e.target.value)}
                    placeholder="A-204"
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Access Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                >
                  <option value="member">Society Member (Dashboard Overview Only)</option>
                  <option value="treasurer">Treasurer (View Ledgers + Add Expenses Only)</option>
                  <option value="admin">Society Admin (Full Access)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone (Optional)
                </label>
                <input
                  type="tel"
                  maxLength={SCHEMA_LIMITS.phoneMax}
                  value={invitePhone}
                  onChange={(e) => setInvitePhone(e.target.value)}
                  placeholder="+91 98200..."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <button
                type="submit"
                disabled={savingInvite}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <MailPlus className="w-4 h-4" />
                {savingInvite ? 'Authorizing...' : 'Authorize Gmail Login'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Authorized Member Allowlist ({memberInvites.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Primary Admin (<span className="font-mono">{currentEmailLower}</span>) always has
                access. Add or revoke resident Gmail accounts below at any time.
              </p>
            </div>

            {memberInvites.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No member emails authorized yet. Add a resident&apos;s Gmail address on the left so
                they can sign in with Google and view society income and expense reports.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Authorized Resident & Gmail</th>
                      <th className="py-3 px-4 whitespace-nowrap">Flat</th>
                      <th className="py-3 px-4 whitespace-nowrap">Role & Login</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {memberInvites.map((inv) => {
                      const isSelf = inv.email === currentEmailLower;
                      return (
                        <tr key={inv.email} className="hover:bg-slate-50">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{inv.fullName}</div>
                            <div className="font-mono text-slate-600 mt-0.5">{inv.email}</div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-700">
                            Wing {inv.wing} · {inv.flatNumber}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium">
                              <span
                                className={
                                  inv.role === 'admin'
                                    ? 'text-emerald-700'
                                    : inv.role === 'treasurer'
                                      ? 'text-sky-700'
                                      : 'text-slate-700'
                                }
                              >
                                {getRoleDisplayLabel(inv.role)}
                              </span>
                              <span aria-hidden="true" className="mx-1.5 text-slate-300">
                                ·
                              </span>
                              <span
                                className={
                                  inv.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                                }
                              >
                                {inv.status === 'active' ? 'Allowed' : 'Revoked'}
                              </span>
                            </div>
                            <div className="text-slate-500 mt-0.5">
                              {inv.linkedUid ? 'Signed in with Google' : 'Awaiting first sign-in'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isSelf ? (
                              <span className="text-slate-400">Active Admin</span>
                            ) : (
                              <div className="inline-flex items-center gap-2">
                                <select
                                  aria-label={`Role for ${inv.email}`}
                                  value={inv.role}
                                  onChange={(e) =>
                                    handleChangeInviteRole(inv, e.target.value as UserRole)
                                  }
                                  className="px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 focus:outline-none focus:border-emerald-700 cursor-pointer"
                                >
                                  <option value="member">Member</option>
                                  <option value="treasurer">Treasurer</option>
                                  <option value="admin">Admin</option>
                                </select>

                                <button
                                  type="button"
                                  onClick={() => handleToggleInviteStatus(inv)}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded cursor-pointer ${
                                    inv.status === 'active'
                                      ? 'text-amber-700 hover:bg-amber-50'
                                      : 'text-emerald-700 hover:bg-emerald-50'
                                  }`}
                                >
                                  {inv.status === 'active' ? (
                                    <>
                                      <Ban className="w-3.5 h-3.5" />
                                      Revoke
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Restore
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteInvite(inv)}
                                  title="Delete authorized email"
                                  className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: FINANCIAL YEARS */}
      {tab === 'fy' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900">Open Financial Year</h2>
            <p className="mt-1 text-xs text-slate-500">
              Dates automatically lock to 1 April of the start year through 31 March of the next
              year.
            </p>

            <form onSubmit={handleCreateFy} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Start Year (April 1)
                </label>
                <input
                  type="number"
                  required
                  min={2020}
                  max={2040}
                  value={newFyStartYear}
                  onChange={(e) => setNewFyStartYear(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
                <p className="mt-1.5 text-xs font-mono text-emerald-700">
                  Period: 01 Apr {newFyStartYear} → 31 Mar {newFyStartYear + 1} (FY{' '}
                  {newFyStartYear}-{String((newFyStartYear + 1) % 100).padStart(2, '0')})
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Annual Budget (₹)
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={SCHEMA_LIMITS.maxBudget}
                  value={newFyBudget}
                  onChange={(e) => setNewFyBudget(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <button
                type="submit"
                disabled={creatingFy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {creatingFy ? 'Creating...' : 'Create Financial Year'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Configured Financial Years ({financialYears.length})
              </h2>
            </div>
            {financialYears.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No financial years created yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {financialYears.map((fy) => (
                  <div
                    key={fy.fyId}
                    className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{fy.label}</span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            fy.status === 'open' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {fy.status === 'open' ? 'Open' : 'Closed'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                        {formatDisplayDate(fy.startDate)} – {formatDisplayDate(fy.endDate)} · Budget{' '}
                        {formatINR(fy.annualBudget)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectFy(fy.fyId)}
                        className="px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                      >
                        Switch View
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFyStatus(fy)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                      >
                        {fy.status === 'open' ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            Close FY
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            Reopen
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: EXPENSE CATEGORIES */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900">
              {editingCategory ? 'Edit Expense Category' : 'Add Expense Category'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Define custom expense heads for your society ledger and pick their chart color.
              Renaming a category automatically updates existing expense entries.
            </p>

            <form onSubmit={handleSaveCategory} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Category Name
                </label>
                <input
                  type="text"
                  required
                  minLength={SCHEMA_LIMITS.categoryNameMin}
                  maxLength={SCHEMA_LIMITS.categoryNameMax}
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="e.g., Security Guard Salary, DG Fuel, Water Tanker"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Report Chart Color
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {CATEGORY_COLOR_SWATCHES.map((swatch) => {
                    const selected = categoryColor.toLowerCase() === swatch.toLowerCase();
                    return (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Select color ${swatch}`}
                        onClick={() => setCategoryColor(swatch)}
                        className={`w-7 h-7 rounded-md transition-transform cursor-pointer ${
                          selected
                            ? 'ring-2 ring-offset-2 ring-slate-900 scale-105'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {editingCategory && (
                  <button
                    type="button"
                    onClick={resetCategoryForm}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {savingCategory
                    ? 'Saving...'
                    : editingCategory
                      ? 'Save Category'
                      : 'Add Category'}
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Configured Expense Categories ({expenseCategories.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active categories appear in the Record Expense dropdown and filter bar.
                </p>
              </div>
              {expenseCategories.length === 0 && (
                <button
                  type="button"
                  disabled={addingDefaults}
                  onClick={handleLoadCommonCategories}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {addingDefaults ? 'Adding...' : 'Add Standard Categories'}
                </button>
              )}
            </div>

            {expenseCategories.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 space-y-2">
                <p>
                  No custom expense categories configured yet. Add your society&apos;s expense heads
                  on the left, or load the 9 common residential society categories above.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {expenseCategories.map((cat) => {
                  const count = categoryUsageCount.get(cat.name) ?? 0;
                  return (
                    <div
                      key={cat.categoryId}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-xs shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {cat.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span className="font-mono tabular-nums">
                              {count} {count === 1 ? 'voucher' : 'vouchers'}
                            </span>
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">
                              ·
                            </span>
                            <span
                              className={
                                cat.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'
                              }
                            >
                              {cat.isActive ? 'Active' : 'Archived'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditCategoryClick(cat)}
                          title="Edit category"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCategoryActive(cat)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            cat.isActive
                              ? 'text-amber-700 hover:bg-amber-50'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {cat.isActive ? 'Archive' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat)}
                          title="Delete category"
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: INCOME SOURCE CATEGORIES */}
      {tab === 'incomeCategories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-semibold text-slate-900">
              {editingIncomeCat ? 'Edit Income Source Category' : 'Add Income Source Category'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 leading-relaxed">
              Manage society income sources such as FD, Annual Maintenance, Parking Fees, Hall Booking,
              or Transfer Fees. Renaming a source automatically updates existing income entries.
            </p>

            <form onSubmit={handleSaveIncomeCategory} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Income Source Name
                </label>
                <input
                  type="text"
                  required
                  minLength={SCHEMA_LIMITS.categoryNameMin}
                  maxLength={SCHEMA_LIMITS.categoryNameMax}
                  value={incomeCatName}
                  onChange={(e) => setIncomeCatName(e.target.value)}
                  placeholder="e.g., FD, Annual Maintenance, Parking Fees"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Report Chart Color
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {CATEGORY_COLOR_SWATCHES.map((swatch) => {
                    const selected = incomeCatColor.toLowerCase() === swatch.toLowerCase();
                    return (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Select color ${swatch}`}
                        onClick={() => setIncomeCatColor(swatch)}
                        className={`w-7 h-7 rounded-md transition-transform cursor-pointer ${
                          selected
                            ? 'ring-2 ring-offset-2 ring-slate-900 scale-105'
                            : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {editingIncomeCat && (
                  <button
                    type="button"
                    onClick={resetIncomeCategoryForm}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingIncomeCat}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {savingIncomeCat
                    ? 'Saving...'
                    : editingIncomeCat
                      ? 'Save Source'
                      : 'Add Income Source'}
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Configured Income Source Categories ({incomeCategories.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active income sources appear in the Record Income form, filter bar, and dashboard reports.
                </p>
              </div>
              {SOCIETY_INCOME_SOURCES.some(
                (std) =>
                  !incomeCategories.some(
                    (c) => c.name.trim().toLowerCase() === std.toLowerCase()
                  )
              ) && (
                <button
                  type="button"
                  disabled={addingDefaultIncomeCats}
                  onClick={handleLoadDefaultIncomeCategories}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {addingDefaultIncomeCats ? 'Adding...' : 'Add Standard Sources'}
                </button>
              )}
            </div>

            {incomeCategories.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 space-y-2">
                <p>
                  No custom income sources configured yet (currently using FD, Annual Maintenance,
                  and Other Income as defaults). Add custom sources on the left, or load the 3
                  standard sources above so you can edit or delete them anytime.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {incomeCategories.map((cat) => {
                  const count = incomeCategoryUsageCount.get(cat.name) ?? 0;
                  return (
                    <div
                      key={cat.categoryId}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-xs shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {cat.name}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            <span className="font-mono tabular-nums">
                              {count} {count === 1 ? 'entry' : 'entries'}
                            </span>
                            <span aria-hidden="true" className="mx-1.5 text-slate-300">
                              ·
                            </span>
                            <span
                              className={
                                cat.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'
                              }
                            >
                              {cat.isActive ? 'Active' : 'Archived'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditIncomeCategoryClick(cat)}
                          title="Edit income source"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleIncomeCategoryActive(cat)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                            cat.isActive
                              ? 'text-amber-700 hover:bg-amber-50'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }`}
                        >
                          {cat.isActive ? 'Archive' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteIncomeCategory(cat)}
                          title="Delete income source"
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
