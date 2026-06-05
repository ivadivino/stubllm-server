import assert from "node:assert/strict";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { parseFixtures, resolveFixture, responseId, type FixtureFile } from "../src/fixtures.ts";
import { createState, createStubServer } from "../src/server.ts";

const sample: FixtureFile = {
  version: 1,
  model: "stub-model",
  rules: [
    { id: "summarise", match: { contains: ["summarise", "paragraph"] }, response: "Short summary." },
    { id: "echo", match: { equals: "ping" }, response: "pong" },
    { id: "ticket", match: { regex: "^ticket-[0-9]+$" }, response: "triaged" },
  ],
};

async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  const server = createStubServer(createState(sample));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

test("parseFixtures rejects unsupported versions", () => {
  assert.throws(() => parseFixtures({ version: 2, model: "m", rules: [] }), /version must be 1/);
});

test("parseFixtures rejects duplicate rule ids", () => {
  const raw = {
    version: 1,
    model: "m",
    rules: [
      { id: "a", match: { equals: "x" }, response: "1" },
      { id: "a", match: { equals: "y" }, response: "2" },
    ],
  };
  assert.throws(() => parseFixtures(raw), /duplicate rule id/);
});

test("resolveFixture matches contains case-insensitively", () => {
  const result = resolveFixture(sample, { prompt: "Please SUMMARISE this paragraph" });
  assert.equal(result.rule?.id, "summarise");
});

test("resolveFixture reports a miss for unmatched prompts", () => {
  const result = resolveFixture(sample, { prompt: "unrelated text" });
  assert.equal(result.rule, null);
  assert.equal(result.output, "");
});

test("responseId is stable for identical input", () => {
  assert.equal(responseId("m", "p", "r"), responseId("m", "p", "r"));
  assert.notEqual(responseId("m", "p", "r"), responseId("m", "p", null));
});

test("http layer answers health, hits, misses and bad bodies", async () => {
  await withServer(async (base) => {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);
    const healthBody = (await health.json()) as { rules: number };
    assert.equal(healthBody.rules, 3);

    const hit = await fetch(`${base}/v1/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "ping" }),
    });
    const hitBody = (await hit.json()) as { output: string; matched_rule: string | null };
    assert.equal(hitBody.output, "pong");
    assert.equal(hitBody.matched_rule, "echo");

    const miss = await fetch(`${base}/v1/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "nothing here" }),
    });
    const missBody = (await miss.json()) as { matched_rule: string | null };
    assert.equal(missBody.matched_rule, null);

    const bad = await fetch(`${base}/v1/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "" }),
    });
    assert.equal(bad.status, 400);

    const missing = await fetch(`${base}/nope`);
    assert.equal(missing.status, 404);
  });
});
