import assert from "node:assert/strict";
import { test } from "node:test";
import { parseArgs } from "../src/cli.ts";

test("parseArgs defaults to port 8787", () => {
  assert.deepEqual(parseArgs([]), { port: 8787, host: "127.0.0.1", fixtures: "fixtures.json" });
});

test("parseArgs accepts explicit port and fixtures", () => {
  const options = parseArgs(["--port", "9000", "--fixtures", "rules.json"]);
  assert.equal(options.port, 9000);
  assert.equal(options.fixtures, "rules.json");
});

test("parseArgs rejects out-of-range ports", () => {
  assert.throws(() => parseArgs(["--port", "70000"]), /between 1 and 65535/);
  assert.throws(() => parseArgs(["--port", "abc"]), /between 1 and 65535/);
});

test("parseArgs rejects unknown flags", () => {
  assert.throws(() => parseArgs(["--verbose"]), /unknown flag/);
});
