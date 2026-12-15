export type OrderType = "dine_in" | "takeaway" | "delivery";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "served"
  | "completed"
  | "cancelled";

export type TableStatus = "available" | "occupied" | "reserved" | "cleaning";

export type DietaryType = "veg" | "non_veg" | "vegan" | "egg";

export type DiscountType = "none" | "percentage" | "fixed";

export type PaymentMethod = "cash" | "upi" | "card" | "online" | "other";

export type PaymentStatus = "pending" | "partial" | "paid" | "refunded" | "cancelled";

export interface RestaurantSettings {
  id: string;
  restaurant_name: string;
  tagline: string;
  logo_url: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  gstin: string;
  currency_code: string;
  currency_symbol: string;
  invoice_prefix: string;
  next_invoice_number: number;
  order_prefix: string;
  next_order_number: number;
  default_discount_percent: number;
  opening_hours: string;
  receipt_footer: string;
  created_at: string;
  updated_at: string;
}

export interface TaxSettings {
  id: string;
  name: string;
  gst_rate: number;
  cgst_rate: number;
  sgst_rate: number;
  igst_rate: number;
  use_igst: boolean;
  tax_inclusive: boolean;
  service_charge_enabled: boolean;
  service_charge_rate: number;
  round_off_enabled: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MenuItem {
  id: string;
  category_id: string;
  name: string;
  description: string;
  price: number;
  tax_rate_override: number | null;
  image_url: string;
  prep_time_minutes: number;
  dietary_type: DietaryType;
  is_bestseller: boolean;
  is_available: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  category?: MenuCategory | null;
}

export interface RestaurantTable {
  id: string;
  table_number: string;
  section: string;
  capacity: number;
  status: TableStatus;
  position_x: number;
  position_y: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  loyalty_points: number;
  total_visits: number;
  total_spent: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  category_name: string;
  quantity: number;
  unit_price: number;
  tax_rate: number;
  tax_amount: number;
  line_subtotal: number;
  line_total: number;
  special_instructions: string;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  order_type: OrderType;
  status: OrderStatus;
  table_id: string | null;
  table_number_snapshot: string;
  guest_count: number | null;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  delivery_address: string;
  special_instructions: string;
  cancellation_reason: string;
  discount_type: DiscountType;
  discount_value: number;
  discount_amount: number;
  subtotal: number;
  tax_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  service_charge_amount: number;
  round_off_amount: number;
  total_amount: number;
  tax_inclusive: boolean;
  use_igst: boolean;
  inventory_deducted: boolean;
  merged_into_order_id: string | null;
  confirmed_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
  invoice?: Invoice | null;
}

export interface InvoiceLineItemSnapshot {
  menu_item_id?: string | null;
  item_name: string;
  category_name?: string;
  quantity: number;
  unit_price: number;
  tax_rate?: number;
  tax_amount?: number;
  line_subtotal?: number;
  line_total: number;
  special_instructions?: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  order_id: string;
  order_number: string;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  table_number: string;
  order_type: OrderType;
  restaurant_name: string;
  restaurant_logo_url: string;
  restaurant_address: string;
  restaurant_phone: string;
  restaurant_email: string;
  restaurant_gstin: string;
  receipt_footer: string;
  currency_symbol: string;
  subtotal: number;
  discount_type: DiscountType;
  discount_value: number;
  discount_amount: number;
  taxable_amount: number;
  tax_rate: number;
  tax_inclusive: boolean;
  use_igst: boolean;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  tax_amount: number;
  service_charge_amount: number;
  round_off_amount: number;
  total_amount: number;
  amount_paid: number;
  payment_status: PaymentStatus;
  line_items_snapshot: InvoiceLineItemSnapshot[];
  issued_at: string;
  created_at: string;
  updated_at: string;
  payments?: Payment[];
}

export interface Payment {
  id: string;
  invoice_id: string;
  order_id: string;
  payment_method: PaymentMethod;
  amount: number;
  transaction_type: "payment" | "refund";
  status: "pending" | "completed" | "failed" | "refunded";
  reference_number: string;
  notes: string;
  paid_at: string;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  sku: string;
  unit: string;
  quantity_available: number;
  min_stock_level: number;
  purchase_price: number;
  supplier_id: string | null;
  last_restocked_at: string | null;
  created_at: string;
  updated_at: string;
  supplier?: Supplier | null;
}

export interface InventoryTransaction {
  id: string;
  inventory_item_id: string;
  transaction_type: "purchase" | "order_deduction" | "adjustment" | "wastage" | "return";
  quantity_change: number;
  quantity_after: number;
  unit_cost: number;
  reference_order_id: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
  inventory_item?: { name: string; unit: string } | null;
}

export interface RecipeIngredient {
  id: string;
  recipe_id: string;
  inventory_item_id: string;
  quantity_required: number;
  unit: string;
  inventory_item?: InventoryItem | null;
}

export interface Recipe {
  id: string;
  menu_item_id: string;
  yield_servings: number;
  instructions: string;
  created_at: string;
  updated_at: string;
  menu_item?: MenuItem | null;
  recipe_ingredients?: RecipeIngredient[];
}

export interface SupplierPurchase {
  id: string;
  supplier_id: string;
  inventory_item_id: string | null;
  invoice_reference: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  paid_amount: number;
  payment_status: "pending" | "partial" | "paid";
  payment_method: string;
  purchased_at: string;
  notes: string;
  created_at: string;
  supplier?: Supplier | null;
  inventory_item?: InventoryItem | null;
}

export interface NotificationItem {
  id: string;
  type: "new_order" | "low_stock" | "payment" | "order_status" | "system";
  title: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  is_read: boolean;
  related_entity_type: string;
  related_entity_id: string | null;
  created_at: string;
  updated_at: string;
}
