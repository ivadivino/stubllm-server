import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export interface MatchSpec {
  readonly contains?: readonly string[];
  readonly equals?: string;
  readonly regex?: string;
}

export interface FixtureRule {
  readonly id: string;
  readonly match: MatchSpec;
  readonly response: string;
  readonly latencyMs?: number;
}

export interface FixtureFile {
  readonly version: 1;
  readonly model: string;
  readonly rules: readonly FixtureRule[];
}

export interface CompletionRequest {
  readonly prompt: string;
  readonly model?: string;
  readonly temperature?: number;
}

export class FixtureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FixtureError";
  }
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new FixtureError(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new FixtureError(`${label} must be a non-empty string`);
  }
  return value;
}

function parseMatch(raw: unknown, label: string): MatchSpec {
  const record = asRecord(raw, `${label}.match`);
  const spec: { contains?: string[]; equals?: string; regex?: string } = {};
  if (record.contains !== undefined) {
    if (!Array.isArray(record.contains) || record.contains.length === 0) {
      throw new FixtureError(`${label}.match.contains must be a non-empty array`);
    }
    spec.contains = record.contains.map((item, index) =>
      asString(item, `${label}.match.contains[${index}]`),
    );
  }
  if (record.equals !== undefined) {
    spec.equals = asString(record.equals, `${label}.match.equals`);
  }
  if (record.regex !== undefined) {
    spec.regex = asString(record.regex, `${label}.match.regex`);
    try {
      new RegExp(spec.regex);
    } catch {
      throw new FixtureError(`${label}.match.regex is not a valid pattern`);
    }
  }
  if (spec.contains === undefined && spec.equals === undefined && spec.regex === undefined) {
    throw new FixtureError(`${label}.match needs contains, equals, or regex`);
  }
  return spec;
}

function parseRule(raw: unknown, index: number): FixtureRule {
  const label = `rules[${index}]`;
  const record = asRecord(raw, label);
  const id = asString(record.id, `${label}.id`);
  const response = asString(record.response, `${label}.response`);
  const match = parseMatch(record.match, label);
  const latency = record.latencyMs;
  if (latency !== undefined && (typeof latency !== "number" || latency < 0 || latency > 5000)) {
    throw new FixtureError(`${label}.latencyMs must be a number between 0 and 5000`);
  }
  return { id, match, response, latencyMs: latency as number | undefined };
}

export function parseFixtures(raw: unknown): FixtureFile {
  const record = asRecord(raw, "fixture file");
  if (record.version !== 1) {
    throw new FixtureError("version must be 1");
  }
  const model = asString(record.model, "model");
  if (!Array.isArray(record.rules) || record.rules.length === 0) {
    throw new FixtureError("rules must be a non-empty array");
  }
  const rules = record.rules.map((item, index) => parseRule(item, index));
  const seen = new Set<string>();
  for (const rule of rules) {
    if (seen.has(rule.id)) {
      throw new FixtureError(`duplicate rule id: ${rule.id}`);
    }
    seen.add(rule.id);
  }
  return { version: 1, model, rules };
}

export async function loadFixtures(path: string): Promise<FixtureFile> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    throw new FixtureError(`cannot read fixture file: ${path}`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FixtureError(`fixture file is not valid JSON: ${path}`);
  }
  return parseFixtures(raw);
}

function matches(rule: FixtureRule, prompt: string): boolean {
  const { contains, equals, regex } = rule.match;
  if (equals !== undefined && prompt !== equals) {
    return false;
  }
  if (contains !== undefined) {
    const haystack = prompt.toLowerCase();
    for (const needle of contains) {
      if (!haystack.includes(needle.toLowerCase())) {
        return false;
      }
    }
  }
  if (regex !== undefined && !new RegExp(regex).test(prompt)) {
    return false;
  }
  return true;
}

export function resolveFixture(
  fixtures: FixtureFile,
  request: CompletionRequest,
): { rule: FixtureRule | null; output: string } {
  for (const rule of fixtures.rules) {
    if (matches(rule, request.prompt)) {
      return { rule, output: rule.response };
    }
  }
  return { rule: null, output: "" };
}

export function responseId(model: string, prompt: string, ruleId: string | null): string {
  const digest = createHash("sha256").update(`${model}|${prompt}|${ruleId ?? "miss"}`).digest("hex");
  return `stub-${digest.slice(0, 16)}`;
}
