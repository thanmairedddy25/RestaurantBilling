import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb, resetDemoData } from "@/lib/db";
import { createOrderSchema, recordPaymentSchema } from "@/lib/validation";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "saffron-pos-test-"));
const testDbPath = path.join(tmpDir, "test-restaurant.db");
process.env.DATABASE_PATH = testDbPath;

describe("Validation Schemas", () => {
  const validItemId = "11111111-1111-4111-8111-111111111111";
  const validTableId = "22222222-2222-4222-8222-222222222222";

  it("requires a table_id for dine_in orders", () => {
    const parsed = createOrderSchema.safeParse({
      order_type: "dine_in",
      items: [{ menu_item_id: validItemId, quantity: 1 }],
    });
    expect(parsed.success).toBe(false);
  });

  it("requires customer_name and phone for takeaway orders", () => {
    const parsed = createOrderSchema.safeParse({
      order_type: "takeaway",
      customer_name: "",
      customer_phone: "",
      items: [{ menu_item_id: validItemId, quantity: 1 }],
    });
    expect(parsed.success).toBe(false);
  });

  it("requires delivery_address for delivery orders", () => {
    const parsed = createOrderSchema.safeParse({
      order_type: "delivery",
      customer_name: "Priya",
      customer_phone: "+91 9880222334",
      delivery_address: "",
      items: [{ menu_item_id: validItemId, quantity: 1 }],
    });
    expect(parsed.success).toBe(false);
  });

  it("validates split payment payloads", () => {
    const ok = recordPaymentSchema.safeParse({
      invoice_id: validTableId,
      payments: [
        { payment_method: "upi", amount: 500, reference_number: "UPI-1" },
        { payment_method: "cash", amount: 250 },
      ],
    });
    expect(ok.success).toBe(true);

    const bad = recordPaymentSchema.safeParse({
      invoice_id: validTableId,
      payments: [{ payment_method: "cash", amount: -10 }],
    });
    expect(bad.success).toBe(false);
  });
});

describe("Local SQLite End-to-End POS Workflow & Persistence", () => {
  beforeEach(() => {
    resetDemoData();
  });

  afterAll(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("persists orders, invoices, split payments, inventory deduction, and supports demo reset", async () => {
    const { POST: postOrder } = await import("@/app/api/orders/route");
    const { POST: postInvoice } = await import("@/app/api/invoices/route");
    const { POST: postPayment } = await import("@/app/api/payments/route");
    const { POST: postReset } = await import("@/app/api/demo/reset/route");

    const db = getDb();
    const dish = db
      .prepare("SELECT id, price FROM menu_items WHERE name = 'Old Delhi Butter Chicken'")
      .get() as { id: string; price: number };
    const table = db
      .prepare("SELECT id FROM restaurant_tables WHERE table_number = 'T1'")
      .get() as { id: string };
    const chickenBefore = db
      .prepare("SELECT quantity_available FROM inventory_items WHERE name = 'Chicken Boneless Breast'")
      .get() as { quantity_available: number };

    // 1. Create dine-in order (2x Butter Chicken = 920, 10% discount => 828, 5% GST => 41.40, 5% SC => 41.40 -> 911)
    const orderRes = await postOrder(
      new Request("http://localhost/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_type: "dine_in",
          status: "confirmed",
          table_id: table.id,
          guest_count: 2,
          customer_name: "Test Diner",
          discount_type: "percentage",
          discount_value: 10,
          items: [{ menu_item_id: dish.id, quantity: 2 }],
        }),
      })
    );
    expect(orderRes.status).toBe(201);
    const orderBody = await orderRes.json();
    expect(orderBody.order.total_amount).toBe(911);

    // Table T1 should now be occupied
    const tOccupied = db
      .prepare("SELECT status FROM restaurant_tables WHERE id = ?")
      .get(table.id) as { status: string };
    expect(tOccupied.status).toBe("occupied");

    // 2. Generate invoice
    const invRes = await postInvoice(
      new Request("http://localhost/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderBody.order.id }),
      })
    );
    expect(invRes.status).toBe(201);
    const invBody = await invRes.json();
    expect(invBody.invoice.payment_status).toBe("pending");

    // 3. Partial payment (UPI 500)
    const partialRes = await postPayment(
      new Request("http://localhost/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_id: invBody.invoice.id,
          payments: [{ payment_method: "upi", amount: 500, reference_number: "UPI-101" }],
        }),
      })
    );
    expect(partialRes.status).toBe(201);
    const partialBody = await partialRes.json();
    expect(partialBody.invoice.payment_status).toBe("partial");
    expect(partialBody.invoice.amount_paid).toBe(500);

    // 4. Final split payment (Cash 300 + Card 111 = 411 -> total 911)
    const finalRes = await postPayment(
      new Request("http://localhost/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice_id: invBody.invoice.id,
          payments: [
            { payment_method: "cash", amount: 300 },
            { payment_method: "card", amount: 111, reference_number: "CARD-22" },
          ],
        }),
      })
    );
    expect(finalRes.status).toBe(201);
    const finalBody = await finalRes.json();
    expect(finalBody.invoice.payment_status).toBe("paid");

    // Table freed & recipe inventory deducted (2 * 0.25kg = 0.5kg chicken)
    const tFreed = db
      .prepare("SELECT status FROM restaurant_tables WHERE id = ?")
      .get(table.id) as { status: string };
    expect(tFreed.status).toBe("available");

    const chickenAfter = db
      .prepare("SELECT quantity_available FROM inventory_items WHERE name = 'Chicken Boneless Breast'")
      .get() as { quantity_available: number };
    expect(chickenAfter.quantity_available).toBeCloseTo(chickenBefore.quantity_available - 0.5, 3);

    // 5. Simulate server restart (closeDb & reopen) and verify persistence
    closeDb();
    const reopenedDb = getDb();
    const persistedOrder = reopenedDb
      .prepare("SELECT status, total_amount FROM orders WHERE id = ?")
      .get(orderBody.order.id) as { status: string; total_amount: number } | undefined;
    expect(persistedOrder?.status).toBe("completed");
    expect(persistedOrder?.total_amount).toBe(911);

    // 6. Reset demo data restores clean state
    const resetRes = await postReset();
    expect(resetRes.status).toBe(200);
    const afterResetOrder = getDb()
      .prepare("SELECT id FROM orders WHERE id = ?")
      .get(orderBody.order.id);
    expect(afterResetOrder).toBeUndefined();
  });
});
