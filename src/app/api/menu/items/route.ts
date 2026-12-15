import { NextResponse } from "next/server";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import { menuItemSchema } from "@/lib/validation";

function mapMenuItem(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    category_id: String(row.category_id),
    name: String(row.name),
    description: String(row.description ?? ""),
    price: Number(row.price),
    tax_rate_override: row.tax_rate_override !== null && row.tax_rate_override !== undefined ? Number(row.tax_rate_override) : null,
    image_url: String(row.image_url ?? ""),
    prep_time_minutes: Number(row.prep_time_minutes),
    dietary_type: String(row.dietary_type),
    is_bestseller: Boolean(row.is_bestseller),
    is_available: Boolean(row.is_available),
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    category: row.cat_id
      ? {
          id: String(row.cat_id),
          name: String(row.cat_name),
          slug: String(row.cat_slug),
        }
      : null,
  };
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const categoryId = searchParams.get("category_id");
  const availableOnly = searchParams.get("available_only") === "true";

  const db = getDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (categoryId) {
    clauses.push("m.category_id = ?");
    params.push(categoryId);
  }
  if (availableOnly) {
    clauses.push("m.is_available = 1 AND m.is_active = 1");
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT m.*, c.id AS cat_id, c.name AS cat_name, c.slug AS cat_slug
       FROM menu_items m
       LEFT JOIN menu_categories c ON c.id = m.category_id
       ${whereSql}
       ORDER BY m.name ASC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  return NextResponse.json({ items: rows.map(mapMenuItem) });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = menuItemSchema.safeParse({
      ...body,
      price: Number(body?.price),
      prep_time_minutes: Number(body?.prep_time_minutes ?? 15),
      tax_rate_override:
        body?.tax_rate_override !== null &&
        body?.tax_rate_override !== undefined &&
        body?.tax_rate_override !== ""
          ? Number(body.tax_rate_override)
          : null,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid menu item data" },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = generateId();
    const now = nowIso();
    const d = parsed.data;

    try {
      db.prepare(`
        INSERT INTO menu_items (
          id, category_id, name, description, price, tax_rate_override, image_url,
          prep_time_minutes, dietary_type, is_bestseller, is_available, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        d.category_id,
        d.name,
        d.description,
        d.price,
        d.tax_rate_override ?? null,
        d.image_url,
        d.prep_time_minutes,
        d.dietary_type,
        d.is_bestseller ? 1 : 0,
        d.is_available ? 1 : 0,
        d.is_active ? 1 : 0,
        now,
        now
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to create menu item" },
        { status: 400 }
      );
    }

    const row = db
      .prepare(
        `SELECT m.*, c.id AS cat_id, c.name AS cat_name, c.slug AS cat_slug
         FROM menu_items m
         LEFT JOIN menu_categories c ON c.id = m.category_id
         WHERE m.id = ?`
      )
      .get(id) as Record<string, unknown>;

    return NextResponse.json({ item: mapMenuItem(row) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = body?.id;
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Menu item id is required" }, { status: 400 });
    }

    const payload: Record<string, unknown> = { ...body };
    delete payload.id;
    if (payload.price !== undefined) payload.price = Number(payload.price);
    if (payload.prep_time_minutes !== undefined)
      payload.prep_time_minutes = Number(payload.prep_time_minutes);
    if (payload.tax_rate_override === "") payload.tax_rate_override = null;
    else if (payload.tax_rate_override !== undefined && payload.tax_rate_override !== null) {
      payload.tax_rate_override = Number(payload.tax_rate_override);
    }

    const parsed = menuItemSchema.partial().safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid menu item update" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(id) as
      | SqlRow
      | undefined;
    if (!existing) {
      return NextResponse.json({ error: "Menu item not found" }, { status: 404 });
    }

    const d = parsed.data;
    db.prepare(`
      UPDATE menu_items
      SET category_id = ?, name = ?, description = ?, price = ?, tax_rate_override = ?,
          image_url = ?, prep_time_minutes = ?, dietary_type = ?, is_bestseller = ?,
          is_available = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.category_id ?? existing.category_id,
      d.name ?? existing.name,
      d.description ?? existing.description,
      d.price ?? existing.price,
      d.tax_rate_override !== undefined ? d.tax_rate_override : existing.tax_rate_override,
      d.image_url ?? existing.image_url,
      d.prep_time_minutes ?? existing.prep_time_minutes,
      d.dietary_type ?? existing.dietary_type,
      d.is_bestseller !== undefined ? (d.is_bestseller ? 1 : 0) : existing.is_bestseller,
      d.is_available !== undefined ? (d.is_available ? 1 : 0) : existing.is_available,
      d.is_active !== undefined ? (d.is_active ? 1 : 0) : existing.is_active,
      nowIso(),
      id
    );

    const row = db
      .prepare(
        `SELECT m.*, c.id AS cat_id, c.name AS cat_name, c.slug AS cat_slug
         FROM menu_items m
         LEFT JOIN menu_categories c ON c.id = m.category_id
         WHERE m.id = ?`
      )
      .get(id) as Record<string, unknown>;

    return NextResponse.json({ item: mapMenuItem(row) });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing menu item id" }, { status: 400 });

  const db = getDb();
  db.prepare("DELETE FROM menu_items WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
