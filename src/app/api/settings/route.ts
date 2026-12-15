import { NextResponse } from "next/server";
import { generateId, getDb, nowIso } from "@/lib/db";
import { fetchRestaurantAndTaxSettings } from "@/lib/order-service";
import { settingsUpdateSchema } from "@/lib/validation";

export async function GET() {
  const { restaurant, taxRow } = fetchRestaurantAndTaxSettings();
  return NextResponse.json({ restaurant, tax: taxRow });
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const parsed = settingsUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid settings payload" },
        { status: 400 }
      );
    }

    const db = getDb();
    const now = nowIso();
    const r = parsed.data.restaurant;
    const t = parsed.data.tax;

    const existingRest = db
      .prepare("SELECT id FROM restaurant_settings LIMIT 1")
      .get() as { id: string } | undefined;

    if (existingRest) {
      db.prepare(`
        UPDATE restaurant_settings
        SET restaurant_name = ?, tagline = ?, logo_url = ?, address = ?, phone = ?,
            email = ?, website = ?, gstin = ?, currency_code = ?, currency_symbol = ?,
            invoice_prefix = ?, next_invoice_number = ?, order_prefix = ?, next_order_number = ?,
            default_discount_percent = ?, opening_hours = ?, receipt_footer = ?, updated_at = ?
        WHERE id = ?
      `).run(
        r.restaurant_name,
        r.tagline,
        r.logo_url,
        r.address,
        r.phone,
        r.email,
        r.website,
        r.gstin,
        r.currency_code,
        r.currency_symbol,
        r.invoice_prefix,
        r.next_invoice_number,
        r.order_prefix,
        r.next_order_number,
        r.default_discount_percent,
        r.opening_hours,
        r.receipt_footer,
        now,
        existingRest.id
      );
    } else {
      db.prepare(`
        INSERT INTO restaurant_settings (
          id, restaurant_name, tagline, logo_url, address, phone, email, website, gstin,
          currency_code, currency_symbol, invoice_prefix, next_invoice_number,
          order_prefix, next_order_number, default_discount_percent, opening_hours,
          receipt_footer, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        generateId(),
        r.restaurant_name,
        r.tagline,
        r.logo_url,
        r.address,
        r.phone,
        r.email,
        r.website,
        r.gstin,
        r.currency_code,
        r.currency_symbol,
        r.invoice_prefix,
        r.next_invoice_number,
        r.order_prefix,
        r.next_order_number,
        r.default_discount_percent,
        r.opening_hours,
        r.receipt_footer,
        now,
        now
      );
    }

    const existingTax = db
      .prepare("SELECT id FROM tax_settings WHERE is_active = 1 LIMIT 1")
      .get() as { id: string } | undefined;

    if (existingTax) {
      db.prepare(`
        UPDATE tax_settings
        SET name = ?, gst_rate = ?, cgst_rate = ?, sgst_rate = ?, igst_rate = ?,
            use_igst = ?, tax_inclusive = ?, service_charge_enabled = ?,
            service_charge_rate = ?, round_off_enabled = ?, updated_at = ?
        WHERE id = ?
      `).run(
        t.name,
        t.gst_rate,
        t.cgst_rate,
        t.sgst_rate,
        t.igst_rate,
        t.use_igst ? 1 : 0,
        t.tax_inclusive ? 1 : 0,
        t.service_charge_enabled ? 1 : 0,
        t.service_charge_rate,
        t.round_off_enabled ? 1 : 0,
        now,
        existingTax.id
      );
    } else {
      db.prepare(`
        INSERT INTO tax_settings (
          id, name, gst_rate, cgst_rate, sgst_rate, igst_rate,
          use_igst, tax_inclusive, service_charge_enabled, service_charge_rate,
          round_off_enabled, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(
        generateId(),
        t.name,
        t.gst_rate,
        t.cgst_rate,
        t.sgst_rate,
        t.igst_rate,
        t.use_igst ? 1 : 0,
        t.tax_inclusive ? 1 : 0,
        t.service_charge_enabled ? 1 : 0,
        t.service_charge_rate,
        t.round_off_enabled ? 1 : 0,
        now,
        now
      );
    }

    const { restaurant, taxRow } = fetchRestaurantAndTaxSettings();
    return NextResponse.json({ restaurant, tax: taxRow });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
