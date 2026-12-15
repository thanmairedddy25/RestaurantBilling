import { NextResponse } from "next/server";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import { supplierSchema } from "@/lib/validation";

export async function GET() {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM suppliers ORDER BY name ASC")
    .all() as Array<Record<string, unknown>>;

  return NextResponse.json({
    suppliers: rows.map((r) => ({ ...r, is_active: Boolean(r.is_active) })),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = supplierSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid supplier data" },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = generateId();
    const now = nowIso();
    const d = parsed.data;

    try {
      db.prepare(`
        INSERT INTO suppliers (id, name, contact_person, phone, email, address, gstin, notes, is_active, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        d.name,
        d.contact_person,
        d.phone,
        d.email,
        d.address,
        d.gstin,
        d.notes,
        d.is_active ? 1 : 0,
        now,
        now
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Supplier already exists" },
        { status: 400 }
      );
    }

    const supplier = db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id);
    return NextResponse.json({ supplier }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = body?.id;
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Supplier id is required" }, { status: 400 });
    }

    const payload = { ...body };
    delete payload.id;
    const parsed = supplierSchema.partial().safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid supplier update" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id) as
      | SqlRow
      | undefined;
    if (!existing) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const d = parsed.data;
    db.prepare(`
      UPDATE suppliers
      SET name = ?, contact_person = ?, phone = ?, email = ?, address = ?, gstin = ?, notes = ?, is_active = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.name ?? existing.name,
      d.contact_person ?? existing.contact_person,
      d.phone ?? existing.phone,
      d.email ?? existing.email,
      d.address ?? existing.address,
      d.gstin ?? existing.gstin,
      d.notes ?? existing.notes,
      d.is_active !== undefined ? (d.is_active ? 1 : 0) : existing.is_active,
      nowIso(),
      id
    );

    const supplier = db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id);
    return NextResponse.json({ supplier });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing supplier id" }, { status: 400 });

  const db = getDb();
  try {
    db.prepare("DELETE FROM suppliers WHERE id = ?").run(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Cannot delete supplier referenced by purchase records.",
      },
      { status: 400 }
    );
  }
}
