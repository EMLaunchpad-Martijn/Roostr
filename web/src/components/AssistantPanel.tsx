"use client";

import { useEffect, useRef, useState } from "react";
import { describeProposal, type Proposal } from "@/lib/assistant/proposals";
import type { AssistantEvent, AssistantTurn } from "@/lib/assistant/run";
import type { Issue, Pin, Placement, School } from "@/lib/types";

export type ApplyResult = { ok: true; note: string } | { ok: false; error: string };

type ProposalState = { proposal: Proposal; state: "open" | "toegepast" | "genegeerd"; note?: string; error?: string };

type NewMessage = { role: "user"; text: string } | { role: "assistant"; text: string; proposals: ProposalState[]; failed?: boolean };
type Message = NewMessage & { id: number };

type Props = {
  open: boolean;
  onClose: () => void;
  // Is er op de server een sleutel voor Claude ingesteld?
  enabled: boolean;
  organizationId: string;
  // Wat nu op het scherm staat, ook als het nog niet bewaard is.
  school: School;
  placements: Placement[] | null;
  pins: Pin[];
  // Wat de rekendienst meldde toen de laatste berekening geen rooster vond, of null.
  lastIssues: Issue[] | null;
  onApply: (proposal: Proposal) => ApplyResult;
};

/** Wat de assistent van het gesprek tot nu toe meekrijgt, met wat er met elk voorstel gebeurd is. */
function toHistory(school: School, messages: Message[]): AssistantTurn[] {
  return messages
    .filter((m) => m.role === "user" || !m.failed)
    .map((m) => {
      if (m.role === "user") return { role: "user" as const, text: m.text };
      const notes = m.proposals.map(
        (p) => `[Voorstel: ${describeProposal(school, p.proposal)} Stand: ${p.state === "open" ? "nog niet beslist" : p.state}.]`,
      );
      return { role: "assistant" as const, text: [m.text, ...notes].join("\n") };
    });
}

function suggestionsFor(school: School, hasRoster: boolean, failed: boolean): string[] {
  // Na een berekening zonder rooster is dit de eerste vraag.
  if (failed) return ["Waarom lukt het rooster niet?", "Wat is de kleinste aanpassing waarmee het wel lukt?"];
  const teacher = school.teachers[0]?.name;
  const cls = school.classes[0]?.name;
  if (school.lessons.length === 0) return ["Wat moet ik invullen voor ik een rooster kan maken?", "Hoe plak ik mijn lesopdrachten uit Excel?"];
  if (!hasRoster) {
    return ["Kloppen de gegevens om een rooster te maken?", "Welke leerkracht heeft de meeste lesuren?", ...(teacher ? [`${teacher} kan niet op woensdag`] : [])];
  }
  return [
    "Wie heeft de meeste springuren?",
    ...(teacher ? [`Wanneer is ${teacher} vrij?`, `${teacher} heeft liever geen les op vrijdagnamiddag`] : []),
    ...(cls ? [`Welke les van ${cls} kan ik het makkelijkst verplaatsen op maandag?`] : []),
  ];
}

/** Het zijpaneel van de AI-assistent: vragen stellen, en voorstellen toepassen of negeren. */
export function AssistantPanel({ open, onClose, enabled, organizationId, school, placements, pins, lastIssues, onApply }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const nextId = useRef(1);
  const abort = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, draft, status]);

  // Bij het verlaten van de pagina hoeft een lopende vraag niet meer af.
  useEffect(() => () => abort.current?.abort(), []);

  const push = (message: NewMessage) => {
    const id = nextId.current++;
    setMessages((current) => [...current, { ...message, id }]);
  };

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy || !enabled) return;
    const history = toHistory(school, messages);
    push({ role: "user", text: q });
    setInput("");
    setBusy(true);
    setStatus("Even nadenken");
    setDraft("");
    const controller = new AbortController();
    abort.current = controller;
    const fail = (text: string) => push({ role: "assistant", text, proposals: [], failed: true });
    let answered = false;
    try {
      const { name: _name, ...data } = school;
      void _name;
      const res = await fetch("/api/assistent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, question: q, history, school: data, placements, pins, lastIssues }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        fail(body?.error ?? "De assistent kon deze vraag niet beantwoorden. Probeer het opnieuw.");
        answered = true;
        return;
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      const handle = (line: string) => {
        if (!line.trim()) return;
        const event = JSON.parse(line) as AssistantEvent;
        if (event.type === "tool") {
          setStatus(event.label);
          setDraft(""); // wat er al stond, was nog geen antwoord
        } else if (event.type === "delta") {
          setStatus(null);
          setDraft((d) => d + event.text);
        } else if (event.type === "answer") {
          answered = true;
          // Het antwoord vervangt de tekst die binnenkwam: anders staat het even twee keer in beeld.
          setDraft("");
          push({ role: "assistant", text: event.text, proposals: event.proposals.map((proposal) => ({ proposal, state: "open" })) });
        } else {
          answered = true;
          setDraft("");
          fail(event.message);
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        lines.forEach(handle);
      }
      handle(buffer);
    } catch {
      if (!controller.signal.aborted) {
        fail("De assistent is niet bereikbaar. Controleer je internetverbinding en probeer het opnieuw.");
        answered = true;
      }
    } finally {
      if (!answered && !controller.signal.aborted) fail("Het antwoord is onderweg afgebroken. Probeer het opnieuw.");
      setBusy(false);
      setStatus(null);
      setDraft("");
      abort.current = null;
    }
  }

  function decide(messageId: number, proposalId: string, apply: boolean) {
    const message = messages.find((m) => m.id === messageId);
    const entry = message?.role === "assistant" ? message.proposals.find((p) => p.proposal.id === proposalId) : undefined;
    if (!entry || entry.state !== "open") return;
    const result: ApplyResult | null = apply ? onApply(entry.proposal) : null;
    const next: ProposalState =
      result === null
        ? { ...entry, state: "genegeerd", error: undefined }
        : result.ok
          ? { ...entry, state: "toegepast", note: result.note, error: undefined }
          : { ...entry, error: result.error };
    setMessages((current) =>
      current.map((m) =>
        m.id === messageId && m.role === "assistant"
          ? { ...m, proposals: m.proposals.map((p) => (p.proposal.id === proposalId ? next : p)) }
          : m,
      ),
    );
  }

  const suggestions = suggestionsFor(school, placements !== null, (lastIssues?.length ?? 0) > 0);

  return (
    <aside
      aria-label="Assistent"
      hidden={!open}
      data-assistant
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className="fixed inset-y-0 right-0 z-10 flex w-full max-w-[25rem] flex-col bg-paper shadow-[0_0_0_1px_var(--color-rule),-12px_0_32px_rgba(0,25,94,0.12)] print:hidden"
    >
      <header className="flex items-start gap-3 border-b border-rule px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">Assistent</h2>
          <p className="mt-0.5 text-sm leading-snug text-ink-soft">
            {enabled
              ? "Vraag iets over het rooster of zeg wat er moet veranderen. De assistent stelt voor, jij beslist."
              : "Binnenkort te gebruiken, met een abonnement."}
          </p>
        </div>
        <button type="button" onClick={onClose} className="rounded-md border border-rule px-3 py-1.5 text-sm font-medium hover:bg-mist">
          Sluiten
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-5 py-4" role="log" aria-live="polite" aria-label="Gesprek met de assistent">
        {!enabled ? (
          <div className="flex flex-col gap-4" data-assistant-off>
            <div className="rounded-xl bg-ink px-4 py-4 text-paper">
              <p className="flex items-center gap-2">
                <span className="rounded-full bg-marker px-2 py-0.5 text-xs font-semibold text-ink">Binnenkort</span>
              </p>
              <h3 className="mt-3 text-base font-semibold">De AI-assistent komt eraan</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-paper/85">
                Straks vraag je hier in gewone taal wat je over je rooster wil weten of wat er moet veranderen. De assistent
                zoekt het uit en stelt iets voor. Jij beslist of het doorgaat.
              </p>
              <p className="mt-3 text-sm leading-relaxed text-paper/85">
                De assistent wordt deel van een betaald abonnement. Alles wat je nu in Roostr ziet, werkt zonder.
              </p>
            </div>
            <div>
              <p className="text-sm text-ink-soft">Je zal hem bijvoorbeeld kunnen vragen:</p>
              <ul className="mt-2 flex flex-col gap-2">
                {suggestions.map((s) => (
                  <li key={s} className="rounded-lg border border-dashed border-rule px-3.5 py-2.5 text-sm leading-snug text-ink-soft">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-ink-soft">Bijvoorbeeld:</p>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => ask(s)}
                className="rounded-lg border border-rule px-3.5 py-2.5 text-left text-sm leading-snug hover:bg-mist"
              >
                {s}
              </button>
            ))}
          </div>
        ) : (
          <ol className="flex flex-col gap-4">
            {messages.map((m) =>
              m.role === "user" ? (
                <li key={m.id} className="ml-8 self-end rounded-xl rounded-br-sm bg-ink px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-paper">
                  {m.text}
                </li>
              ) : (
                <li key={m.id} className="flex flex-col gap-2.5" data-answer={m.failed ? "fout" : "ok"}>
                  <p className={`text-sm leading-relaxed whitespace-pre-wrap ${m.failed ? "rounded-lg bg-alarm-bg px-3.5 py-2.5 text-alarm" : ""}`}>
                    {m.text}
                  </p>
                  {m.proposals.map((p) => (
                    <ProposalCard
                      key={p.proposal.id}
                      entry={p}
                      text={describeProposal(school, p.proposal)}
                      onApply={() => decide(m.id, p.proposal.id, true)}
                      onIgnore={() => decide(m.id, p.proposal.id, false)}
                    />
                  ))}
                </li>
              ),
            )}
            {busy && (
              <li className="flex flex-col gap-2 text-sm leading-relaxed" data-assistant-busy>
                {draft && <p className="whitespace-pre-wrap">{draft}</p>}
                {status && <p className="text-ink-soft">{status}…</p>}
              </li>
            )}
          </ol>
        )}
        <div ref={end} />
      </div>

      {enabled && (
        <form
          className="border-t border-rule px-5 pt-3 pb-4"
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
        >
          <label htmlFor="assistent-vraag" className="sr-only">
            Je vraag aan de assistent
          </label>
          <textarea
            id="assistent-vraag"
            ref={box}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(input);
              }
            }}
            rows={2}
            maxLength={2000}
            placeholder="Stel je vraag…"
            className="w-full resize-none rounded-lg border border-rule px-3 py-2 text-sm leading-relaxed placeholder:text-ink-soft/70"
          />
          <div className="mt-2 flex items-center gap-3">
            <p className="min-w-0 flex-1 text-xs leading-snug text-ink-soft">
              De assistent is Claude van Anthropic. Je vraag gaat samen met de schoolgegevens naar Anthropic om ze te beantwoorden.
            </p>
            {busy ? (
              <button type="button" onClick={() => abort.current?.abort()} className="rounded-lg border border-rule px-4 py-2 text-sm font-medium hover:bg-mist">
                Stoppen
              </button>
            ) : (
              <button type="submit" disabled={!input.trim()} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-deep disabled:opacity-50">
                Versturen
              </button>
            )}
          </div>
        </form>
      )}
    </aside>
  );
}

function ProposalCard({ entry, text, onApply, onIgnore }: { entry: ProposalState; text: string; onApply: () => void; onIgnore: () => void }) {
  const done = entry.state !== "open";
  return (
    <div
      data-proposal={entry.state}
      className={`rounded-lg px-3.5 py-3 text-sm ${
        entry.state === "toegepast" ? "bg-good-bg" : entry.state === "genegeerd" ? "bg-mist text-ink-soft" : "bg-mist shadow-[inset_3px_0_0_var(--color-marker)]"
      }`}
    >
      <p className="text-xs text-ink-soft">{entry.state === "toegepast" ? "Toegepast" : entry.state === "genegeerd" ? "Genegeerd" : "Voorstel"}</p>
      <p className={`mt-0.5 leading-snug font-medium ${entry.state === "genegeerd" ? "line-through decoration-ink-soft/50" : ""}`}>{text}</p>
      {!done && entry.proposal.reason && <p className="mt-1 leading-snug text-ink-soft">{entry.proposal.reason}</p>}
      {entry.note && <p className="mt-1 leading-snug text-good">{entry.note}</p>}
      {entry.error && (
        <p role="alert" className="mt-1 leading-snug text-alarm">
          {entry.error}
        </p>
      )}
      {!done && (
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={onApply} className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-paper hover:bg-ink-deep">
            Toepassen
          </button>
          <button type="button" onClick={onIgnore} className="rounded-md border border-rule bg-paper px-3 py-1.5 text-sm font-medium hover:bg-mist">
            Negeren
          </button>
        </div>
      )}
    </div>
  );
}
