import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { Customer, Invoice, Quotation, SiteSettings } from '../types/nexora';
import { formatUSD, type ComputedLedgerRow } from './accounting';

export function exportToCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportToExcel(filename: string, sheetName: string, rows: Array<Record<string, unknown>>): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Notice: 'No records in selected filter' }]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTablePdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  filename: string,
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(7, 9, 15);
  doc.rect(0, 0, pageWidth, 72, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('NEXORA', 36, 34);
  doc.setTextColor(226, 232, 240);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(title, 36, 52);
  doc.text(subtitle, pageWidth - 36, 52, { align: 'right' });

  let y = 100;
  const colWidth = (pageWidth - 72) / Math.max(1, headers.length);

  // Table header
  doc.setFillColor(241, 245, 249);
  doc.rect(36, y - 14, pageWidth - 72, 22, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  headers.forEach((h, i) => {
    doc.text(String(h).slice(0, 22), 40 + i * colWidth, y);
  });
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  for (const row of rows) {
    if (y > doc.internal.pageSize.getHeight() - 48) {
      doc.addPage();
      y = 48;
    }
    row.forEach((cell, i) => {
      doc.text(String(cell ?? '').slice(0, 28), 40 + i * colWidth, y);
    });
    doc.setDrawColor(226, 232, 240);
    doc.line(36, y + 6, pageWidth - 36, y + 6);
    y += 18;
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportInvoiceOrQuotePdf(
  kind: 'INVOICE' | 'QUOTATION',
  docData: Invoice | Quotation,
  settings: SiteSettings,
  customer?: Customer,
): void {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const w = pdf.internal.pageSize.getWidth();

  // Dark luxury header
  pdf.setFillColor(7, 9, 15);
  pdf.rect(0, 0, w, 108, 'F');
  pdf.setDrawColor(212, 175, 55);
  pdf.setLineWidth(2);
  pdf.line(0, 108, w, 108);

  pdf.setTextColor(212, 175, 55);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(22);
  pdf.text(settings.companyName || 'NEXORA', 40, 46);

  pdf.setTextColor(203, 213, 225);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.text(settings.tagline || 'Innovate. Create. Grow.', 40, 64);
  pdf.text(`${settings.location} · ${settings.phone}`, 40, 80);
  if (settings.email) pdf.text(settings.email, 40, 94);

  const docNumber =
    kind === 'INVOICE'
      ? (docData as Invoice).invoiceNumber
      : (docData as Quotation).quotationNumber;

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(kind, w - 40, 48, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  pdf.setTextColor(212, 175, 55);
  pdf.text(docNumber, w - 40, 68, { align: 'right' });
  pdf.setTextColor(203, 213, 225);
  pdf.setFontSize(9);
  pdf.text(`Status: ${docData.status}`, w - 40, 86, { align: 'right' });

  // Client & Meta block
  let y = 142;
  pdf.setTextColor(100, 116, 139);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text('BILLED TO', 40, y);
  pdf.text('DOCUMENT DETAILS', w - 210, y);

  y += 16;
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(docData.customerName, 40, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  if (customer?.businessName) {
    y += 14;
    pdf.text(customer.businessName, 40, y);
  }
  if (customer?.phone || (docData as Quotation).customerPhone) {
    y += 14;
    pdf.text(`Phone: ${customer?.phone || (docData as Quotation).customerPhone || ''}`, 40, y);
  }
  if (customer?.address) {
    y += 14;
    pdf.text(customer.address.slice(0, 55), 40, y);
  }

  let metaY = 158;
  if (kind === 'INVOICE') {
    const inv = docData as Invoice;
    pdf.text(`Invoice Date: ${inv.invoiceDate}`, w - 210, metaY);
    metaY += 14;
    pdf.text(`Due Date: ${inv.dueDate}`, w - 210, metaY);
    if (inv.projectTitle) {
      metaY += 14;
      pdf.text(`Project: ${inv.projectTitle.slice(0, 28)}`, w - 210, metaY);
    }
  } else {
    const q = docData as Quotation;
    pdf.text(`Valid Until: ${q.validityDate}`, w - 210, metaY);
  }

  // Items Table
  y = Math.max(y, metaY) + 34;
  pdf.setFillColor(15, 23, 42);
  pdf.rect(40, y, w - 80, 24, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.text('DESCRIPTION', 50, y + 15);
  pdf.text('QTY', w - 220, y + 15, { align: 'right' });
  pdf.text('UNIT PRICE', w - 130, y + 15, { align: 'right' });
  pdf.text('TOTAL', w - 50, y + 15, { align: 'right' });

  y += 38;
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  for (const item of docData.items) {
    pdf.text(item.description.slice(0, 52), 50, y);
    pdf.text(String(item.quantity), w - 220, y, { align: 'right' });
    pdf.text(formatUSD(item.unitPrice), w - 130, y, { align: 'right' });
    pdf.text(formatUSD(item.total), w - 50, y, { align: 'right' });
    pdf.setDrawColor(226, 232, 240);
    pdf.line(40, y + 8, w - 40, y + 8);
    y += 22;
  }

  // Totals
  y += 16;
  const totalVal = kind === 'INVOICE' ? (docData as Invoice).totalAmount : (docData as Quotation).totalValue;
  pdf.setFontSize(9.5);
  pdf.text('Subtotal:', w - 170, y);
  pdf.text(formatUSD(docData.subtotal), w - 50, y, { align: 'right' });
  y += 16;
  pdf.text('Discount:', w - 170, y);
  pdf.text(formatUSD(docData.discount), w - 50, y, { align: 'right' });
  y += 16;
  pdf.text(`Tax (${docData.taxRate}%):`, w - 170, y);
  pdf.text(formatUSD(docData.taxAmount), w - 50, y, { align: 'right' });
  y += 20;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text('Total:', w - 170, y);
  pdf.text(formatUSD(totalVal), w - 50, y, { align: 'right' });

  if (kind === 'INVOICE') {
    const inv = docData as Invoice;
    y += 18;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.text('Paid / Advance:', w - 170, y);
    pdf.text(formatUSD(inv.advanceReceived), w - 50, y, { align: 'right' });
    y += 16;
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(180, 83, 9);
    pdf.text('Balance Due:', w - 170, y);
    pdf.text(formatUSD(inv.remainingBalance), w - 50, y, { align: 'right' });
  }

  if (docData.terms) {
    y += 38;
    pdf.setTextColor(71, 85, 105);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.text('TERMS & CONDITIONS', 40, y);
    y += 14;
    pdf.setFont('helvetica', 'normal');
    const lines = pdf.splitTextToSize(docData.terms, w - 80);
    pdf.text(lines, 40, y);
  }

  pdf.save(`${docNumber}.pdf`);
}

export function exportCustomerLedgerPdf(
  customer: Customer,
  rows: ComputedLedgerRow[],
  openingBalance: number,
  closingBalance: number,
): void {
  const tableRows = rows.map((r) => [
    r.date,
    r.entryCode,
    r.entryType,
    r.reference,
    r.debit > 0 ? formatUSD(r.debit) : '-',
    r.credit > 0 ? formatUSD(r.credit) : '-',
    formatUSD(r.runningBalance),
  ]);
  exportTablePdf(
    `Customer Ledger — ${customer.fullName} (${customer.customerCode})`,
    `Opening: ${formatUSD(openingBalance)} | Closing Balance: ${formatUSD(closingBalance)}`,
    ['Date', 'Entry ID', 'Type', 'Reference', 'Debit', 'Credit', 'Balance'],
    tableRows,
    `Ledger_${customer.customerCode}`,
  );
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth: number = 1200,
  quality: number = 0.78,
): Promise<{ dataUrl: string; sizeBytes: number; mimeType: string }> {
  if (!file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve({ dataUrl: result, sizeBytes: result.length, mimeType: file.type || 'application/octet-stream' });
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = bitmapUrl;
    });
    const scale = Math.min(1, maxWidth / Math.max(1, img.width));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, quality);
    return { dataUrl, sizeBytes: dataUrl.length, mimeType };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
