"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { CreditCard, RotateCcw, Plus, Trash2, RefreshCw } from "lucide-react";
import type { Invoice, Payment, PaymentMethod } from "@/types/database";

interface PaymentWithInvoice extends Payment {
  invoice?: {
    invoice_number: string;
    order_number: string;
    customer_name: string;
    total_amount: number;
    payment_status: string;
    currency_symbol: string;
  } | null;
}

function PaymentsInner() {
  const searchParams = useSearchParams();
  const initialInvoiceId = searchParams.get("invoiceId");
  const toast = useToast();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentWithInvoice[]>([]);
  const [methodFilter, setMethodFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  const [payModalInv, setPayModalInv] = useState<Invoice | null>(null);
  const [splitRows, setSplitRows] = useState<
    Array<{ payment_method: PaymentMethod; amount: string; reference_number: string }>
  >([{ payment_method: "upi", amount: "", reference_number: "" }]);
  const [submitting, setSubmitting] = useState(false);

  // Refund modal
  const [refundInv, setRefundInv] = useState<Invoice | null>(null);
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>("cash");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundRef, setRefundRef] = useState("");
  const [refundNotes, setRefundNotes] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, payRes] = await Promise.all([
        fetch("/api/invoices"),
        fetch(`/api/payments${methodFilter !== "all" ? `?method=${methodFilter}` : ""}`),
      ]);
      const [invData, payData] = await Promise.all([invRes.json(), payRes.json()]);
      const invList: Invoice[] = invData.invoices ?? [];
      setInvoices(invList);
      setPayments(payData.payments ?? []);

      if (initialInvoiceId) {
        const match = invList.find((i) => i.id === initialInvoiceId);
        if (match && match.payment_status !== "paid") {
          setPayModalInv(match);
          setSplitRows([
            {
              payment_method: "upi",
              amount: String(
                Math.max(0, Number(match.total_amount) - Number(match.amount_paid))
              ),
              reference_number: "",
            },
          ]);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [methodFilter, initialInvoiceId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadData]);

  const pendingInvoices = invoices.filter(
    (inv) => inv.payment_status === "pending" || inv.payment_status === "partial"
  );
  const refundableInvoices = invoices.filter((inv) => Number(inv.amount_paid) > 0);

  async function handleRecordSplitPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payModalInv) return;

    const entries = splitRows
      .map((r) => ({
        payment_method: r.payment_method,
        amount: Number(r.amount),
        transaction_type: "payment" as const,
        reference_number: r.reference_number,
        notes: "Counter payment settlement",
      }))
      .filter((r) => r.amount > 0);

    if (entries.length === 0) {
      toast.error("Invalid amount", "Enter a payment amount > 0");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice_id: payModalInv.id, payments: entries }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Payment failed", data.error);
        return;
      }
      toast.success("Payment Recorded", `${payModalInv.invoice_number} updated.`);
      setPayModalInv(null);
      loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecordRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!refundInv) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_id: refundInv.id,
          payments: [
            {
              payment_method: refundMethod,
              amount: Number(refundAmount),
              transaction_type: "refund",
              reference_number: refundRef,
              notes: refundNotes || "Customer refund",
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Refund failed", data.error);
        return;
      }
      toast.warning("Refund Recorded", `Refund issued for ${refundInv.invoice_number}.`);
      setRefundInv(null);
      loadData();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell
      title="Payment Management"
      subtitle="Collect full, partial, or split payments (demo recording mode), track pending dues & refunds"
    >
      <div className="space-y-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Demo Payment Recording Mode:</strong> Cash, UPI, Card, Online, and Other entries are logged directly to PostgreSQL with transaction reference tracking. No live external card/UPI gateway is charged.
        </div>

        {/* Pending / Partial Bills Queue */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wider">
              Pending & Partial Invoices ({pendingInvoices.length})
            </h2>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          {pendingInvoices.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-xs text-stone-500">
              All issued invoices are settled!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {pendingInvoices.map((inv) => {
                const due = Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid));
                return (
                  <div
                    key={inv.id}
                    className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-mono text-xs font-bold text-stone-900">
                          {inv.invoice_number}
                        </p>
                        <p className="text-xs text-stone-500">
                          {inv.customer_name || "Walk-in"} • {inv.order_number}
                        </p>
                      </div>
                      <Badge variant={statusVariant(inv.payment_status)}>
                        {inv.payment_status}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-stone-100">
                      <div>
                        <p className="text-stone-500">Balance Due</p>
                        <p className="font-mono text-base font-bold text-amber-700">
                          {formatCurrency(due, inv.currency_symbol)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPayModalInv(inv);
                          setSplitRows([
                            { payment_method: "upi", amount: String(due), reference_number: "" },
                          ]);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Record Payment
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Payment & Refund History */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-stone-900 uppercase tracking-wider">
              Payment & Refund Ledger
            </h2>
            <div className="flex items-center gap-2">
              <select
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value)}
                className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium"
              >
                <option value="all">All Methods</option>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="online">Online</option>
                <option value="other">Other</option>
              </select>

              {refundableInvoices.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const first = refundableInvoices[0];
                    setRefundInv(first);
                    setRefundAmount(String(first.amount_paid));
                    setRefundMethod("cash");
                    setRefundRef("");
                    setRefundNotes("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Issue Refund
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 border-b border-stone-200 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date & Time</th>
                  <th className="px-4 py-3 font-semibold">Invoice / Order</th>
                  <th className="px-4 py-3 font-semibold">Method</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Reference #</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-xs">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-stone-50/70">
                    <td className="px-4 py-3 text-stone-600">{formatDateTime(p.paid_at)}</td>
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-stone-900">
                        {p.invoice?.invoice_number ?? "—"}
                      </p>
                      <p className="text-stone-500">{p.invoice?.customer_name ?? ""}</p>
                    </td>
                    <td className="px-4 py-3 uppercase font-semibold text-stone-800">
                      {p.payment_method}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={p.transaction_type === "refund" ? "danger" : "success"}>
                        {p.transaction_type}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-stone-600">
                      {p.reference_number || "—"}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-bold ${
                        p.transaction_type === "refund" ? "text-rose-700" : "text-stone-900"
                      }`}
                    >
                      {p.transaction_type === "refund" ? "- " : ""}
                      {formatCurrency(
                        Number(p.amount),
                        p.invoice?.currency_symbol ?? "₹"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Collect Split/Partial Payment Modal */}
      <Modal
        open={Boolean(payModalInv)}
        onClose={() => setPayModalInv(null)}
        title={`Collect Payment — ${payModalInv?.invoice_number ?? ""}`}
        subtitle="Supports partial settlement or splitting across multiple payment methods"
      >
        {payModalInv && (
          <form onSubmit={handleRecordSplitPayment} className="space-y-4">
            <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 flex justify-between text-xs">
              <span>Balance Due</span>
              <strong className="font-mono text-sm text-amber-700">
                {formatCurrency(
                  Math.max(0, Number(payModalInv.total_amount) - Number(payModalInv.amount_paid)),
                  payModalInv.currency_symbol
                )}
              </strong>
            </div>

            {splitRows.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={row.payment_method}
                  onChange={(e) => {
                    const v = e.target.value as PaymentMethod;
                    setSplitRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, payment_method: v } : r))
                    );
                  }}
                  className="col-span-4 rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="online">Online</option>
                  <option value="other">Other</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={row.amount}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSplitRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, amount: v } : r))
                    );
                  }}
                  placeholder="Amount"
                  className="col-span-3 rounded-xl border border-stone-300 px-2.5 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  value={row.reference_number}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSplitRows((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, reference_number: v } : r))
                    );
                  }}
                  placeholder="Ref #"
                  className="col-span-4 rounded-xl border border-stone-300 px-2.5 py-2 text-xs"
                />
                {splitRows.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSplitRows((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="col-span-1 text-rose-600 p-1"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setSplitRows((prev) => [
                  ...prev,
                  { payment_method: "cash", amount: "", reference_number: "" },
                ])
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> Add Split Payment Method
            </button>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setPayModalInv(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {submitting ? "Saving..." : "Confirm Payment"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Refund Modal */}
      <Modal
        open={Boolean(refundInv)}
        onClose={() => setRefundInv(null)}
        title="Record Customer Refund"
        subtitle="Logs a refund entry and updates invoice settlement status"
      >
        <form onSubmit={handleRecordRefund} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Invoice *</label>
            <select
              value={refundInv?.id ?? ""}
              onChange={(e) => {
                const found = refundableInvoices.find((i) => i.id === e.target.value) ?? null;
                setRefundInv(found);
                if (found) setRefundAmount(String(found.amount_paid));
              }}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {refundableInvoices.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.invoice_number} — Paid {formatCurrency(Number(i.amount_paid), i.currency_symbol)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Method</label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="online">Online</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-stone-700">Refund Amount *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Reference / Reason</label>
            <input
              type="text"
              value={refundRef}
              onChange={(e) => setRefundRef(e.target.value)}
              placeholder="Refund reference #"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-stone-700">Notes</label>
            <input
              type="text"
              value={refundNotes}
              onChange={(e) => setRefundNotes(e.target.value)}
              placeholder="Reason for refund"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRefundInv(null)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              {submitting ? "Processing..." : "Confirm Refund"}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-stone-500">Loading payments...</div>}>
      <PaymentsInner />
    </Suspense>
  );
}
