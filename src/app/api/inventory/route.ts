import { NextResponse } from "next/server";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import { inventoryItemSchema } from "@/lib/validation";

export async function GET() {
  const db = getDb();
  const items = db
    .prepare(
      `SELECT ii.*, s.id AS sup_id, s.name AS sup_name, s.phone AS sup_phone
       FROM inventory_items ii
       LEFT JOIN suppliers s ON s.id = ii.supplier_id
       ORDER BY ii.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const transactions = db
    .prepare(
      `SELECT it.*, ii.name AS item_name, ii.unit AS item_unit
       FROM inventory_transactions it
       LEFT JOIN inventory_items ii ON ii.id = it.inventory_item_id
       ORDER BY it.created_at DESC
       LIMIT 100`
    )
    .all() as Array<Record<string, unknown>>;

  return NextResponse.json({
    items: items.map((r) => ({
      ...r,
      supplier: r.sup_id
        ? { id: r.sup_id, name: r.sup_name, phone: r.sup_phone }
        : null,
    })),
    transactions: transactions.map((t) => ({
      ...t,
      inventory_item: t.item_name ? { name: t.item_name, unit: t.item_unit } : null,
    })),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = inventoryItemSchema.safeParse({
      ...body,
      quantity_available: Number(body?.quantity_available ?? 0),
      min_stock_level: Number(body?.min_stock_level ?? 5),
      purchase_price: Number(body?.purchase_price ?? 0),
      supplier_id: body?.supplier_id || null,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid inventory item" },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = generateId();
    const now = nowIso();
    const d = parsed.data;

    try {
      db.prepare(`
        INSERT INTO inventory_items (
          id, name, sku, unit, quantity_available, min_stock_level,
          purchase_price, supplier_id, last_restocked_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        d.name,
        d.sku,
        d.unit,
        d.quantity_available,
        d.min_stock_level,
        d.purchase_price,
        d.supplier_id ?? null,
        d.quantity_available > 0 ? now : null,
        now,
        now
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Ingredient already exists" },
        { status: 400 }
      );
    }

    if (d.quantity_available > 0) {
      db.prepare(`
        INSERT INTO inventory_transactions (
          id, inventory_item_id, transaction_type, quantity_change, quantity_after,
          unit_cost, notes, created_at, updated_at
        ) VALUES (?, ?, 'purchase', ?, ?, ?, 'Initial stock entry', ?, ?)
      `).run(generateId(), id, d.quantity_available, d.quantity_available, d.purchase_price, now, now);
    }

    const item = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
    return NextResponse.json({ item }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = body?.id;
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Inventory item id is required" }, { status: 400 });
    }

    const payload: Record<string, unknown> = { ...body };
    delete payload.id;
    if (payload.quantity_available !== undefined)
      payload.quantity_available = Number(payload.quantity_available);
    if (payload.min_stock_level !== undefined)
      payload.min_stock_level = Number(payload.min_stock_level);
    if (payload.purchase_price !== undefined)
      payload.purchase_price = Number(payload.purchase_price);
    if (payload.supplier_id === "") payload.supplier_id = null;

    const parsed = inventoryItemSchema.partial().safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid inventory update" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id) as
      | SqlRow
      | undefined;
    if (!existing) {
      return NextResponse.json({ error: "Inventory item not found" }, { status: 404 });
    }

    const d = parsed.data;
    db.prepare(`
      UPDATE inventory_items
      SET name = ?, sku = ?, unit = ?, quantity_available = ?, min_stock_level = ?,
          purchase_price = ?, supplier_id = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.name ?? existing.name,
      d.sku ?? existing.sku,
      d.unit ?? existing.unit,
      d.quantity_available ?? existing.quantity_available,
      d.min_stock_level ?? existing.min_stock_level,
      d.purchase_price ?? existing.purchase_price,
      d.supplier_id !== undefined ? d.supplier_id : existing.supplier_id,
      nowIso(),
      id
    );

    const item = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(id);
    return NextResponse.json({ item });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing inventory item id" }, { status: 400 });

  const db = getDb();
  db.prepare("DELETE FROM inventory_items WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
