"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { BarChart, HorizontalComparisonChart } from "@/components/ui/SimpleCharts";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { downloadCsv, formatCurrency, formatDateTime } from "@/lib/format";
import { downloadReportPdf } from "@/lib/pdf";
import { Download, Printer, FileSpreadsheet, RefreshCw } from "lucide-react";

type ReportTab =
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "items"
  | "categories"
  | "bestsellers"
  | "payments"
  | "gst"
  | "discounts"
  | "cancelled"
  | "inventory"
  | "customers";

interface ReportsData {
  summary: {
    totalOrders: number;
    cancelledOrders: number;
    grossSales: number;
    totalDiscounts: number;
    totalGst: number;
    netRevenue: number;
  };
  dailySales: Array<{ period: string; orders: number; subtotal: number; discount: number; tax: number; total: number }>;
  weeklySales: Array<{ period: string; orders: number; subtotal: number; discount: number; tax: number; total: number }>;
  monthlySales: Array<{ period: string; orders: number; subtotal: number; discount: number; tax: number; total: number }>;
  yearlySales: Array<{ period: string; orders: number; subtotal: number; discount: number; tax: number; total: number }>;
  itemSales: Array<{ name: string; category: string; quantity: number; revenue: number; tax: number }>;
  bestsellers: Array<{ name: string; category: string; quantity: number; revenue: number; tax: number }>;
  categorySales: Array<{ category: string; quantity: number; revenue: number }>;
  paymentMethods: Array<{ method: string; transactions: number; collected: number; refunded: number; net: number }>;
  gstInvoices: Array<{
    invoice_number: string;
    order_number: string;
    issued_at: string;
    taxable_amount: number;
    cgst_amount: number;
    sgst_amount: number;
    igst_amount: number;
    tax_amount: number;
    total_amount: number;
  }>;
  discountOrders: Array<{
    order_number: string;
    created_at: string;
    customer_name: string;
    discount_type: string;
    discount_value: number;
    discount_amount: number;
    total_amount: number;
  }>;
  cancelledOrders: Array<{
    order_number: string;
    created_at: string;
    customer_name: string;
    order_type: string;
    total_amount: number;
    cancellation_reason: string;
  }>;
  inventoryReport: Array<{
    id: string;
    name: string;
    unit: string;
    quantity_available: number;
    min_stock_level: number;
    purchase_price: number;
    stock_value: number;
    supplier_name: string;
    is_low_stock: boolean;
  }>;
  customerReport: Array<{
    id: string;
    name: string;
    phone: string;
    total_visits: number;
    total_spent: number;
    loyalty_points: number;
  }>;
}

const REPORT_TABS: Array<{ id: ReportTab; label: string }> = [
  { id: "daily", label: "Daily Sales" },
  { id: "weekly", label: "Weekly Sales" },
  { id: "monthly", label: "Monthly Sales" },
  { id: "yearly", label: "Yearly Sales" },
  { id: "items", label: "Item-wise Sales" },
  { id: "categories", label: "Category Sales" },
  { id: "bestsellers", label: "Bestsellers" },
  { id: "payments", label: "Payment Methods" },
  { id: "gst", label: "GST Summary" },
  { id: "discounts", label: "Discounts" },
  { id: "cancelled", label: "Cancelled Orders" },
  { id: "inventory", label: "Inventory" },
  { id: "customers", label: "Customer Spend" },
];

export default function ReportsPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<ReportTab>("daily");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<ReportsData | null>(null);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [loading, setLoading] = useState(true);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const [repRes, setRes] = await Promise.all([
        fetch(`/api/reports?${params.toString()}`),
        fetch("/api/settings"),
      ]);
      if (repRes.ok) setData(await repRes.json());
      if (setRes.ok) {
        const s = await setRes.json();
        if (s.restaurant?.currency_symbol) setCurrencySymbol(s.restaurant.currency_symbol);
      }
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadReports();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadReports]);

  const tableExportData = useMemo((): {
    title: string;
    headers: string[];
    rows: Array<Array<string | number>>;
  } => {
    if (!data) return { title: "Report", headers: [], rows: [] };
    switch (activeTab) {
      case "daily":
      case "weekly":
      case "monthly":
      case "yearly": {
        const list =
          activeTab === "daily"
            ? data.dailySales
            : activeTab === "weekly"
            ? data.weeklySales
            : activeTab === "monthly"
            ? data.monthlySales
            : data.yearlySales;
        return {
          title: `${activeTab.toUpperCase()} Sales Report`,
          headers: ["Period", "Orders", "Gross Subtotal", "Discounts", "GST", "Net Total"],
          rows: list.map((r) => [
            r.period,
            r.orders,
            r.subtotal.toFixed(2),
            r.discount.toFixed(2),
            r.tax.toFixed(2),
            r.total.toFixed(2),
          ]),
        };
      }
      case "items":
      case "bestsellers": {
        const list = activeTab === "items" ? data.itemSales : data.bestsellers;
        return {
          title: activeTab === "items" ? "Item-wise Sales Report" : "Bestselling Products",
          headers: ["Item Name", "Category", "Qty Sold", "GST", "Revenue"],
          rows: list.map((r) => [r.name, r.category, r.quantity, r.tax.toFixed(2), r.revenue.toFixed(2)]),
        };
      }
      case "categories":
        return {
          title: "Category-wise Sales Report",
          headers: ["Category", "Qty Sold", "Revenue"],
          rows: data.categorySales.map((r) => [r.category, r.quantity, r.revenue.toFixed(2)]),
        };
      case "payments":
        return {
          title: "Payment Method Report",
          headers: ["Method", "Transactions", "Collected", "Refunded", "Net"],
          rows: data.paymentMethods.map((r) => [
            r.method.toUpperCase(),
            r.transactions,
            r.collected.toFixed(2),
            r.refunded.toFixed(2),
            r.net.toFixed(2),
          ]),
        };
      case "gst":
        return {
          title: "GST Tax Summary Report",
          headers: ["Invoice #", "Order #", "Taxable", "CGST", "SGST", "IGST", "Total GST", "Invoice Total"],
          rows: data.gstInvoices.map((r) => [
            r.invoice_number,
            r.order_number,
            r.taxable_amount.toFixed(2),
            r.cgst_amount.toFixed(2),
            r.sgst_amount.toFixed(2),
            r.igst_amount.toFixed(2),
            r.tax_amount.toFixed(2),
            r.total_amount.toFixed(2),
          ]),
        };
      case "discounts":
        return {
          title: "Discount Report",
          headers: ["Order #", "Customer", "Type", "Value", "Discount Amount", "Net Total"],
          rows: data.discountOrders.map((r) => [
            r.order_number,
            r.customer_name,
            r.discount_type,
            r.discount_value,
            r.discount_amount.toFixed(2),
            r.total_amount.toFixed(2),
          ]),
        };
      case "cancelled":
        return {
          title: "Cancelled Orders Report",
          headers: ["Order #", "Type", "Customer", "Amount", "Reason"],
          rows: data.cancelledOrders.map((r) => [
            r.order_number,
            r.order_type,
            r.customer_name,
            r.total_amount.toFixed(2),
            r.cancellation_reason,
          ]),
        };
      case "inventory":
        return {
          title: "Inventory Valuation Report",
          headers: ["Ingredient", "Available", "Unit", "Min Level", "Unit Cost", "Stock Value", "Status"],
          rows: data.inventoryReport.map((r) => [
            r.name,
            r.quantity_available,
            r.unit,
            r.min_stock_level,
            r.purchase_price.toFixed(2),
            r.stock_value.toFixed(2),
            r.is_low_stock ? "LOW STOCK" : "OK",
          ]),
        };
      case "customers":
        return {
          title: "Customer Purchase Report",
          headers: ["Customer", "Phone", "Visits", "Loyalty Points", "Total Spent"],
          rows: data.customerReport.map((r) => [
            r.name,
            r.phone,
            r.total_visits,
            r.loyalty_points,
            Number(r.total_spent).toFixed(2),
          ]),
        };
    }
  }, [data, activeTab]);

  function handleExportCsv() {
    if (tableExportData.rows.length === 0) {
      toast.warning("No rows to export");
      return;
    }
    downloadCsv(
      `${activeTab}-report.csv`,
      tableExportData.headers,
      tableExportData.rows
    );
    toast.success("CSV exported");
  }

  function handleExportPdf() {
    if (tableExportData.rows.length === 0) {
      toast.warning("No rows to export");
      return;
    }
    downloadReportPdf(
      tableExportData.title,
      `Date Range: ${from || "All Time"} to ${to || "Present"}`,
      tableExportData.headers,
      tableExportData.rows
    );
    toast.success("PDF exported");
  }

  return (
    <AppShell
      title="Reports & Analytics"
      subtitle="Comprehensive sales, GST, inventory, discount, and customer intelligence from live DB records"
    >
      <div className="space-y-5">
          {/* Date Filter & Export Bar */}
          <div className="no-print rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-stone-600">Date Range:</span>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs"
              />
              <span className="text-xs text-stone-400">to</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs"
              />
              {(from || to) && (
                <button
                  type="button"
                  onClick={() => {
                    setFrom("");
                    setTo("");
                  }}
                  className="text-xs font-semibold text-amber-700 hover:underline ml-1"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={loadReports}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" />
                Print
              </button>
            </div>
          </div>

          {/* Summary Strip */}
          {data && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: "Active Orders", val: String(data.summary.totalOrders) },
                { label: "Cancelled", val: String(data.summary.cancelledOrders) },
                { label: "Gross Subtotal", val: formatCurrency(data.summary.grossSales, currencySymbol) },
                { label: "Discounts", val: formatCurrency(data.summary.totalDiscounts, currencySymbol) },
                { label: "Total GST", val: formatCurrency(data.summary.totalGst, currencySymbol) },
                { label: "Net Revenue", val: formatCurrency(data.summary.netRevenue, currencySymbol) },
              ].map((card) => (
                <div
                  key={card.label}
                  className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs"
                >
                  <p className="text-[11px] font-medium text-stone-500">{card.label}</p>
                  <p className="mt-1 font-mono text-base font-bold text-stone-900">{card.val}</p>
                </div>
              ))}
            </div>
          )}

          {/* Report Category Tabs */}
          <div className="no-print flex flex-wrap gap-1.5">
            {REPORT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeTab === t.id
                    ? "bg-amber-600 text-white"
                    : "bg-white border border-stone-200 text-stone-700 hover:bg-stone-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Interactive Chart for selected report */}
          {data && (activeTab === "daily" || activeTab === "weekly" || activeTab === "monthly" || activeTab === "yearly") && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <h2 className="text-sm font-bold text-stone-900 mb-3">{tableExportData.title}</h2>
              <BarChart
                currencySymbol={currencySymbol}
                data={(
                  activeTab === "daily"
                    ? data.dailySales
                    : activeTab === "weekly"
                    ? data.weeklySales
                    : activeTab === "monthly"
                    ? data.monthlySales
                    : data.yearlySales
                ).map((r) => ({
                  label: r.period,
                  value: r.total,
                  subLabel: `${r.orders} orders`,
                }))}
              />
            </div>
          )}

          {data && activeTab === "categories" && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <h2 className="text-sm font-bold text-stone-900 mb-3">Category Revenue Share</h2>
              <HorizontalComparisonChart
                currencySymbol={currencySymbol}
                data={data.categorySales.map((c) => ({
                  label: c.category,
                  value: c.revenue,
                  hint: `${c.quantity} items`,
                }))}
              />
            </div>
          )}

          {data && activeTab === "payments" && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <h2 className="text-sm font-bold text-stone-900 mb-3">Collections by Payment Method</h2>
              <HorizontalComparisonChart
                currencySymbol={currencySymbol}
                data={data.paymentMethods.map((p) => ({
                  label: p.method.toUpperCase(),
                  value: p.net,
                  hint: `${p.transactions} txns`,
                  color: "#059669",
                }))}
              />
            </div>
          )}

          {/* Printable Tabular Report */}
          <div className="print-container overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
            <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-stone-900">{tableExportData.title}</h3>
              <span className="text-xs text-stone-500">
                {tableExportData.rows.length} record(s)
              </span>
            </div>

            {tableExportData.rows.length === 0 ? (
              <p className="p-8 text-center text-xs text-stone-500">
                No records available for the selected filters.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 uppercase text-stone-500">
                  <tr>
                    {tableExportData.headers.map((h) => (
                      <th key={h} className="px-4 py-3 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {tableExportData.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-stone-50/70">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-4 py-2.5 text-stone-800 font-medium">
                          {activeTab === "inventory" && cIdx === row.length - 1 ? (
                            <Badge variant={cell === "LOW STOCK" ? "danger" : "success"}>
                              {String(cell)}
                            </Badge>
                          ) : (
                            String(cell)
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {data && activeTab === "cancelled" && data.cancelledOrders.length > 0 && (
            <p className="text-xs text-stone-500">
              Latest cancellation logged at {formatDateTime(data.cancelledOrders[0]?.created_at)}
            </p>
          )}
        </div>
    </AppShell>
  );
}
