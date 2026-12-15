import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";

export type SqlRow = Record<string, SQLOutputValue>;

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string | null = null;

export function generateId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function resolveDbPath(): string {
  if (process.env.DATABASE_PATH && process.env.DATABASE_PATH.trim()) {
    return process.env.DATABASE_PATH.trim();
  }
  if (process.env.VERCEL === "1") {
    return "/tmp/restaurant.db";
  }
  return path.join(process.cwd(), "data", "restaurant.db");
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS restaurant_settings (
      id TEXT PRIMARY KEY,
      restaurant_name TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT '',
      currency_code TEXT NOT NULL DEFAULT 'INR',
      currency_symbol TEXT NOT NULL DEFAULT '₹',
      invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      next_invoice_number INTEGER NOT NULL DEFAULT 1001,
      order_prefix TEXT NOT NULL DEFAULT 'ORD',
      next_order_number INTEGER NOT NULL DEFAULT 1001,
      default_discount_percent REAL NOT NULL DEFAULT 0,
      opening_hours TEXT NOT NULL DEFAULT '',
      receipt_footer TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tax_settings (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      gst_rate REAL NOT NULL DEFAULT 5.0,
      cgst_rate REAL NOT NULL DEFAULT 2.5,
      sgst_rate REAL NOT NULL DEFAULT 2.5,
      igst_rate REAL NOT NULL DEFAULT 5.0,
      use_igst INTEGER NOT NULL DEFAULT 0,
      tax_inclusive INTEGER NOT NULL DEFAULT 0,
      service_charge_enabled INTEGER NOT NULL DEFAULT 1,
      service_charge_rate REAL NOT NULL DEFAULT 5.0,
      round_off_enabled INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES menu_categories(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      tax_rate_override REAL,
      image_url TEXT NOT NULL DEFAULT '',
      prep_time_minutes INTEGER NOT NULL DEFAULT 15,
      dietary_type TEXT NOT NULL DEFAULT 'veg',
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      is_available INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(category_id, name)
    );

    CREATE TABLE IF NOT EXISTS restaurant_tables (
      id TEXT PRIMARY KEY,
      table_number TEXT NOT NULL UNIQUE,
      section TEXT NOT NULL DEFAULT 'Main Dining',
      capacity INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'available',
      position_x INTEGER NOT NULL DEFAULT 0,
      position_y INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      loyalty_points INTEGER NOT NULL DEFAULT 0,
      total_visits INTEGER NOT NULL DEFAULT 0,
      total_spent REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT NOT NULL UNIQUE,
      order_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      table_id TEXT REFERENCES restaurant_tables(id) ON DELETE SET NULL,
      table_number_snapshot TEXT NOT NULL DEFAULT '',
      guest_count INTEGER,
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      delivery_address TEXT NOT NULL DEFAULT '',
      special_instructions TEXT NOT NULL DEFAULT '',
      cancellation_reason TEXT NOT NULL DEFAULT '',
      discount_type TEXT NOT NULL DEFAULT 'none',
      discount_value REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      subtotal REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_amount REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      service_charge_amount REAL NOT NULL DEFAULT 0,
      round_off_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      tax_inclusive INTEGER NOT NULL DEFAULT 0,
      use_igst INTEGER NOT NULL DEFAULT 0,
      inventory_deducted INTEGER NOT NULL DEFAULT 0,
      merged_into_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
      confirmed_at TEXT,
      completed_at TEXT,
      cancelled_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_item_id TEXT REFERENCES menu_items(id) ON DELETE SET NULL,
      item_name TEXT NOT NULL,
      category_name TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL,
      unit_price REAL NOT NULL,
      tax_rate REAL NOT NULL DEFAULT 5.0,
      tax_amount REAL NOT NULL DEFAULT 0,
      line_subtotal REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      special_instructions TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
      order_number TEXT NOT NULL,
      customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT 'Walk-in Guest',
      customer_phone TEXT NOT NULL DEFAULT '',
      table_number TEXT NOT NULL DEFAULT '',
      order_type TEXT NOT NULL,
      restaurant_name TEXT NOT NULL,
      restaurant_logo_url TEXT NOT NULL DEFAULT '',
      restaurant_address TEXT NOT NULL,
      restaurant_phone TEXT NOT NULL,
      restaurant_email TEXT NOT NULL DEFAULT '',
      restaurant_gstin TEXT NOT NULL DEFAULT '',
      receipt_footer TEXT NOT NULL DEFAULT '',
      currency_symbol TEXT NOT NULL DEFAULT '₹',
      subtotal REAL NOT NULL,
      discount_type TEXT NOT NULL DEFAULT 'none',
      discount_value REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      taxable_amount REAL NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 5.0,
      tax_inclusive INTEGER NOT NULL DEFAULT 0,
      use_igst INTEGER NOT NULL DEFAULT 0,
      cgst_amount REAL NOT NULL DEFAULT 0,
      sgst_amount REAL NOT NULL DEFAULT 0,
      igst_amount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      service_charge_amount REAL NOT NULL DEFAULT 0,
      round_off_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      amount_paid REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      line_items_snapshot TEXT NOT NULL DEFAULT '[]',
      issued_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      payment_method TEXT NOT NULL,
      amount REAL NOT NULL,
      transaction_type TEXT NOT NULL DEFAULT 'payment',
      status TEXT NOT NULL DEFAULT 'completed',
      reference_number TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      paid_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      sku TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'kg',
      quantity_available REAL NOT NULL DEFAULT 0,
      min_stock_level REAL NOT NULL DEFAULT 5,
      purchase_price REAL NOT NULL DEFAULT 0,
      supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
      last_restocked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_transactions (
      id TEXT PRIMARY KEY,
      inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      transaction_type TEXT NOT NULL,
      quantity_change REAL NOT NULL,
      quantity_after REAL NOT NULL,
      unit_cost REAL NOT NULL DEFAULT 0,
      reference_order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      menu_item_id TEXT NOT NULL UNIQUE REFERENCES menu_items(id) ON DELETE CASCADE,
      yield_servings INTEGER NOT NULL DEFAULT 1,
      instructions TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipe_ingredients (
      id TEXT PRIMARY KEY,
      recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
      inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      quantity_required REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'kg',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(recipe_id, inventory_item_id)
    );

    CREATE TABLE IF NOT EXISTS supplier_purchases (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
      inventory_item_id TEXT REFERENCES inventory_items(id) ON DELETE SET NULL,
      invoice_reference TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL,
      paid_amount REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      payment_method TEXT NOT NULL DEFAULT 'online',
      purchased_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0,
      related_entity_type TEXT NOT NULL DEFAULT '',
      related_entity_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_invoices_issued_at ON invoices(issued_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at DESC);
  `);
}

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600 * 1000).toISOString();
}

function daysAgo(d: number): string {
  return new Date(Date.now() - d * 86400 * 1000).toISOString();
}

export function seedDemoData(db: DatabaseSync): void {
  const now = nowIso();

  // 1. Single Fixed Restaurant Profile
  db.prepare(`
    INSERT INTO restaurant_settings (
      id, restaurant_name, tagline, logo_url, address, phone, email, website, gstin,
      currency_code, currency_symbol, invoice_prefix, next_invoice_number,
      order_prefix, next_order_number, default_discount_percent, opening_hours,
      receipt_footer, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId(),
    "Saffron & Ember Kitchen",
    "Contemporary Indian & Global Bistro",
    "",
    "42 Culinary Avenue, 100 Feet Road, Indiranagar, Bengaluru 560038",
    "+91 80 4123 7890",
    "billing@saffronember.in",
    "https://saffronember.in",
    "29AABCS1429B1ZS",
    "INR",
    "₹",
    "INV",
    1006,
    "ORD",
    1006,
    0,
    "Mon - Sun: 11:00 AM - 11:30 PM",
    "Thank you for dining with Saffron & Ember! Visit again.",
    now,
    now
  );

  // 2. Tax Settings
  db.prepare(`
    INSERT INTO tax_settings (
      id, name, gst_rate, cgst_rate, sgst_rate, igst_rate,
      use_igst, tax_inclusive, service_charge_enabled, service_charge_rate,
      round_off_enabled, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(generateId(), "Standard Restaurant GST (5%)", 5, 2.5, 2.5, 5, 0, 0, 1, 5, 1, 1, now, now);

  // 3. Categories
  const categories = [
    { id: generateId(), name: "Starters", slug: "starters", desc: "Small plates, kebabs, and crispy appetizers", order: 1 },
    { id: generateId(), name: "Main Course", slug: "main-course", desc: "Signature chef entrees and wholesome platters", order: 2 },
    { id: generateId(), name: "Indian", slug: "indian", desc: "Regional curries, tandoor classics, and biryanis", order: 3 },
    { id: generateId(), name: "Italian", slug: "italian", desc: "Wood-fired pizzas and handmade pastas", order: 4 },
    { id: generateId(), name: "Continental", slug: "continental", desc: "Grilled steaks, roasts, and bistro bowls", order: 5 },
    { id: generateId(), name: "Chinese", slug: "chinese", desc: "Wok-tossed noodles, dim sum, and Indo-Chinese favorites", order: 6 },
    { id: generateId(), name: "Desserts", slug: "desserts", desc: "Artisanal sweets, tarts, and warm puddings", order: 7 },
    { id: generateId(), name: "Beverages", slug: "beverages", desc: "Craft mocktails, coffees, lassis, and coolers", order: 8 },
  ];

  const catStmt = db.prepare(`
    INSERT INTO menu_categories (id, name, slug, description, display_order, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const catBySlug = new Map<string, string>();
  for (const c of categories) {
    catStmt.run(c.id, c.name, c.slug, c.desc, c.order, now, now);
    catBySlug.set(c.slug, c.id);
  }

  // 4. Menu Items (20 dishes)
  const menuSeed = [
    { cat: "starters", name: "Paneer Tikka Angara", desc: "Charcoal-grilled cottage cheese marinated in hung curd and Kashmiri spices", price: 320, img: "https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?auto=format&fit=crop&w=800&q=80", prep: 16, diet: "veg", best: 1 },
    { cat: "starters", name: "Crispy Lotus Stem", desc: "Wok-tossed lotus root glazed with honey, chilli flakes, and toasted sesame", price: 295, img: "https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=800&q=80", prep: 12, diet: "vegan", best: 0 },
    { cat: "starters", name: "Murgh Malai Kebab", desc: "Tender chicken morsels steeped in cream, green cardamom, and cheddar", price: 385, img: "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=800&q=80", prep: 18, diet: "non_veg", best: 1 },
    { cat: "main-course", name: "Truffle Mushroom Risotto", desc: "Slow-simmered Arborio rice with wild porcini, parmesan crisp, and truffle oil", price: 540, img: "https://images.unsplash.com/photo-1476124369491-e7addf5db371?auto=format&fit=crop&w=800&q=80", prep: 22, diet: "veg", best: 1 },
    { cat: "main-course", name: "Herb Crusted Grilled Salmon", desc: "Pan-seared Norwegian salmon with lemon butter caper sauce and mash", price: 780, img: "https://images.unsplash.com/photo-1467003909585-2f8a72700288?auto=format&fit=crop&w=800&q=80", prep: 20, diet: "non_veg", best: 0 },
    { cat: "indian", name: "Old Delhi Butter Chicken", desc: "Tandoor-roasted chicken tikka simmered in velvety tomato makhani gravy", price: 460, img: "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=800&q=80", prep: 20, diet: "non_veg", best: 1 },
    { cat: "indian", name: "Dal Makhani 24-Hour", desc: "Slow-cooked black urad lentils finished with white butter and cream", price: 360, img: "https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=800&q=80", prep: 15, diet: "veg", best: 1 },
    { cat: "indian", name: "Awadhi Subz Dum Biryani", desc: "Fragrant aged basmati rice layered with saffron vegetables and raita", price: 410, img: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80", prep: 25, diet: "veg", best: 0 },
    { cat: "indian", name: "Garlic Butter Naan", desc: "Crisp tandoor flatbread brushed with roasted garlic and coriander butter", price: 95, img: "https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=800&q=80", prep: 8, diet: "veg", best: 0 },
    { cat: "italian", name: "Margherita Burrata Pizza", desc: "San Marzano tomato base, creamy burrata, basil leaves, extra virgin olive oil", price: 520, img: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=800&q=80", prep: 16, diet: "veg", best: 1 },
    { cat: "italian", name: "Penne Arrabbiata", desc: "Al dente penne tossed in spicy roasted garlic tomato sauce and olives", price: 390, img: "https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=800&q=80", prep: 14, diet: "vegan", best: 0 },
    { cat: "continental", name: "Peri-Peri Chicken Steak", desc: "Char-grilled chicken breast with herbed rice, grilled veggies, and jus", price: 495, img: "https://images.unsplash.com/photo-1532550907401-a500c9a57435?auto=format&fit=crop&w=800&q=80", prep: 20, diet: "non_veg", best: 0 },
    { cat: "continental", name: "Mediterranean Mezze Bowl", desc: "Falafel, roasted hummus, quinoa tabbouleh, pita, and pickled turnips", price: 375, img: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80", prep: 12, diet: "vegan", best: 0 },
    { cat: "chinese", name: "Chilli Garlic Hakka Noodles", desc: "Smoky wok-tossed noodles with julienned bell peppers and scallions", price: 310, img: "https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=800&q=80", prep: 14, diet: "vegan", best: 1 },
    { cat: "chinese", name: "Kung Pao Chicken", desc: "Diced chicken tossed with roasted peanuts, dried red chillies, and soy glaze", price: 420, img: "https://images.unsplash.com/photo-1525755662778-989d0524087e?auto=format&fit=crop&w=800&q=80", prep: 16, diet: "non_veg", best: 0 },
    { cat: "desserts", name: "Belgian Chocolate Lava Cake", desc: "Warm dark chocolate fondant served with Madagascar vanilla gelato", price: 280, img: "https://images.unsplash.com/photo-1624353365286-3f8d62daad51?auto=format&fit=crop&w=800&q=80", prep: 12, diet: "egg", best: 1 },
    { cat: "desserts", name: "Saffron Pistachio Rasmalai", desc: "Delicate cottage cheese dumplings soaked in chilled saffron milk", price: 240, img: "https://images.unsplash.com/photo-1589119908995-c6837fa14848?auto=format&fit=crop&w=800&q=80", prep: 8, diet: "veg", best: 0 },
    { cat: "beverages", name: "Smoked Mango Mint Cooler", desc: "Alphonso mango puree shaken with charred lime, mint, and soda", price: 195, img: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80", prep: 5, diet: "vegan", best: 1 },
    { cat: "beverages", name: "Artisanal Iced Cold Brew", desc: "18-hour single-origin Chikmagalur coffee over crystal ice", price: 210, img: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80", prep: 5, diet: "vegan", best: 0 },
    { cat: "beverages", name: "Kesar Badam Lassi", desc: "Hand-churned yogurt smoothie infused with saffron and roasted almonds", price: 180, img: "https://images.unsplash.com/photo-1571091718767-18b5b1457add?auto=format&fit=crop&w=800&q=80", prep: 5, diet: "veg", best: 0 },
  ];

  const menuStmt = db.prepare(`
    INSERT INTO menu_items (
      id, category_id, name, description, price, tax_rate_override, image_url,
      prep_time_minutes, dietary_type, is_bestseller, is_available, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 1, 1, ?, ?)
  `);
  const menuByName = new Map<string, string>();
  for (const m of menuSeed) {
    const id = generateId();
    menuStmt.run(id, catBySlug.get(m.cat)!, m.name, m.desc, m.price, m.img, m.prep, m.diet, m.best, now, now);
    menuByName.set(m.name, id);
  }

  // 5. Restaurant Tables
  const tableSeed = [
    { num: "T1", sec: "Window Lounge", cap: 2, status: "available", x: 0, y: 0, notes: "Cozy corner two-top" },
    { num: "T2", sec: "Window Lounge", cap: 4, status: "occupied", x: 1, y: 0, notes: "Street-facing glass table" },
    { num: "T3", sec: "Main Dining", cap: 4, status: "available", x: 2, y: 0, notes: "Center floor" },
    { num: "T4", sec: "Main Dining", cap: 6, status: "occupied", x: 0, y: 1, notes: "Family booth" },
    { num: "T5", sec: "Main Dining", cap: 4, status: "reserved", x: 1, y: 1, notes: "Reserved 8:00 PM - Kapoor" },
    { num: "T6", sec: "Main Dining", cap: 2, status: "available", x: 2, y: 1, notes: "Quick dining table" },
    { num: "T7", sec: "Patio Garden", cap: 4, status: "available", x: 0, y: 2, notes: "Outdoor umbrella table" },
    { num: "T8", sec: "Patio Garden", cap: 6, status: "available", x: 1, y: 2, notes: "Garden lounge table" },
    { num: "VIP-1", sec: "Private Dining", cap: 8, status: "available", x: 2, y: 2, notes: "Private celebration suite" },
    { num: "BAR-1", sec: "Chef Counter", cap: 2, status: "cleaning", x: 3, y: 0, notes: "High stools near open kitchen" },
  ];

  const tblStmt = db.prepare(`
    INSERT INTO restaurant_tables (id, table_number, section, capacity, status, position_x, position_y, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const tableByNum = new Map<string, string>();
  for (const t of tableSeed) {
    const id = generateId();
    tblStmt.run(id, t.num, t.sec, t.cap, t.status, t.x, t.y, t.notes, now, now);
    tableByNum.set(t.num, id);
  }

  // 6. Suppliers
  const supSeed = [
    { name: "Deccan Fresh Farms", contact: "Rajesh Gowda", phone: "+91 98450 11223", email: "orders@deccanfarms.in", addr: "Yeshwanthpur APMC Yard, Bengaluru", gstin: "29AABCD4512K1Z1", notes: "Daily vegetables and herbs" },
    { name: "Nandini Dairy Distributors", contact: "Suresh Rao", phone: "+91 98451 22334", email: "supply@nandinidist.in", addr: "Koramangala 4th Block, Bengaluru", gstin: "29AABCN7812P1Z4", notes: "Paneer, butter, cream, milk" },
    { name: "Malabar Spice Co.", contact: "Ananya Nair", phone: "+91 98452 33445", email: "sales@malabarspice.in", addr: "MG Road, Kochi & Bengaluru Hub", gstin: "29AABCM9901L1Z9", notes: "Whole spices and Kashmiri saffron" },
    { name: "Royal Grain & Flour Mills", contact: "Vikram Sethi", phone: "+91 98453 44556", email: "dispatch@royalgrains.in", addr: "Peenya Industrial Area, Bengaluru", gstin: "29AABCR1123M1Z2", notes: "Aged basmati rice and Italian flour" },
    { name: "Coastal Catch Seafood & Meats", contact: "Francis Dsouza", phone: "+91 98454 55667", email: "coldchain@coastalcatch.in", addr: "Ulsoor Cold Storage, Bengaluru", gstin: "29AABCC5543Q1Z7", notes: "Salmon and fresh poultry" },
  ];

  const supStmt = db.prepare(`
    INSERT INTO suppliers (id, name, contact_person, phone, email, address, gstin, notes, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const supByName = new Map<string, string>();
  for (const s of supSeed) {
    const id = generateId();
    supStmt.run(id, s.name, s.contact, s.phone, s.email, s.addr, s.gstin, s.notes, now, now);
    supByName.set(s.name, id);
  }

  // 7. Inventory Items
  const invSeed = [
    { name: "Fresh Paneer", sku: "INV-DAIRY-01", unit: "kg", qty: 14.5, min: 5, price: 340, sup: "Nandini Dairy Distributors", restock: daysAgo(1) },
    { name: "Unsalted White Butter", sku: "INV-DAIRY-02", unit: "kg", qty: 3.2, min: 5, price: 520, sup: "Nandini Dairy Distributors", restock: daysAgo(4) },
    { name: "Fresh Heavy Cream", sku: "INV-DAIRY-03", unit: "litre", qty: 8.0, min: 4, price: 210, sup: "Nandini Dairy Distributors", restock: daysAgo(2) },
    { name: "Chicken Boneless Breast", sku: "INV-MEAT-01", unit: "kg", qty: 18.0, min: 6, price: 290, sup: "Coastal Catch Seafood & Meats", restock: daysAgo(1) },
    { name: "Norwegian Salmon Fillet", sku: "INV-MEAT-02", unit: "kg", qty: 2.1, min: 3, price: 1450, sup: "Coastal Catch Seafood & Meats", restock: daysAgo(5) },
    { name: "Aged Basmati Rice", sku: "INV-GRAIN-01", unit: "kg", qty: 42.0, min: 15, price: 135, sup: "Royal Grain & Flour Mills", restock: daysAgo(3) },
    { name: "Tipo 00 Pizza Flour", sku: "INV-GRAIN-02", unit: "kg", qty: 22.0, min: 10, price: 110, sup: "Royal Grain & Flour Mills", restock: daysAgo(3) },
    { name: "Vine Tomatoes", sku: "INV-VEG-01", unit: "kg", qty: 25.0, min: 8, price: 48, sup: "Deccan Fresh Farms", restock: daysAgo(1) },
    { name: "Burrata Cheese Balls", sku: "INV-DAIRY-04", unit: "pcs", qty: 4.0, min: 10, price: 165, sup: "Nandini Dairy Distributors", restock: daysAgo(4) },
    { name: "Kashmiri Saffron Strands", sku: "INV-SPICE-01", unit: "gram", qty: 45.0, min: 15, price: 220, sup: "Malabar Spice Co.", restock: daysAgo(7) },
    { name: "Dark Belgian Couverture", sku: "INV-BAK-01", unit: "kg", qty: 6.5, min: 3, price: 890, sup: "Royal Grain & Flour Mills", restock: daysAgo(5) },
    { name: "Alphonso Mango Puree", sku: "INV-BEV-01", unit: "litre", qty: 9.0, min: 4, price: 260, sup: "Deccan Fresh Farms", restock: daysAgo(2) },
  ];

  const invStmt = db.prepare(`
    INSERT INTO inventory_items (id, name, sku, unit, quantity_available, min_stock_level, purchase_price, supplier_id, last_restocked_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const invByName = new Map<string, { id: string; unit: string }>();
  for (const item of invSeed) {
    const id = generateId();
    invStmt.run(id, item.name, item.sku, item.unit, item.qty, item.min, item.price, supByName.get(item.sup) ?? null, item.restock, now, now);
    invByName.set(item.name, { id, unit: item.unit });
  }

  // 8. Recipes & Recipe Ingredients
  const recipeMappings: Array<{ dish: string; ings: Array<{ name: string; qty: number }> }> = [
    {
      dish: "Paneer Tikka Angara",
      ings: [
        { name: "Fresh Paneer", qty: 0.22 },
        { name: "Unsalted White Butter", qty: 0.03 },
      ],
    },
    {
      dish: "Old Delhi Butter Chicken",
      ings: [
        { name: "Chicken Boneless Breast", qty: 0.25 },
        { name: "Vine Tomatoes", qty: 0.18 },
        { name: "Unsalted White Butter", qty: 0.05 },
        { name: "Fresh Heavy Cream", qty: 0.06 },
      ],
    },
    {
      dish: "Margherita Burrata Pizza",
      ings: [
        { name: "Tipo 00 Pizza Flour", qty: 0.22 },
        { name: "Burrata Cheese Balls", qty: 1.0 },
        { name: "Vine Tomatoes", qty: 0.12 },
      ],
    },
    {
      dish: "Belgian Chocolate Lava Cake",
      ings: [{ name: "Dark Belgian Couverture", qty: 0.09 }],
    },
  ];

  const recStmt = db.prepare(`
    INSERT INTO recipes (id, menu_item_id, yield_servings, instructions, created_at, updated_at)
    VALUES (?, ?, 1, 'Standard portion recipe', ?, ?)
  `);
  const recIngStmt = db.prepare(`
    INSERT INTO recipe_ingredients (id, recipe_id, inventory_item_id, quantity_required, unit, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  for (const rm of recipeMappings) {
    const menuId = menuByName.get(rm.dish);
    if (!menuId) continue;
    const recId = generateId();
    recStmt.run(recId, menuId, now, now);
    for (const ing of rm.ings) {
      const inv = invByName.get(ing.name);
      if (!inv) continue;
      recIngStmt.run(generateId(), recId, inv.id, ing.qty, inv.unit, now, now);
    }
  }

  // 9. Supplier Purchases
  db.prepare(`
    INSERT INTO supplier_purchases (id, supplier_id, inventory_item_id, invoice_reference, quantity, unit_price, total_amount, paid_amount, payment_status, payment_method, purchased_at, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId(),
    supByName.get("Nandini Dairy Distributors")!,
    invByName.get("Fresh Paneer")!.id,
    "SUP-INV-2026-881",
    15,
    340,
    5100,
    5100,
    "paid",
    "online",
    daysAgo(2),
    "Weekly fresh paneer restock",
    now,
    now
  );

  db.prepare(`
    INSERT INTO supplier_purchases (id, supplier_id, inventory_item_id, invoice_reference, quantity, unit_price, total_amount, paid_amount, payment_status, payment_method, purchased_at, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId(),
    supByName.get("Royal Grain & Flour Mills")!,
    invByName.get("Aged Basmati Rice")!.id,
    "SUP-INV-2026-882",
    40,
    135,
    5400,
    3000,
    "partial",
    "upi",
    daysAgo(3),
    "Basmati bulk sack delivery",
    now,
    now
  );

  // 10. Customers
  const custSeed = [
    { name: "Aarav Mehta", phone: "+91 98801 11223", email: "aarav.mehta@example.com", addr: "12th Main, HAL 2nd Stage, Indiranagar", pts: 180, visits: 6, spent: 8450, notes: "Prefers window seating" },
    { name: "Priya Sharma", phone: "+91 98802 22334", email: "priya.sharma@example.com", addr: "Koramangala 3rd Block, Bengaluru", pts: 95, visits: 3, spent: 4120, notes: "Vegetarian meals" },
    { name: "Rohan Kulkarni", phone: "+91 98803 33445", email: "rohan.k@example.com", addr: "Richmond Town, Bengaluru", pts: 240, visits: 8, spent: 12650, notes: "Corporate lunch regular" },
    { name: "Sneha Iyer", phone: "+91 98804 44556", email: "sneha.iyer@example.com", addr: "Domlur Layout, Bengaluru", pts: 60, visits: 2, spent: 2190, notes: "Loves desserts" },
    { name: "Vikramaditya Rao", phone: "+91 98805 55667", email: "vikram.rao@example.com", addr: "Sadashivanagar, Bengaluru", pts: 150, visits: 5, spent: 7800, notes: "Allergic to peanuts" },
  ];

  const custStmt = db.prepare(`
    INSERT INTO customers (id, name, phone, email, address, loyalty_points, total_visits, total_spent, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const custByPhone = new Map<string, string>();
  for (const c of custSeed) {
    const id = generateId();
    custStmt.run(id, c.name, c.phone, c.email, c.addr, c.pts, c.visits, c.spent, c.notes, now, now);
    custByPhone.set(c.phone, id);
  }

  // 11. Sample Orders, Order Items, Invoices & Payments
  const ord1 = generateId();
  const ord2 = generateId();
  const ord3 = generateId();
  const ord4 = generateId();
  const ord5 = generateId();

  const inv1 = generateId();
  const inv2 = generateId();
  const inv4 = generateId();

  const ordStmt = db.prepare(`
    INSERT INTO orders (
      id, order_number, order_type, status, table_id, table_number_snapshot, guest_count,
      customer_id, customer_name, customer_phone, delivery_address, special_instructions, cancellation_reason,
      discount_type, discount_value, discount_amount, subtotal, tax_amount, cgst_amount, sgst_amount, igst_amount,
      service_charge_amount, round_off_amount, total_amount, tax_inclusive, use_igst, inventory_deducted,
      confirmed_at, completed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
  `);

  ordStmt.run(
    ord1, "ORD-2026-1001", "dine_in", "completed", tableByNum.get("T1")!, "T1", 2,
    custByPhone.get("+91 98801 11223")!, "Aarav Mehta", "+91 98801 11223", "", "",
    "none", 0, 0, 1255, 62.75, 31.38, 31.37, 62.75, -0.5, 1380, 1,
    hoursAgo(3), hoursAgo(2), hoursAgo(3), hoursAgo(2)
  );
  ordStmt.run(
    ord2, "ORD-2026-1002", "delivery", "completed", null, "", null,
    custByPhone.get("+91 98802 22334")!, "Priya Sharma", "+91 98802 22334", "Koramangala 3rd Block, Bengaluru", "",
    "percentage", 10, 88, 880, 39.6, 19.8, 19.8, 0, 0.4, 832, 1,
    daysAgo(1), hoursAgo(23), daysAgo(1), hoursAgo(23)
  );
  ordStmt.run(
    ord3, "ORD-2026-1003", "dine_in", "preparing", tableByNum.get("T2")!, "T2", 4,
    custByPhone.get("+91 98803 33445")!, "Rohan Kulkarni", "+91 98803 33445", "", "Less spicy on Butter Chicken please",
    "none", 0, 0, 1140, 57, 28.5, 28.5, 57, 0, 1254, 0,
    hoursAgo(0.4), null, hoursAgo(0.5), hoursAgo(0.4)
  );
  ordStmt.run(
    ord4, "ORD-2026-1004", "takeaway", "completed", null, "", null,
    custByPhone.get("+91 98803 33445")!, "Rohan Kulkarni", "+91 98803 33445", "", "",
    "none", 0, 0, 980, 49, 24.5, 24.5, 0, 0, 1029, 1,
    daysAgo(2), daysAgo(2), daysAgo(2), daysAgo(2)
  );
  ordStmt.run(
    ord5, "ORD-2026-1005", "dine_in", "pending", tableByNum.get("T4")!, "T4", 5,
    null, "Walk-in Table T4", "+91 99000 11223", "", "",
    "none", 0, 0, 820, 41, 20.5, 20.5, 41, 0, 902, 0,
    null, null, hoursAgo(0.2), hoursAgo(0.2)
  );

  const oiStmt = db.prepare(`
    INSERT INTO order_items (
      id, order_id, menu_item_id, item_name, category_name, quantity, unit_price,
      tax_rate, tax_amount, line_subtotal, line_total, special_instructions, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 5.0, ?, ?, ?, '', ?, ?)
  `);

  const oiSeed = [
    { oid: ord1, name: "Old Delhi Butter Chicken", cat: "Indian", qty: 1, price: 460, tax: 23, sub: 460, tot: 483 },
    { oid: ord1, name: "Margherita Burrata Pizza", cat: "Italian", qty: 1, price: 520, tax: 26, sub: 520, tot: 546 },
    { oid: ord1, name: "Smoked Mango Mint Cooler", cat: "Beverages", qty: 1, price: 195, tax: 9.75, sub: 195, tot: 204.75 },
    { oid: ord1, name: "Garlic Butter Naan", cat: "Indian", qty: 1, price: 80, tax: 4, sub: 80, tot: 84 },
    { oid: ord2, name: "Paneer Tikka Angara", cat: "Starters", qty: 1, price: 320, tax: 14.4, sub: 320, tot: 334.4 },
    { oid: ord2, name: "Dal Makhani 24-Hour", cat: "Indian", qty: 1, price: 360, tax: 16.2, sub: 360, tot: 376.2 },
    { oid: ord2, name: "Smoked Mango Mint Cooler", cat: "Beverages", qty: 1, price: 200, tax: 9, sub: 200, tot: 209 },
    { oid: ord3, name: "Old Delhi Butter Chicken", cat: "Indian", qty: 1, price: 460, tax: 23, sub: 460, tot: 483 },
    { oid: ord3, name: "Truffle Mushroom Risotto", cat: "Main Course", qty: 1, price: 540, tax: 27, sub: 540, tot: 567 },
    { oid: ord3, name: "Garlic Butter Naan", cat: "Indian", qty: 1, price: 140, tax: 7, sub: 140, tot: 147 },
    { oid: ord4, name: "Kung Pao Chicken", cat: "Chinese", qty: 1, price: 420, tax: 21, sub: 420, tot: 441 },
    { oid: ord4, name: "Belgian Chocolate Lava Cake", cat: "Desserts", qty: 2, price: 280, tax: 28, sub: 560, tot: 588 },
    { oid: ord5, name: "Chilli Garlic Hakka Noodles", cat: "Chinese", qty: 2, price: 310, tax: 31, sub: 620, tot: 651 },
    { oid: ord5, name: "Kesar Badam Lassi", cat: "Beverages", qty: 1, price: 200, tax: 10, sub: 200, tot: 210 },
  ];
  for (const oi of oiSeed) {
    oiStmt.run(generateId(), oi.oid, menuByName.get(oi.name) ?? null, oi.name, oi.cat, oi.qty, oi.price, oi.tax, oi.sub, oi.tot, now, now);
  }

  const invInsertStmt = db.prepare(`
    INSERT INTO invoices (
      id, invoice_number, order_id, order_number, customer_id, customer_name, customer_phone,
      table_number, order_type, restaurant_name, restaurant_logo_url, restaurant_address,
      restaurant_phone, restaurant_email, restaurant_gstin, receipt_footer, currency_symbol,
      subtotal, discount_type, discount_value, discount_amount, taxable_amount, tax_rate,
      tax_inclusive, use_igst, cgst_amount, sgst_amount, igst_amount, tax_amount,
      service_charge_amount, round_off_amount, total_amount, amount_paid, payment_status,
      line_items_snapshot, issued_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Saffron & Ember Kitchen', '', '42 Culinary Avenue, Indiranagar, Bengaluru 560038', '+91 80 4123 7890', 'billing@saffronember.in', '29AABCS1429B1ZS', 'Thank you for dining with Saffron & Ember!', '₹', ?, ?, ?, ?, ?, 5.0, 0, 0, ?, ?, 0, ?, ?, ?, ?, ?, 'paid', ?, ?, ?, ?)
  `);

  invInsertStmt.run(
    inv1, "INV-2026-1001", ord1, "ORD-2026-1001", custByPhone.get("+91 98801 11223")!, "Aarav Mehta", "+91 98801 11223",
    "T1", "dine_in", 1255, "none", 0, 0, 1255, 31.38, 31.37, 62.75, 62.75, -0.5, 1380, 1380,
    JSON.stringify([
      { item_name: "Old Delhi Butter Chicken", quantity: 1, unit_price: 460, line_total: 483 },
      { item_name: "Margherita Burrata Pizza", quantity: 1, unit_price: 520, line_total: 546 },
      { item_name: "Smoked Mango Mint Cooler", quantity: 1, unit_price: 195, line_total: 204.75 },
      { item_name: "Garlic Butter Naan", quantity: 1, unit_price: 80, line_total: 84 },
    ]),
    hoursAgo(2), hoursAgo(2), hoursAgo(2)
  );

  invInsertStmt.run(
    inv2, "INV-2026-1002", ord2, "ORD-2026-1002", custByPhone.get("+91 98802 22334")!, "Priya Sharma", "+91 98802 22334",
    "", "delivery", 880, "percentage", 10, 88, 792, 19.8, 19.8, 39.6, 0, 0.4, 832, 832,
    JSON.stringify([
      { item_name: "Paneer Tikka Angara", quantity: 1, unit_price: 320, line_total: 334.4 },
      { item_name: "Dal Makhani 24-Hour", quantity: 1, unit_price: 360, line_total: 376.2 },
      { item_name: "Smoked Mango Mint Cooler", quantity: 1, unit_price: 200, line_total: 209 },
    ]),
    hoursAgo(23), hoursAgo(23), hoursAgo(23)
  );

  invInsertStmt.run(
    inv4, "INV-2026-1003", ord4, "ORD-2026-1004", custByPhone.get("+91 98803 33445")!, "Rohan Kulkarni", "+91 98803 33445",
    "", "takeaway", 980, "none", 0, 0, 980, 24.5, 24.5, 49, 0, 0, 1029, 1029,
    JSON.stringify([
      { item_name: "Kung Pao Chicken", quantity: 1, unit_price: 420, line_total: 441 },
      { item_name: "Belgian Chocolate Lava Cake", quantity: 2, unit_price: 280, line_total: 588 },
    ]),
    daysAgo(2), daysAgo(2), daysAgo(2)
  );

  const payStmt = db.prepare(`
    INSERT INTO payments (id, invoice_id, order_id, payment_method, amount, transaction_type, status, reference_number, notes, paid_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'payment', 'completed', ?, ?, ?, ?, ?)
  `);
  payStmt.run(generateId(), inv1, ord1, "upi", 1000, "UPI-4129901823", "Split payment part 1 (GPay)", hoursAgo(2), hoursAgo(2), hoursAgo(2));
  payStmt.run(generateId(), inv1, ord1, "cash", 380, "CASH-DRAWER-01", "Split payment balance", hoursAgo(2), hoursAgo(2), hoursAgo(2));
  payStmt.run(generateId(), inv2, ord2, "online", 832, "ONL-99214011", "Prepaid delivery order", hoursAgo(23), hoursAgo(23), hoursAgo(23));
  payStmt.run(generateId(), inv4, ord4, "card", 1029, "VISA-POS-7721", "Counter card terminal", daysAgo(2), daysAgo(2), daysAgo(2));

  // 12. Initial Notifications
  const notifStmt = db.prepare(`
    INSERT INTO notifications (id, type, title, message, severity, is_read, related_entity_type, related_entity_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, NULL, ?, ?)
  `);
  notifStmt.run(generateId(), "low_stock", "Low Stock Alert: Unsalted White Butter", "Remaining stock (3.200 kg) is below minimum threshold (5.000 kg).", "warning", "inventory_items", now, now);
  notifStmt.run(generateId(), "low_stock", "Low Stock Alert: Burrata Cheese Balls", "Remaining stock (4.000 pcs) is below minimum threshold (10.000 pcs).", "warning", "inventory_items", now, now);
  notifStmt.run(generateId(), "new_order", "Active Order ORD-2026-1003", "Table T2 (4 guests) order is currently preparing in the kitchen.", "info", "orders", now, now);
}

export function getDb(): DatabaseSync {
  const dbPath = resolveDbPath();
  if (dbInstance && currentDbPath === dbPath) {
    return dbInstance;
  }

  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }

  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  initSchema(db);

  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM restaurant_settings").get() as { cnt: number };
  if (!countRow || countRow.cnt === 0) {
    db.exec("BEGIN");
    try {
      seedDemoData(db);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  dbInstance = db;
  currentDbPath = dbPath;
  return db;
}

export function resetDemoData(): void {
  const db = getDb();
  db.exec("BEGIN");
  try {
    db.exec(`
      DELETE FROM notifications;
      DELETE FROM payments;
      DELETE FROM invoices;
      DELETE FROM order_items;
      DELETE FROM orders;
      DELETE FROM recipe_ingredients;
      DELETE FROM recipes;
      DELETE FROM inventory_transactions;
      DELETE FROM supplier_purchases;
      DELETE FROM inventory_items;
      DELETE FROM suppliers;
      DELETE FROM customers;
      DELETE FROM restaurant_tables;
      DELETE FROM menu_items;
      DELETE FROM menu_categories;
      DELETE FROM tax_settings;
      DELETE FROM restaurant_settings;
    `);
    seedDemoData(db);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    currentDbPath = null;
  }
}
