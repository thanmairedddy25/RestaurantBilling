import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { Invoice } from "@/types/database";
import { formatDateTime } from "@/lib/format";

function pdfMoney(amount: number, symbol: string): string {
  // jsPDF built-in Helvetica doesn't support ₹ glyph cleanly in WinAnsi; map ₹ -> Rs. in PDF export
  const safeSymbol = symbol === "₹" ? "Rs. " : `${symbol}`;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  return `${amount < 0 ? "-" : ""}${safeSymbol}${formatted}`;
}

export function downloadInvoicePdf(invoice: Invoice): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const sym = invoice.currency_symbol || "₹";

  // Header
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text(invoice.restaurant_name, 40, 48);

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(80, 80, 80);
  doc.text(invoice.restaurant_address, 40, 65, { maxWidth: 320 });
  doc.text(
    `Phone: ${invoice.restaurant_phone}${invoice.restaurant_email ? ` | ${invoice.restaurant_email}` : ""}`,
    40,
    92
  );
  if (invoice.restaurant_gstin) {
    doc.text(`GSTIN: ${invoice.restaurant_gstin}`, 40, 106);
  }

  // Invoice badge right side
  doc.setTextColor(20, 20, 20);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("TAX INVOICE", 555, 48, { align: "right" });

  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.text(`Invoice #: ${invoice.invoice_number}`, 555, 66, { align: "right" });
  doc.text(`Order #: ${invoice.order_number}`, 555, 80, { align: "right" });
  doc.text(`Date: ${formatDateTime(invoice.issued_at)}`, 555, 94, { align: "right" });
  doc.text(`Status: ${invoice.payment_status.toUpperCase()}`, 555, 108, { align: "right" });

  // Divider
  doc.setDrawColor(220, 220, 220);
  doc.line(40, 122, 555, 122);

  // Customer & Order meta
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("Billed To:", 40, 142);
  doc.setFont("helvetica", "normal");
  doc.text(
    `${invoice.customer_name || "Walk-in Guest"}${invoice.customer_phone ? ` (${invoice.customer_phone})` : ""}`,
    40,
    157
  );
  const typeLabel =
    invoice.order_type === "dine_in"
      ? `Dine-In${invoice.table_number ? ` — Table ${invoice.table_number}` : ""}`
      : invoice.order_type === "takeaway"
      ? "Takeaway"
      : "Delivery";
  doc.text(`Service Type: ${typeLabel}`, 555, 142, { align: "right" });

  // Line items table
  const rows = (invoice.line_items_snapshot || []).map((item, idx) => [
    String(idx + 1),
    item.item_name,
    String(item.quantity),
    pdfMoney(Number(item.unit_price), sym),
    `${Number(item.tax_rate ?? invoice.tax_rate).toFixed(1)}%`,
    pdfMoney(Number(item.line_total), sym),
  ]);

  autoTable(doc, {
    startY: 175,
    head: [["#", "Item", "Qty", "Unit Price", "GST", "Total"]],
    body: rows,
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
    columnStyles: {
      0: { cellWidth: 28 },
      2: { halign: "right", cellWidth: 40 },
      3: { halign: "right", cellWidth: 85 },
      4: { halign: "right", cellWidth: 50 },
      5: { halign: "right", cellWidth: 90 },
    },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 340;

  // Summary breakdown
  let y = finalY + 20;
  const labelX = 365;
  const valX = 555;

  const drawRow = (label: string, val: string, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(bold ? 11 : 9.5);
    doc.text(label, labelX, y);
    doc.text(val, valX, y, { align: "right" });
    y += bold ? 18 : 15;
  };

  drawRow("Subtotal", pdfMoney(Number(invoice.subtotal), sym));
  if (Number(invoice.discount_amount) > 0) {
    drawRow("Discount", `- ${pdfMoney(Number(invoice.discount_amount), sym)}`);
  }
  drawRow(
    invoice.tax_inclusive ? "Taxable Value (Excl. Tax)" : "Taxable Value",
    pdfMoney(Number(invoice.taxable_amount), sym)
  );
  if (invoice.use_igst) {
    drawRow(`IGST (${Number(invoice.tax_rate).toFixed(2)}%)`, pdfMoney(Number(invoice.igst_amount), sym));
  } else {
    const half = (Number(invoice.tax_rate) / 2).toFixed(2);
    drawRow(`CGST (${half}%)`, pdfMoney(Number(invoice.cgst_amount), sym));
    drawRow(`SGST (${half}%)`, pdfMoney(Number(invoice.sgst_amount), sym));
  }
  if (Number(invoice.service_charge_amount) > 0) {
    drawRow("Service Charge", pdfMoney(Number(invoice.service_charge_amount), sym));
  }
  if (Number(invoice.round_off_amount) !== 0) {
    drawRow("Round Off", pdfMoney(Number(invoice.round_off_amount), sym));
  }

  doc.setDrawColor(180, 180, 180);
  doc.line(labelX, y - 6, valX, y - 6);
  y += 6;
  drawRow("Grand Total", pdfMoney(Number(invoice.total_amount), sym), true);
  drawRow("Amount Paid", pdfMoney(Number(invoice.amount_paid), sym));
  const balance = Math.max(0, Number(invoice.total_amount) - Number(invoice.amount_paid));
  if (balance > 0.01) {
    drawRow("Balance Due", pdfMoney(balance, sym), true);
  }

  // Payments list if any
  if (invoice.payments && invoice.payments.length > 0) {
    y += 10;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text("Payment Breakdown:", 40, y);
    y += 14;
    doc.setFont("helvetica", "normal");
    for (const p of invoice.payments) {
      const sign = p.transaction_type === "refund" ? "REFUND" : "PAID";
      doc.text(
        `- ${p.payment_method.toUpperCase()} (${sign}): ${pdfMoney(Number(p.amount), sym)}${p.reference_number ? ` [Ref: ${p.reference_number}]` : ""}`,
        48,
        y
      );
      y += 13;
    }
  }

  // Footer
  if (invoice.receipt_footer) {
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    doc.text(invoice.receipt_footer, 297.5, 795, { align: "center", maxWidth: 480 });
  }

  doc.save(`${invoice.invoice_number}.pdf`);
}

export function downloadReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text(title, 40, 45);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(90, 90, 90);
  doc.text(subtitle, 40, 62);

  autoTable(doc, {
    startY: 78,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c).replace(/₹/g, "Rs. "))),
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
  });

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`);
}
