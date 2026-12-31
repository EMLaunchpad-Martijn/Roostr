// Een nagebootste Claude API, ALLEEN voor tests. Ze praat het protocol van
// POST /v1/messages (met streaming) na, zodat de echte Anthropic-SDK, de
// hulpmiddelen en het scherm getest kunnen worden zonder sleutel en zonder kosten.
// Ze denkt niet na: een test zegt vooraf welke antwoorden er moeten komen.
//
//   node e2e/claude-stub.mjs [poort]        (standaard 8790)
//   POST /__script   [{ "tools": [{ "name": "...", "input": {...} }] }, { "text": "..." }]
//   GET  /__requests de verzoeken die de app naar "Claude" stuurde
//
// Start de webapp dan met ANTHROPIC_BASE_URL=http://127.0.0.1:8790 en ANTHROPIC_API_KEY=test.
// Een stap met "text": "@tool_results" antwoordt met de letterlijke uitkomst van de hulpmiddelen.
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const readBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
};

/** De tekst van alle tool_result-blokken in het laatste bericht. */
function lastToolResults(body) {
  const last = body.messages?.at(-1);
  if (!last || !Array.isArray(last.content)) return [];
  return last.content
    .filter((b) => b.type === "tool_result")
    .map((b) => (typeof b.content === "string" ? b.content : (b.content ?? []).map((c) => c.text ?? "").join("")));
}

export async function startClaudeStub(port = 0) {
  let script = [];
  const requests = [];
  let counter = 0;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://stub");
    const json = (status, value) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    };

    if (url.pathname === "/__script" && req.method === "POST") {
      script = JSON.parse(await readBody(req));
      requests.length = 0;
      return json(200, { ok: true });
    }
    if (url.pathname === "/__requests") return json(200, requests);

    if (url.pathname !== "/v1/messages" || req.method !== "POST") return json(404, { type: "error", error: { type: "not_found_error", message: "not found" } });
    if (!req.headers["x-api-key"] && !req.headers.authorization) {
      return json(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
    }

    const body = JSON.parse(await readBody(req));
    requests.push({ headers: { "anthropic-beta": req.headers["anthropic-beta"] ?? null }, body });
    const step = script.shift();
    if (!step) return json(500, { type: "error", error: { type: "api_error", message: "stub: geen antwoord meer in het script" } });
    if (step.error) return json(step.error, { type: "error", error: { type: step.type ?? "api_error", message: "stub: gevraagde fout" } });

    const text = step.text === "@tool_results" ? lastToolResults(body).join("\n\n") : step.text;
    const tools = step.tools ?? [];
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);

    send("message_start", {
      message: {
        id: `msg_stub_${++counter}`,
        type: "message",
        role: "assistant",
        model: body.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 0 },
      },
    });
    let index = 0;
    if (text) {
      send("content_block_start", { index, content_block: { type: "text", text: "" } });
      // In stukjes, zoals de echte API, zodat het scherm het antwoord ziet groeien.
      for (const piece of text.match(/[\s\S]{1,40}/g) ?? []) send("content_block_delta", { index, delta: { type: "text_delta", text: piece } });
      send("content_block_stop", { index });
      index++;
    }
    for (const tool of tools) {
      send("content_block_start", { index, content_block: { type: "tool_use", id: `toolu_stub_${++counter}`, name: tool.name, input: {} } });
      send("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(tool.input ?? {}) } });
      send("content_block_stop", { index });
      index++;
    }
    send("message_delta", {
      delta: { stop_reason: step.stop_reason ?? (tools.length ? "tool_use" : "end_turn"), stop_sequence: null },
      usage: { output_tokens: 20 },
    });
    send("message_stop", {});
    res.end();
  });

  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    requests,
    script: (steps) => {
      script = [...steps];
      requests.length = 0;
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startClaudeStub(Number(process.argv[2] ?? 8790)).then((stub) => console.log(`Nagebootste Claude API (alleen voor tests) op ${stub.url}`));
}
