import { calculateBill, DEFAULT_TAX_CONFIG, type TaxConfigInput } from "@/lib/billing";
import { generateId, getDb, nowIso } from "@/lib/db";
import type {
  DiscountType,
  OrderType,
  RestaurantSettings,
  TaxSettings,
} from "@/types/database";

export { DEFAULT_TAX_CONFIG };

export function mapTaxRow(row: Record<string, unknown> | undefined): TaxSettings | null {
  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    gst_rate: Number(row.gst_rate),
    cgst_rate: Number(row.cgst_rate),
    sgst_rate: Number(row.sgst_rate),
    igst_rate: Number(row.igst_rate),
    use_igst: Boolean(row.use_igst),
    tax_inclusive: Boolean(row.tax_inclusive),
    service_charge_enabled: Boolean(row.service_charge_enabled),
    service_charge_rate: Number(row.service_charge_rate),
    round_off_enabled: Boolean(row.round_off_enabled),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function fetchRestaurantAndTaxSettings(): {
  restaurant: RestaurantSettings | null;
  tax: TaxConfigInput;
  taxRow: TaxSettings | null;
} {
  const db = getDb();
  const restaurant = db
    .prepare("SELECT * FROM restaurant_settings LIMIT 1")
    .get() as RestaurantSettings | undefined;

  const rawTax = db
    .prepare("SELECT * FROM tax_settings WHERE is_active = 1 LIMIT 1")
    .get() as Record<string, unknown> | undefined;

  const taxRow = mapTaxRow(rawTax);

  const tax: TaxConfigInput = taxRow
    ? {
        gst_rate: taxRow.gst_rate,
        cgst_rate: taxRow.cgst_rate,
        sgst_rate: taxRow.sgst_rate,
        igst_rate: taxRow.igst_rate,
        use_igst: taxRow.use_igst,
        tax_inclusive: taxRow.tax_inclusive,
        service_charge_enabled: taxRow.service_charge_enabled,
        service_charge_rate: taxRow.service_charge_rate,
        round_off_enabled: taxRow.round_off_enabled,
      }
    : DEFAULT_TAX_CONFIG;

  return {
    restaurant: restaurant ?? null,
    tax,
    taxRow,
  };
}

export function resolveMenuItemsAndCalculateBill(params: {
  items: Array<{
    menu_item_id?: string | null;
    item_name?: string;
    quantity: number;
    special_instructions?: string;
  }>;
  discount_type: DiscountType;
  discount_value: number;
  order_type: OrderType;
  apply_service_charge?: boolean;
}) {
  const db = getDb();
  const { restaurant, tax } = fetchRestaurantAndTaxSettings();

  const itemIds = params.items
    .map((i) => i.menu_item_id)
    .filter((id): id is string => Boolean(id));

  const menuMap = new Map<
    string,
    {
      id: string;
      name: string;
      price: number;
      tax_rate_override: number | null;
      category_name: string;
    }
  >();

  if (itemIds.length > 0) {
    const placeholders = itemIds.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT m.id, m.name, m.price, m.tax_rate_override, c.name AS category_name
         FROM menu_items m
         LEFT JOIN menu_categories c ON c.id = m.category_id
         WHERE m.id IN (${placeholders})`
      )
      .all(...itemIds) as Array<{
      id: string;
      name: string;
      price: number;
      tax_rate_override: number | null;
      category_name: string | null;
    }>;

    for (const row of rows) {
      menuMap.set(row.id, {
        id: row.id,
        name: row.name,
        price: Number(row.price),
        tax_rate_override:
          row.tax_rate_override !== null ? Number(row.tax_rate_override) : null,
        category_name: row.category_name ?? "",
      });
    }
  }

  const billLines = params.items.map((item) => {
    const dbItem = item.menu_item_id ? menuMap.get(item.menu_item_id) : undefined;
    if (item.menu_item_id && !dbItem) {
      throw new Error(`Menu item ${item.menu_item_id} was not found`);
    }
    return {
      menu_item_id: dbItem?.id ?? null,
      item_name: dbItem?.name ?? item.item_name ?? "Custom Item",
      category_name: dbItem?.category_name ?? "",
      quantity: item.quantity,
      unit_price: dbItem ? dbItem.price : 0,
      tax_rate_override: dbItem?.tax_rate_override ?? null,
      special_instructions: item.special_instructions ?? "",
    };
  });

  const bill = calculateBill({
    items: billLines,
    discount_type: params.discount_type,
    discount_value: params.discount_value,
    order_type: params.order_type,
    apply_service_charge: params.apply_service_charge,
    tax,
  });

  return { bill, restaurant, tax };
}

export function generateUniqueOrderNumber(): string {
  const db = getDb();
  const row = db
    .prepare("SELECT id, order_prefix, next_order_number FROM restaurant_settings LIMIT 1")
    .get() as { id: string; order_prefix: string; next_order_number: number } | undefined;

  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  if (!row) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `ORD-${datePart}-${rand}`;
  }

  const currentNum = Number(row.next_order_number);
  db.prepare(
    "UPDATE restaurant_settings SET next_order_number = ?, updated_at = ? WHERE id = ?"
  ).run(currentNum + 1, nowIso(), row.id);

  return `${row.order_prefix}-${datePart}-${String(currentNum).padStart(4, "0")}`;
}

export function generateUniqueInvoiceNumber(): string {
  const db = getDb();
  const row = db
    .prepare("SELECT id, invoice_prefix, next_invoice_number FROM restaurant_settings LIMIT 1")
    .get() as { id: string; invoice_prefix: string; next_invoice_number: number } | undefined;

  const year = new Date().getFullYear();
  if (!row) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `INV-${year}-${rand}`;
  }

  const currentNum = Number(row.next_invoice_number);
  db.prepare(
    "UPDATE restaurant_settings SET next_invoice_number = ?, updated_at = ? WHERE id = ?"
  ).run(currentNum + 1, nowIso(), row.id);

  return `${row.invoice_prefix}-${year}-${String(currentNum).padStart(4, "0")}`;
}

export function createNotification(payload: {
  type: "new_order" | "low_stock" | "payment" | "order_status" | "system";
  title: string;
  message: string;
  severity?: "info" | "success" | "warning" | "error";
  related_entity_type?: string;
  related_entity_id?: string | null;
}): void {
  const db = getDb();
  const now = nowIso();
  db.prepare(`
    INSERT INTO notifications (
      id, type, title, message, severity, is_read,
      related_entity_type, related_entity_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
  `).run(
    generateId(),
    payload.type,
    payload.title,
    payload.message,
    payload.severity ?? "info",
    payload.related_entity_type ?? "",
    payload.related_entity_id ?? null,
    now,
    now
  );
}

export function deductInventoryForOrder(orderId: string): {
  ok: boolean;
  deducted_count: number;
  low_stock_alerts: number;
} {
  const db = getDb();
  const order = db
    .prepare("SELECT id, order_number, inventory_deducted FROM orders WHERE id = ?")
    .get(orderId) as { id: string; order_number: string; inventory_deducted: number } | undefined;

  if (!order) {
    return { ok: false, deducted_count: 0, low_stock_alerts: 0 };
  }
  if (order.inventory_deducted) {
    return { ok: true, deducted_count: 0, low_stock_alerts: 0 };
  }

  const orderItems = db
    .prepare("SELECT menu_item_id, quantity FROM order_items WHERE order_id = ?")
    .all(orderId) as Array<{ menu_item_id: string | null; quantity: number }>;

  let deductedCount = 0;
  let lowStockAlerts = 0;
  const now = nowIso();

  for (const oi of orderItems) {
    if (!oi.menu_item_id) continue;

    const recipe = db
      .prepare("SELECT id, yield_servings FROM recipes WHERE menu_item_id = ?")
      .get(oi.menu_item_id) as { id: string; yield_servings: number } | undefined;

    if (!recipe) continue;

    const ingredients = db
      .prepare(
        `SELECT ri.inventory_item_id, ri.quantity_required,
                ii.name AS ingredient_name, ii.unit, ii.quantity_available, ii.min_stock_level, ii.purchase_price
         FROM recipe_ingredients ri
         JOIN inventory_items ii ON ii.id = ri.inventory_item_id
         WHERE ri.recipe_id = ?`
      )
      .all(recipe.id) as Array<{
      inventory_item_id: string;
      quantity_required: number;
      ingredient_name: string;
      unit: string;
      quantity_available: number;
      min_stock_level: number;
      purchase_price: number;
    }>;

    for (const ing of ingredients) {
      const deductQty = Number(
        (
          (Number(ing.quantity_required) / Math.max(1, Number(recipe.yield_servings))) *
          Number(oi.quantity)
        ).toFixed(3)
      );

      const newQty = Math.max(
        0,
        Number((Number(ing.quantity_available) - deductQty).toFixed(3))
      );

      db.prepare("UPDATE inventory_items SET quantity_available = ?, updated_at = ? WHERE id = ?").run(
        newQty,
        now,
        ing.inventory_item_id
      );

      db.prepare(`
        INSERT INTO inventory_transactions (
          id, inventory_item_id, transaction_type, quantity_change, quantity_after,
          unit_cost, reference_order_id, notes, created_at, updated_at
        ) VALUES (?, ?, 'order_deduction', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        generateId(),
        ing.inventory_item_id,
        -deductQty,
        newQty,
        Number(ing.purchase_price),
        orderId,
        `Auto-deducted for order ${order.order_number}`,
        now,
        now
      );

      deductedCount += 1;

      if (newQty <= Number(ing.min_stock_level)) {
        createNotification({
          type: "low_stock",
          title: `Low Stock Alert: ${ing.ingredient_name}`,
          message: `Remaining stock (${newQty} ${ing.unit}) reached minimum threshold (${ing.min_stock_level} ${ing.unit}).`,
          severity: "warning",
          related_entity_type: "inventory_items",
          related_entity_id: ing.inventory_item_id,
        });
        lowStockAlerts += 1;
      }
    }
  }

  db.prepare("UPDATE orders SET inventory_deducted = 1, updated_at = ? WHERE id = ?").run(
    now,
    orderId
  );

  return { ok: true, deducted_count: deductedCount, low_stock_alerts: lowStockAlerts };
}
