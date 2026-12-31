import { test } from "node:test";
import assert from "node:assert/strict";
import { wakeSolver } from "./solver-client";

test("de rekendienst wordt hoogstens één keer per minuut wakker gemaakt", () => {
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response("{}");
  }) as typeof fetch;
  try {
    const start = 10_000_000;
    assert.equal(wakeSolver(start), true);
    assert.equal(wakeSolver(start + 30_000), false);
    assert.equal(wakeSolver(start + 61_000), true);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((url) => url.endsWith("/health")));
  } finally {
    globalThis.fetch = original;
  }
});
