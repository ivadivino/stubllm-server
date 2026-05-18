import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { resolveFixture, responseId, type CompletionRequest, type FixtureFile } from "./fixtures.ts";

const MAX_BODY_BYTES = 64 * 1024;

export interface StubState {
  readonly fixtures: FixtureFile;
  requests: number;
}

export interface CompletionResponse {
  readonly id: string;
  readonly model: string;
  readonly prompt_echo: string;
  readonly output: string;
  readonly matched_rule: string | null;
  readonly deterministic: true;
}

export function createState(fixtures: FixtureFile): StubState {
  return { fixtures, requests: 0 };
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "x-stub-deterministic": "1",
  });
  res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
      throw new Error("body_too_large");
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseRequest(raw: unknown): CompletionRequest {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("request body must be an object");
  }
  const record = raw as Record<string, unknown>;
  const prompt = record.prompt;
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    throw new Error("prompt must be a non-empty string");
  }
  const model = typeof record.model === "string" ? record.model : undefined;
  const temperature = typeof record.temperature === "number" ? record.temperature : undefined;
  return { prompt, model, temperature };
}

export async function handleRequest(
  state: StubState,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const method = req.method ?? "GET";
  const path = req.url ?? "/";
  if (method === "GET" && path === "/healthz") {
    sendJson(res, 200, { status: "ok", rules: state.fixtures.rules.length, requests: state.requests });
    return;
  }
  if (method === "GET" && path === "/v1/fixtures") {
    sendJson(res, 200, {
      version: state.fixtures.version,
      model: state.fixtures.model,
      rules: state.fixtures.rules.map((rule) => ({ id: rule.id, match: rule.match })),
    });
    return;
  }
  if (method === "POST" && path === "/v1/complete") {
    let text: string;
    try {
      text = await readBody(req);
    } catch {
      sendJson(res, 413, { error: "body_too_large" });
      return;
    }
    let request: CompletionRequest;
    try {
      request = parseRequest(JSON.parse(text));
    } catch (error) {
      sendJson(res, 400, { error: "invalid_request", detail: (error as Error).message });
      return;
    }
    state.requests += 1;
    const { rule, output } = resolveFixture(state.fixtures, request);
    const ruleId = rule === null ? null : rule.id;
    const payload: CompletionResponse = {
      id: responseId(state.fixtures.model, request.prompt, ruleId),
      model: state.fixtures.model,
      prompt_echo: request.prompt,
      output,
      matched_rule: ruleId,
      deterministic: true,
    };
    sendJson(res, 200, payload);
    return;
  }
  sendJson(res, 404, { error: "not_found", path });
}

export function createStubServer(state: StubState): Server {
  return createServer((req, res) => {
    void handleRequest(state, req, res).catch((error: unknown) => {
      sendJson(res, 500, { error: "internal_error", detail: (error as Error).message });
    });
  });
}
