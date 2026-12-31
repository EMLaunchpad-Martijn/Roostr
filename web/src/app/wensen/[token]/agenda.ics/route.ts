// De agenda achter een wenslink (/wensen/<sleutel>/agenda.ics): de week van een leerkracht zonder account in
// Outlook, Google Agenda of op de telefoon. Zoals het agenda-abonnement, maar zonder begeleiding en stages.
import { isScreenToken } from "@/lib/screen";
import { icsResponse, teacherFeed } from "@/lib/server/feed";
import { findWishLink } from "@/lib/server/wish-links";

const notFound = () => new Response("Deze agenda bestaat niet (meer).", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isScreenToken(token)) return notFound();
  const link = await findWishLink(token);
  if (!link || !link.data.teachers.some((t) => t.id === link.teacherId)) return notFound();
  const ics = await teacherFeed({ organizationId: link.organizationId, schoolName: link.schoolName, teacherId: link.teacherId, userId: null });
  return ics ? icsResponse(ics) : notFound();
}
