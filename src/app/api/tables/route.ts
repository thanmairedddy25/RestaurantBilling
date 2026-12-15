import { NextResponse } from "next/server";
import { generateId, getDb, nowIso, type SqlRow } from "@/lib/db";
import { tableSchema } from "@/lib/validation";

export async function GET() {
  const db = getDb();
  const tables = db
    .prepare("SELECT * FROM restaurant_tables ORDER BY section ASC, table_number ASC")
    .all() as Array<Record<string, unknown>>;

  const activeOrders = db
    .prepare(
      `SELECT id, order_number, table_id, status, guest_count, total_amount, created_at, customer_name
       FROM orders
       WHERE status NOT IN ('completed', 'cancelled') AND table_id IS NOT NULL`
    )
    .all() as Array<Record<string, unknown>>;

  const orderByTable = new Map<string, Record<string, unknown>>();
  for (const ord of activeOrders) {
    if (ord.table_id) orderByTable.set(String(ord.table_id), ord);
  }

  const enriched = tables.map((t) => ({
    ...t,
    active_order: orderByTable.get(String(t.id)) ?? null,
  }));

  return NextResponse.json({ tables: enriched });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = tableSchema.safeParse({
      ...body,
      capacity: Number(body?.capacity ?? 4),
      position_x: Number(body?.position_x ?? 0),
      position_y: Number(body?.position_y ?? 0),
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid table data" },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = generateId();
    const now = nowIso();
    const d = parsed.data;

    try {
      db.prepare(`
        INSERT INTO restaurant_tables (id, table_number, section, capacity, status, position_x, position_y, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, d.table_number, d.section, d.capacity, d.status, d.position_x, d.position_y, d.notes, now, now);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Table number already exists" },
        { status: 400 }
      );
    }

    const table = db.prepare("SELECT * FROM restaurant_tables WHERE id = ?").get(id);
    return NextResponse.json({ table }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const id = body?.id;
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Table id is required" }, { status: 400 });
    }

    const payload: Record<string, unknown> = { ...body };
    delete payload.id;
    if (payload.capacity !== undefined) payload.capacity = Number(payload.capacity);
    if (payload.position_x !== undefined) payload.position_x = Number(payload.position_x);
    if (payload.position_y !== undefined) payload.position_y = Number(payload.position_y);

    const parsed = tableSchema.partial().safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid table update" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db.prepare("SELECT * FROM restaurant_tables WHERE id = ?").get(id) as
      | SqlRow
      | undefined;
    if (!existing) {
      return NextResponse.json({ error: "Table not found" }, { status: 404 });
    }

    const d = parsed.data;
    db.prepare(`
      UPDATE restaurant_tables
      SET table_number = ?, section = ?, capacity = ?, status = ?, position_x = ?, position_y = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.table_number ?? existing.table_number,
      d.section ?? existing.section,
      d.capacity ?? existing.capacity,
      d.status ?? existing.status,
      d.position_x ?? existing.position_x,
      d.position_y ?? existing.position_y,
      d.notes ?? existing.notes,
      nowIso(),
      id
    );

    const table = db.prepare("SELECT * FROM restaurant_tables WHERE id = ?").get(id);
    return NextResponse.json({ table });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing table id" }, { status: 400 });

  const db = getDb();
  db.prepare("DELETE FROM restaurant_tables WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
