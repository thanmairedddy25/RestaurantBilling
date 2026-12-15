import { NextResponse } from "next/server";
import { resetDemoData } from "@/lib/db";

export async function POST() {
  try {
    resetDemoData();
    return NextResponse.json({
      ok: true,
      message: "Demo restaurant data has been reset to factory defaults.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reset demo data" },
      { status: 500 }
    );
  }
}
