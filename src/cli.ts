import { pathToFileURL } from "node:url";
import { FixtureError, loadFixtures, type FixtureFile } from "./fixtures.ts";
import { createState, createStubServer } from "./server.ts";

export interface CliOptions {
  port: number;
  host: string;
  fixtures: string;
}

const USAGE = [
  "usage: stubllm --port 8787 --fixtures fixtures.json",
  "",
  "  --port <n>        port to bind, 1-65535 (default 8787)",
  "  --host <addr>     interface to bind (default 127.0.0.1)",
  "  --fixtures <path> fixture file to load (default fixtures.json)",
  "  --help            print this text",
].join("\n") + "\n";

export function parseArgs(argv: readonly string[]): CliOptions {
  const options: CliOptions = { port: 8787, host: "127.0.0.1", fixtures: "fixtures.json" };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === "--help") {
      continue;
    }
    if (flag === "--port") {
      const port = Number(value);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("--port expects an integer between 1 and 65535");
      }
      options.port = port;
      index += 1;
      continue;
    }
    if (flag === "--host") {
      if (value === undefined || value.length === 0) {
        throw new Error("--host expects a value");
      }
      options.host = value;
      index += 1;
      continue;
    }
    if (flag === "--fixtures") {
      if (value === undefined || value.length === 0) {
        throw new Error("--fixtures expects a path");
      }
      options.fixtures = value;
      index += 1;
      continue;
    }
    throw new Error(`unknown flag: ${flag}`);
  }
  return options;
}

export async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes("--help")) {
    process.stdout.write(USAGE);
    return 0;
  }
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
    return 2;
  }
  let fixtures: FixtureFile;
  try {
    fixtures = await loadFixtures(options.fixtures);
  } catch (error) {
    if (error instanceof FixtureError) {
      process.stderr.write(`fixture error: ${error.message}\n`);
      return 3;
    }
    throw error;
  }
  const server = createStubServer(createState(fixtures));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, resolve);
  });
  process.stdout.write(
    `stubllm ready on http://${options.host}:${options.port} (${fixtures.rules.length} rules)\n`,
  );
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(`fatal: ${(error as Error).message}\n`);
      process.exitCode = 1;
    },
  );
}
