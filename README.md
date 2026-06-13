# stubllm-server

Deterministic HTTP stub for prompt tests. The server loads an ordered list of fixture rules and returns the first rule matching the incoming prompt, so repeated runs yield byte-identical bodies and no outbound requests are made.

Matching supports exact `equals`, case-insensitive `contains`, and `regex` predicates. Every reply carries a stable `id` hashed from model, prompt, and matched rule; unmatched prompts return an empty `output` with `matched_rule: null`, which lets callers assert misses explicitly.

```sh
node --experimental-strip-types src/cli.ts --port 8787 --fixtures fixtures.json
```

A fixture file declares `version: 1`, a `model` label, and a non-empty `rules` array. `latencyMs` is optional and bounded to 0-5000. Routes: `POST /v1/complete`, `GET /v1/fixtures`, `GET /healthz`. Run the suite with `node --test --experimental-strip-types tests/`.
