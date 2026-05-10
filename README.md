# stubllm-server

Deterministic HTTP stub for prompt tests. It loads an ordered list of fixture rules and returns the first rule matching the incoming prompt, so repeated runs produce identical bodies without outbound requests.

```sh
node --experimental-strip-types src/cli.ts --port 8787 --fixtures fixtures.json
```
