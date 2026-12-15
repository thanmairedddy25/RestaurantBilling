"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { SafeImage } from "@/components/ui/SafeImage";
import { downloadInvoicePdf } from "@/lib/pdf";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Search, FileText, Printer, Download, RefreshCw } from "lucide-react";
import Link from "next/link";
import type { Invoice } from "@/types/database";

function InvoicesInner() {
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter !== "all") params.set("payment_status", statusFilter);

      const res = await fetch(`/api/invoices?${params.toString()}`);
      const data = await res.json();
      const list: Invoice[] = data.invoices ?? [];
      setInvoices(list);

      if (highlightId) {
        const match = list.find((inv) => inv.id === highlightId);
        if (match) setSelected(match);
      } else if (list.length > 0 && !selected) {
        setSelected(list[0]);
      }
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, highlightId, selected]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadInvoices();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadInvoices]);

  return (
    <AppShell
      title="Invoices & Tax Receipts"
      subtitle="Search billing history, print thermal/A4 receipts, and download GST PDF invoices"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="no-print lg:col-span-5 space-y-3">
          <div className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice #, order #, guest..."
                className="w-full rounded-xl border border-stone-300 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium"
            >
              <option value="all">All Status</option>
              <option value="paid">Paid</option>
              <option value="partial">Partial</option>
              <option value="pending">Pending</option>
              <option value="refunded">Refunded</option>
            </select>
            <button
              type="button"
              onClick={loadInvoices}
              className="rounded-xl border border-stone-300 p-2 text-stone-600 hover:bg-stone-100"
              aria-label="Refresh invoices"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>

          {loading ? (
            <div className="h-72 rounded-2xl border border-stone-200 bg-white animate-pulse" />
          ) : invoices.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No Invoices Found"
              description="Generate invoices from active orders or POS checkout."
            />
          ) : (
            <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
              {invoices.map((inv) => {
                const isSelected = selected?.id === inv.id;
                return (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => setSelected(inv)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? "border-amber-500 bg-amber-50/40 ring-2 ring-amber-500/20"
                        : "border-stone-200 bg-white hover:border-stone-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-stone-900">
                          {inv.invoice_number}
                        </p>
                        <p className="text-[11px] text-stone-500 mt-0.5">
                          {inv.order_number} • {inv.customer_name || "Walk-in"}
                        </p>
                      </div>
                      <Badge variant={statusVariant(inv.payment_status)}>
                        {inv.payment_status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-stone-100 text-xs">
                      <span className="text-stone-500">{formatDateTime(inv.issued_at)}</span>
                      <span className="font-mono font-bold text-stone-900">
                        {formatCurrency(Number(inv.total_amount), inv.currency_symbol)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Receipt / Tax Invoice Viewer */}
        <div className="lg:col-span-7">
          {!selected ? (
            <EmptyState
              icon={FileText}
              title="Select an Invoice"
              description="Click any invoice on the left to inspect, print, or export as PDF."
            />
          ) : (
            <div className="space-y-3">
              {/* Action Bar */}
              <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
                <div className="text-xs text-stone-600">
                  Historical Snapshot • Preserves original prices & tax rates
                </div>
                <div className="flex items-center gap-2">
                  {selected.payment_status !== "paid" && (
                    <Link
                      href={`/payments?invoiceId=${selected.id}`}
                      className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      Collect Payment
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => downloadInvoicePdf(selected)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print / Reprint
                  </button>
                </div>
              </div>

              {/* Printable Professional Invoice */}
              <div className="print-container rounded-2xl border border-stone-200 bg-white p-6 sm:p-8 shadow-xs space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5">
                  <div className="flex items-start gap-3.5">
                    {selected.restaurant_logo_url && (
                      <SafeImage
                        src={selected.restaurant_logo_url}
                        alt={selected.restaurant_name}
                        className="h-12 w-12 rounded-xl object-cover border border-stone-200"
                      />
                    )}
                    <div>
                      <h2 className="text-xl font-bold text-stone-900">
                        {selected.restaurant_name}
                      </h2>
                      <p className="text-xs text-stone-500 max-w-sm mt-0.5">
                        {selected.restaurant_address}
                      </p>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Tel: {selected.restaurant_phone}
                        {selected.restaurant_email ? ` • ${selected.restaurant_email}` : ""}
                      </p>
                      {selected.restaurant_gstin && (
                        <p className="text-xs font-mono font-semibold text-stone-700 mt-1">
                          GSTIN: {selected.restaurant_gstin}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-left sm:text-right space-y-1">
                    <span className="inline-block rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold tracking-wider text-white uppercase">
                      Tax Invoice
                    </span>
                    <p className="font-mono text-sm font-bold text-stone-900">
                      {selected.invoice_number}
                    </p>
                    <p className="font-mono text-xs text-stone-500">
                      Order: {selected.order_number}
                    </p>
                    <p className="text-xs text-stone-500">
                      {formatDateTime(selected.issued_at)}
                    </p>
                  </div>
                </div>

                {/* Guest & Table Details */}
                <div className="grid grid-cols-2 gap-4 rounded-xl bg-stone-50 p-3.5 border border-stone-100 text-xs">
                  <div>
                    <p className="text-stone-500 uppercase text-[10px] font-semibold">Billed To</p>
                    <p className="font-semibold text-stone-900 mt-0.5">
                      {selected.customer_name || "Walk-in Guest"}
                    </p>
                    {selected.customer_phone && (
                      <p className="text-stone-600">{selected.customer_phone}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-stone-500 uppercase text-[10px] font-semibold">Service Info</p>
                    <p className="font-semibold text-stone-900 capitalize mt-0.5">
                      {selected.order_type.replace("_", "-")}
                      {selected.table_number ? ` • Table ${selected.table_number}` : ""}
                    </p>
                    <p className="text-stone-600 capitalize">
                      Payment: <strong>{selected.payment_status}</strong>
                    </p>
                  </div>
                </div>

                {/* Line Items */}
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 uppercase text-[11px]">
                      <th className="py-2 text-left font-semibold">Item</th>
                      <th className="py-2 text-right font-semibold">Qty</th>
                      <th className="py-2 text-right font-semibold">Rate</th>
                      <th className="py-2 text-right font-semibold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {(selected.line_items_snapshot ?? []).map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 pr-2 font-medium text-stone-900">
                          {item.item_name}
                        </td>
                        <td className="py-2.5 text-right font-mono">{item.quantity}</td>
                        <td className="py-2.5 text-right font-mono">
                          {formatCurrency(Number(item.unit_price), selected.currency_symbol)}
                        </td>
                        <td className="py-2.5 text-right font-mono font-semibold text-stone-900">
                          {formatCurrency(
                            Number(item.line_subtotal ?? item.quantity * item.unit_price),
                            selected.currency_symbol
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals & Tax Summary */}
                <div className="border-t border-stone-200 pt-4 flex flex-col sm:flex-row justify-between gap-6">
                  <div className="text-xs space-y-1.5 flex-1">
                    <p className="font-semibold text-stone-800 uppercase text-[11px]">
                      Payment History
                    </p>
                    {(selected.payments ?? []).length === 0 ? (
                      <p className="text-stone-400">No payments recorded yet.</p>
                    ) : (
                      (selected.payments ?? []).map((p) => (
                        <div key={p.id} className="text-stone-600">
                          <span className="uppercase font-semibold">{p.payment_method}</span> (
                          {p.transaction_type}):{" "}
                          <span className="font-mono font-semibold text-stone-900">
                            {formatCurrency(Number(p.amount), selected.currency_symbol)}
                          </span>
                          {p.reference_number ? ` • Ref ${p.reference_number}` : ""}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="w-full sm:w-64 space-y-1.5 text-xs">
                    <div className="flex justify-between text-stone-600">
                      <span>Subtotal</span>
                      <span className="font-mono">
                        {formatCurrency(Number(selected.subtotal), selected.currency_symbol)}
                      </span>
                    </div>
                    {Number(selected.discount_amount) > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Discount</span>
                        <span className="font-mono">
                          - {formatCurrency(Number(selected.discount_amount), selected.currency_symbol)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-stone-600">
                      <span>Taxable Value</span>
                      <span className="font-mono">
                        {formatCurrency(Number(selected.taxable_amount), selected.currency_symbol)}
                      </span>
                    </div>
                    {selected.use_igst ? (
                      <div className="flex justify-between text-stone-600">
                        <span>IGST ({Number(selected.tax_rate).toFixed(2)}%)</span>
                        <span className="font-mono">
                          {formatCurrency(Number(selected.igst_amount), selected.currency_symbol)}
                        </span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between text-stone-600">
                          <span>CGST ({(Number(selected.tax_rate) / 2).toFixed(2)}%)</span>
                          <span className="font-mono">
                            {formatCurrency(Number(selected.cgst_amount), selected.currency_symbol)}
                          </span>
                        </div>
                        <div className="flex justify-between text-stone-600">
                          <span>SGST ({(Number(selected.tax_rate) / 2).toFixed(2)}%)</span>
                          <span className="font-mono">
                            {formatCurrency(Number(selected.sgst_amount), selected.currency_symbol)}
                          </span>
                        </div>
                      </>
                    )}
                    {Number(selected.service_charge_amount) > 0 && (
                      <div className="flex justify-between text-stone-600">
                        <span>Service Charge</span>
                        <span className="font-mono">
                          {formatCurrency(
                            Number(selected.service_charge_amount),
                            selected.currency_symbol
                          )}
                        </span>
                      </div>
                    )}
                    {Number(selected.round_off_amount) !== 0 && (
                      <div className="flex justify-between text-stone-500">
                        <span>Round Off</span>
                        <span className="font-mono">
                          {formatCurrency(
                            Number(selected.round_off_amount),
                            selected.currency_symbol
                          )}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-stone-300 text-sm font-bold text-stone-900">
                      <span>Grand Total</span>
                      <span className="font-mono">
                        {formatCurrency(Number(selected.total_amount), selected.currency_symbol)}
                      </span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>Amount Paid</span>
                      <span className="font-mono">
                        {formatCurrency(Number(selected.amount_paid), selected.currency_symbol)}
                      </span>
                    </div>
                  </div>
                </div>

                {selected.receipt_footer && (
                  <p className="text-center text-xs text-stone-500 border-t border-dashed border-stone-200 pt-4">
                    {selected.receipt_footer}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-stone-500">Loading invoices...</div>}>
      <InvoicesInner />
    </Suspense>
  );
}
