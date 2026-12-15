import { NextResponse } from "next/server";
import { getDb, type SqlRow } from "@/lib/db";
import { roundMoney } from "@/lib/billing";

function getIsoWeekKey(dateStr: string): string {
  const d = new Date(dateStr);
  const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${target.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const db = getDb();

  const ordClauses: string[] = [];
  const ordParams: string[] = [];
  const invClauses: string[] = [];
  const invParams: string[] = [];
  const payClauses: string[] = [];
  const payParams: string[] = [];

  if (from) {
    ordClauses.push("created_at >= ?");
    ordParams.push(`${from}T00:00:00.000Z`);
    invClauses.push("issued_at >= ?");
    invParams.push(`${from}T00:00:00.000Z`);
    payClauses.push("paid_at >= ?");
    payParams.push(`${from}T00:00:00.000Z`);
  }
  if (to) {
    ordClauses.push("created_at <= ?");
    ordParams.push(`${to}T23:59:59.999Z`);
    invClauses.push("issued_at <= ?");
    invParams.push(`${to}T23:59:59.999Z`);
    payClauses.push("paid_at <= ?");
    payParams.push(`${to}T23:59:59.999Z`);
  }

  const ordWhere = ordClauses.length ? `WHERE ${ordClauses.join(" AND ")}` : "";
  const invWhere = invClauses.length ? `WHERE ${invClauses.join(" AND ")}` : "";
  const payWhere = payClauses.length ? `WHERE ${payClauses.join(" AND ")}` : "";

  const orders = db
    .prepare(`SELECT * FROM orders ${ordWhere} ORDER BY created_at DESC`)
    .all(...ordParams) as Array<{
    id: string;
    order_number: string;
    order_type: string;
    status: string;
    customer_name: string;
    subtotal: number;
    discount_type: string;
    discount_value: number;
    discount_amount: number;
    tax_amount: number;
    total_amount: number;
    cancellation_reason: string;
    created_at: string;
  }>;

  const orderItemsStmt = db.prepare("SELECT * FROM order_items WHERE order_id = ?");
  const allOrders = orders.map((o) => ({
    ...o,
    order_items: orderItemsStmt.all(String(o.id)) as SqlRow[],
  }));

  const invoices = db
    .prepare(`SELECT * FROM invoices ${invWhere} ORDER BY issued_at DESC`)
    .all(...invParams) as Array<Record<string, unknown>>;

  const payments = db
    .prepare(`SELECT * FROM payments ${payWhere} ORDER BY paid_at DESC`)
    .all(...payParams) as Array<Record<string, unknown>>;

  const inventory = db
    .prepare(
      `SELECT ii.*, s.name AS supplier_name
       FROM inventory_items ii
       LEFT JOIN suppliers s ON s.id = ii.supplier_id
       ORDER BY ii.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const customers = db
    .prepare("SELECT * FROM customers ORDER BY total_spent DESC")
    .all() as Array<Record<string, unknown>>;

  const activeOrders = allOrders.filter((o) => o.status !== "cancelled");
  const cancelledOrders = allOrders.filter((o) => o.status === "cancelled");

  const groupSales = (keyFn: (iso: string) => string) => {
    const map = new Map<
      string,
      { period: string; orders: number; subtotal: number; discount: number; tax: number; total: number }
    >();
    for (const o of activeOrders) {
      const k = keyFn(String(o.created_at));
      const row = map.get(k) ?? {
        period: k,
        orders: 0,
        subtotal: 0,
        discount: 0,
        tax: 0,
        total: 0,
      };
      row.orders += 1;
      row.subtotal = roundMoney(row.subtotal + Number(o.subtotal));
      row.discount = roundMoney(row.discount + Number(o.discount_amount));
      row.tax = roundMoney(row.tax + Number(o.tax_amount));
      row.total = roundMoney(row.total + Number(o.total_amount));
      map.set(k, row);
    }
    return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
  };

  const itemMap = new Map<
    string,
    { name: string; category: string; quantity: number; revenue: number; tax: number }
  >();
  const categoryMap = new Map<string, { category: string; quantity: number; revenue: number }>();

  for (const o of activeOrders) {
    for (const oi of o.order_items) {
      const name = String(oi.item_name);
      const cat = String(oi.category_name || "Uncategorized");
      const itemEntry = itemMap.get(name) ?? {
        name,
        category: cat,
        quantity: 0,
        revenue: 0,
        tax: 0,
      };
      itemEntry.quantity += Number(oi.quantity);
      itemEntry.revenue = roundMoney(itemEntry.revenue + Number(oi.line_total));
      itemEntry.tax = roundMoney(itemEntry.tax + Number(oi.tax_amount));
      itemMap.set(name, itemEntry);

      const catEntry = categoryMap.get(cat) ?? { category: cat, quantity: 0, revenue: 0 };
      catEntry.quantity += Number(oi.quantity);
      catEntry.revenue = roundMoney(catEntry.revenue + Number(oi.line_total));
      categoryMap.set(cat, catEntry);
    }
  }

  const itemSales = Array.from(itemMap.values()).sort((a, b) => b.revenue - a.revenue);
  const bestsellers = [...itemSales].sort((a, b) => b.quantity - a.quantity);
  const categorySales = Array.from(categoryMap.values()).sort((a, b) => b.revenue - a.revenue);

  const paymentMap = new Map<
    string,
    { method: string; transactions: number; collected: number; refunded: number; net: number }
  >();
  for (const p of payments) {
    const method = String(p.payment_method);
    const entry = paymentMap.get(method) ?? {
      method,
      transactions: 0,
      collected: 0,
      refunded: 0,
      net: 0,
    };
    entry.transactions += 1;
    if (p.transaction_type === "refund") {
      entry.refunded = roundMoney(entry.refunded + Number(p.amount));
      entry.net = roundMoney(entry.net - Number(p.amount));
    } else {
      entry.collected = roundMoney(entry.collected + Number(p.amount));
      entry.net = roundMoney(entry.net + Number(p.amount));
    }
    paymentMap.set(method, entry);
  }

  const gstInvoices = invoices.map((inv) => ({
    invoice_number: String(inv.invoice_number),
    order_number: String(inv.order_number),
    issued_at: String(inv.issued_at),
    taxable_amount: Number(inv.taxable_amount),
    cgst_amount: Number(inv.cgst_amount),
    sgst_amount: Number(inv.sgst_amount),
    igst_amount: Number(inv.igst_amount),
    tax_amount: Number(inv.tax_amount),
    total_amount: Number(inv.total_amount),
  }));

  const discountOrders = activeOrders
    .filter((o) => Number(o.discount_amount) > 0)
    .map((o) => ({
      order_number: String(o.order_number),
      created_at: String(o.created_at),
      customer_name: String(o.customer_name),
      discount_type: String(o.discount_type),
      discount_value: Number(o.discount_value),
      discount_amount: Number(o.discount_amount),
      subtotal: Number(o.subtotal),
      total_amount: Number(o.total_amount),
    }));

  const inventoryReport = inventory.map((item) => {
    const stockValue = roundMoney(
      Number(item.quantity_available) * Number(item.purchase_price)
    );
    return {
      id: String(item.id),
      name: String(item.name),
      unit: String(item.unit),
      quantity_available: Number(item.quantity_available),
      min_stock_level: Number(item.min_stock_level),
      purchase_price: Number(item.purchase_price),
      stock_value: stockValue,
      supplier_name: String(item.supplier_name ?? "—"),
      is_low_stock: Number(item.quantity_available) <= Number(item.min_stock_level),
    };
  });

  return NextResponse.json({
    summary: {
      totalOrders: activeOrders.length,
      cancelledOrders: cancelledOrders.length,
      grossSales: roundMoney(activeOrders.reduce((s, o) => s + Number(o.subtotal), 0)),
      totalDiscounts: roundMoney(
        activeOrders.reduce((s, o) => s + Number(o.discount_amount), 0)
      ),
      totalGst: roundMoney(activeOrders.reduce((s, o) => s + Number(o.tax_amount), 0)),
      netRevenue: roundMoney(activeOrders.reduce((s, o) => s + Number(o.total_amount), 0)),
    },
    dailySales: groupSales((iso) => iso.slice(0, 10)),
    weeklySales: groupSales(getIsoWeekKey),
    monthlySales: groupSales((iso) => iso.slice(0, 7)),
    yearlySales: groupSales((iso) => iso.slice(0, 4)),
    itemSales,
    bestsellers,
    categorySales,
    paymentMethods: Array.from(paymentMap.values()),
    gstInvoices,
    discountOrders,
    cancelledOrders: cancelledOrders.map((o) => ({
      order_number: String(o.order_number),
      created_at: String(o.created_at),
      customer_name: String(o.customer_name),
      order_type: String(o.order_type),
      total_amount: Number(o.total_amount),
      cancellation_reason: String(o.cancellation_reason || "No reason recorded"),
    })),
    inventoryReport,
    customerReport: customers,
  });
}
