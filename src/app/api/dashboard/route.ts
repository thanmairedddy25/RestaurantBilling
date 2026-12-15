import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { roundMoney } from "@/lib/billing";

export async function GET() {
  const db = getDb();

  const allOrders = db
    .prepare(
      "SELECT id, order_number, order_type, status, total_amount, created_at, customer_name FROM orders ORDER BY created_at DESC"
    )
    .all() as Array<{
    id: string;
    order_number: string;
    order_type: string;
    status: string;
    total_amount: number;
    created_at: string;
    customer_name: string;
  }>;

  const orderItems = db
    .prepare("SELECT order_id, item_name, category_name, quantity, line_total FROM order_items")
    .all() as Array<{
    order_id: string;
    item_name: string;
    category_name: string;
    quantity: number;
    line_total: number;
  }>;

  const inventoryItems = db
    .prepare(
      "SELECT id, name, unit, quantity_available, min_stock_level, purchase_price FROM inventory_items ORDER BY quantity_available ASC"
    )
    .all() as Array<{
    id: string;
    name: string;
    unit: string;
    quantity_available: number;
    min_stock_level: number;
    purchase_price: number;
  }>;

  const recentPayments = db
    .prepare(
      `SELECT p.id, p.payment_method, p.amount, p.transaction_type, p.status, p.reference_number, p.paid_at,
              i.invoice_number, i.order_number, i.customer_name
       FROM payments p
       LEFT JOIN invoices i ON i.id = p.invoice_id
       ORDER BY p.paid_at DESC
       LIMIT 10`
    )
    .all() as Array<Record<string, unknown>>;

  const todayStr = new Date().toISOString().slice(0, 10);

  let salesToday = 0;
  let ordersToday = 0;
  let totalRevenue = 0;
  let pendingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;

  const statusCounts: Record<string, number> = {
    pending: 0,
    confirmed: 0,
    preparing: 0,
    ready: 0,
    served: 0,
    completed: 0,
    cancelled: 0,
  };

  const orderTypeRevenue: Record<string, number> = {
    dine_in: 0,
    takeaway: 0,
    delivery: 0,
  };

  const cancelledOrderIds = new Set<string>();

  for (const o of allOrders) {
    statusCounts[o.status] = (statusCounts[o.status] ?? 0) + 1;
    const isToday = o.created_at.slice(0, 10) === todayStr;

    if (o.status === "cancelled") {
      cancelledOrders += 1;
      cancelledOrderIds.add(o.id);
      continue;
    }

    if (o.status === "completed") {
      completedOrders += 1;
    } else {
      pendingOrders += 1;
    }

    const amt = Number(o.total_amount);
    totalRevenue = roundMoney(totalRevenue + amt);
    orderTypeRevenue[o.order_type] = roundMoney((orderTypeRevenue[o.order_type] ?? 0) + amt);

    if (isToday) {
      ordersToday += 1;
      salesToday = roundMoney(salesToday + amt);
    }
  }

  const activeOrderCount = allOrders.length - cancelledOrders;
  const averageOrderValue =
    activeOrderCount > 0 ? roundMoney(totalRevenue / activeOrderCount) : 0;

  const itemAgg = new Map<
    string,
    { name: string; category: string; quantity: number; revenue: number }
  >();
  for (const oi of orderItems) {
    if (cancelledOrderIds.has(oi.order_id)) continue;
    const prev = itemAgg.get(oi.item_name) ?? {
      name: oi.item_name,
      category: oi.category_name || "General",
      quantity: 0,
      revenue: 0,
    };
    prev.quantity += Number(oi.quantity);
    prev.revenue = roundMoney(prev.revenue + Number(oi.line_total));
    itemAgg.set(oi.item_name, prev);
  }

  const popularItems = Array.from(itemAgg.values())
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 6);

  const lowStockItems = inventoryItems.filter(
    (item) => Number(item.quantity_available) <= Number(item.min_stock_level)
  );

  const dailyMap = new Map<string, { date: string; label: string; revenue: number; orders: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, {
      date: key,
      label: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      revenue: 0,
      orders: 0,
    });
  }

  for (const o of allOrders) {
    if (o.status === "cancelled") continue;
    const key = o.created_at.slice(0, 10);
    const bucket = dailyMap.get(key);
    if (bucket) {
      bucket.revenue = roundMoney(bucket.revenue + Number(o.total_amount));
      bucket.orders += 1;
    }
  }

  const monthlyMap = new Map<string, { month: string; label: string; revenue: number; orders: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const key = d.toISOString().slice(0, 7);
    monthlyMap.set(key, {
      month: key,
      label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
      revenue: 0,
      orders: 0,
    });
  }

  for (const o of allOrders) {
    if (o.status === "cancelled") continue;
    const key = o.created_at.slice(0, 7);
    const bucket = monthlyMap.get(key);
    if (bucket) {
      bucket.revenue = roundMoney(bucket.revenue + Number(o.total_amount));
      bucket.orders += 1;
    }
  }

  return NextResponse.json({
    kpis: {
      salesToday,
      ordersToday,
      totalRevenue,
      pendingOrders,
      completedOrders,
      cancelledOrders,
      averageOrderValue,
      lowStockCount: lowStockItems.length,
    },
    popularItems,
    lowStockItems,
    recentTransactions: recentPayments.map((p) => ({
      ...p,
      invoice: p.invoice_number
        ? {
            invoice_number: p.invoice_number,
            order_number: p.order_number,
            customer_name: p.customer_name,
          }
        : null,
    })),
    dailySales: Array.from(dailyMap.values()),
    monthlySales: Array.from(monthlyMap.values()),
    orderStatusDistribution: Object.entries(statusCounts).map(([status, count]) => ({
      status,
      count,
    })),
    revenueByOrderType: Object.entries(orderTypeRevenue).map(([type, revenue]) => ({
      type,
      revenue,
    })),
  });
}
