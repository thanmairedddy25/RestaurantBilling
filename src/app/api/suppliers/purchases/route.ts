import { NextResponse } from "next/server";
import { generateId, getDb, nowIso } from "@/lib/db";
import { supplierPurchaseSchema } from "@/lib/validation";
import { roundMoney } from "@/lib/billing";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const supplierId = searchParams.get("supplier_id");

  const db = getDb();
  const whereSql = supplierId ? "WHERE sp.supplier_id = ?" : "";
  const params = supplierId ? [supplierId] : [];

  const rows = db
    .prepare(
      `SELECT sp.*, s.id AS sup_id, s.name AS sup_name,
              ii.id AS inv_id, ii.name AS inv_name, ii.unit AS inv_unit
       FROM supplier_purchases sp
       LEFT JOIN suppliers s ON s.id = sp.supplier_id
       LEFT JOIN inventory_items ii ON ii.id = sp.inventory_item_id
       ${whereSql}
       ORDER BY sp.purchased_at DESC
       LIMIT 150`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return NextResponse.json({
    purchases: rows.map((r) => ({
      ...r,
      supplier: r.sup_id ? { id: r.sup_id, name: r.sup_name } : null,
      inventory_item: r.inv_id
        ? { id: r.inv_id, name: r.inv_name, unit: r.inv_unit }
        : null,
    })),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = supplierPurchaseSchema.safeParse({
      ...body,
      quantity: Number(body?.quantity),
      unit_price: Number(body?.unit_price),
      paid_amount: Number(body?.paid_amount ?? 0),
      inventory_item_id: body?.inventory_item_id || null,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid purchase payload" },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = generateId();
    const now = nowIso();
    const d = parsed.data;
    const totalAmount = roundMoney(d.quantity * d.unit_price);
    const paidAmount = roundMoney(Math.min(totalAmount, d.paid_amount));
    const paymentStatus =
      paidAmount <= 0 ? "pending" : paidAmount + 0.01 >= totalAmount ? "paid" : "partial";

    db.exec("BEGIN");
    try {
      db.prepare(`
        INSERT INTO supplier_purchases (
          id, supplier_id, inventory_item_id, invoice_reference, quantity, unit_price,
          total_amount, paid_amount, payment_status, payment_method, purchased_at, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        d.supplier_id,
        d.inventory_item_id ?? null,
        d.invoice_reference,
        d.quantity,
        d.unit_price,
        totalAmount,
        paidAmount,
        paymentStatus,
        d.payment_method,
        now,
        d.notes,
        now,
        now
      );

      if (d.restock_inventory && d.inventory_item_id) {
        const inv = db
          .prepare("SELECT id, quantity_available FROM inventory_items WHERE id = ?")
          .get(d.inventory_item_id) as { id: string; quantity_available: number } | undefined;

        if (inv) {
          const newQty = Number((Number(inv.quantity_available) + d.quantity).toFixed(3));
          db.prepare(
            "UPDATE inventory_items SET quantity_available = ?, purchase_price = ?, last_restocked_at = ?, updated_at = ? WHERE id = ?"
          ).run(newQty, d.unit_price, now, now, inv.id);

          db.prepare(`
            INSERT INTO inventory_transactions (
              id, inventory_item_id, transaction_type, quantity_change, quantity_after,
              unit_cost, notes, created_at, updated_at
            ) VALUES (?, ?, 'purchase', ?, ?, ?, ?, ?, ?)
          `).run(
            generateId(),
            inv.id,
            d.quantity,
            newQty,
            d.unit_price,
            `Supplier purchase ${d.invoice_reference || ""}`.trim(),
            now,
            now
          );
        }
      }

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    const row = db
      .prepare(
        `SELECT sp.*, s.id AS sup_id, s.name AS sup_name,
                ii.id AS inv_id, ii.name AS inv_name, ii.unit AS inv_unit
         FROM supplier_purchases sp
         LEFT JOIN suppliers s ON s.id = sp.supplier_id
         LEFT JOIN inventory_items ii ON ii.id = sp.inventory_item_id
         WHERE sp.id = ?`
      )
      .get(id) as Record<string, unknown>;

    return NextResponse.json(
      {
        purchase: {
          ...row,
          supplier: row.sup_id ? { id: row.sup_id, name: row.sup_name } : null,
          inventory_item: row.inv_id
            ? { id: row.inv_id, name: row.inv_name, unit: row.inv_unit }
            : null,
        },
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = body?.id;
    const paidAmount = Number(body?.paid_amount);
    if (!id || Number.isNaN(paidAmount) || paidAmount < 0) {
      return NextResponse.json({ error: "Invalid purchase payment update" }, { status: 400 });
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT id, total_amount FROM supplier_purchases WHERE id = ?")
      .get(id) as { id: string; total_amount: number } | undefined;

    if (!existing) {
      return NextResponse.json({ error: "Purchase record not found" }, { status: 404 });
    }

    const total = Number(existing.total_amount);
    const clampedPaid = roundMoney(Math.min(total, paidAmount));
    const paymentStatus =
      clampedPaid <= 0 ? "pending" : clampedPaid + 0.01 >= total ? "paid" : "partial";

    db.prepare(
      "UPDATE supplier_purchases SET paid_amount = ?, payment_status = ?, updated_at = ? WHERE id = ?"
    ).run(clampedPaid, paymentStatus, nowIso(), id);

    const row = db
      .prepare(
        `SELECT sp.*, s.id AS sup_id, s.name AS sup_name,
                ii.id AS inv_id, ii.name AS inv_name, ii.unit AS inv_unit
         FROM supplier_purchases sp
         LEFT JOIN suppliers s ON s.id = sp.supplier_id
         LEFT JOIN inventory_items ii ON ii.id = sp.inventory_item_id
         WHERE sp.id = ?`
      )
      .get(id) as Record<string, unknown>;

    return NextResponse.json({
      purchase: {
        ...row,
        supplier: row.sup_id ? { id: row.sup_id, name: row.sup_name } : null,
        inventory_item: row.inv_id
          ? { id: row.inv_id, name: row.inv_name, unit: row.inv_unit }
          : null,
      },
    });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
