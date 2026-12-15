"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { Modal } from "@/components/ui/Modal";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  Search,
  ClipboardList,
  Edit3,
  XCircle,
  FileText,
  ArrowRight,
  Eye,
  RefreshCw,
} from "lucide-react";
import type { Order, OrderStatus } from "@/types/database";

const NEXT_STATUS_MAP: Partial<Record<OrderStatus, { next: OrderStatus; label: string }>> = {
  pending: { next: "confirmed", label: "Confirm Order" },
  confirmed: { next: "preparing", label: "Start Preparing" },
  preparing: { next: "ready", label: "Mark Ready" },
  ready: { next: "served", label: "Mark Served" },
  served: { next: "completed", label: "Complete Order" },
};

export default function OrdersPage() {
  const router = useRouter();
  const toast = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);
      if (typeFilter !== "all") params.set("order_type", typeFilter);
      if (dateFrom) params.set("date_from", dateFrom);
      if (dateTo) params.set("date_to", dateTo);
      if (search.trim()) params.set("search", search.trim());

      const [ordRes, setRes] = await Promise.all([
        fetch(`/api/orders?${params.toString()}`),
        fetch("/api/settings"),
      ]);
      const [ordData, setData] = await Promise.all([ordRes.json(), setRes.json()]);
      setOrders(ordData.orders ?? []);
      if (setData.restaurant?.currency_symbol) {
        setCurrencySymbol(setData.restaurant.currency_symbol);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, dateFrom, dateTo, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadOrders();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOrders]);

  async function handleAdvanceStatus(order: Order, nextStatus: OrderStatus) {
    setProcessingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Status update failed", data.error);
        return;
      }
      toast.success(`Order ${order.order_number} marked ${nextStatus}`);
      loadOrders();
    } finally {
      setProcessingId(null);
    }
  }

  async function handleCancelOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    if (!cancelReason.trim()) {
      toast.error("Reason Required", "Provide a cancellation reason.");
      return;
    }

    setProcessingId(cancelTarget.id);
    try {
      const res = await fetch(`/api/orders/${cancelTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "cancelled",
          cancellation_reason: cancelReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Cancel failed", data.error);
        return;
      }
      toast.warning(`Order ${cancelTarget.order_number} cancelled`);
      setCancelTarget(null);
      setCancelReason("");
      loadOrders();
    } finally {
      setProcessingId(null);
    }
  }

  async function handleGenerateOrViewInvoice(order: Order) {
    if (order.invoice?.id) {
      router.push(`/invoices?highlight=${order.invoice.id}`);
      return;
    }
    setProcessingId(order.id);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: order.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("Invoice failed", data.error);
        return;
      }
      toast.success("Invoice generated", data.invoice.invoice_number);
      router.push(`/invoices?highlight=${data.invoice.id}`);
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <AppShell title="Order Management" subtitle="Track kitchen statuses, edit drafts, cancel with reason, and issue bills">
      <div className="space-y-4">
        {/* Filter Bar */}
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[210px]">
              <Search className="h-4 w-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search order #, customer, phone, table..."
                className="w-full rounded-xl border border-stone-300 pl-10 pr-3.5 py-2 text-sm"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="preparing">Preparing</option>
              <option value="ready">Ready</option>
              <option value="served">Served</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="all">All Service Types</option>
              <option value="dine_in">Dine-In</option>
              <option value="takeaway">Takeaway</option>
              <option value="delivery">Delivery</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
              aria-label="From date"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
              aria-label="To date"
            />

            <button
              type="button"
              onClick={loadOrders}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Orders Table */}
        {loading ? (
          <div className="h-64 rounded-2xl border border-stone-200 bg-white animate-pulse" />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No Orders Found"
            description="Create a new dine-in, takeaway, or delivery order from the POS Terminal."
            action={
              <Link
                href="/pos"
                className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white"
              >
                Create Order in POS
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-stone-50 border-b border-stone-200 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Order</th>
                  <th className="px-4 py-3 font-semibold">Type & Table</th>
                  <th className="px-4 py-3 font-semibold">Customer</th>
                  <th className="px-4 py-3 font-semibold">Items</th>
                  <th className="px-4 py-3 font-semibold">Total</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {orders.map((order) => {
                  const nextAction = NEXT_STATUS_MAP[order.status];
                  return (
                    <tr key={order.id} className="hover:bg-stone-50/60">
                      <td className="px-4 py-3">
                        <p className="font-mono text-xs font-bold text-stone-900">
                          {order.order_number}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          {formatDateTime(order.created_at)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-semibold capitalize text-stone-800">
                          {order.order_type.replace("_", "-")}
                        </span>
                        {order.table_number_snapshot && (
                          <p className="text-stone-500">
                            Table {order.table_number_snapshot}
                            {order.guest_count ? ` (${order.guest_count}p)` : ""}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-stone-900">
                          {order.customer_name || "Walk-in"}
                        </p>
                        <p className="text-stone-500">{order.customer_phone || "—"}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-600">
                        {order.order_items?.reduce((s, i) => s + i.quantity, 0) ?? 0} item(s)
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-stone-900">
                        {formatCurrency(Number(order.total_amount), currencySymbol)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant(order.status)}>{order.status}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(order)}
                            className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
                            title="View Details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>

                          {order.status === "pending" && (
                            <Link
                              href={`/pos?orderId=${order.id}`}
                              className="rounded-lg border border-stone-200 p-1.5 text-amber-700 hover:bg-amber-50"
                              title="Edit Pending Order"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Link>
                          )}

                          {nextAction && (
                            <button
                              type="button"
                              disabled={processingId === order.id}
                              onClick={() => handleAdvanceStatus(order, nextAction.next)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                            >
                              {nextAction.label}
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          )}

                          {order.status !== "cancelled" && (
                            <button
                              type="button"
                              disabled={processingId === order.id}
                              onClick={() => handleGenerateOrViewInvoice(order)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <FileText className="h-3 w-3" />
                              {order.invoice?.id ? "Invoice" : "Bill"}
                            </button>
                          )}

                          {order.status !== "completed" && order.status !== "cancelled" && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(order);
                                setCancelReason("");
                              }}
                              className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                              title="Cancel Order"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Order Details Modal */}
      <Modal
        open={Boolean(detailOrder)}
        onClose={() => setDetailOrder(null)}
        title={`Order ${detailOrder?.order_number ?? ""}`}
        subtitle={detailOrder ? formatDateTime(detailOrder.created_at) : ""}
        maxWidthClass="max-w-lg"
      >
        {detailOrder && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-stone-50 p-3.5 border border-stone-200">
              <div>
                <p className="text-stone-500">Service Type</p>
                <p className="font-semibold text-stone-900 capitalize mt-0.5">
                  {detailOrder.order_type.replace("_", "-")}
                  {detailOrder.table_number_snapshot ? ` • Table ${detailOrder.table_number_snapshot}` : ""}
                </p>
              </div>
              <div>
                <p className="text-stone-500">Status</p>
                <div className="mt-0.5">
                  <Badge variant={statusVariant(detailOrder.status)}>{detailOrder.status}</Badge>
                </div>
              </div>
              <div>
                <p className="text-stone-500">Customer</p>
                <p className="font-semibold text-stone-900 mt-0.5">
                  {detailOrder.customer_name || "Walk-in"}
                </p>
                <p className="text-stone-500">{detailOrder.customer_phone}</p>
              </div>
              {detailOrder.delivery_address && (
                <div>
                  <p className="text-stone-500">Delivery Address</p>
                  <p className="font-medium text-stone-800 mt-0.5">
                    {detailOrder.delivery_address}
                  </p>
                </div>
              )}
            </div>

            {detailOrder.special_instructions && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                <strong>Kitchen Note:</strong> {detailOrder.special_instructions}
              </div>
            )}

            {detailOrder.cancellation_reason && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900">
                <strong>Cancellation Reason:</strong> {detailOrder.cancellation_reason}
              </div>
            )}

            <div className="divide-y divide-stone-100 border rounded-xl border-stone-200">
              {(detailOrder.order_items ?? []).map((item) => (
                <div key={item.id} className="flex items-center justify-between px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-stone-900">
                      {item.quantity} × {item.item_name}
                    </p>
                    {item.special_instructions && (
                      <p className="text-[11px] text-stone-500">Note: {item.special_instructions}</p>
                    )}
                  </div>
                  <span className="font-mono font-semibold text-stone-900">
                    {formatCurrency(Number(item.line_total), currencySymbol)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1 pt-2 border-t border-stone-200">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span className="font-mono">{formatCurrency(Number(detailOrder.subtotal), currencySymbol)}</span>
              </div>
              {Number(detailOrder.discount_amount) > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono">
                    - {formatCurrency(Number(detailOrder.discount_amount), currencySymbol)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-stone-600">
                <span>GST (CGST+SGST / IGST)</span>
                <span className="font-mono">{formatCurrency(Number(detailOrder.tax_amount), currencySymbol)}</span>
              </div>
              {Number(detailOrder.service_charge_amount) > 0 && (
                <div className="flex justify-between text-stone-600">
                  <span>Service Charge</span>
                  <span className="font-mono">
                    {formatCurrency(Number(detailOrder.service_charge_amount), currencySymbol)}
                  </span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-stone-900 pt-1">
                <span>Grand Total</span>
                <span className="font-mono">
                  {formatCurrency(Number(detailOrder.total_amount), currencySymbol)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Cancel Order Reason Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancel ${cancelTarget?.order_number ?? ""}`}
        subtitle="A mandatory reason is logged for audit & cancellation reports"
      >
        <form onSubmit={handleCancelOrder} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-700">
              Cancellation Reason *
            </label>
            <textarea
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Guest changed mind, item out of stock, duplicate KOT..."
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
            >
              Keep Order
            </button>
            <button
              type="submit"
              disabled={Boolean(processingId)}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              Confirm Cancellation
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
