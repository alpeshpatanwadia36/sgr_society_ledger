export interface FiscalMonthSpec {
  fyMonthIndex: number; // 1 = Apr .. 12 = Mar
  calMonth: number; // 1..12
  shortName: string;
  fullName: string;
  year: number;
  billingMonth: string; // YYYY-MM
  monthLabel: string; // "Apr 2026"
  defaultDueDate: string; // YYYY-MM-10
}

const FISCAL_MONTH_DEFINITIONS: readonly {
  fyMonthIndex: number;
  calMonth: number;
  shortName: string;
  fullName: string;
  yearOffset: 0 | 1;
}[] = [
  { fyMonthIndex: 1, calMonth: 4, shortName: 'Apr', fullName: 'April', yearOffset: 0 },
  { fyMonthIndex: 2, calMonth: 5, shortName: 'May', fullName: 'May', yearOffset: 0 },
  { fyMonthIndex: 3, calMonth: 6, shortName: 'Jun', fullName: 'June', yearOffset: 0 },
  { fyMonthIndex: 4, calMonth: 7, shortName: 'Jul', fullName: 'July', yearOffset: 0 },
  { fyMonthIndex: 5, calMonth: 8, shortName: 'Aug', fullName: 'August', yearOffset: 0 },
  { fyMonthIndex: 6, calMonth: 9, shortName: 'Sep', fullName: 'September', yearOffset: 0 },
  { fyMonthIndex: 7, calMonth: 10, shortName: 'Oct', fullName: 'October', yearOffset: 0 },
  { fyMonthIndex: 8, calMonth: 11, shortName: 'Nov', fullName: 'November', yearOffset: 0 },
  { fyMonthIndex: 9, calMonth: 12, shortName: 'Dec', fullName: 'December', yearOffset: 0 },
  { fyMonthIndex: 10, calMonth: 1, shortName: 'Jan', fullName: 'January', yearOffset: 1 },
  { fyMonthIndex: 11, calMonth: 2, shortName: 'Feb', fullName: 'February', yearOffset: 1 },
  { fyMonthIndex: 12, calMonth: 3, shortName: 'Mar', fullName: 'March', yearOffset: 1 },
];

export function buildFyId(startYear: number): string {
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `FY${startYear}-${endShort}`;
}

export function getFyBounds(fyId: string): {
  fyId: string;
  startYear: number;
  endYear: number;
  startDate: string;
  endDate: string;
  label: string;
} {
  const match = /^FY([0-9]{4})-([0-9]{2})$/.exec(fyId);
  const startYear = match ? Number(match[1]) : getCurrentStartYear();
  const endYear = startYear + 1;
  const endShort = String(endYear % 100).padStart(2, '0');
  return {
    fyId: `FY${startYear}-${endShort}`,
    startYear,
    endYear,
    startDate: `${startYear}-04-01`,
    endDate: `${endYear}-03-31`,
    label: `FY ${startYear}-${endShort}`,
  };
}

export function getCurrentStartYear(now: Date = new Date()): number {
  const month = now.getMonth() + 1; // 1..12
  const year = now.getFullYear();
  return month >= 4 ? year : year - 1;
}

export function getCurrentFyId(now: Date = new Date()): string {
  return buildFyId(getCurrentStartYear(now));
}

export function getTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getFiscalMonthsForFy(fyId: string): FiscalMonthSpec[] {
  const { startYear } = getFyBounds(fyId);
  return FISCAL_MONTH_DEFINITIONS.map((m) => {
    const year = startYear + m.yearOffset;
    const mm = String(m.calMonth).padStart(2, '0');
    return {
      fyMonthIndex: m.fyMonthIndex,
      calMonth: m.calMonth,
      shortName: m.shortName,
      fullName: m.fullName,
      year,
      billingMonth: `${year}-${mm}`,
      monthLabel: `${m.shortName} ${year}`,
      defaultDueDate: `${year}-${mm}-10`,
    };
  });
}

export function getFyMonthInfoFromIsoDate(isoDate: string): {
  fyId: string;
  fyMonthIndex: number;
  billingMonth: string;
  monthLabel: string;
} | null {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;

  const startYear = month >= 4 ? year : year - 1;
  const fyId = buildFyId(startYear);
  const fyMonthIndex = month >= 4 ? month - 3 : month + 9;
  const def = FISCAL_MONTH_DEFINITIONS[fyMonthIndex - 1];
  const mm = String(month).padStart(2, '0');

  return {
    fyId,
    fyMonthIndex,
    billingMonth: `${year}-${mm}`,
    monthLabel: `${def.shortName} ${year}`,
  };
}

export function isDateWithinFy(isoDate: string, fyId: string): boolean {
  const { startDate, endDate } = getFyBounds(fyId);
  return isoDate >= startDate && isoDate <= endDate;
}

export function getDefaultDateForFy(fyId: string): string {
  const today = getTodayIso();
  if (isDateWithinFy(today, fyId)) return today;
  const { startDate } = getFyBounds(fyId);
  return startDate;
}

export function getFyQuarterFromMonthIndex(fyMonthIndex: number): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  if (fyMonthIndex <= 3) return 'Q1';
  if (fyMonthIndex <= 6) return 'Q2';
  if (fyMonthIndex <= 9) return 'Q3';
  return 'Q4';
}

export interface FiscalQuarterSpec {
  quarter: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  label: string;
  rangeLabel: string;
  creditDate: string; // Typical quarterly FD interest credit date (30 Jun, 30 Sep, 31 Dec, 31 Mar)
}

export function getFiscalQuartersForFy(fyId: string): FiscalQuarterSpec[] {
  const { startYear, endYear } = getFyBounds(fyId);
  return [
    {
      quarter: 'Q1',
      label: `Q1 (Apr–Jun ${startYear})`,
      rangeLabel: `Apr–Jun ${startYear}`,
      creditDate: `${startYear}-06-30`,
    },
    {
      quarter: 'Q2',
      label: `Q2 (Jul–Sep ${startYear})`,
      rangeLabel: `Jul–Sep ${startYear}`,
      creditDate: `${startYear}-09-30`,
    },
    {
      quarter: 'Q3',
      label: `Q3 (Oct–Dec ${startYear})`,
      rangeLabel: `Oct–Dec ${startYear}`,
      creditDate: `${startYear}-12-31`,
    },
    {
      quarter: 'Q4',
      label: `Q4 (Jan–Mar ${endYear})`,
      rangeLabel: `Jan–Mar ${endYear}`,
      creditDate: `${endYear}-03-31`,
    },
  ];
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return showDecimals ? inrDecimalFormatter.format(safe) : inrFormatter.format(safe);
}

export function formatCompactINR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(0)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

export function formatDisplayDate(isoDate: string): string {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mIdx = Number(match[2]) - 1;
  return `${match[3]} ${months[mIdx] ?? match[2]} ${match[1]}`;
}

export function sanitizeIdSegment(raw: string, fallback = 'ID'): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned.slice(0, 40) : fallback;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
