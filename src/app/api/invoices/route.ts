import { NextResponse } from "next/server";
import { z } from "zod";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import {
  fetchRestaurantAndTaxSettings,
  generateUniqueInvoiceNumber,
} from "@/lib/order-service";
import { roundMoney } from "@/lib/billing";

const createInvoiceSchema = z.object({
  order_id: z.string().uuid(),
});

function hydrateInvoice(row: Record<string, unknown>, payments: Array<Record<string, unknown>>) {
  let lineItems: unknown[] = [];
  try {
    lineItems = JSON.parse(String(row.line_items_snapshot ?? "[]"));
  } catch {
    lineItems = [];
  }
  return {
    ...row,
    tax_inclusive: Boolean(row.tax_inclusive),
    use_igst: Boolean(row.use_igst),
    line_items_snapshot: lineItems,
    payments,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search")?.trim().toLowerCase();
  const status = searchParams.get("payment_status");

  const db = getDb();
  const clauses: string[] = [];
  const params: string[] = [];

  if (status && status !== "all") {
    clauses.push("payment_status = ?");
    params.push(status);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  let rows = db
    .prepare(`SELECT * FROM invoices ${whereSql} ORDER BY issued_at DESC LIMIT 200`)
    .all(...params) as Array<Record<string, unknown>>;

  if (search) {
    rows = rows.filter(
      (inv) =>
        String(inv.invoice_number).toLowerCase().includes(search) ||
        String(inv.order_number).toLowerCase().includes(search) ||
        String(inv.customer_name || "").toLowerCase().includes(search) ||
        String(inv.customer_phone || "").toLowerCase().includes(search)
    );
  }

  const payStmt = db.prepare("SELECT * FROM payments WHERE invoice_id = ? ORDER BY paid_at DESC");
  const invoices = rows.map((row) =>
    hydrateInvoice(row, payStmt.all(String(row.id)) as Array<Record<string, unknown>>)
  );

  return NextResponse.json({ invoices });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order_id" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existingInvoice = db
      .prepare("SELECT * FROM invoices WHERE order_id = ? LIMIT 1")
      .get(parsed.data.order_id) as Record<string, unknown> | undefined;

    if (existingInvoice) {
      const pays = db
        .prepare("SELECT * FROM payments WHERE invoice_id = ? ORDER BY paid_at DESC")
        .all(String(existingInvoice.id)) as Array<Record<string, unknown>>;
      return NextResponse.json({ invoice: hydrateInvoice(existingInvoice, pays) });
    }

    const order = db
      .prepare("SELECT * FROM orders WHERE id = ?")
      .get(parsed.data.order_id) as SqlRow | undefined;

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (order.status === "cancelled") {
      return NextResponse.json(
        { error: "Cannot generate an invoice for a cancelled order" },
        { status: 400 }
      );
    }

    const orderItems = db
      .prepare("SELECT * FROM order_items WHERE order_id = ?")
      .all(String(order.id));

    const { restaurant, tax } = fetchRestaurantAndTaxSettings();
    const invoiceNumber = generateUniqueInvoiceNumber();
    const invId = generateId();
    const now = nowIso();

    const taxableAmount = order.tax_inclusive
      ? roundMoney(
          Number(order.total_amount) -
            Number(order.round_off_amount) -
            Number(order.service_charge_amount) -
            Number(order.tax_amount)
        )
      : roundMoney(Number(order.subtotal) - Number(order.discount_amount));

    db.prepare(`
      INSERT INTO invoices (
        id, invoice_number, order_id, order_number, customer_id, customer_name, customer_phone,
        table_number, order_type, restaurant_name, restaurant_logo_url, restaurant_address,
        restaurant_phone, restaurant_email, restaurant_gstin, receipt_footer, currency_symbol,
        subtotal, discount_type, discount_value, discount_amount, taxable_amount, tax_rate,
        tax_inclusive, use_igst, cgst_amount, sgst_amount, igst_amount, tax_amount,
        service_charge_amount, round_off_amount, total_amount, amount_paid, payment_status,
        line_items_snapshot, issued_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?, ?, ?, ?)
    `).run(
      invId,
      invoiceNumber,
      order.id,
      order.order_number,
      order.customer_id ?? null,
      order.customer_name || "Walk-in Guest",
      order.customer_phone || "",
      order.table_number_snapshot || "",
      order.order_type,
      restaurant?.restaurant_name ?? "Saffron & Ember Kitchen",
      restaurant?.logo_url ?? "",
      restaurant?.address ?? "",
      restaurant?.phone ?? "",
      restaurant?.email ?? "",
      restaurant?.gstin ?? "",
      restaurant?.receipt_footer ?? "",
      restaurant?.currency_symbol ?? "₹",
      Number(order.subtotal),
      order.discount_type,
      Number(order.discount_value),
      Number(order.discount_amount),
      Math.max(0, taxableAmount),
      tax.gst_rate,
      Number(order.tax_inclusive),
      Number(order.use_igst),
      Number(order.cgst_amount),
      Number(order.sgst_amount),
      Number(order.igst_amount),
      Number(order.tax_amount),
      Number(order.service_charge_amount),
      Number(order.round_off_amount),
      Number(order.total_amount),
      JSON.stringify(orderItems),
      now,
      now,
      now
    );

    const created = db.prepare("SELECT * FROM invoices WHERE id = ?").get(invId) as Record<
      string,
      unknown
    >;

    return NextResponse.json({ invoice: hydrateInvoice(created, []) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
