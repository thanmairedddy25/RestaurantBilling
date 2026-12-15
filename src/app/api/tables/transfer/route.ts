import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, nowIso, type SqlRow } from "@/lib/db";

const transferSchema = z.object({
  order_id: z.string().uuid(),
  target_table_id: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = transferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid transfer request" },
        { status: 400 }
      );
    }

    const { order_id, target_table_id } = parsed.data;
    const db = getDb();

    const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(order_id) as
      | SqlRow
      | undefined;
    const targetTable = db
      .prepare("SELECT * FROM restaurant_tables WHERE id = ?")
      .get(target_table_id) as SqlRow | undefined;

    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (!targetTable) return NextResponse.json({ error: "Target table not found" }, { status: 404 });

    if (order.status === "completed" || order.status === "cancelled") {
      return NextResponse.json(
        { error: "Cannot transfer a completed or cancelled order" },
        { status: 400 }
      );
    }
    if (targetTable.status === "occupied" && order.table_id !== targetTable.id) {
      return NextResponse.json(
        { error: `Table ${targetTable.table_number} is already occupied. Use Merge Bills instead.` },
        { status: 400 }
      );
    }

    const now = nowIso();
    const previousTableId = order.table_id ? String(order.table_id) : null;

    db.exec("BEGIN");
    try {
      db.prepare(`
        UPDATE orders
        SET table_id = ?, table_number_snapshot = ?, order_type = 'dine_in', updated_at = ?
        WHERE id = ?
      `).run(targetTable.id, targetTable.table_number, now, order.id);

      if (previousTableId && previousTableId !== targetTable.id) {
        db.prepare(
          "UPDATE restaurant_tables SET status = 'available', updated_at = ? WHERE id = ?"
        ).run(now, previousTableId);
      }

      db.prepare(
        "UPDATE restaurant_tables SET status = 'occupied', updated_at = ? WHERE id = ?"
      ).run(now, targetTable.id);

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    return NextResponse.json({
      ok: true,
      message: `Order ${order.order_number} transferred to Table ${targetTable.table_number}`,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
