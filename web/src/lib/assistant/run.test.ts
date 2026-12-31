// De assistent van begin tot eind, met de echte Anthropic-SDK tegen een
// nagebootste API (e2e/claude-stub.mjs). Dit test het protocol, de hulpmiddelen
// en de foutafhandeling; niet hoe goed het echte model antwoordt.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import cases from "../fixtures/solver-parity.json";
import type { SchoolData } from "../school-schema";
import type { Placement } from "../types";
import { startClaudeStub } from "../../../e2e/claude-stub.mjs";
import { assistantAvailable, assistantEnabled, assistantErrorMessage, runAssistant, type AssistantEvent } from "./run";
import type { AssistantContext } from "./tools";

type Stub = {
  url: string;
  requests: { headers: Record<string, string | null>; body: Record<string, unknown> & { messages: { role: string; content: unknown }[] } }[];
  script: (steps: unknown[]) => void;
  close: () => Promise<void>;
};

const demo = (cases as unknown as { school: SchoolData; placements: Placement[] }[])[0];
const ctx: AssistantContext = { schoolName: "Demoschool", school: demo.school, placements: demo.placements, pins: [] };

let stub: Stub;
const saved = { ...process.env };

before(async () => {
  stub = await startClaudeStub();
  process.env.ANTHROPIC_BASE_URL = stub.url;
  process.env.ANTHROPIC_API_KEY = "test-sleutel";
  delete process.env.ANTHROPIC_AUTH_TOKEN;
  delete process.env.ROOSTR_AI_MODEL;
});

after(async () => {
  process.env = saved;
  await stub.close();
});

test("een vraag met een hulpmiddel: het model krijgt de uitkomst en het antwoord komt terug", async () => {
  stub.script([{ tools: [{ name: "rooster_bekijken", input: { soort: "klas", naam: "1A" } }] }, { text: "@tool_results" }]);
  const events: AssistantEvent[] = [];
  const result = await runAssistant({
    ctx,
    question: "Wanneer heeft 1A LO?",
    history: [
      { role: "assistant", text: "een los antwoord zonder vraag ervoor" },
      { role: "user", text: "Hallo" },
      { role: "assistant", text: "Dag! Waarmee kan ik helpen?" },
    ],
    onEvent: (e) => events.push(e),
  });

  assert.match(result.text, /^Rooster van 1A/);
  assert.match(result.text, /\d LO \(Dhr\. Willems, Sporthal\)/);
  assert.deepEqual(result.proposals, []);
  assert.deepEqual(events.find((e) => e.type === "tool"), { type: "tool", label: "Rooster van 1A bekijken" });
  assert.equal(events.filter((e) => e.type === "delta").map((e) => (e.type === "delta" ? e.text : "")).join(""), result.text);

  assert.equal(stub.requests.length, 2);
  const [first, second] = stub.requests;
  assert.equal(first.body.model, "claude-opus-5-5");
  assert.equal(first.body.stream, true);
  assert.equal(first.body.max_tokens, 16000);
  assert.deepEqual(first.body.output_config, { effort: "medium" });
  assert.deepEqual(first.body.cache_control, { type: "ephemeral" });
  assert.equal(first.body.fallbacks, "default");
  assert.match(String(first.headers["anthropic-beta"]), /server-side-fallback-2026-07-01/);
  assert.equal("thinking" in first.body, false, "het denken wordt aan het model overgelaten");
  assert.equal("thread" in first.body, false, "er blijft geen gesprek bij de API bewaard");
  assert.equal("max_iterations" in first.body, false);
  assert.match(String(first.body.system), /^Je bent de assistent in Roostr/);
  const tools = first.body.tools as { name: string; input_schema: { type: string } }[];
  assert.deepEqual(
    tools.map((t) => t.name),
    ["rooster_bekijken", "lesopdrachten", "kwaliteit", "verplaatsing_nakijken", "vrije_plekken_zoeken", "vervangingen_bekijken", "gegevens_controleren", "wijziging_voorstellen"],
  );
  assert.equal(tools.every((t) => t.input_schema.type === "object"), true);

  // Het gesprek begint bij de roostermaker; de stand van zaken zit bij de nieuwe vraag.
  assert.deepEqual(first.body.messages.map((m) => m.role), ["user", "assistant", "user"]);
  const question = first.body.messages[2].content as { type: string; text: string }[];
  assert.match(question[0].text, /^<stand_van_zaken>\nSchool: Demoschool\./);
  assert.equal(question[1].text, "Wanneer heeft 1A LO?");

  // De tweede stap stuurt de hele geschiedenis mee, met de uitkomst van het hulpmiddel.
  assert.deepEqual(second.body.messages.map((m) => m.role), ["user", "assistant", "user", "assistant", "user"]);
  const toolResult = (second.body.messages[4].content as { type: string; content: unknown }[])[0];
  assert.equal(toolResult.type, "tool_result");
  assert.match(JSON.stringify(toolResult.content), /Rooster van 1A/);
});

test("een voorstel komt terug als gegevens, niet als wijziging", async () => {
  stub.script([
    { tools: [{ name: "wijziging_voorstellen", input: { soort: "leerkracht_niet_beschikbaar", uitleg: "Ze volgt een opleiding.", leerkracht: "Peeters", dag: "vrijdag", lesuren: [5, 6, 7, 8] } }] },
    { text: "Het voorstel staat klaar." },
  ]);
  const result = await runAssistant({ ctx, question: "Peeters kan niet meer op vrijdagnamiddag", history: [] });
  assert.equal(result.text, "Het voorstel staat klaar.");
  assert.equal(result.proposals.length, 1);
  const [p] = result.proposals;
  assert.ok(p.kind === "niet_beschikbaar");
  assert.equal(p.teacherId, "peeters");
  assert.equal(p.slots.length, 4);
  assert.equal(p.reason, "Ze volgt een opleiding.");
  assert.equal(ctx.school.teachers.find((t) => t.id === "peeters")!.unavailable.length, 0, "de gegevens zelf zijn niet gewijzigd");
  const toolResult = JSON.stringify(stub.requests[1].body.messages.at(-1));
  assert.match(toolResult, /Voorstel klaargezet/);
});

test("ongeldige invoer van het model komt als fout bij het model terug, niet bij de gebruiker", async () => {
  stub.script([{ tools: [{ name: "rooster_bekijken", input: { soort: "gebouw", naam: 5 } }] }, { text: "Dat kon ik niet opzoeken." }]);
  const result = await runAssistant({ ctx, question: "?", history: [] });
  assert.equal(result.text, "Dat kon ik niet opzoeken.");
  const last = stub.requests[1].body.messages.at(-1) as { content: { type: string; is_error?: boolean }[] };
  assert.equal(last.content[0].type, "tool_result");
  assert.equal(last.content[0].is_error, true);
});

test("de gegevenscontrole loopt via de rekendienst", async () => {
  stub.script([{ tools: [{ name: "gegevens_controleren", input: {} }] }, { text: "@tool_results" }]);
  const result = await runAssistant({ ctx, question: "Kloppen de gegevens?", history: [], checkData: async () => "De rekendienst vindt geen problemen in de gegevens." });
  assert.equal(result.text, "De rekendienst vindt geen problemen in de gegevens.");
});

test("de vervangingen van een dag komen van de server, met de gevraagde datum", async () => {
  stub.script([{ tools: [{ name: "vervangingen_bekijken", input: { datum: "morgen" } }] }, { text: "@tool_results" }]);
  const asked: (string | undefined)[] = [];
  const result = await runAssistant({
    ctx,
    question: "Wie is morgen afwezig?",
    history: [],
    dailyWork: async (date) => {
      asked.push(date);
      return "Afwezig: Mevr. Peeters (de hele dag).";
    },
  });
  assert.deepEqual(asked, ["morgen"]);
  assert.equal(result.text, "Afwezig: Mevr. Peeters (de hele dag).");
});

test("een weigering, een leeg antwoord en te veel stappen geven een duidelijke tekst", async () => {
  stub.script([{ text: "", stop_reason: "refusal" }]);
  assert.match((await runAssistant({ ctx, question: "x", history: [] })).text, /^Op deze vraag kan ik niet antwoorden\./);

  stub.script([{ text: "" }]);
  assert.match((await runAssistant({ ctx, question: "x", history: [] })).text, /geen antwoord/);

  stub.script(Array.from({ length: 12 }, () => ({ tools: [{ name: "kwaliteit", input: {} }] })));
  const stuck = await runAssistant({ ctx, question: "x", history: [] });
  assert.match(stuck.text, /^Ik ben er niet uit geraakt/);
  assert.equal(stub.requests.length, 12, "na twaalf stappen stopt het");
});

test("fouten van de API worden een melding in gewone taal", async () => {
  process.env.ANTHROPIC_API_KEY = "";
  assert.equal(assistantEnabled(), false);
  process.env.ANTHROPIC_API_KEY = "test-sleutel";
  assert.equal(assistantEnabled(), true);
  // Een sleutel alleen volstaat niet: de assistent komt binnenkort, met een abonnement.
  delete process.env.ROOSTR_AI_ASSISTANT;
  assert.equal(assistantAvailable(), false);
  process.env.ROOSTR_AI_ASSISTANT = "aan";
  assert.equal(assistantAvailable(), true);
  process.env.ANTHROPIC_API_KEY = "";
  assert.equal(assistantAvailable(), false, "aan zonder sleutel blijft uit");
  process.env.ANTHROPIC_API_KEY = "test-sleutel";
  delete process.env.ROOSTR_AI_ASSISTANT;

  stub.script([{ error: 401, type: "authentication_error" }]);
  await assert.rejects(runAssistant({ ctx, question: "x", history: [] }), (e) => {
    assert.match(assistantErrorMessage(e), /sleutel voor de AI-assistent klopt niet/);
    return true;
  });
  stub.script([{ error: 400, type: "invalid_request_error" }]);
  await assert.rejects(runAssistant({ ctx, question: "x", history: [] }), (e) => {
    assert.match(assistantErrorMessage(e), /kon deze vraag niet beantwoorden/);
    return true;
  });
  assert.match(assistantErrorMessage(new Error("iets anders")), /kon deze vraag niet beantwoorden/);
});
