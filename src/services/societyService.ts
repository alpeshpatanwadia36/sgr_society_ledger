import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  SCHEMA_LIMITS,
  type DueType,
  type ExpenseCategory,
  type ExpensePaymentMode,
  type ExpenseReceiptAttachment,
  type FinancialYear,
  type FlatUnit,
  type IncomeCreditMode,
  type MemberDue,
  type MemberInvite,
  type MemberPayment,
  type MemberProfile,
  type PaymentMode,
  type SocietyIncomeSource,
  type UserRole,
} from '../types/society';
import {
  getFiscalMonthsForFy,
  getFyBounds,
  getFyMonthInfoFromIsoDate,
  getFyQuarterFromMonthIndex,
  isDateWithinFy,
  sanitizeIdSegment,
} from '../utils/financialYear';

const EMAIL_PATTERN = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}_${Date.now().toString(36).toUpperCase()}_${rand}`;
}

// ---------------------------------------------------------------------------
// Strict Invite-Only Authentication & Auto-Provisioning (No Public Sign-Up)
// ---------------------------------------------------------------------------
export async function fetchMemberInvite(email: string): Promise<MemberInvite | null> {
  const emailKey = normalizeEmail(email);
  if (!EMAIL_PATTERN.test(emailKey)) return null;
  const path = `memberInvites/${emailKey}`;
  try {
    const snap = await getDoc(doc(db, 'memberInvites', emailKey));
    if (!snap.exists()) return null;
    return snap.data() as MemberInvite;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function resolveAdminFlag(uid: string, email: string | null): Promise<boolean> {
  if (email && normalizeEmail(email) === normalizeEmail(BOOTSTRAPPED_ADMIN_EMAIL)) {
    return true;
  }
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchMemberProfile(uid: string): Promise<MemberProfile | null> {
  const path = `members/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'members', uid));
    if (!snap.exists()) return null;
    return snap.data() as MemberProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function authorizeAndProvisionUser(user: User): Promise<{
  authorized: boolean;
  role: UserRole;
  profile: MemberProfile | null;
}> {
  if (!user.email || !user.emailVerified) {
    return { authorized: false, role: 'member', profile: null };
  }

  const emailLower = normalizeEmail(user.email);
  const [isDirectAdmin, invite, existingProfile] = await Promise.all([
    resolveAdminFlag(user.uid, emailLower),
    fetchMemberInvite(emailLower),
    fetchMemberProfile(user.uid),
  ]);

  const hasActiveInvite = Boolean(invite && invite.status === 'active');
  const isAdmin = isDirectAdmin || Boolean(hasActiveInvite && invite?.role === 'admin');

  // Strictly block any Gmail that is neither an Admin nor on the active Member Allowlist
  if (!isAdmin && !hasActiveInvite) {
    return { authorized: false, role: 'member', profile: null };
  }

  const effectiveRole: UserRole = isAdmin
    ? 'admin'
    : hasActiveInvite && invite?.role === 'treasurer'
      ? 'treasurer'
      : 'member';

  // Auto-provision or sync /members/{uid} directly from Admin Invite (zero registration form)
  let profile = existingProfile;
  if (!profile) {
    const profilePath = `members/${user.uid}`;
    const fullName = (invite?.fullName || user.displayName || emailLower.split('@')[0])
      .trim()
      .slice(0, SCHEMA_LIMITS.fullNameMax);
    const wing = (invite?.wing || (isAdmin ? 'Admin' : 'A'))
      .trim()
      .slice(0, SCHEMA_LIMITS.wingMax);
    const flatNumber = (invite?.flatNumber || (isAdmin ? 'Committee' : 'Assigned'))
      .trim()
      .slice(0, SCHEMA_LIMITS.flatNumberMax);

    try {
      await setDoc(doc(db, 'members', user.uid), {
        uid: user.uid,
        fullName,
        email: emailLower,
        phone: (invite?.phone ?? '').trim().slice(0, SCHEMA_LIMITS.phoneMax),
        flatId: (invite?.flatId ?? '').trim().slice(0, SCHEMA_LIMITS.flatIdMax),
        wing,
        flatNumber,
        role: effectiveRole,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const createdSnap = await getDoc(doc(db, 'members', user.uid));
      profile = createdSnap.data() as MemberProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }
  } else if (
    invite &&
    invite.status === 'active' &&
    (profile.wing !== invite.wing ||
      profile.flatNumber !== invite.flatNumber ||
      (profile.flatId ?? '') !== invite.flatId ||
      profile.fullName !== invite.fullName)
  ) {
    const profilePath = `members/${user.uid}`;
    try {
      await updateDoc(doc(db, 'members', user.uid), {
        fullName: invite.fullName.slice(0, SCHEMA_LIMITS.fullNameMax),
        phone: invite.phone.slice(0, SCHEMA_LIMITS.phoneMax),
        flatId: invite.flatId.slice(0, SCHEMA_LIMITS.flatIdMax),
        wing: invite.wing.slice(0, SCHEMA_LIMITS.wingMax),
        flatNumber: invite.flatNumber.slice(0, SCHEMA_LIMITS.flatNumberMax),
        updatedAt: serverTimestamp(),
      });
      profile = {
        ...profile,
        fullName: invite.fullName,
        phone: invite.phone,
        flatId: invite.flatId,
        wing: invite.wing,
        flatNumber: invite.flatNumber,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, profilePath);
    }
  }

  // Stamp linkedUid on the invite doc when the invited user signs in
  if (invite && invite.status === 'active' && invite.linkedUid !== user.uid) {
    try {
      await updateDoc(doc(db, 'memberInvites', emailLower), {
        linkedUid: user.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `memberInvites/${emailLower}`);
    }
  }

  return { authorized: true, role: effectiveRole, profile };
}

// ---------------------------------------------------------------------------
// Admin Allowlist Management (/memberInvites)
// ---------------------------------------------------------------------------
export async function saveMemberInvite(input: {
  email: string;
  fullName: string;
  phone: string;
  flatId: string;
  wing: string;
  flatNumber: string;
  role: UserRole;
  invitedBy: string;
  existingFlat?: FlatUnit;
}): Promise<string> {
  const emailKey = normalizeEmail(input.email);
  if (!EMAIL_PATTERN.test(emailKey)) {
    throw new Error('Enter a valid Gmail / email address (e.g., resident@gmail.com).');
  }
  const path = `memberInvites/${emailKey}`;

  try {
    const existingSnap = await getDoc(doc(db, 'memberInvites', emailKey));
    const existingData = existingSnap.exists() ? (existingSnap.data() as MemberInvite) : null;

    const wing = (input.existingFlat?.wing ?? input.wing).trim().slice(0, SCHEMA_LIMITS.wingMax);
    const flatNumber = (input.existingFlat?.flatNumber ?? input.flatNumber)
      .trim()
      .slice(0, SCHEMA_LIMITS.flatNumberMax);
    const flatId = (input.existingFlat?.flatId ?? input.flatId)
      .trim()
      .slice(0, SCHEMA_LIMITS.flatIdMax);

    if (existingData) {
      await updateDoc(doc(db, 'memberInvites', emailKey), {
        fullName: input.fullName.trim().slice(0, SCHEMA_LIMITS.fullNameMax),
        phone: input.phone.trim().slice(0, SCHEMA_LIMITS.phoneMax),
        flatId,
        wing,
        flatNumber,
        role: input.role,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'memberInvites', emailKey), {
        email: emailKey,
        fullName: input.fullName.trim().slice(0, SCHEMA_LIMITS.fullNameMax),
        phone: input.phone.trim().slice(0, SCHEMA_LIMITS.phoneMax),
        flatId,
        wing,
        flatNumber,
        role: input.role,
        status: 'active',
        linkedUid: '',
        invitedBy: input.invitedBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // If linked to an existing flat, sync flat ownership & existing dues/payments to this email
    if (input.existingFlat) {
      await saveFlatUnit({
        flatId: input.existingFlat.flatId,
        wing: input.existingFlat.wing,
        flatNumber: input.existingFlat.flatNumber,
        ownerName: input.existingFlat.ownerName,
        residentUid: existingData?.linkedUid ?? input.existingFlat.residentUid,
        residentEmail: emailKey,
        defaultMonthlyFee: input.existingFlat.defaultMonthlyFee,
        areaSqFt: input.existingFlat.areaSqFt,
        isActive: input.existingFlat.isActive,
      });
      await syncFlatOwnershipToDuesAndPayments(
        input.existingFlat.flatId,
        input.existingFlat.flatNumber,
        existingData?.linkedUid ?? '',
        emailKey
      );
    }

    // If member already signed in previously, keep their /members/{uid} profile and /admins registry synchronized
    if (existingData?.linkedUid) {
      if (input.role === 'admin') {
        await setDoc(doc(db, 'admins', existingData.linkedUid), {
          uid: existingData.linkedUid,
          displayName: input.fullName.trim().slice(0, SCHEMA_LIMITS.fullNameMax),
          email: emailKey.slice(0, SCHEMA_LIMITS.emailMax),
          grantedBy: input.invitedBy,
          createdAt: serverTimestamp(),
        });
      } else if (existingData.linkedUid !== input.invitedBy) {
        await deleteDoc(doc(db, 'admins', existingData.linkedUid));
      }
      await updateDoc(doc(db, 'members', existingData.linkedUid), {
        fullName: input.fullName.trim().slice(0, SCHEMA_LIMITS.fullNameMax),
        phone: input.phone.trim().slice(0, SCHEMA_LIMITS.phoneMax),
        flatId,
        wing,
        flatNumber,
        role: input.role,
        status: 'active',
        updatedAt: serverTimestamp(),
      });
    }

    return emailKey;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setMemberInviteStatus(
  invite: MemberInvite,
  status: 'active' | 'revoked'
): Promise<void> {
  const path = `memberInvites/${invite.email}`;
  try {
    await updateDoc(doc(db, 'memberInvites', invite.email), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (invite.linkedUid) {
      await updateDoc(doc(db, 'members', invite.linkedUid), {
        status: status === 'active' ? 'active' : 'inactive',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMemberInviteRole(
  invite: MemberInvite,
  role: UserRole,
  grantedByUid: string
): Promise<void> {
  const path = `memberInvites/${invite.email}`;
  try {
    await updateDoc(doc(db, 'memberInvites', invite.email), {
      role,
      updatedAt: serverTimestamp(),
    });
    if (invite.linkedUid) {
      if (role === 'admin') {
        await setDoc(doc(db, 'admins', invite.linkedUid), {
          uid: invite.linkedUid,
          displayName: invite.fullName.slice(0, SCHEMA_LIMITS.fullNameMax),
          email: invite.email.slice(0, SCHEMA_LIMITS.emailMax),
          grantedBy: grantedByUid,
          createdAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(db, 'admins', invite.linkedUid));
      }
      await updateDoc(doc(db, 'members', invite.linkedUid), {
        role,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemberInvite(invite: MemberInvite): Promise<void> {
  const path = `memberInvites/${invite.email}`;
  try {
    await deleteDoc(doc(db, 'memberInvites', invite.email));
    if (invite.linkedUid) {
      await updateDoc(doc(db, 'members', invite.linkedUid), {
        status: 'inactive',
        role: 'member',
        updatedAt: serverTimestamp(),
      });
      await deleteDoc(doc(db, 'admins', invite.linkedUid));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Financial Years (April 1 – March 31)
// ---------------------------------------------------------------------------
export async function createFinancialYear(input: {
  startYear: number;
  annualBudget: number;
  monthlyBaseFee: number;
  createdBy: string;
}): Promise<FinancialYear> {
  const bounds = getFyBounds(
    `FY${input.startYear}-${String((input.startYear + 1) % 100).padStart(2, '0')}`
  );
  const path = `financialYears/${bounds.fyId}`;
  const docData = {
    fyId: bounds.fyId,
    label: bounds.label,
    startDate: bounds.startDate,
    endDate: bounds.endDate,
    annualBudget: Math.min(Math.max(0, Math.round(input.annualBudget)), SCHEMA_LIMITS.maxBudget),
    monthlyBaseFee: Math.min(
      Math.max(0, Math.round(input.monthlyBaseFee)),
      SCHEMA_LIMITS.maxMonthlyFee
    ),
    status: 'open' as const,
    createdBy: input.createdBy,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'financialYears', bounds.fyId), docData);
    const snap = await getDoc(doc(db, 'financialYears', bounds.fyId));
    return snap.data() as FinancialYear;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFinancialYear(
  fyId: string,
  updates: {
    label?: string;
    annualBudget?: number;
    monthlyBaseFee?: number;
    status?: 'open' | 'closed';
  }
): Promise<void> {
  const path = `financialYears/${fyId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.label !== undefined) {
    payload.label = updates.label.trim().slice(0, SCHEMA_LIMITS.fyLabelMax);
  }
  if (updates.annualBudget !== undefined) {
    payload.annualBudget = Math.min(
      Math.max(0, Math.round(updates.annualBudget)),
      SCHEMA_LIMITS.maxBudget
    );
  }
  if (updates.monthlyBaseFee !== undefined) {
    payload.monthlyBaseFee = Math.min(
      Math.max(0, Math.round(updates.monthlyBaseFee)),
      SCHEMA_LIMITS.maxMonthlyFee
    );
  }
  if (updates.status !== undefined) payload.status = updates.status;

  try {
    await updateDoc(doc(db, 'financialYears', fyId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Flats / Units
// ---------------------------------------------------------------------------
export async function saveFlatUnit(input: {
  flatId?: string;
  wing: string;
  flatNumber: string;
  ownerName: string;
  residentUid: string;
  residentEmail?: string;
  defaultMonthlyFee: number;
  areaSqFt: number;
  isActive: boolean;
}): Promise<string> {
  const isUpdate = Boolean(input.flatId);
  const flatId =
    input.flatId ??
    `FLAT_${sanitizeIdSegment(input.wing, 'W')}_${sanitizeIdSegment(input.flatNumber, 'U')}`.slice(
      0,
      SCHEMA_LIMITS.flatIdMax
    );
  const path = `flats/${flatId}`;

  const fields = {
    wing: input.wing.trim().slice(0, SCHEMA_LIMITS.wingMax),
    flatNumber: input.flatNumber.trim().slice(0, SCHEMA_LIMITS.flatNumberMax),
    ownerName: input.ownerName.trim().slice(0, SCHEMA_LIMITS.fullNameMax),
    residentUid: input.residentUid.trim().slice(0, 128),
    residentEmail: normalizeEmail(input.residentEmail ?? '').slice(0, SCHEMA_LIMITS.emailMax),
    defaultMonthlyFee: Math.min(
      Math.max(0, Math.round(input.defaultMonthlyFee)),
      SCHEMA_LIMITS.maxMonthlyFee
    ),
    areaSqFt: Math.min(Math.max(0, Math.round(input.areaSqFt)), 50000),
    isActive: Boolean(input.isActive),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isUpdate) {
      await updateDoc(doc(db, 'flats', flatId), fields);
    } else {
      await setDoc(doc(db, 'flats', flatId), {
        flatId,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    return flatId;
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteFlatUnit(flatId: string): Promise<void> {
  const path = `flats/${flatId}`;
  try {
    await deleteDoc(doc(db, 'flats', flatId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncFlatOwnershipToDuesAndPayments(
  flatId: string,
  flatNumber: string,
  newMemberUid: string,
  newMemberEmail: string
): Promise<{ duesUpdated: number; paymentsUpdated: number }> {
  const targetUid = newMemberUid.trim() || 'unassigned';
  const targetEmail = normalizeEmail(newMemberEmail).slice(0, SCHEMA_LIMITS.emailMax);

  try {
    const duesSnap = await getDocs(
      query(collection(db, 'dues'), where('flatId', '==', flatId), limit(250))
    );
    const paymentsSnap = await getDocs(
      query(collection(db, 'payments'), where('flatId', '==', flatId), limit(250))
    );

    const batch = writeBatch(db);
    let duesUpdated = 0;
    let paymentsUpdated = 0;

    duesSnap.forEach((d) => {
      batch.update(d.ref, {
        memberUid: targetUid,
        memberEmail: targetEmail,
        flatNumber: flatNumber.trim().slice(0, SCHEMA_LIMITS.flatNumberMax),
        updatedAt: serverTimestamp(),
      });
      duesUpdated += 1;
    });

    paymentsSnap.forEach((p) => {
      batch.update(p.ref, {
        memberUid: targetUid,
        memberEmail: targetEmail,
        flatNumber: flatNumber.trim().slice(0, SCHEMA_LIMITS.flatNumberMax),
      });
      paymentsUpdated += 1;
    });

    if (duesUpdated > 0 || paymentsUpdated > 0) {
      await batch.commit();
    }
    return { duesUpdated, paymentsUpdated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `flats/${flatId}/sync`);
  }
}

// ---------------------------------------------------------------------------
// Society Expenses
// ---------------------------------------------------------------------------
export interface ReceiptUploadPayload {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
}

export async function compressReceiptImage(file: File): Promise<ReceiptUploadPayload> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const maxEdge = 1100;
    const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to process receipt image in this browser.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let quality = 0.74;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length > 320_000 && quality > 0.32) {
      quality -= 0.1;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (dataUrl.length > 340_000) {
      throw new Error('Receipt image is too large even after compression. Please use a smaller photo.');
    }

    const safeFileName = (file.name || 'receipt.jpg').trim().slice(0, 140);
    return {
      fileName: safeFileName,
      mimeType: 'image/jpeg',
      dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function fetchExpenseReceipt(
  expenseId: string
): Promise<ExpenseReceiptAttachment | null> {
  const path = `expenses/${expenseId}/attachments/receipt`;
  try {
    const snap = await getDoc(doc(db, 'expenses', expenseId, 'attachments', 'receipt'));
    if (!snap.exists()) return null;
    return snap.data() as ExpenseReceiptAttachment;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSocietyExpense(input: {
  expenseId?: string;
  financialYearId: string;
  expenseDate: string;
  category: ExpenseCategory;
  title: string;
  vendorName?: string;
  amount: number;
  paymentMode: ExpensePaymentMode;
  invoiceRef?: string;
  notes?: string;
  hasReceipt?: boolean;
  isExcluded?: boolean;
  receiptAttachment?: ReceiptUploadPayload | null;
  removeReceipt?: boolean;
  createdBy: string;
}): Promise<string> {
  if (!isDateWithinFy(input.expenseDate, input.financialYearId)) {
    const { startDate, endDate } = getFyBounds(input.financialYearId);
    throw new Error(
      `Expense date must fall within ${startDate} to ${endDate} for ${input.financialYearId}.`
    );
  }
  const monthInfo = getFyMonthInfoFromIsoDate(input.expenseDate);
  if (!monthInfo) {
    throw new Error('Invalid expense date format.');
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Expense amount must be greater than ₹0.');
  }

  const trimmedCategory = input.category.trim().slice(0, SCHEMA_LIMITS.categoryNameMax);
  if (trimmedCategory.length < SCHEMA_LIMITS.categoryNameMin) {
    throw new Error('Select or enter a valid expense category (at least 2 characters).');
  }

  const isUpdate = Boolean(input.expenseId);
  const expenseId = input.expenseId ?? makeId('EXP');
  const path = `expenses/${expenseId}`;
  const resolvedHasReceipt = input.receiptAttachment
    ? true
    : input.removeReceipt
      ? false
      : Boolean(input.hasReceipt);

  const fields = {
    expenseDate: input.expenseDate,
    fyMonthIndex: monthInfo.fyMonthIndex,
    monthLabel: monthInfo.monthLabel,
    category: trimmedCategory,
    title: input.title.trim().slice(0, SCHEMA_LIMITS.titleMax),
    vendorName: (input.vendorName ?? '').trim().slice(0, SCHEMA_LIMITS.vendorNameMax),
    amount: Math.min(Math.round(input.amount * 100) / 100, SCHEMA_LIMITS.maxExpenseAmount),
    paymentMode: input.paymentMode,
    invoiceRef: (input.invoiceRef ?? '').trim().slice(0, SCHEMA_LIMITS.invoiceRefMax),
    notes: (input.notes ?? '').trim().slice(0, SCHEMA_LIMITS.expenseNotesMax),
    hasReceipt: resolvedHasReceipt,
    isExcluded: Boolean(input.isExcluded),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isUpdate) {
      await updateDoc(doc(db, 'expenses', expenseId), fields);
    } else {
      await setDoc(doc(db, 'expenses', expenseId), {
        expenseId,
        financialYearId: input.financialYearId,
        ...fields,
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
      });
    }

    const receiptRef = doc(db, 'expenses', expenseId, 'attachments', 'receipt');
    if (input.receiptAttachment) {
      await setDoc(receiptRef, {
        attachmentId: 'receipt',
        expenseId,
        fileName: input.receiptAttachment.fileName.slice(0, 140),
        mimeType: input.receiptAttachment.mimeType,
        dataUrl: input.receiptAttachment.dataUrl,
        uploadedBy: input.createdBy,
        updatedAt: serverTimestamp(),
      });
    } else if (input.removeReceipt) {
      await deleteDoc(receiptRef);
    }

    return expenseId;
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleSocietyExpenseExcluded(
  expenseId: string,
  isExcluded: boolean
): Promise<void> {
  const path = `expenses/${expenseId}`;
  try {
    await updateDoc(doc(db, 'expenses', expenseId), {
      isExcluded: Boolean(isExcluded),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSocietyExpense(expenseId: string): Promise<void> {
  const path = `expenses/${expenseId}`;
  try {
    // Delete optional receipt attachment first while parent exists
    try {
      await deleteDoc(doc(db, 'expenses', expenseId, 'attachments', 'receipt'));
    } catch {
      // Ignore if no receipt attachment existed
    }
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Admin-Managed Expense Categories (/expenseCategories)
// ---------------------------------------------------------------------------
export async function saveExpenseCategory(input: {
  categoryId?: string;
  name: string;
  color: string;
  isActive: boolean;
  createdBy: string;
  previousName?: string;
}): Promise<{ categoryId: string; expensesSynced: number }> {
  const trimmedName = input.name.trim().slice(0, SCHEMA_LIMITS.categoryNameMax);
  if (trimmedName.length < SCHEMA_LIMITS.categoryNameMin) {
    throw new Error('Category name must be at least 2 characters long.');
  }
  const color = HEX_COLOR_PATTERN.test(input.color.trim()) ? input.color.trim() : '#047857';

  const isUpdate = Boolean(input.categoryId);
  const categoryId = input.categoryId ?? makeId('CAT').slice(0, SCHEMA_LIMITS.categoryIdMax);
  const path = `expenseCategories/${categoryId}`;

  try {
    let expensesSynced = 0;
    if (isUpdate) {
      await updateDoc(doc(db, 'expenseCategories', categoryId), {
        name: trimmedName,
        color,
        isActive: Boolean(input.isActive),
        updatedAt: serverTimestamp(),
      });

      // Keep existing expense vouchers aligned if the admin renamed this category
      if (input.previousName && input.previousName.trim() !== trimmedName) {
        const expSnap = await getDocs(
          query(
            collection(db, 'expenses'),
            where('category', '==', input.previousName.trim()),
            limit(300)
          )
        );
        if (!expSnap.empty) {
          const batch = writeBatch(db);
          expSnap.docs.forEach((docSnap) => {
            batch.update(docSnap.ref, {
              category: trimmedName,
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
          expensesSynced = expSnap.size;
        }
      }
    } else {
      await setDoc(doc(db, 'expenseCategories', categoryId), {
        categoryId,
        name: trimmedName,
        color,
        isActive: Boolean(input.isActive),
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { categoryId, expensesSynced };
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteExpenseCategory(categoryId: string): Promise<void> {
  const path = `expenseCategories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'expenseCategories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Admin-Managed Income Source Categories (/incomeCategories)
// ---------------------------------------------------------------------------
export async function saveIncomeCategory(input: {
  categoryId?: string;
  name: string;
  color: string;
  isActive: boolean;
  createdBy: string;
  previousName?: string;
}): Promise<{ categoryId: string; incomesSynced: number }> {
  const trimmedName = input.name.trim().slice(0, SCHEMA_LIMITS.categoryNameMax);
  if (trimmedName.length < SCHEMA_LIMITS.categoryNameMin) {
    throw new Error('Income source category name must be at least 2 characters long.');
  }
  const color = HEX_COLOR_PATTERN.test(input.color.trim()) ? input.color.trim() : '#047857';

  const isUpdate = Boolean(input.categoryId);
  const categoryId = input.categoryId ?? makeId('ICAT').slice(0, SCHEMA_LIMITS.categoryIdMax);
  const path = `incomeCategories/${categoryId}`;

  try {
    let incomesSynced = 0;
    if (isUpdate) {
      await updateDoc(doc(db, 'incomeCategories', categoryId), {
        name: trimmedName,
        color,
        isActive: Boolean(input.isActive),
        updatedAt: serverTimestamp(),
      });

      // Keep existing society income records aligned if the admin renamed this source category
      if (input.previousName && input.previousName.trim() !== trimmedName) {
        const incSnap = await getDocs(
          query(
            collection(db, 'societyIncomes'),
            where('source', '==', input.previousName.trim()),
            limit(300)
          )
        );
        if (!incSnap.empty) {
          const batch = writeBatch(db);
          incSnap.docs.forEach((docSnap) => {
            batch.update(docSnap.ref, {
              source: trimmedName,
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
          incomesSynced = incSnap.size;
        }
      }
    } else {
      await setDoc(doc(db, 'incomeCategories', categoryId), {
        categoryId,
        name: trimmedName,
        color,
        isActive: Boolean(input.isActive),
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { categoryId, incomesSynced };
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteIncomeCategory(categoryId: string): Promise<void> {
  const path = `incomeCategories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'incomeCategories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Society FD Interest & Other Income Receipts (/societyIncomes)
// ---------------------------------------------------------------------------
export async function saveSocietyIncome(input: {
  incomeId?: string;
  financialYearId: string;
  creditDate: string;
  source: SocietyIncomeSource;
  title: string;
  bankOrPayer: string;
  fdAccountNo: string;
  grossAmount: number;
  tdsDeducted: number;
  creditMode: IncomeCreditMode;
  referenceNo: string;
  notes: string;
  createdBy: string;
}): Promise<string> {
  if (!isDateWithinFy(input.creditDate, input.financialYearId)) {
    const { startDate, endDate } = getFyBounds(input.financialYearId);
    throw new Error(
      `Credit date must fall within ${startDate} to ${endDate} for ${input.financialYearId}.`
    );
  }
  const monthInfo = getFyMonthInfoFromIsoDate(input.creditDate);
  if (!monthInfo) {
    throw new Error('Invalid credit date format.');
  }
  const trimmedSource = input.source.trim().slice(0, SCHEMA_LIMITS.categoryNameMax);
  if (trimmedSource.length < SCHEMA_LIMITS.categoryNameMin) {
    throw new Error('Select or enter a valid income source category (at least 2 characters).');
  }
  const gross = Math.round(input.grossAmount * 100) / 100;
  const tds = Math.max(0, Math.round((Number.isFinite(input.tdsDeducted) ? input.tdsDeducted : 0) * 100) / 100);
  if (!Number.isFinite(gross) || gross <= 0) {
    throw new Error('Gross income / FD interest amount must be greater than ₹0.');
  }
  if (tds >= gross) {
    throw new Error('TDS deducted must be less than the gross amount.');
  }
  const net = Math.round((gross - tds) * 100) / 100;

  const isUpdate = Boolean(input.incomeId);
  const incomeId = input.incomeId ?? makeId('INC');
  const path = `societyIncomes/${incomeId}`;

  const fields = {
    creditDate: input.creditDate,
    fyMonthIndex: monthInfo.fyMonthIndex,
    fyQuarter: getFyQuarterFromMonthIndex(monthInfo.fyMonthIndex),
    monthLabel: monthInfo.monthLabel,
    source: trimmedSource,
    title: input.title.trim().slice(0, SCHEMA_LIMITS.titleMax),
    bankOrPayer: input.bankOrPayer.trim().slice(0, SCHEMA_LIMITS.vendorNameMax),
    fdAccountNo: input.fdAccountNo.trim().slice(0, SCHEMA_LIMITS.invoiceRefMax),
    grossAmount: Math.min(gross, SCHEMA_LIMITS.maxExpenseAmount),
    tdsDeducted: Math.min(tds, SCHEMA_LIMITS.maxExpenseAmount),
    netAmount: Math.min(net, SCHEMA_LIMITS.maxExpenseAmount),
    creditMode: input.creditMode,
    referenceNo: input.referenceNo.trim().slice(0, SCHEMA_LIMITS.referenceNoMax),
    notes: input.notes.trim().slice(0, SCHEMA_LIMITS.expenseNotesMax),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isUpdate) {
      await updateDoc(doc(db, 'societyIncomes', incomeId), fields);
    } else {
      await setDoc(doc(db, 'societyIncomes', incomeId), {
        incomeId,
        financialYearId: input.financialYearId,
        ...fields,
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
      });
    }
    return incomeId;
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteSocietyIncome(incomeId: string): Promise<void> {
  const path = `societyIncomes/${incomeId}`;
  try {
    await deleteDoc(doc(db, 'societyIncomes', incomeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Member Dues (What Members Owe)
// ---------------------------------------------------------------------------
export async function generateBulkDuesForFlats(input: {
  financialYearId: string;
  flats: FlatUnit[];
  fyMonthIndex: number;
  type: DueType;
  titlePrefix: string;
  overrideAmount?: number;
  dueDate: string;
  createdBy: string;
}): Promise<number> {
  const activeFlats = input.flats.filter((f) => f.isActive);
  if (activeFlats.length === 0) return 0;

  const months = getFiscalMonthsForFy(input.financialYearId);
  const monthSpec = months[input.fyMonthIndex - 1];
  if (!monthSpec) throw new Error('Invalid fiscal month selected.');

  const batch = writeBatch(db);
  let count = 0;

  for (const flat of activeFlats) {
    const amount =
      input.overrideAmount && input.overrideAmount > 0
        ? input.overrideAmount
        : flat.defaultMonthlyFee;
    if (amount <= 0) continue;

    const dueId =
      input.type === 'maintenance'
        ? `DUE_${input.financialYearId}_${flat.flatId}_M${String(input.fyMonthIndex).padStart(2, '0')}`.slice(
            0,
            120
          )
        : `LEVY_${input.financialYearId}_${flat.flatId}_M${String(input.fyMonthIndex).padStart(2, '0')}_${Date.now().toString(36).toUpperCase()}`.slice(
            0,
            120
          );

    const fyLabel = getFyBounds(input.financialYearId).label;
    const title =
      input.type === 'maintenance'
        ? `${fyLabel} Yearly Maintenance`
        : `${input.titlePrefix.trim()} (${monthSpec.monthLabel})`;

    batch.set(doc(db, 'dues', dueId), {
      dueId,
      financialYearId: input.financialYearId,
      flatId: flat.flatId,
      flatNumber: flat.flatNumber,
      memberUid: flat.residentUid || 'unassigned',
      memberEmail: normalizeEmail(flat.residentEmail ?? ''),
      fyMonthIndex: monthSpec.fyMonthIndex,
      billingMonth: monthSpec.billingMonth,
      monthLabel: monthSpec.monthLabel,
      type: input.type,
      title: title.slice(0, SCHEMA_LIMITS.titleMax),
      amountOwed: Math.min(Math.round(amount), SCHEMA_LIMITS.maxDueAmount),
      dueDate: input.dueDate || monthSpec.defaultDueDate,
      createdBy: input.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count += 1;
  }

  try {
    if (count > 0) {
      await batch.commit();
    }
    return count;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'dues/bulk');
  }
}

export async function deleteMemberDue(dueId: string): Promise<void> {
  const path = `dues/${dueId}`;
  try {
    await deleteDoc(doc(db, 'dues', dueId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Member Payments (What Members Have Paid)
// ---------------------------------------------------------------------------
export async function recordMemberPayment(input: {
  financialYearId: string;
  flat: FlatUnit;
  amountPaid: number;
  paymentDate: string;
  paymentMode: PaymentMode;
  referenceNo: string;
  notes: string;
  recordedBy: string;
}): Promise<string> {
  if (!isDateWithinFy(input.paymentDate, input.financialYearId)) {
    const { startDate, endDate } = getFyBounds(input.financialYearId);
    throw new Error(
      `Payment date must fall within ${startDate} to ${endDate} for ${input.financialYearId}.`
    );
  }
  const monthInfo = getFyMonthInfoFromIsoDate(input.paymentDate);
  if (!monthInfo) throw new Error('Invalid payment date.');
  if (!Number.isFinite(input.amountPaid) || input.amountPaid <= 0) {
    throw new Error('Payment amount must be greater than ₹0.');
  }

  const paymentId = makeId('PAY');
  const fyShort = input.financialYearId.replace(/[^0-9]/g, '').slice(-4);
  const receiptNumber = `RCPT-${fyShort}-${Math.floor(1000 + Math.random() * 9000)}`;
  const path = `payments/${paymentId}`;

  try {
    await setDoc(doc(db, 'payments', paymentId), {
      paymentId,
      financialYearId: input.financialYearId,
      flatId: input.flat.flatId,
      flatNumber: input.flat.flatNumber,
      memberUid: input.flat.residentUid || 'unassigned',
      memberEmail: normalizeEmail(input.flat.residentEmail ?? ''),
      fyMonthIndex: monthInfo.fyMonthIndex,
      monthLabel: monthInfo.monthLabel,
      amountPaid: Math.min(Math.round(input.amountPaid), SCHEMA_LIMITS.maxDueAmount),
      paymentDate: input.paymentDate,
      paymentMode: input.paymentMode,
      referenceNo: input.referenceNo.trim().slice(0, SCHEMA_LIMITS.referenceNoMax),
      receiptNumber,
      notes: input.notes.trim().slice(0, SCHEMA_LIMITS.paymentNotesMax),
      recordedBy: input.recordedBy,
      createdAt: serverTimestamp(),
    });
    return receiptNumber;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMemberPayment(paymentId: string): Promise<void> {
  const path = `payments/${paymentId}`;
  try {
    await deleteDoc(doc(db, 'payments', paymentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Admin Utility: Clear All Ledger Records (Preserves Member & Admin Accounts)
// ---------------------------------------------------------------------------
async function deleteCollectionDocs(collectionName: string): Promise<number> {
  let deletedTotal = 0;
  let hasMore = true;
  while (hasMore) {
    const snap = await getDocs(query(collection(db, collectionName), limit(300)));
    if (snap.empty) {
      hasMore = false;
      break;
    }
    const batch = writeBatch(db);
    snap.docs.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
    deletedTotal += snap.size;
    if (snap.size < 300) {
      hasMore = false;
    }
  }
  return deletedTotal;
}

export async function clearAllLedgerData(): Promise<number> {
  try {
    const collections = ['payments', 'dues', 'expenses', 'societyIncomes', 'flats', 'financialYears'];
    let totalRemoved = 0;
    for (const col of collections) {
      totalRemoved += await deleteCollectionDocs(col);
    }
    return totalRemoved;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'clearAllLedgerData');
  }
}

export type { MemberDue, MemberPayment };
