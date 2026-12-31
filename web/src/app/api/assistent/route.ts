// De AI-assistent van een school. Alleen voor leden die het rooster mogen maken.
// Het antwoord komt als regels JSON (één gebeurtenis per regel), zodat de browser
// kan tonen wat de assistent aan het opzoeken is en het antwoord ziet groeien.
import { scheduleOn } from "@/lib/approval";
import { z } from "zod";
import { can } from "@/lib/permissions";
import { parseSchoolData } from "@/lib/school-schema";
import { getMembership, getSession } from "@/lib/server/session";
import { assistantAvailable, assistantErrorMessage, runAssistant, type AssistantEvent } from "@/lib/assistant/run";
import { checkWithSolver } from "@/lib/solver-client";
import { dailySummary, resolveDate } from "@/lib/assistant/daily";
import { getStagePlan } from "@/lib/server/stages";
import { getCarePlan } from "@/lib/server/care";
import { getDutyPlan } from "@/lib/server/duties";
import { listSchedules } from "@/lib/server/schools";
import { getDailySchoolData } from "@/lib/server/activities";
import { getSubstitutionDay } from "@/lib/server/substitutions";
import { dayOf } from "@/lib/wish-period";

export const maxDuration = 300;

const slot = z.object({ day: z.number().int().min(0).max(6), period: z.number().int().min(0).max(15) });
const bodySchema = z.object({
  organizationId: z.string().min(1).max(64),
  question: z.string().trim().min(1).max(2000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(20000) })).max(40),
  school: z.unknown(),
  placements: z
    .array(z.object({ lesson_id: z.string().max(64), day: slot.shape.day, period: slot.shape.period, room_id: z.string().max(64) }))
    .max(20000)
    .nullable(),
  pins: z.array(z.object({ lesson_id: z.string().max(64), slot, room_id: z.string().max(64).nullish() })).max(20000),
  // Wat de rekendienst meldde toen de laatste berekening geen rooster vond.
  lastIssues: z
    .array(
      z.object({
        code: z.string().max(64),
        message: z.string().max(4000),
        refs: z.array(z.string().max(64)).max(200).default([]),
        rules: z
          .array(z.object({ code: z.string().max(64), message: z.string().max(500), refs: z.array(z.string().max(64)).max(20).default([]), enough: z.boolean().nullable() }))
          .max(50)
          .optional(),
      }),
    )
    .max(20)
    .nullish(),
});

// Eenvoudige rem per gebruiker, in het geheugen van deze server: genoeg om een
// vergissing of misbruik van één account te stoppen.
const WINDOW_MS = 5 * 60 * 1000;
const MAX_PER_WINDOW = 30;
const recent = new Map<string, number[]>();

function allow(userId: string): boolean {
  const now = Date.now();
  const times = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= MAX_PER_WINDOW) {
    recent.set(userId, times);
    return false;
  }
  recent.set(userId, [...times, now]);
  return true;
}

async function checkData(school: unknown): Promise<string> {
  const issues = await checkWithSolver({ ...(school as object), pins: [] });
  if (!issues) return "De rekendienst kon de gegevens niet controleren.";
  if (issues.length === 0) return "De rekendienst vindt geen problemen in de gegevens.";
  return `Problemen in de gegevens (${issues.length}):\n${issues.slice(0, 30).map((i) => `- ${i.message}`).join("\n")}`;
}

/** De vervangingen van een dag uit de database, volgens het gepubliceerde rooster. */
async function dailyWork(organizationId: string, input: string | undefined): Promise<string> {
  const date = resolveDate(input, dayOf(new Date()));
  if (!date) return "Die datum begrijp ik niet. Gebruik vandaag, morgen of een datum zoals 2027-03-01.";
  const stored = await getDailySchoolData(organizationId);
  const published = scheduleOn(await listSchedules(organizationId), date);
  if (!stored || !published) return "Er is nog geen gepubliceerd rooster, dus ook geen vervangingen.";
  const [day, duties, care, stages] = await Promise.all([
    getSubstitutionDay(organizationId, date),
    getDutyPlan(organizationId),
    getCarePlan(organizationId),
    getStagePlan(organizationId),
  ]);
  return dailySummary(stored.data, published.placements, date, day, duties, care, stored.activities, stages);
}

const refuse = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return refuse("Meld je eerst aan.", 401);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return refuse("De vraag kon niet gelezen worden.", 400);
  const body = parsed.data;

  const membership = await getMembership(body.organizationId, session.user.id);
  if (!membership || !can(membership.role, "rooster", "berekenen")) {
    return refuse("Je mag de assistent van deze school niet gebruiken.", 403);
  }
  if (!assistantAvailable()) return refuse("De AI-assistent komt binnenkort, als deel van een abonnement.", 503);
  if (!allow(session.user.id)) return refuse("Je hebt veel vragen na elkaar gesteld. Wacht een paar minuten en probeer het opnieuw.", 429);

  const school = parseSchoolData(body.school);
  if (!school.ok) return refuse(`De gegevens op het scherm kloppen niet: ${school.error}`, 400);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: AssistantEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // De browser is weg; het antwoord hoeft nergens meer heen.
        }
      };
      try {
        const result = await runAssistant({
          ctx: { schoolName: membership.schoolName, school: school.data, placements: body.placements, pins: body.pins, lastIssues: body.lastIssues ?? null },
          question: body.question,
          history: body.history,
          checkData: () => checkData(school.data),
          dailyWork: (date) => dailyWork(body.organizationId, date),
          onEvent: send,
          signal: request.signal,
        });
        send({ type: "answer", text: result.text, proposals: result.proposals });
      } catch (error) {
        if (!request.signal.aborted) {
          console.error("AI-assistent:", error instanceof Error ? `${error.name}: ${error.message}` : error);
          send({ type: "error", message: assistantErrorMessage(error) });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // al gesloten
        }
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
