"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { BarChart, DonutBreakdown, HorizontalComparisonChart } from "@/components/ui/SimpleCharts";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  IndianRupee,
  ShoppingBag,
  Clock,
  CheckCircle2,
  XCircle,
  TrendingUp,
  AlertTriangle,
  Flame,
} from "lucide-react";

interface DashboardPayload {
  kpis: {
    salesToday: number;
    ordersToday: number;
    totalRevenue: number;
    pendingOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    averageOrderValue: number;
    lowStockCount: number;
  };
  popularItems: Array<{ name: string; category: string; quantity: number; revenue: number }>;
  lowStockItems: Array<{
    id: string;
    name: string;
    unit: string;
    quantity_available: number;
    min_stock_level: number;
  }>;
  recentTransactions: Array<{
    id: string;
    payment_method: string;
    amount: number;
    transaction_type: string;
    status: string;
    paid_at: string;
    invoice?: { invoice_number: string; order_number: string; customer_name: string } | null;
  }>;
  dailySales: Array<{ date: string; label: string; revenue: number; orders: number }>;
  monthlySales: Array<{ month: string; label: string; revenue: number; orders: number }>;
  orderStatusDistribution: Array<{ status: string; count: number }>;
  revenueByOrderType: Array<{ type: string; revenue: number }>;
}

const STATUS_COLORS: Record<string, string> = {
  pending: "#f59e0b",
  confirmed: "#0ea5e9",
  preparing: "#8b5cf6",
  ready: "#06b6d4",
  served: "#6366f1",
  completed: "#10b981",
  cancelled: "#ef4444",
};

export default function DashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [dashRes, setRes] = await Promise.all([
          fetch("/api/dashboard"),
          fetch("/api/settings"),
        ]);
        if (dashRes.ok) setData(await dashRes.json());
        if (setRes.ok) {
          const s = await setRes.json();
          if (s.restaurant?.currency_symbol) setCurrencySymbol(s.restaurant.currency_symbol);
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const kpis = data?.kpis;

  return (
    <AppShell
      title="Executive Dashboard"
      subtitle="Live revenue, order pipeline, popular dishes, and inventory health from PostgreSQL"
    >
      {loading || !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl border border-stone-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Sales Today</span>
                <IndianRupee className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-stone-900">
                {formatCurrency(kpis?.salesToday ?? 0, currencySymbol)}
              </p>
              <p className="mt-1 text-xs text-stone-500">
                {kpis?.ordersToday ?? 0} order(s) placed today
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Total Revenue</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-stone-900">
                {formatCurrency(kpis?.totalRevenue ?? 0, currencySymbol)}
              </p>
              <p className="mt-1 text-xs text-stone-500">
                Avg Order Value: {formatCurrency(kpis?.averageOrderValue ?? 0, currencySymbol)}
              </p>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Active / Pending Orders</span>
                <Clock className="h-4 w-4 text-sky-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-stone-900">
                {kpis?.pendingOrders ?? 0}
              </p>
              <div className="mt-1 flex items-center gap-3 text-xs text-stone-500">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" /> {kpis?.completedOrders ?? 0} done
                </span>
                <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                  <XCircle className="h-3.5 w-3.5" /> {kpis?.cancelledOrders ?? 0} cancelled
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
                <span>Low-Stock Ingredients</span>
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-stone-900">
                {kpis?.lowStockCount ?? 0}
              </p>
              <Link
                href="/inventory"
                className="mt-1 inline-block text-xs font-semibold text-amber-700 hover:underline"
              >
                Inspect inventory & restock →
              </Link>
            </div>
          </div>

          {/* Charts Row 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">Daily Sales (Last 14 Days)</h2>
                  <p className="text-xs text-stone-500">Hover any bar for daily revenue & order count</p>
                </div>
              </div>
              <BarChart
                currencySymbol={currencySymbol}
                data={data.dailySales.map((d) => ({
                  label: d.label,
                  value: d.revenue,
                  subLabel: `${d.orders} orders`,
                }))}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-sm font-bold text-stone-900">Order Status Distribution</h2>
                <p className="text-xs text-stone-500">Breakdown across all kitchen & billing stages</p>
              </div>
              <DonutBreakdown
                segments={data.orderStatusDistribution.map((s) => ({
                  label: s.status,
                  value: s.count,
                  color: STATUS_COLORS[s.status] ?? "#78716c",
                }))}
              />
            </div>
          </div>

          {/* Charts Row 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-3">
                <h2 className="text-sm font-bold text-stone-900">Monthly Revenue Comparison (6 Months)</h2>
                <p className="text-xs text-stone-500">Cumulative sales performance by month</p>
              </div>
              <BarChart
                currencySymbol={currencySymbol}
                accentColor="#0f172a"
                data={data.monthlySales.map((m) => ({
                  label: m.label,
                  value: m.revenue,
                  subLabel: `${m.orders} orders`,
                }))}
              />
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h2 className="text-sm font-bold text-stone-900">Revenue by Service Channel</h2>
                <p className="text-xs text-stone-500">Dine-In vs Takeaway vs Delivery</p>
              </div>
              <HorizontalComparisonChart
                currencySymbol={currencySymbol}
                data={data.revenueByOrderType.map((r) => ({
                  label: r.type.replace("_", "-"),
                  value: r.revenue,
                  color:
                    r.type === "dine_in"
                      ? "#d97706"
                      : r.type === "takeaway"
                      ? "#0284c7"
                      : "#059669",
                }))}
              />
            </div>
          </div>

          {/* Bottom Panels: Popular Items, Low Stock, Recent Transactions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Popular Items */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
                  <Flame className="h-4 w-4 text-amber-600" />
                  Most Popular Dishes
                </h2>
                <Link href="/reports" className="text-xs font-semibold text-amber-700 hover:underline">
                  Full Report
                </Link>
              </div>
              {data.popularItems.length === 0 ? (
                <p className="text-xs text-stone-400 py-6 text-center">No order items yet.</p>
              ) : (
                <div className="divide-y divide-stone-100 text-xs">
                  {data.popularItems.map((item) => (
                    <div key={item.name} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-stone-900">{item.name}</p>
                        <p className="text-stone-500">{item.category}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold text-stone-900">
                          {formatCurrency(item.revenue, currencySymbol)}
                        </p>
                        <p className="text-stone-500">{item.quantity} sold</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Low-Stock Ingredients */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  Low-Stock Alerts
                </h2>
                <Link href="/inventory" className="text-xs font-semibold text-amber-700 hover:underline">
                  Restock
                </Link>
              </div>
              {data.lowStockItems.length === 0 ? (
                <p className="text-xs text-emerald-700 py-6 text-center">
                  All inventory items are adequately stocked.
                </p>
              ) : (
                <div className="divide-y divide-stone-100 text-xs">
                  {data.lowStockItems.map((item) => (
                    <div key={item.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-stone-900">{item.name}</p>
                        <p className="text-stone-500">
                          Min: {item.min_stock_level} {item.unit}
                        </p>
                      </div>
                      <Badge variant="danger">
                        {item.quantity_available} {item.unit}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Transactions */}
            <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
                  <ShoppingBag className="h-4 w-4 text-emerald-600" />
                  Recent Transactions
                </h2>
                <Link href="/payments" className="text-xs font-semibold text-amber-700 hover:underline">
                  View All
                </Link>
              </div>
              {data.recentTransactions.length === 0 ? (
                <p className="text-xs text-stone-400 py-6 text-center">No payments recorded yet.</p>
              ) : (
                <div className="divide-y divide-stone-100 text-xs">
                  {data.recentTransactions.slice(0, 6).map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-mono font-semibold text-stone-900">
                          {tx.invoice?.invoice_number ?? "Payment"}
                        </p>
                        <p className="text-stone-500 uppercase text-[10px]">
                          {tx.payment_method} • {formatDateTime(tx.paid_at)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold text-stone-900">
                          {formatCurrency(Number(tx.amount), currencySymbol)}
                        </p>
                        <Badge variant={statusVariant(tx.status)}>{tx.status}</Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
