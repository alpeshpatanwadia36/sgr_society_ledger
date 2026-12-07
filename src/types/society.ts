import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'treasurer' | 'member';
export type MemberStatus = 'active' | 'inactive';
export type FyStatus = 'open' | 'closed';
export type DueType = 'maintenance' | 'special_levy';
export type PaymentMode = 'UPI' | 'NEFT' | 'Cheque' | 'Cash';
export type ExpensePaymentMode = 'UPI' | 'NEFT' | 'Cheque' | 'Cash' | 'Card';
export type IncomeCreditMode = 'Bank Credit' | 'NEFT' | 'UPI' | 'Cheque' | 'Cash';
export type SocietyIncomeSource = string;
export type FyQuarter = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export type ExpenseCategory = string;

export const EXPENSE_CATEGORIES: readonly string[] = [
  'Security',
  'Electricity',
  'Water',
  'Housekeeping',
  'Lift Maintenance',
  'Repairs & Civil',
  'Landscaping',
  'Administration',
  'Community Events',
] as const;

export const CATEGORY_COLOR_SWATCHES: readonly string[] = [
  '#047857',
  '#0f766e',
  '#0369a1',
  '#1d4ed8',
  '#4f46e5',
  '#7c3aed',
  '#b45309',
  '#c2410c',
  '#be123c',
  '#15803d',
  '#0e7490',
  '#475569',
] as const;

export const PAYMENT_MODES: readonly PaymentMode[] = [
  'UPI',
  'NEFT',
  'Cheque',
  'Cash',
] as const;

export const EXPENSE_PAYMENT_MODES: readonly ExpensePaymentMode[] = [
  'Cash',
  'Cheque',
] as const;

export const INCOME_CREDIT_MODES: readonly IncomeCreditMode[] = [
  'Bank Credit',
  'NEFT',
  'UPI',
  'Cheque',
  'Cash',
] as const;

export const SOCIETY_INCOME_SOURCES: readonly string[] = [
  'FD',
  'Annual Maintenance',
  'Other Income',
] as const;

export const INCOME_SOURCE_COLORS: Record<string, string> = {
  FD: '#047857',
  'Annual Maintenance': '#0369a1',
  'Other Income': '#b45309',
};

export const CATEGORY_COLORS: Record<string, string> = {
  Security: '#047857',
  Electricity: '#0f766e',
  Water: '#0369a1',
  Housekeeping: '#1d4ed8',
  'Lift Maintenance': '#4f46e5',
  'Repairs & Civil': '#b45309',
  Landscaping: '#15803d',
  Administration: '#475569',
  'Community Events': '#be123c',
};

export interface ExpenseCategoryItem {
  categoryId: string;
  name: string;
  color: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface IncomeCategoryItem {
  categoryId: string;
  name: string;
  color: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function getCategoryColor(
  categoryName: string,
  customCategories?: ExpenseCategoryItem[]
): string {
  if (customCategories && customCategories.length > 0) {
    const match = customCategories.find(
      (c) => c.name.trim().toLowerCase() === categoryName.trim().toLowerCase()
    );
    if (match?.color) return match.color;
  }
  if (CATEGORY_COLORS[categoryName]) {
    return CATEGORY_COLORS[categoryName];
  }
  let hash = 0;
  for (let i = 0; i < categoryName.length; i += 1) {
    hash = (hash * 31 + categoryName.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_COLOR_SWATCHES[hash % CATEGORY_COLOR_SWATCHES.length];
}

export function getIncomeCategoryColor(
  sourceName: string,
  customCategories?: IncomeCategoryItem[]
): string {
  if (customCategories && customCategories.length > 0) {
    const match = customCategories.find(
      (c) => c.name.trim().toLowerCase() === sourceName.trim().toLowerCase()
    );
    if (match?.color) return match.color;
  }
  if (INCOME_SOURCE_COLORS[sourceName]) {
    return INCOME_SOURCE_COLORS[sourceName];
  }
  let hash = 0;
  for (let i = 0; i < sourceName.length; i += 1) {
    hash = (hash * 31 + sourceName.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_COLOR_SWATCHES[hash % CATEGORY_COLOR_SWATCHES.length];
}

// Synchronized verbatim with firebase-blueprint.json
export const SCHEMA_LIMITS = {
  fullNameMax: 100,
  emailMax: 160,
  phoneMax: 20,
  wingMax: 16,
  flatNumberMax: 24,
  flatIdMax: 64,
  categoryIdMax: 64,
  categoryNameMin: 2,
  categoryNameMax: 48,
  fyLabelMax: 32,
  titleMin: 2,
  titleMax: 140,
  vendorNameMax: 100,
  invoiceRefMax: 64,
  expenseNotesMax: 500,
  referenceNoMax: 80,
  receiptNumberMax: 40,
  paymentNotesMax: 300,
  maxExpenseAmount: 50_000_000,
  maxDueAmount: 5_000_000,
  maxBudget: 100_000_000,
  maxMonthlyFee: 500_000,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  fyIdPattern: /^FY[0-9]{4}-[0-9]{2}$/,
} as const;

export interface AdminRole {
  uid: string;
  displayName: string;
  email: string;
  grantedBy: string;
  createdAt?: Timestamp | null;
}

export interface MemberInvite {
  email: string; // lowercase email == docId
  fullName: string;
  phone: string;
  flatId: string;
  wing: string;
  flatNumber: string;
  role: UserRole;
  status: 'active' | 'revoked';
  linkedUid?: string;
  invitedBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemberProfile {
  uid: string;
  fullName: string;
  email: string;
  phone?: string;
  flatId?: string;
  wing: string;
  flatNumber: string;
  role: UserRole;
  status: MemberStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FlatUnit {
  flatId: string;
  wing: string;
  flatNumber: string;
  ownerName: string;
  residentUid: string;
  residentEmail?: string;
  defaultMonthlyFee: number;
  areaSqFt: number;
  isActive: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FinancialYear {
  fyId: string;
  label: string;
  startDate: string; // YYYY-04-01
  endDate: string; // (YYYY+1)-03-31
  annualBudget: number;
  monthlyBaseFee: number;
  status: FyStatus;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SocietyExpense {
  expenseId: string;
  financialYearId: string;
  expenseDate: string; // YYYY-MM-DD
  fyMonthIndex: number; // 1 = Apr .. 12 = Mar
  monthLabel: string; // e.g., "Apr 2026"
  category: ExpenseCategory;
  title: string;
  vendorName: string;
  amount: number;
  paymentMode: ExpensePaymentMode;
  invoiceRef: string;
  notes: string;
  hasReceipt?: boolean;
  isExcluded?: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ExpenseReceiptAttachment {
  attachmentId: string;
  expenseId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  uploadedBy: string;
  updatedAt?: Timestamp | null;
}

export interface MemberDue {
  dueId: string;
  financialYearId: string;
  flatId: string;
  flatNumber: string;
  memberUid: string;
  memberEmail?: string;
  fyMonthIndex: number; // 1 = Apr .. 12 = Mar
  billingMonth: string; // YYYY-MM
  monthLabel: string;
  type: DueType;
  title: string;
  amountOwed: number;
  dueDate: string; // YYYY-MM-DD
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface MemberPayment {
  paymentId: string;
  financialYearId: string;
  flatId: string;
  flatNumber: string;
  memberUid: string;
  memberEmail?: string;
  fyMonthIndex: number; // 1 = Apr .. 12 = Mar
  monthLabel: string;
  amountPaid: number;
  paymentDate: string; // YYYY-MM-DD
  paymentMode: PaymentMode;
  referenceNo: string;
  receiptNumber: string;
  notes: string;
  recordedBy: string;
  createdAt?: Timestamp | null;
}

export interface SocietyIncome {
  incomeId: string;
  financialYearId: string;
  creditDate: string; // YYYY-MM-DD
  fyMonthIndex: number; // 1 = Apr .. 12 = Mar
  fyQuarter: FyQuarter;
  monthLabel: string;
  source: SocietyIncomeSource;
  title: string;
  bankOrPayer: string;
  fdAccountNo: string;
  grossAmount: number;
  tdsDeducted: number;
  netAmount: number;
  creditMode: IncomeCreditMode;
  referenceNo: string;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AppView = 'overview' | 'expenses' | 'income' | 'admin';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}
