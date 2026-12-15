import { NextResponse } from "next/server";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import { stockAdjustmentSchema } from "@/lib/validation";
import { createNotification } from "@/lib/order-service";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = stockAdjustmentSchema.safeParse({
      ...body,
      quantity_delta: Number(body?.quantity_delta),
      unit_cost:
        body?.unit_cost !== undefined && body?.unit_cost !== ""
          ? Number(body.unit_cost)
          : undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid adjustment payload" },
        { status: 400 }
      );
    }

    const db = getDb();
    const item = db
      .prepare("SELECT * FROM inventory_items WHERE id = ?")
      .get(parsed.data.inventory_item_id) as SqlRow | undefined;

    if (!item) {
      return NextResponse.json({ error: "Inventory item not found" }, { status: 404 });
    }

    const signedDelta =
      parsed.data.transaction_type === "wastage"
        ? -Math.abs(parsed.data.quantity_delta)
        : parsed.data.transaction_type === "purchase"
        ? Math.abs(parsed.data.quantity_delta)
        : parsed.data.quantity_delta;

    const newQty = Number((Number(item.quantity_available) + signedDelta).toFixed(3));
    if (newQty < 0) {
      return NextResponse.json(
        { error: "Stock adjustment would result in negative inventory." },
        { status: 400 }
      );
    }

    const now = nowIso();
    const nextPrice =
      parsed.data.transaction_type === "purchase" && parsed.data.unit_cost !== undefined
        ? parsed.data.unit_cost
        : Number(item.purchase_price);
    const nextRestock =
      parsed.data.transaction_type === "purchase" ? now : item.last_restocked_at;

    db.prepare(`
      UPDATE inventory_items
      SET quantity_available = ?, purchase_price = ?, last_restocked_at = ?, updated_at = ?
      WHERE id = ?
    `).run(newQty, nextPrice, nextRestock, now, item.id);

    db.prepare(`
      INSERT INTO inventory_transactions (
        id, inventory_item_id, transaction_type, quantity_change, quantity_after,
        unit_cost, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      generateId(),
      item.id,
      parsed.data.transaction_type,
      signedDelta,
      newQty,
      parsed.data.unit_cost ?? Number(item.purchase_price),
      parsed.data.notes || `${parsed.data.transaction_type} adjustment`,
      now,
      now
    );

    if (newQty <= Number(item.min_stock_level)) {
      createNotification({
        type: "low_stock",
        title: `Low Stock Alert: ${item.name}`,
        message: `Remaining stock (${newQty} ${item.unit}) is at or below minimum threshold (${item.min_stock_level} ${item.unit}).`,
        severity: "warning",
        related_entity_type: "inventory_items",
        related_entity_id: String(item.id),
      });
    }

    const updatedItem = db.prepare("SELECT * FROM inventory_items WHERE id = ?").get(item.id);
    return NextResponse.json({ item: updatedItem });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
