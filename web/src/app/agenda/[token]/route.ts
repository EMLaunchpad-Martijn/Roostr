// Het agenda-abonnement van een leerkracht: een geheime link (/agenda/<sleutel>.ics) die Outlook, Google
// Agenda of de agenda op de telefoon zelf geregeld opnieuw ophaalt. Zonder aanmelden; de sleutel is het bewijs.
import { isFeedToken } from "@/lib/calendar-feed";
import { icsResponse, teacherFeed } from "@/lib/server/feed";
import { getMembership } from "@/lib/server/session";
import { findFeedLink } from "@/lib/server/teachers";

const notFound = () => new Response("Deze agenda bestaat niet (meer).", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!isFeedToken(token)) return notFound();
  const link = await findFeedLink(token);
  if (!link) return notFound();
  const membership = await getMembership(link.organizationId, link.userId, { twoFactor: "overslaan" });
  if (!membership) return notFound();
  const ics = await teacherFeed({ organizationId: link.organizationId, schoolName: membership.schoolName, teacherId: link.teacherId, userId: link.userId });
  return ics ? icsResponse(ics) : notFound();
}
