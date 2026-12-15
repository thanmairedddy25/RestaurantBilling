import { NextResponse } from "next/server";
import { getDb, nowIso } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 50")
    .all() as Array<Record<string, unknown>>;

  const notifications = rows.map((r) => ({
    ...r,
    is_read: Boolean(r.is_read),
  }));
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return NextResponse.json({ notifications, unreadCount });
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const db = getDb();
    const now = nowIso();

    if (body?.markAllRead) {
      db.prepare("UPDATE notifications SET is_read = 1, updated_at = ? WHERE is_read = 0").run(now);
      return NextResponse.json({ ok: true });
    }

    if (typeof body?.id === "string") {
      db.prepare("UPDATE notifications SET is_read = ?, updated_at = ? WHERE id = ?").run(
        body.is_read ?? true ? 1 : 0,
        now,
        body.id
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json(
      { error: "Missing notification id or markAllRead" },
      { status: 400 }
    );
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
