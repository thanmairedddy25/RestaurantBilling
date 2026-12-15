import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, nowIso, type SqlRow } from "@/lib/db";
import { calculateBill } from "@/lib/billing";
import { fetchRestaurantAndTaxSettings } from "@/lib/order-service";
import type { DiscountType, OrderType } from "@/types/database";

const mergeSchema = z.object({
  primary_order_id: z.string().uuid(),
  secondary_order_id: z.string().uuid(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = mergeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid merge request" },
        { status: 400 }
      );
    }

    const { primary_order_id, secondary_order_id } = parsed.data;
    if (primary_order_id === secondary_order_id) {
      return NextResponse.json(
        { error: "Select two different active orders to merge" },
        { status: 400 }
      );
    }

    const db = getDb();
    const primary = db.prepare("SELECT * FROM orders WHERE id = ?").get(primary_order_id) as
      | SqlRow
      | undefined;
    const secondary = db.prepare("SELECT * FROM orders WHERE id = ?").get(secondary_order_id) as
      | SqlRow
      | undefined;

    if (!primary || !secondary) {
      return NextResponse.json({ error: "One or both orders not found" }, { status: 404 });
    }
    if (
      ["completed", "cancelled"].includes(String(primary.status)) ||
      ["completed", "cancelled"].includes(String(secondary.status))
    ) {
      return NextResponse.json(
        { error: "Only active (uncompleted) orders can be merged" },
        { status: 400 }
      );
    }

    const primaryItems = db
      .prepare("SELECT * FROM order_items WHERE order_id = ?")
      .all(primary.id) as SqlRow[];
    const secondaryItems = db
      .prepare("SELECT * FROM order_items WHERE order_id = ?")
      .all(secondary.id) as SqlRow[];

    const combinedItems = [...primaryItems, ...secondaryItems].map((i) => ({
      menu_item_id: i.menu_item_id ? String(i.menu_item_id) : null,
      item_name: String(i.item_name),
      category_name: String(i.category_name ?? ""),
      quantity: Number(i.quantity),
      unit_price: Number(i.unit_price),
      tax_rate_override: Number(i.tax_rate),
      special_instructions: String(i.special_instructions ?? ""),
    }));

    const { tax } = fetchRestaurantAndTaxSettings();
    const bill = calculateBill({
      items: combinedItems,
      discount_type: primary.discount_type as DiscountType,
      discount_value: Number(primary.discount_value),
      order_type: primary.order_type as OrderType,
      tax: {
        ...tax,
        tax_inclusive: Boolean(primary.tax_inclusive),
        use_igst: Boolean(primary.use_igst),
      },
    });

    const combinedGuests =
      Number(primary.guest_count ?? 0) + Number(secondary.guest_count ?? 0) || null;
    const now = nowIso();
    const mergedNote = [
      String(primary.special_instructions ?? ""),
      `Merged with ${secondary.order_number}${secondary.table_number_snapshot ? ` (Table ${secondary.table_number_snapshot})` : ""}`,
    ]
      .filter(Boolean)
      .join(" | ");

    db.exec("BEGIN");
    try {
      if (secondaryItems.length > 0) {
        db.prepare("UPDATE order_items SET order_id = ?, updated_at = ? WHERE order_id = ?").run(
          primary.id,
          now,
          secondary.id
        );
      }

      db.prepare(`
        UPDATE orders
        SET guest_count = ?, subtotal = ?, discount_amount = ?, tax_amount = ?,
            cgst_amount = ?, sgst_amount = ?, igst_amount = ?, service_charge_amount = ?,
            round_off_amount = ?, total_amount = ?, special_instructions = ?, updated_at = ?
        WHERE id = ?
      `).run(
        combinedGuests,
        bill.subtotal,
        bill.discount_amount,
        bill.tax_amount,
        bill.cgst_amount,
        bill.sgst_amount,
        bill.igst_amount,
        bill.service_charge_amount,
        bill.round_off_amount,
        bill.total_amount,
        mergedNote,
        now,
        primary.id
      );

      db.prepare(`
        UPDATE orders
        SET status = 'cancelled', cancellation_reason = ?, merged_into_order_id = ?,
            cancelled_at = ?, updated_at = ?
        WHERE id = ?
      `).run(`Merged into ${primary.order_number}`, primary.id, now, now, secondary.id);

      if (secondary.table_id && secondary.table_id !== primary.table_id) {
        db.prepare(
          "UPDATE restaurant_tables SET status = 'available', updated_at = ? WHERE id = ?"
        ).run(now, secondary.table_id);
      }

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    return NextResponse.json({
      ok: true,
      primaryOrderId: primary.id,
      message: `Merged ${secondary.order_number} into ${primary.order_number}`,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
