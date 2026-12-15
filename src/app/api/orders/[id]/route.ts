import { NextResponse } from "next/server";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import { updateOrderSchema } from "@/lib/validation";
import {
  createNotification,
  deductInventoryForOrder,
  resolveMenuItemsAndCalculateBill,
} from "@/lib/order-service";
import type { DiscountType, OrderType } from "@/types/database";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();

  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const orderItems = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(id);
  const inv = db.prepare("SELECT * FROM invoices WHERE order_id = ? LIMIT 1").get(id) as
    | Record<string, unknown>
    | undefined;

  return NextResponse.json({
    order: {
      ...order,
      tax_inclusive: Boolean(order.tax_inclusive),
      use_igst: Boolean(order.use_igst),
      inventory_deducted: Boolean(order.inventory_deducted),
      order_items: orderItems,
      invoice: inv ?? null,
    },
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  try {
    const body = await request.json();
    const parsed = updateOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order update" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as
      | SqlRow
      | undefined;

    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const existingItems = db
      .prepare("SELECT * FROM order_items WHERE order_id = ?")
      .all(id) as SqlRow[];

    const input = parsed.data;
    const isEditingItemsOrDiscount =
      input.items !== undefined ||
      input.discount_type !== undefined ||
      input.discount_value !== undefined;

    if (isEditingItemsOrDiscount && existing.status !== "pending") {
      return NextResponse.json(
        { error: "Items and discounts can only be edited before order confirmation." },
        { status: 400 }
      );
    }

    if (input.status === "cancelled" && !input.cancellation_reason?.trim()) {
      return NextResponse.json(
        { error: "Cancellation reason is required when cancelling an order." },
        { status: 400 }
      );
    }

    const now = nowIso();
    let subtotal = Number(existing.subtotal);
    let discountType = String(existing.discount_type);
    let discountValue = Number(existing.discount_value);
    let discountAmount = Number(existing.discount_amount);
    let taxAmount = Number(existing.tax_amount);
    let cgstAmount = Number(existing.cgst_amount);
    let sgstAmount = Number(existing.sgst_amount);
    let igstAmount = Number(existing.igst_amount);
    let serviceChargeAmount = Number(existing.service_charge_amount);
    let roundOffAmount = Number(existing.round_off_amount);
    let totalAmount = Number(existing.total_amount);
    let taxInclusive = Number(existing.tax_inclusive);
    let useIgst = Number(existing.use_igst);

    if (isEditingItemsOrDiscount) {
      const itemsToBill =
        input.items ??
        existingItems.map((oi) => ({
          menu_item_id: oi.menu_item_id ? String(oi.menu_item_id) : null,
          item_name: String(oi.item_name),
          quantity: Number(oi.quantity),
          special_instructions: String(oi.special_instructions ?? ""),
        }));

      const { bill } = resolveMenuItemsAndCalculateBill({
        items: itemsToBill,
        discount_type: (input.discount_type ?? existing.discount_type) as DiscountType,
        discount_value: input.discount_value ?? Number(existing.discount_value),
        order_type: existing.order_type as OrderType,
        apply_service_charge: input.apply_service_charge,
      });

      discountType = bill.discount_type;
      discountValue = bill.discount_value;
      discountAmount = bill.discount_amount;
      subtotal = bill.subtotal;
      taxAmount = bill.tax_amount;
      cgstAmount = bill.cgst_amount;
      sgstAmount = bill.sgst_amount;
      igstAmount = bill.igst_amount;
      serviceChargeAmount = bill.service_charge_amount;
      roundOffAmount = bill.round_off_amount;
      totalAmount = bill.total_amount;
      taxInclusive = bill.tax_inclusive ? 1 : 0;
      useIgst = bill.use_igst ? 1 : 0;

      db.prepare("DELETE FROM order_items WHERE order_id = ?").run(id);
      const itemStmt = db.prepare(`
        INSERT INTO order_items (
          id, order_id, menu_item_id, item_name, category_name, quantity, unit_price,
          tax_rate, tax_amount, line_subtotal, line_total, special_instructions, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of bill.items) {
        itemStmt.run(
          generateId(),
          id,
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
    }

    const nextStatus = input.status ?? String(existing.status);
    let confirmedAt = existing.confirmed_at ? String(existing.confirmed_at) : null;
    let completedAt = existing.completed_at ? String(existing.completed_at) : null;
    let cancelledAt = existing.cancelled_at ? String(existing.cancelled_at) : null;
    let cancellationReason = String(existing.cancellation_reason ?? "");

    if (input.status && input.status !== existing.status) {
      if (input.status === "confirmed" && !confirmedAt) confirmedAt = now;
      if (input.status === "completed") completedAt = now;
      if (input.status === "cancelled") {
        cancelledAt = now;
        cancellationReason = input.cancellation_reason?.trim() ?? "";
      }
    }

    db.prepare(`
      UPDATE orders
      SET status = ?, customer_name = ?, customer_phone = ?, delivery_address = ?,
          special_instructions = ?, guest_count = ?, discount_type = ?, discount_value = ?,
          discount_amount = ?, subtotal = ?, tax_amount = ?, cgst_amount = ?, sgst_amount = ?,
          igst_amount = ?, service_charge_amount = ?, round_off_amount = ?, total_amount = ?,
          tax_inclusive = ?, use_igst = ?, confirmed_at = ?, completed_at = ?,
          cancelled_at = ?, cancellation_reason = ?, updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      input.customer_name ?? existing.customer_name,
      input.customer_phone ?? existing.customer_phone,
      input.delivery_address ?? existing.delivery_address,
      input.special_instructions ?? existing.special_instructions,
      input.guest_count !== undefined ? input.guest_count : existing.guest_count,
      discountType,
      discountValue,
      discountAmount,
      subtotal,
      taxAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      serviceChargeAmount,
      roundOffAmount,
      totalAmount,
      taxInclusive,
      useIgst,
      confirmedAt,
      completedAt,
      cancelledAt,
      cancellationReason,
      now,
      id
    );

    if (input.status && input.status !== existing.status) {
      if ((input.status === "completed" || input.status === "cancelled") && existing.table_id) {
        db.prepare(
          "UPDATE restaurant_tables SET status = 'available', updated_at = ? WHERE id = ?"
        ).run(now, existing.table_id);
      }

      if (input.status === "completed") {
        deductInventoryForOrder(id);
      }

      createNotification({
        type: "order_status",
        title: `Order ${existing.order_number} ${input.status.toUpperCase()}`,
        message:
          input.status === "cancelled"
            ? `Order cancelled: ${cancellationReason}`
            : `Order status changed from ${existing.status} to ${input.status}.`,
        severity: input.status === "cancelled" ? "warning" : "info",
        related_entity_type: "orders",
        related_entity_id: id,
      });
    }

    const updated = db.prepare("SELECT * FROM orders WHERE id = ?").get(id) as Record<
      string,
      unknown
    >;
    const updatedItems = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(id);

    return NextResponse.json({
      order: { ...updated, order_items: updatedItems },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update order" },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  try {
    db.prepare("DELETE FROM orders WHERE id = ?").run(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cannot delete order" },
      { status: 400 }
    );
  }
}
