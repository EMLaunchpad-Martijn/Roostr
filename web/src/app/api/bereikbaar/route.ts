// Is Roostr bereikbaar? Een scherm aan de muur vraagt dit eerst, en ververst pas als het antwoord
// komt: anders laat Next bij een mislukte verversing een foutpagina van de browser zien.
import { connection } from "next/server";

export async function GET() {
  await connection();
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
