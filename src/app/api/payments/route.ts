import { NextResponse } from "next/server";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import { recordPaymentSchema } from "@/lib/validation";
import { computeInvoicePaymentStatus, roundMoney } from "@/lib/billing";
import { createNotification, deductInventoryForOrder } from "@/lib/order-service";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const method = searchParams.get("method");
  const invoiceId = searchParams.get("invoice_id");

  const db = getDb();
  const clauses: string[] = [];
  const params: string[] = [];

  if (method && method !== "all") {
    clauses.push("p.payment_method = ?");
    params.push(method);
  }
  if (invoiceId) {
    clauses.push("p.invoice_id = ?");
    params.push(invoiceId);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT p.*, i.invoice_number, i.order_number, i.customer_name, i.total_amount,
              i.payment_status, i.currency_symbol
       FROM payments p
       LEFT JOIN invoices i ON i.id = p.invoice_id
       ${whereSql}
       ORDER BY p.paid_at DESC
       LIMIT 200`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const payments = rows.map((r) => ({
    id: r.id,
    invoice_id: r.invoice_id,
    order_id: r.order_id,
    payment_method: r.payment_method,
    amount: Number(r.amount),
    transaction_type: r.transaction_type,
    status: r.status,
    reference_number: r.reference_number,
    notes: r.notes,
    paid_at: r.paid_at,
    created_at: r.created_at,
    updated_at: r.updated_at,
    invoice: r.invoice_number
      ? {
          invoice_number: r.invoice_number,
          order_number: r.order_number,
          customer_name: r.customer_name,
          total_amount: Number(r.total_amount),
          payment_status: r.payment_status,
          currency_symbol: r.currency_symbol,
        }
      : null,
  }));

  return NextResponse.json({ payments });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = recordPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payment payload" },
        { status: 400 }
      );
    }

    const db = getDb();
    const invoice = db
      .prepare("SELECT * FROM invoices WHERE id = ?")
      .get(parsed.data.invoice_id) as SqlRow | undefined;

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const existingPayments = db
      .prepare("SELECT * FROM payments WHERE invoice_id = ?")
      .all(String(invoice.id)) as Array<{
      transaction_type: string;
      amount: number;
      status: string;
    }>;

    const currentNetPaid = existingPayments.reduce((sum, p) => {
      if (p.status === "failed") return sum;
      return p.transaction_type === "refund"
        ? sum - Number(p.amount)
        : sum + Number(p.amount);
    }, 0);

    const now = nowIso();
    const newRows = parsed.data.payments.map((entry) => ({
      id: generateId(),
      invoice_id: String(invoice.id),
      order_id: String(invoice.order_id),
      payment_method: entry.payment_method,
      amount: roundMoney(entry.amount),
      transaction_type: entry.transaction_type,
      status: entry.transaction_type === "refund" ? "refunded" : "completed",
      reference_number: entry.reference_number.trim(),
      notes: entry.notes.trim(),
      paid_at: now,
    }));

    const batchDelta = newRows.reduce(
      (sum, row) =>
        row.transaction_type === "refund" ? sum - row.amount : sum + row.amount,
      0
    );

    if (batchDelta < 0 && currentNetPaid + batchDelta < -0.01) {
      return NextResponse.json(
        { error: "Refund amount cannot exceed total amount already paid." },
        { status: 400 }
      );
    }

    const updatedNetPaid = Math.max(0, roundMoney(currentNetPaid + batchDelta));
    const hasRefund =
      newRows.some((r) => r.transaction_type === "refund") ||
      existingPayments.some((p) => p.transaction_type === "refund");

    const nextStatus = computeInvoicePaymentStatus(
      Number(invoice.total_amount),
      updatedNetPaid,
      hasRefund
    );
    const wasAlreadyPaid = invoice.payment_status === "paid";

    db.exec("BEGIN");
    try {
      const stmt = db.prepare(`
        INSERT INTO payments (
          id, invoice_id, order_id, payment_method, amount, transaction_type,
          status, reference_number, notes, paid_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const r of newRows) {
        stmt.run(
          r.id,
          r.invoice_id,
          r.order_id,
          r.payment_method,
          r.amount,
          r.transaction_type,
          r.status,
          r.reference_number,
          r.notes,
          r.paid_at,
          now,
          now
        );
      }

      db.prepare(
        "UPDATE invoices SET amount_paid = ?, payment_status = ?, updated_at = ? WHERE id = ?"
      ).run(updatedNetPaid, nextStatus, now, invoice.id);

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    if (nextStatus === "paid") {
      const orderRow = db
        .prepare("SELECT id, status, table_id, customer_id, total_amount FROM orders WHERE id = ?")
        .get(String(invoice.order_id)) as
        | {
            id: string;
            status: string;
            table_id: string | null;
            customer_id: string | null;
            total_amount: number;
          }
        | undefined;

      if (orderRow) {
        if (orderRow.status !== "completed" && orderRow.status !== "cancelled") {
          db.prepare(
            "UPDATE orders SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?"
          ).run(now, now, orderRow.id);
        }

        if (orderRow.table_id) {
          db.prepare(
            "UPDATE restaurant_tables SET status = 'available', updated_at = ? WHERE id = ?"
          ).run(now, orderRow.table_id);
        }

        deductInventoryForOrder(orderRow.id);

        if (!wasAlreadyPaid && orderRow.customer_id) {
          const cust = db
            .prepare("SELECT id, total_visits, total_spent, loyalty_points FROM customers WHERE id = ?")
            .get(orderRow.customer_id) as
            | { id: string; total_visits: number; total_spent: number; loyalty_points: number }
            | undefined;

          if (cust) {
            const earnedPoints = Math.floor(Number(orderRow.total_amount) / 100);
            db.prepare(
              "UPDATE customers SET total_visits = ?, total_spent = ?, loyalty_points = ?, updated_at = ? WHERE id = ?"
            ).run(
              Number(cust.total_visits) + 1,
              roundMoney(Number(cust.total_spent) + Number(orderRow.total_amount)),
              Number(cust.loyalty_points) + earnedPoints,
              now,
              cust.id
            );
          }
        }
      }
    }

    createNotification({
      type: "payment",
      title: `Payment Recorded — ${invoice.invoice_number}`,
      message: `${hasRefund && batchDelta < 0 ? "Refund" : "Payment"} of ${invoice.currency_symbol}${Math.abs(batchDelta).toFixed(2)} recorded. Invoice status: ${nextStatus.toUpperCase()}.`,
      severity: nextStatus === "paid" ? "success" : "info",
      related_entity_type: "invoices",
      related_entity_id: String(invoice.id),
    });

    const updatedInvoiceRow = db
      .prepare("SELECT * FROM invoices WHERE id = ?")
      .get(String(invoice.id)) as Record<string, unknown>;
    const allPayments = db
      .prepare("SELECT * FROM payments WHERE invoice_id = ? ORDER BY paid_at DESC")
      .all(String(invoice.id));

    let lineItems: unknown[] = [];
    try {
      lineItems = JSON.parse(String(updatedInvoiceRow.line_items_snapshot ?? "[]"));
    } catch {
      lineItems = [];
    }

    return NextResponse.json(
      {
        invoice: {
          ...updatedInvoiceRow,
          tax_inclusive: Boolean(updatedInvoiceRow.tax_inclusive),
          use_igst: Boolean(updatedInvoiceRow.use_igst),
          line_items_snapshot: lineItems,
          payments: allPayments,
        },
        payments: newRows,
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
