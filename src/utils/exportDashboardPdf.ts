import { jsPDF } from 'jspdf';
import type { FinancialYear } from '../types/society';
import { formatDisplayDate } from './financialYear';

export interface PdfCategoryRow {
  label: string;
  count: number;
  share: number;
  amount: number;
  color: string;
}

export interface PdfMultiFyRow {
  label: string;
  byFy: Record<string, number>;
  total: number;
  color: string;
}

export interface PdfMonthlyPoint {
  month: string;
  fullLabel: string;
  expense: number;
}

export interface DashboardPdfPayload {
  activeFy: FinancialYear;
  sortedFinancialYears: FinancialYear[];
  totalSpent: number;
  expenseCount: number;
  annualBudget: number;
  budgetUtilization: number;
  monthlyBudgetTarget: number;
  totalSocietyIncome: number;
  incomeCount: number;
  netCashflow: number;
  incomeScope: 'active' | 'all';
  expenseScope: 'active' | 'all';
  incomeRows: PdfCategoryRow[];
  expenseRows: PdfCategoryRow[];
  multiFyIncome: {
    rows: PdfMultiFyRow[];
    fyTotals: Record<string, number>;
    grandTotal: number;
  };
  multiFyExpense: {
    rows: PdfMultiFyRow[];
    fyTotals: Record<string, number>;
    grandTotal: number;
  };
  monthlyChartData: PdfMonthlyPoint[];
}

function formatPdfINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.abs(safe));
  return safe < 0 ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

function formatPdfCompactINR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 10_000_000) return `${sign}Rs.${(abs / 10_000_000).toFixed(1)}Cr`;
  if (abs >= 100_000) return `${sign}Rs.${(abs / 100_000).toFixed(1)}L`;
  if (abs >= 1_000) return `${sign}Rs.${Math.round(abs / 1_000)}K`;
  return `${sign}Rs.${Math.round(abs)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length !== 6) return [4, 120, 87];
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  if ([r, g, b].some((v) => Number.isNaN(v))) return [4, 120, 87];
  return [r, g, b];
}

function truncateText(doc: jsPDF, text: string, maxWidthMm: number): string {
  if (doc.getTextWidth(text) <= maxWidthMm) return text;
  let trimmed = text;
  while (trimmed.length > 3 && doc.getTextWidth(`${trimmed}...`) > maxWidthMm) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
}

export function exportDashboardPdf(data: DashboardPdfPayload): string {
  const pageWidth = 297; // A4 landscape width in mm
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 273 mm

  const useMultiIncome = data.incomeScope === 'all' && data.sortedFinancialYears.length > 1;
  const useMultiExpense = data.expenseScope === 'all' && data.sortedFinancialYears.length > 1;

  const incomeRowCount = useMultiIncome
    ? Math.max(data.multiFyIncome.rows.length, 1)
    : Math.max(data.incomeRows.length, 1);
  const expenseRowCount = useMultiExpense
    ? Math.max(data.multiFyExpense.rows.length, 1)
    : Math.max(data.expenseRows.length, 1);
  const maxTableRows = Math.max(incomeRowCount, expenseRowCount);

  // Vertical layout blueprint (always fits onto ONE single continuous PDF page)
  const headerBottomY = 26;
  const kpiY = headerBottomY + 4;
  const kpiHeight = 22;
  const tablesY = kpiY + kpiHeight + 5.5;
  const tableHeaderBlockH = 14;
  const tableColHeaderH = 7;
  const tableRowH = 6.8;
  const tableFooterH = 8;
  const tablesHeight = Math.max(
    48,
    tableHeaderBlockH + tableColHeaderH + maxTableRows * tableRowH + tableFooterH + 2
  );
  const chartY = tablesY + tablesHeight + 5.5;
  const chartHeight = 68;
  const footerSpace = 11;
  const pageHeight = Math.max(210, Math.ceil(chartY + chartHeight + footerSpace));

  const doc = new jsPDF({
    orientation: pageHeight <= pageWidth ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [pageWidth, pageHeight],
  });

  // Subtle page background
  doc.setFillColor(248, 250, 252); // slate-50
  doc.rect(0, 0, pageWidth, pageHeight, 'F');

  // -------------------------------------------------------------------------
  // 1. Header Band
  // -------------------------------------------------------------------------
  doc.setFillColor(4, 120, 87); // emerald-700 accent bar
  doc.rect(marginX, 10, 2.2, 12.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text('Shyam Gopika Residency', marginX + 5, 15.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105); // slate-600
  doc.text(
    `Financial Dashboard Overview  |  ${data.activeFy.label} (${formatDisplayDate(
      data.activeFy.startDate
    )} - ${formatDisplayDate(data.activeFy.endDate)})`,
    marginX + 5,
    21
  );

  const generatedAt = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139); // slate-500
  doc.text(`Generated: ${generatedAt}`, pageWidth - marginX, 15, { align: 'right' });
  doc.text(
    'Near Parivar Char Rasta, Waghodia-Dabhoi Ring Road, Bapod, Vadodara - 390019',
    pageWidth - marginX,
    20.5,
    { align: 'right' }
  );

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(marginX, headerBottomY, pageWidth - marginX, headerBottomY);

  // -------------------------------------------------------------------------
  // 2. Top 3-KPI Summary Strip
  // -------------------------------------------------------------------------
  const kpiGap = 5;
  const kpiCardW = (contentWidth - kpiGap * 2) / 3;

  const kpiCards = [
    {
      label: `Total Expenses  (${data.activeFy.label})`,
      value: formatPdfINR(data.totalSpent),
      valueColor: [15, 23, 42] as [number, number, number],
      subLeft: `${data.expenseCount} vouchers`,
      subRight:
        data.annualBudget > 0 ? `${data.budgetUtilization}% of budget` : 'No budget set',
      subRightColor:
        data.budgetUtilization > 100
          ? ([185, 28, 28] as [number, number, number])
          : data.budgetUtilization > 85
            ? ([180, 83, 9] as [number, number, number])
            : ([4, 120, 87] as [number, number, number]),
    },
    {
      label: `Society Income  (${data.activeFy.label})`,
      value: formatPdfINR(data.totalSocietyIncome),
      valueColor: [4, 120, 87] as [number, number, number],
      subLeft: `${data.incomeCount} credits  |  FD, Maintenance & Other`,
      subRight: '',
      subRightColor: [100, 116, 139] as [number, number, number],
    },
    {
      label: data.netCashflow >= 0 ? 'Net Account Surplus' : 'Net Account Deficit',
      value: formatPdfINR(data.netCashflow),
      valueColor:
        data.netCashflow >= 0
          ? ([4, 120, 87] as [number, number, number])
          : ([185, 28, 28] as [number, number, number]),
      subLeft: 'Society income minus total expenses',
      subRight: '',
      subRightColor: [100, 116, 139] as [number, number, number],
    },
  ];

  kpiCards.forEach((card, idx) => {
    const x = marginX + idx * (kpiCardW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, kpiY, kpiCardW, kpiHeight, 2.2, 2.2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(card.label, x + 4.5, kpiY + 5.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...card.valueColor);
    doc.text(card.value, x + 4.5, kpiY + 13.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(card.subLeft, x + 4.5, kpiY + 18.8);

    if (card.subRight) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...card.subRightColor);
      doc.text(card.subRight, x + kpiCardW - 4.5, kpiY + 18.8, { align: 'right' });
    }
  });

  // -------------------------------------------------------------------------
  // 3. Side-by-Side Category List Tables (Society Income Left, Expenses Right)
  // -------------------------------------------------------------------------
  const tableGap = 5;
  const tableW = (contentWidth - tableGap) / 2;

  const drawSingleFyCategoryCard = (opts: {
    x: number;
    title: string;
    subtitle: string;
    colLabel: string;
    countColLabel: string;
    rows: PdfCategoryRow[];
    totalLabel: string;
    totalCount: number;
    totalAmount: number;
    amountColor: [number, number, number];
    emptyMessage: string;
  }) => {
    const { x } = opts;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, tablesY, tableW, tablesHeight, 2.2, 2.2, 'FD');

    // Card header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(opts.title, x + 4.5, tablesY + 6.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(opts.subtitle, x + 4.5, tablesY + 10.8);

    // Table column header bar
    const colY = tablesY + tableHeaderBlockH;
    doc.setFillColor(248, 250, 252);
    doc.rect(x + 0.2, colY, tableW - 0.4, tableColHeaderH, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(x, colY, x + tableW, colY);
    doc.line(x, colY + tableColHeaderH, x + tableW, colY + tableColHeaderH);

    const colCountX = x + tableW - 50;
    const colShareX = x + tableW - 32;
    const colAmountX = x + tableW - 4.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(opts.colLabel, x + 4.5, colY + 4.7);
    doc.text(opts.countColLabel, colCountX, colY + 4.7, { align: 'right' });
    doc.text('Share', colShareX, colY + 4.7, { align: 'right' });
    doc.text('Amount (INR)', colAmountX, colY + 4.7, { align: 'right' });

    const bodyStartY = colY + tableColHeaderH;
    if (opts.rows.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(148, 163, 184);
      doc.text(opts.emptyMessage, x + tableW / 2, bodyStartY + 12, { align: 'center' });
    } else {
      opts.rows.forEach((row, idx) => {
        const ry = bodyStartY + idx * tableRowH;
        if (idx > 0) {
          doc.setDrawColor(241, 245, 249);
          doc.setLineWidth(0.2);
          doc.line(x + 3, ry, x + tableW - 3, ry);
        }

        const [r, g, b] = hexToRgb(row.color);
        doc.setFillColor(r, g, b);
        doc.rect(x + 4.5, ry + 2.3, 2.3, 2.3, 'F');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(30, 41, 59);
        const maxLabelW = colCountX - (x + 9) - 10;
        doc.text(truncateText(doc, row.label, maxLabelW), x + 8.5, ry + 4.6);

        doc.setFontSize(7.8);
        doc.setTextColor(71, 85, 105);
        doc.text(String(row.count), colCountX, ry + 4.6, { align: 'right' });
        doc.text(`${row.share.toFixed(1)}%`, colShareX, ry + 4.6, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(...opts.amountColor);
        doc.text(formatPdfINR(row.amount), colAmountX, ry + 4.6, { align: 'right' });
      });
    }

    // Bold Total Footer Row anchored to bottom of card
    const footerY = tablesY + tablesHeight - tableFooterH;
    doc.setFillColor(248, 250, 252);
    doc.rect(x + 0.2, footerY, tableW - 0.4, tableFooterH - 0.3, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.4);
    doc.line(x, footerY, x + tableW, footerY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(15, 23, 42);
    doc.text(opts.totalLabel, x + 4.5, footerY + 5.3);

    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    doc.text(String(opts.totalCount), colCountX, footerY + 5.3, { align: 'right' });
    doc.text(opts.totalAmount > 0 ? '100%' : '0%', colShareX, footerY + 5.3, { align: 'right' });

    doc.setFontSize(8.6);
    doc.setTextColor(...opts.amountColor);
    doc.text(formatPdfINR(opts.totalAmount), colAmountX, footerY + 5.3, { align: 'right' });
  };

  const drawMultiFyCategoryCard = (opts: {
    x: number;
    title: string;
    subtitle: string;
    colLabel: string;
    rows: PdfMultiFyRow[];
    fyTotals: Record<string, number>;
    grandTotal: number;
    totalLabel: string;
    amountColor: [number, number, number];
    emptyMessage: string;
  }) => {
    const { x } = opts;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, tablesY, tableW, tablesHeight, 2.2, 2.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(opts.title, x + 4.5, tablesY + 6.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(opts.subtitle, x + 4.5, tablesY + 10.8);

    const colY = tablesY + tableHeaderBlockH;
    doc.setFillColor(248, 250, 252);
    doc.rect(x + 0.2, colY, tableW - 0.4, tableColHeaderH, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(x, colY, x + tableW, colY);
    doc.line(x, colY + tableColHeaderH, x + tableW, colY + tableColHeaderH);

    // Show up to 3 most recent FY columns + Total so columns never collide
    const fyCols = data.sortedFinancialYears.slice(-3);
    const colAmountX = x + tableW - 4.5;
    const fyColSpacing = 24;
    const firstFyRightX = colAmountX - 28;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(100, 116, 139);
    doc.text(opts.colLabel, x + 4.5, colY + 4.7);
    fyCols.forEach((fy, i) => {
      const cx = firstFyRightX - (fyCols.length - 1 - i) * fyColSpacing;
      doc.text(fy.label, cx, colY + 4.7, { align: 'right' });
    });
    doc.text('Total', colAmountX, colY + 4.7, { align: 'right' });

    const bodyStartY = colY + tableColHeaderH;
    const maxLabelW =
      firstFyRightX - (fyCols.length - 1) * fyColSpacing - (x + 9) - 20;

    if (opts.rows.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(148, 163, 184);
      doc.text(opts.emptyMessage, x + tableW / 2, bodyStartY + 12, { align: 'center' });
    } else {
      opts.rows.forEach((row, idx) => {
        const ry = bodyStartY + idx * tableRowH;
        if (idx > 0) {
          doc.setDrawColor(241, 245, 249);
          doc.setLineWidth(0.2);
          doc.line(x + 3, ry, x + tableW - 3, ry);
        }

        const [r, g, b] = hexToRgb(row.color);
        doc.setFillColor(r, g, b);
        doc.rect(x + 4.5, ry + 2.3, 2.3, 2.3, 'F');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(30, 41, 59);
        doc.text(truncateText(doc, row.label, Math.max(24, maxLabelW)), x + 8.5, ry + 4.6);

        doc.setFontSize(7.4);
        doc.setTextColor(71, 85, 105);
        fyCols.forEach((fy, i) => {
          const cx = firstFyRightX - (fyCols.length - 1 - i) * fyColSpacing;
          doc.text(formatPdfINR(row.byFy[fy.fyId] ?? 0), cx, ry + 4.6, { align: 'right' });
        });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...opts.amountColor);
        doc.text(formatPdfINR(row.total), colAmountX, ry + 4.6, { align: 'right' });
      });
    }

    const footerY = tablesY + tablesHeight - tableFooterH;
    doc.setFillColor(248, 250, 252);
    doc.rect(x + 0.2, footerY, tableW - 0.4, tableFooterH - 0.3, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.4);
    doc.line(x, footerY, x + tableW, footerY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(opts.totalLabel, x + 4.5, footerY + 5.3);

    doc.setFontSize(7.4);
    doc.setTextColor(51, 65, 85);
    fyCols.forEach((fy, i) => {
      const cx = firstFyRightX - (fyCols.length - 1 - i) * fyColSpacing;
      doc.text(formatPdfINR(opts.fyTotals[fy.fyId] ?? 0), cx, footerY + 5.3, {
        align: 'right',
      });
    });

    doc.setFontSize(8.4);
    doc.setTextColor(...opts.amountColor);
    doc.text(formatPdfINR(opts.grandTotal), colAmountX, footerY + 5.3, { align: 'right' });
  };

  // Left table: Society Income by Category
  if (useMultiIncome) {
    drawMultiFyCategoryCard({
      x: marginX,
      title: 'Society Income by Category  |  All Financial Years',
      subtitle: 'Year-wise society income breakdown and totals',
      colLabel: 'Income Category',
      rows: data.multiFyIncome.rows,
      fyTotals: data.multiFyIncome.fyTotals,
      grandTotal: data.multiFyIncome.grandTotal,
      totalLabel: 'Total Society Income',
      amountColor: [4, 120, 87],
      emptyMessage: 'No society income recorded yet',
    });
  } else {
    drawSingleFyCategoryCard({
      x: marginX,
      title: `Society Income by Category  |  ${data.activeFy.label}`,
      subtitle: 'Category-wise society income breakdown and total',
      colLabel: 'Income Category',
      countColLabel: 'Entries',
      rows: data.incomeCount > 0 ? data.incomeRows : [],
      totalLabel: 'Total Society Income',
      totalCount: data.incomeCount,
      totalAmount: data.totalSocietyIncome,
      amountColor: [4, 120, 87],
      emptyMessage: `No society income recorded for ${data.activeFy.label}`,
    });
  }

  // Right table: Society Expenses by Category
  const rightTableX = marginX + tableW + tableGap;
  if (useMultiExpense) {
    drawMultiFyCategoryCard({
      x: rightTableX,
      title: 'Expenses by Category  |  All Financial Years',
      subtitle: 'Year-wise expense breakdown and totals',
      colLabel: 'Expense Category',
      rows: data.multiFyExpense.rows,
      fyTotals: data.multiFyExpense.fyTotals,
      grandTotal: data.multiFyExpense.grandTotal,
      totalLabel: 'Total Expenses',
      amountColor: [15, 23, 42],
      emptyMessage: 'No expenses recorded yet',
    });
  } else {
    drawSingleFyCategoryCard({
      x: rightTableX,
      title: `Expenses by Category  |  ${data.activeFy.label}`,
      subtitle: 'Financial year-wise expense breakdown by category and total',
      colLabel: 'Expense Category',
      countColLabel: 'Vouchers',
      rows: data.expenseRows,
      totalLabel: 'Total Expenses',
      totalCount: data.expenseCount,
      totalAmount: data.totalSpent,
      amountColor: [15, 23, 42],
      emptyMessage: `No expenses recorded for ${data.activeFy.label}`,
    });
  }

  // -------------------------------------------------------------------------
  // 4. Bottom Vector Chart: Monthly Society Expenses (Apr - Mar)
  // -------------------------------------------------------------------------
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, chartY, contentWidth, chartHeight, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Monthly Society Expenses  |  ${data.activeFy.label}`, marginX + 4.5, chartY + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `1 April ${data.activeFy.startDate.slice(0, 4)} to 31 March ${data.activeFy.endDate.slice(0, 4)}`,
    marginX + 4.5,
    chartY + 11
  );

  doc.setDrawColor(241, 245, 249);
  doc.setLineWidth(0.25);
  doc.line(marginX + 4.5, chartY + 13.5, marginX + contentWidth - 4.5, chartY + 13.5);

  const plotLeft = marginX + 20;
  const plotRight = marginX + contentWidth - 7;
  const plotTop = chartY + 18.5;
  const plotBottom = chartY + chartHeight - 10;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const maxExpense = Math.max(
    ...data.monthlyChartData.map((m) => m.expense),
    data.monthlyBudgetTarget,
    1000
  );
  // Nice rounded ceiling for clean Y-axis ticks
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxExpense)));
  const niceMax = Math.ceil((maxExpense * 1.15) / (magnitude / 2)) * (magnitude / 2);

  // Y-axis gridlines & labels
  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i += 1) {
    const ratio = i / gridSteps;
    const gy = plotBottom - ratio * plotH;
    const val = niceMax * ratio;

    doc.setDrawColor(i === 0 ? 203 : 226, i === 0 ? 213 : 232, i === 0 ? 225 : 240);
    doc.setLineWidth(i === 0 ? 0.35 : 0.2);
    doc.line(plotLeft, gy, plotRight, gy);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(formatPdfCompactINR(val), plotLeft - 2.5, gy + 1.1, { align: 'right' });
  }

  // Monthly bars (Apr -> Mar)
  const slotW = plotW / Math.max(data.monthlyChartData.length, 1);
  const barW = Math.min(12, slotW * 0.56);

  data.monthlyChartData.forEach((m, idx) => {
    const centerX = plotLeft + slotW * idx + slotW / 2;
    const barX = centerX - barW / 2;
    const barH = niceMax > 0 ? Math.max(0, (m.expense / niceMax) * plotH) : 0;

    if (barH > 0.3) {
      doc.setFillColor(4, 120, 87); // emerald-700
      doc.roundedRect(barX, plotBottom - barH, barW, barH, 1, 1, 'F');
      // Square off bottom corners neatly against axis
      if (barH > 1.5) {
        doc.rect(barX, plotBottom - 1.2, barW, 1.2, 'F');
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(30, 41, 59);
      doc.text(formatPdfCompactINR(m.expense), centerX, plotBottom - barH - 1.5, {
        align: 'center',
      });
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(m.month, centerX, plotBottom + 5, { align: 'center' });
  });

  // Optional Monthly Budget reference line
  if (data.monthlyBudgetTarget > 0 && data.monthlyBudgetTarget <= niceMax) {
    const budgetY = plotBottom - (data.monthlyBudgetTarget / niceMax) * plotH;
    doc.setDrawColor(180, 83, 9); // amber-700
    doc.setLineWidth(0.4);
    doc.setLineDashPattern([2, 1.5], 0);
    doc.line(plotLeft, budgetY, plotRight, budgetY);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(180, 83, 9);
    doc.text(
      `Monthly Budget ${formatPdfCompactINR(data.monthlyBudgetTarget)}`,
      plotRight,
      budgetY - 1.5,
      { align: 'right' }
    );
  }

  // -------------------------------------------------------------------------
  // 5. Footer
  // -------------------------------------------------------------------------
  const footerLineY = pageHeight - 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Shyam Gopika Residency  |  ${data.activeFy.label} Financial Overview`,
    marginX,
    footerLineY
  );
  doc.text('Single-Page Dashboard Export (Page 1 of 1)', pageWidth - marginX, footerLineY, {
    align: 'right',
  });

  const fileName = `Shyam-Gopika-Residency-Dashboard-${data.activeFy.fyId}.pdf`;
  doc.save(fileName);
  return fileName;
}
