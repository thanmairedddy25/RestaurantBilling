import { NextResponse } from "next/server";
import { z } from "zod";
import { generateId, getDb, nowIso } from "@/lib/db";

const recipeUpsertSchema = z.object({
  menu_item_id: z.string().uuid(),
  yield_servings: z.number().int().min(1).default(1),
  instructions: z.string().max(400).optional().default(""),
  ingredients: z
    .array(
      z.object({
        inventory_item_id: z.string().uuid(),
        quantity_required: z.number().positive(),
        unit: z.string().min(1),
      })
    )
    .min(1, "Add at least one ingredient"),
});

export async function GET() {
  const db = getDb();
  const recipes = db
    .prepare(
      `SELECT r.*, m.id AS m_id, m.name AS m_name, m.price AS m_price
       FROM recipes r
       LEFT JOIN menu_items m ON m.id = r.menu_item_id
       ORDER BY r.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const ingStmt = db.prepare(
    `SELECT ri.*, ii.id AS inv_id, ii.name AS inv_name, ii.unit AS inv_unit
     FROM recipe_ingredients ri
     LEFT JOIN inventory_items ii ON ii.id = ri.inventory_item_id
     WHERE ri.recipe_id = ?`
  );

  return NextResponse.json({
    recipes: recipes.map((r) => ({
      ...r,
      menu_item: r.m_id ? { id: r.m_id, name: r.m_name, price: Number(r.m_price) } : null,
      recipe_ingredients: (ingStmt.all(String(r.id)) as Array<Record<string, unknown>>).map((ri) => ({
        ...ri,
        inventory_item: ri.inv_id
          ? { id: ri.inv_id, name: ri.inv_name, unit: ri.inv_unit }
          : null,
      })),
    })),
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = recipeUpsertSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid recipe payload" },
        { status: 400 }
      );
    }

    const db = getDb();
    const now = nowIso();
    const existing = db
      .prepare("SELECT id FROM recipes WHERE menu_item_id = ?")
      .get(parsed.data.menu_item_id) as { id: string } | undefined;

    let recipeId: string;
    db.exec("BEGIN");
    try {
      if (existing) {
        db.prepare(
          "UPDATE recipes SET yield_servings = ?, instructions = ?, updated_at = ? WHERE id = ?"
        ).run(parsed.data.yield_servings, parsed.data.instructions, now, existing.id);
        db.prepare("DELETE FROM recipe_ingredients WHERE recipe_id = ?").run(existing.id);
        recipeId = existing.id;
      } else {
        recipeId = generateId();
        db.prepare(
          "INSERT INTO recipes (id, menu_item_id, yield_servings, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
        ).run(recipeId, parsed.data.menu_item_id, parsed.data.yield_servings, parsed.data.instructions, now, now);
      }

      const stmt = db.prepare(`
        INSERT INTO recipe_ingredients (id, recipe_id, inventory_item_id, quantity_required, unit, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const ing of parsed.data.ingredients) {
        stmt.run(generateId(), recipeId, ing.inventory_item_id, ing.quantity_required, ing.unit, now, now);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    return NextResponse.json({ ok: true, recipeId }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing recipe id" }, { status: 400 });

  const db = getDb();
  db.prepare("DELETE FROM recipes WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
