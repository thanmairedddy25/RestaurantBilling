import { NextResponse } from "next/server";
import { generateId, getDb, nowIso } from "@/lib/db";
import { menuCategorySchema } from "@/lib/validation";
import { slugify } from "@/lib/format";

export async function GET() {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM menu_categories ORDER BY display_order ASC, name ASC")
    .all() as Array<Record<string, unknown>>;

  const categories = rows.map((c) => ({
    ...c,
    is_active: Boolean(c.is_active),
  }));

  return NextResponse.json({ categories });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = menuCategorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid category data" },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = generateId();
    const now = nowIso();
    const slug = slugify(parsed.data.name);

    try {
      db.prepare(`
        INSERT INTO menu_categories (id, name, slug, description, display_order, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        parsed.data.name,
        slug,
        parsed.data.description,
        parsed.data.display_order,
        parsed.data.is_active ? 1 : 0,
        now,
        now
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Category already exists" },
        { status: 400 }
      );
    }

    const row = db.prepare("SELECT * FROM menu_categories WHERE id = ?").get(id) as Record<string, unknown>;
    return NextResponse.json(
      { category: { ...row, is_active: Boolean(row.is_active) } },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = body?.id;
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Category id is required" }, { status: 400 });
    }

    const parsed = menuCategorySchema.partial().safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid category data" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db.prepare("SELECT * FROM menu_categories WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      return NextResponse.json({ error: "Category not found" }, { status: 404 });
    }

    const name = parsed.data.name ?? String(existing.name);
    const slug = parsed.data.name ? slugify(parsed.data.name) : String(existing.slug);
    const description = parsed.data.description ?? String(existing.description);
    const displayOrder = parsed.data.display_order ?? Number(existing.display_order);
    const isActive =
      parsed.data.is_active !== undefined ? (parsed.data.is_active ? 1 : 0) : Number(existing.is_active);

    db.prepare(`
      UPDATE menu_categories
      SET name = ?, slug = ?, description = ?, display_order = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(name, slug, description, displayOrder, isActive, nowIso(), id);

    const updated = db.prepare("SELECT * FROM menu_categories WHERE id = ?").get(id) as Record<string, unknown>;
    return NextResponse.json({
      category: { ...updated, is_active: Boolean(updated.is_active) },
    });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing category id" }, { status: 400 });

  const db = getDb();
  try {
    db.prepare("DELETE FROM menu_categories WHERE id = ?").run(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Cannot delete category that still has menu items.",
      },
      { status: 400 }
    );
  }
}
