// Werkt Roostr echt? Voor de hostingdienst: die zet een nieuwe versie pas live als dit antwoordt, en start de
// webapp opnieuw als het blijft mislukken. Anders dan /api/bereikbaar kijkt dit ook of de database antwoordt.
import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";

export async function GET() {
  await connection();
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    // Geen details naar buiten: wie dit opvraagt, hoeft niet te weten waarom.
    return Response.json({ ok: false }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
