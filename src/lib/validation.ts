import { z } from "zod";

export const orderItemInputSchema = z.object({
  menu_item_id: z.string().uuid().nullable().optional(),
  item_name: z.string().min(1).max(160).optional(),
  quantity: z.number().int().min(1).max(500),
  special_instructions: z.string().max(300).optional().default(""),
});

export const createOrderSchema = z
  .object({
    order_type: z.enum(["dine_in", "takeaway", "delivery"]),
    status: z
      .enum(["pending", "confirmed", "preparing", "ready", "served", "completed"])
      .optional()
      .default("pending"),
    table_id: z.string().uuid().nullable().optional(),
    guest_count: z.number().int().min(1).max(50).nullable().optional(),
    customer_id: z.string().uuid().nullable().optional(),
    customer_name: z.string().max(120).optional().default(""),
    customer_phone: z.string().max(30).optional().default(""),
    delivery_address: z.string().max(400).optional().default(""),
    special_instructions: z.string().max(500).optional().default(""),
    discount_type: z.enum(["none", "percentage", "fixed"]).optional().default("none"),
    discount_value: z.number().min(0).max(1000000).optional().default(0),
    apply_service_charge: z.boolean().optional(),
    items: z.array(orderItemInputSchema).min(1, "Select at least one menu item"),
    generate_invoice: z.boolean().optional().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.order_type === "dine_in" && !val.table_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["table_id"],
        message: "Table selection is required for dine-in orders",
      });
    }
    if (val.order_type === "takeaway") {
      if (!val.customer_name.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customer_name"],
          message: "Customer name is required for takeaway orders",
        });
      }
      if (!val.customer_phone.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customer_phone"],
          message: "Contact number is required for takeaway orders",
        });
      }
    }
    if (val.order_type === "delivery") {
      if (!val.customer_name.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customer_name"],
          message: "Customer name is required for delivery orders",
        });
      }
      if (!val.customer_phone.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customer_phone"],
          message: "Contact number is required for delivery orders",
        });
      }
      if (!val.delivery_address.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["delivery_address"],
          message: "Delivery address is required for delivery orders",
        });
      }
    }
    if (val.discount_type === "percentage" && val.discount_value > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["discount_value"],
        message: "Percentage discount cannot exceed 100%",
      });
    }
  });

export const updateOrderSchema = z.object({
  status: z
    .enum(["pending", "confirmed", "preparing", "ready", "served", "completed", "cancelled"])
    .optional(),
  cancellation_reason: z.string().max(400).optional(),
  table_id: z.string().uuid().nullable().optional(),
  guest_count: z.number().int().min(1).max(50).nullable().optional(),
  customer_name: z.string().max(120).optional(),
  customer_phone: z.string().max(30).optional(),
  delivery_address: z.string().max(400).optional(),
  special_instructions: z.string().max(500).optional(),
  discount_type: z.enum(["none", "percentage", "fixed"]).optional(),
  discount_value: z.number().min(0).optional(),
  apply_service_charge: z.boolean().optional(),
  items: z.array(orderItemInputSchema).min(1).optional(),
});

export const menuCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().max(300).optional().default(""),
  display_order: z.number().int().min(0).max(999).optional().default(0),
  is_active: z.boolean().optional().default(true),
});

export const menuItemSchema = z.object({
  category_id: z.string().uuid("Select a valid category"),
  name: z.string().trim().min(2).max(140),
  description: z.string().max(500).optional().default(""),
  price: z.number().min(0).max(1000000),
  tax_rate_override: z.number().min(0).max(100).nullable().optional(),
  image_url: z.string().max(1000).optional().default(""),
  prep_time_minutes: z.number().int().min(0).max(300).optional().default(15),
  dietary_type: z.enum(["veg", "non_veg", "vegan", "egg"]).default("veg"),
  is_bestseller: z.boolean().optional().default(false),
  is_available: z.boolean().optional().default(true),
  is_active: z.boolean().optional().default(true),
});

export const tableSchema = z.object({
  table_number: z.string().trim().min(1).max(30),
  section: z.string().trim().min(1).max(60).default("Main Dining"),
  capacity: z.number().int().min(1).max(50),
  status: z.enum(["available", "occupied", "reserved", "cleaning"]).default("available"),
  position_x: z.number().int().min(0).max(20).optional().default(0),
  position_y: z.number().int().min(0).max(20).optional().default(0),
  notes: z.string().max(300).optional().default(""),
});

export const recordPaymentSchema = z.object({
  invoice_id: z.string().uuid(),
  payments: z
    .array(
      z.object({
        payment_method: z.enum(["cash", "upi", "card", "online", "other"]),
        amount: z.number().positive("Payment amount must be greater than 0"),
        transaction_type: z.enum(["payment", "refund"]).optional().default("payment"),
        reference_number: z.string().max(120).optional().default(""),
        notes: z.string().max(300).optional().default(""),
      })
    )
    .min(1, "Add at least one payment entry"),
});

export const inventoryItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  sku: z.string().max(60).optional().default(""),
  unit: z.string().trim().min(1).max(20).default("kg"),
  quantity_available: z.number().min(0),
  min_stock_level: z.number().min(0),
  purchase_price: z.number().min(0),
  supplier_id: z.string().uuid().nullable().optional(),
});

export const stockAdjustmentSchema = z.object({
  inventory_item_id: z.string().uuid(),
  transaction_type: z.enum(["purchase", "adjustment", "wastage", "return"]),
  quantity_delta: z.number().refine((v) => v !== 0, "Quantity adjustment cannot be zero"),
  unit_cost: z.number().min(0).optional(),
  notes: z.string().max(300).optional().default(""),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(2).max(140),
  contact_person: z.string().max(100).optional().default(""),
  phone: z.string().trim().min(5).max(30),
  email: z.string().email().or(z.literal("")).optional().default(""),
  address: z.string().max(300).optional().default(""),
  gstin: z.string().max(30).optional().default(""),
  notes: z.string().max(400).optional().default(""),
  is_active: z.boolean().optional().default(true),
});

export const supplierPurchaseSchema = z.object({
  supplier_id: z.string().uuid(),
  inventory_item_id: z.string().uuid().nullable().optional(),
  invoice_reference: z.string().max(80).optional().default(""),
  quantity: z.number().positive(),
  unit_price: z.number().min(0),
  paid_amount: z.number().min(0).optional().default(0),
  payment_method: z.string().max(40).optional().default("online"),
  notes: z.string().max(300).optional().default(""),
  restock_inventory: z.boolean().optional().default(true),
});

export const customerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(5).max(30),
  email: z.string().email().or(z.literal("")).optional().default(""),
  address: z.string().max(300).optional().default(""),
  loyalty_points: z.number().int().min(0).optional().default(0),
  notes: z.string().max(400).optional().default(""),
});

export const settingsUpdateSchema = z.object({
  restaurant: z.object({
    restaurant_name: z.string().trim().min(2).max(150),
    tagline: z.string().max(150).optional().default(""),
    logo_url: z.string().max(1000).optional().default(""),
    address: z.string().trim().min(3).max(400),
    phone: z.string().trim().min(5).max(40),
    email: z.string().email().or(z.literal("")).optional().default(""),
    website: z.string().max(200).optional().default(""),
    gstin: z.string().max(30).optional().default(""),
    currency_code: z.string().trim().min(2).max(10).default("INR"),
    currency_symbol: z.string().trim().min(1).max(6).default("₹"),
    invoice_prefix: z.string().trim().min(1).max(15).default("INV"),
    next_invoice_number: z.number().int().min(1),
    order_prefix: z.string().trim().min(1).max(15).default("ORD"),
    next_order_number: z.number().int().min(1),
    default_discount_percent: z.number().min(0).max(100),
    opening_hours: z.string().max(150).optional().default(""),
    receipt_footer: z.string().max(300).optional().default(""),
  }),
  tax: z.object({
    name: z.string().trim().min(2).max(120).default("Standard GST"),
    gst_rate: z.number().min(0).max(100),
    cgst_rate: z.number().min(0).max(100),
    sgst_rate: z.number().min(0).max(100),
    igst_rate: z.number().min(0).max(100),
    use_igst: z.boolean(),
    tax_inclusive: z.boolean(),
    service_charge_enabled: z.boolean(),
    service_charge_rate: z.number().min(0).max(100),
    round_off_enabled: z.boolean(),
  }),
});
