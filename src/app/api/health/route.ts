import { NextResponse } from "next/server";
import { getDb, resolveDbPath } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT restaurant_name FROM restaurant_settings LIMIT 1")
      .get() as { restaurant_name: string } | undefined;

    return NextResponse.json({
      status: "ok",
      storage: process.env.VERCEL === "1" ? "sqlite-tmp-serverless" : "sqlite-local",
      dbPath: resolveDbPath(),
      restaurantName: row?.restaurant_name ?? "Saffron & Ember Kitchen",
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        error: err instanceof Error ? err.message : "Database error",
      },
      { status: 500 }
    );
  }
}
