import { NextResponse } from "next/server";
import { generateId, getDb, nowIso } from "@/lib/db";
import { createOrderSchema } from "@/lib/validation";
import {
  createNotification,
  deductInventoryForOrder,
  generateUniqueInvoiceNumber,
  generateUniqueOrderNumber,
  resolveMenuItemsAndCalculateBill,
} from "@/lib/order-service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const orderType = searchParams.get("order_type");
  const dateFrom = searchParams.get("date_from");
  const dateTo = searchParams.get("date_to");
  const search = searchParams.get("search")?.trim().toLowerCase();

  const db = getDb();
  const clauses: string[] = [];
  const params: Array<string> = [];

  if (status && status !== "all") {
    clauses.push("status = ?");
    params.push(status);
  }
  if (orderType && orderType !== "all") {
    clauses.push("order_type = ?");
    params.push(orderType);
  }
  if (dateFrom) {
    clauses.push("created_at >= ?");
    params.push(`${dateFrom}T00:00:00.000Z`);
  }
  if (dateTo) {
    clauses.push("created_at <= ?");
    params.push(`${dateTo}T23:59:59.999Z`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  let orders = db
    .prepare(`SELECT * FROM orders ${whereSql} ORDER BY created_at DESC LIMIT 200`)
    .all(...params) as Array<Record<string, unknown>>;

  if (search) {
    orders = orders.filter(
      (o) =>
        String(o.order_number).toLowerCase().includes(search) ||
        String(o.customer_name || "").toLowerCase().includes(search) ||
        String(o.customer_phone || "").toLowerCase().includes(search) ||
        String(o.table_number_snapshot || "").toLowerCase().includes(search)
    );
  }

  const orderItemsStmt = db.prepare("SELECT * FROM order_items WHERE order_id = ?");
  const invStmt = db.prepare(
    "SELECT id, invoice_number, payment_status, amount_paid, total_amount FROM invoices WHERE order_id = ? LIMIT 1"
  );

  const enriched = orders.map((o) => ({
    ...o,
    tax_inclusive: Boolean(o.tax_inclusive),
    use_igst: Boolean(o.use_igst),
    inventory_deducted: Boolean(o.inventory_deducted),
    order_items: orderItemsStmt.all(String(o.id)),
    invoice: invStmt.get(String(o.id)) ?? null,
  }));

  return NextResponse.json({ orders: enriched });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order payload" },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const db = getDb();
    const { bill, restaurant, tax } = resolveMenuItemsAndCalculateBill({
      items: input.items,
      discount_type: input.discount_type,
      discount_value: input.discount_value,
      order_type: input.order_type,
      apply_service_charge: input.apply_service_charge,
    });

    let tableNumberSnapshot = "";
    if (input.order_type === "dine_in" && input.table_id) {
      const tableRow = db
        .prepare("SELECT id, table_number FROM restaurant_tables WHERE id = ?")
        .get(input.table_id) as { id: string; table_number: string } | undefined;
      if (!tableRow) {
        return NextResponse.json({ error: "Selected table not found" }, { status: 404 });
      }
      tableNumberSnapshot = tableRow.table_number;
    }

    let customerId = input.customer_id ?? null;
    if (!customerId && input.customer_phone.trim()) {
      const existingCust = db
        .prepare("SELECT id FROM customers WHERE phone = ?")
        .get(input.customer_phone.trim()) as { id: string } | undefined;

      if (existingCust) {
        customerId = existingCust.id;
      } else if (input.customer_name.trim()) {
        const newCustId = generateId();
        const now = nowIso();
        db.prepare(`
          INSERT INTO customers (id, name, phone, email, address, loyalty_points, total_visits, total_spent, notes, created_at, updated_at)
          VALUES (?, ?, ?, '', ?, 0, 0, 0, '', ?, ?)
        `).run(newCustId, input.customer_name.trim(), input.customer_phone.trim(), input.delivery_address.trim(), now, now);
        customerId = newCustId;
      }
    }

    const orderId = generateId();
    const orderNumber = generateUniqueOrderNumber();
    const now = nowIso();
    const customerNameResolved =
      input.customer_name.trim() ||
      (tableNumberSnapshot ? `Table ${tableNumberSnapshot} Guest` : "Walk-in Guest");

    db.exec("BEGIN");
    try {
      db.prepare(`
        INSERT INTO orders (
          id, order_number, order_type, status, table_id, table_number_snapshot, guest_count,
          customer_id, customer_name, customer_phone, delivery_address, special_instructions,
          cancellation_reason, discount_type, discount_value, discount_amount, subtotal,
          tax_amount, cgst_amount, sgst_amount, igst_amount, service_charge_amount,
          round_off_amount, total_amount, tax_inclusive, use_igst, inventory_deducted,
          confirmed_at, completed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
      `).run(
        orderId,
        orderNumber,
        input.order_type,
        input.status,
        input.order_type === "dine_in" ? input.table_id ?? null : null,
        tableNumberSnapshot,
        input.order_type === "dine_in" ? input.guest_count ?? 2 : null,
        customerId,
        customerNameResolved,
        input.customer_phone.trim(),
        input.order_type === "delivery" ? input.delivery_address.trim() : "",
        input.special_instructions.trim(),
        bill.discount_type,
        bill.discount_value,
        bill.discount_amount,
        bill.subtotal,
        bill.tax_amount,
        bill.cgst_amount,
        bill.sgst_amount,
        bill.igst_amount,
        bill.service_charge_amount,
        bill.round_off_amount,
        bill.total_amount,
        bill.tax_inclusive ? 1 : 0,
        bill.use_igst ? 1 : 0,
        input.status !== "pending" ? now : null,
        input.status === "completed" ? now : null,
        now,
        now
      );

      const itemStmt = db.prepare(`
        INSERT INTO order_items (
          id, order_id, menu_item_id, item_name, category_name, quantity, unit_price,
          tax_rate, tax_amount, line_subtotal, line_total, special_instructions, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of bill.items) {
        itemStmt.run(
          generateId(),
          orderId,
          item.menu_item_id,
          item.item_name,
          item.category_name,
          item.quantity,
          item.unit_price,
          item.tax_rate,
          item.tax_amount,
          item.line_subtotal,
          item.line_total,
          item.special_instructions,
          now,
          now
        );
      }

      if (input.order_type === "dine_in" && input.table_id && input.status !== "completed") {
        db.prepare(
          "UPDATE restaurant_tables SET status = 'occupied', updated_at = ? WHERE id = ?"
        ).run(now, input.table_id);
      }

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    if (input.status === "completed") {
      deductInventoryForOrder(orderId);
    }

    let invoice: Record<string, unknown> | null = null;
    if (input.generate_invoice) {
      const invId = generateId();
      const invoiceNumber = generateUniqueInvoiceNumber();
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
        orderId,
        orderNumber,
        customerId,
        customerNameResolved,
        input.customer_phone.trim(),
        tableNumberSnapshot,
        input.order_type,
        restaurant?.restaurant_name ?? "Saffron & Ember Kitchen",
        restaurant?.logo_url ?? "",
        restaurant?.address ?? "",
        restaurant?.phone ?? "",
        restaurant?.email ?? "",
        restaurant?.gstin ?? "",
        restaurant?.receipt_footer ?? "",
        restaurant?.currency_symbol ?? "₹",
        bill.subtotal,
        bill.discount_type,
        bill.discount_value,
        bill.discount_amount,
        bill.taxable_amount,
        tax.gst_rate,
        bill.tax_inclusive ? 1 : 0,
        bill.use_igst ? 1 : 0,
        bill.cgst_amount,
        bill.sgst_amount,
        bill.igst_amount,
        bill.tax_amount,
        bill.service_charge_amount,
        bill.round_off_amount,
        bill.total_amount,
        JSON.stringify(bill.items),
        now,
        now,
        now
      );

      const invRow = db.prepare("SELECT * FROM invoices WHERE id = ?").get(invId) as Record<
        string,
        unknown
      >;
      invoice = {
        ...invRow,
        tax_inclusive: Boolean(invRow.tax_inclusive),
        use_igst: Boolean(invRow.use_igst),
        line_items_snapshot: bill.items,
        payments: [],
      };
    }

    createNotification({
      type: "new_order",
      title: `New Order ${orderNumber}`,
      message: `${input.order_type.replace("_", " ").toUpperCase()} order created (${bill.items.length} items) — Total ${restaurant?.currency_symbol ?? "₹"}${bill.total_amount.toFixed(2)}`,
      severity: "info",
      related_entity_type: "orders",
      related_entity_id: orderId,
    });

    const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as Record<string, unknown>;
    const orderItems = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(orderId);

    return NextResponse.json(
      {
        order: { ...order, order_items: orderItems },
        invoice,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create order" },
      { status: 400 }
    );
  }
}
