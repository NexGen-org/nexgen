# M1-01 implementation start — evidence (2026-12-30 JST)

Status: **IN PROGRESS / acceptance blocked**. This record is not a security, Renderer or M1 completion claim.

- Accepted owner direction: [M1 Local](m1-local-implementation.md). Implementation base 8ead16e1f2f68655bd54f3fc09159173c371b951. Specification source 59345567df6e28fa8c79310c68e31685beaed0d5. A2UI upstream 93730e57acf2d653f9b572da1d2ed094840c03d7. Exact upstream file digests in config/contract-pins.json. SDK @a2ui/react 0.17.3 / @a2ui/web_core 0.19.1 / React 19.3.1, resolved by pnpm 10.0.0 and checked into lockfile.
- Implemented health-only Hono Node local entry, Compose with one Engine container/loopback port/internal network/no persistent volume; future mock container separate. No cloud allocation, external runtime calls or real credentials.
- Parser candidate lossless-json 4.3.4 accepted duplicate keys containing the same value even with a duplicate-handler callback. Replaced with jsonc-parser 3.3.1 AST, raw number token exact conversion, duplicate property detection, UTF-8/Unicode and size/depth/node limits. Restricted integral JSON probe only; does not assert all Manifest/Event/Resource decoding or streaming bounds. No production Event entry.
- Reservation primitive: same-view atomic reservation/revision/dedup/fence/lease, 512 cap tests. Not full State Store; owner isolation, session, tombstones, total capacity, idle/absolute expiry, failure/recovery, HTTP race tests remain.

## Executed here
| Check | Result |
| --- | --- |
| pnpm 10.0.0 install --frozen-lockfile | PASS |
| TypeScript noEmit | PASS |
| Biome lint | PASS |
| Vitest (unit + upstream diagnostic) | 27 PASS |
| A2UI file digest on connector-provided copies | 3 PASS |
| Vite renderer probe build | PASS (bundle size warning) |
| Actual HTTP GET /healthz and POST /v0.1/events | 200 and 404 respectively |
| Mandatory unmodified Golden upstream wire gate | FAIL, M1-A2UI-001 |
| Browser Playwright spike | NOT VERIFIED: local Chromium executable missing; Playwright download blocked with HTTP 403 |
| Docker Compose build/up | NOT VERIFIED: Docker CLI unavailable in executor |
| Full nine Python fixture regressions and verified Git checkout | NOT RUN here: direct GitHub Git checkout failed certificate verification; connector provided exact pinned Golden and upstream schema contents. CI fetches clean pinned commits and reruns independent oracles. |
| CI on actual PR | Pending |

Local test runtime is Node 24.24.0 (available executor); target Node 22 and Compose verification are CI gates. Docker base image uses Node 22 slim major tag; digest pin and exact image/runtime verification pending. No TLS checking was disabled.

## M1-A2UI-001 — blocking profile discrepancy

The fixed Golden expects component IDs such as `text-001`; upstream wire 1.0 `common_types.json#/$defs/ComponentId` at pinned commit (and installed web_core's standard definitions) requires `^[\\p{XID_Start}_][\\p{XID_Continue}]*$`. Hyphen is not allowed. Strict Ajv 2020-12 wire check rejects the Golden at `/createSurface/components/1/id`. The same pinned Basic Catalog identifies the expected catalog URI; the issue is not an incorrect catalog ID or wire version. The diagnostic tests show that changing component IDs and their child references to `text_001` etc. on a test-only copy passes wire and per-component catalog validation. This is not a Golden rewrite, protocol downgrade, runtime fix or acceptance pass.

Recommended next decision: review and revise the normative narrowed Surface component-ID grammar, adapter example/fixture generator and all impacted fixed fixture IDs/references to safe ASCII XID subset (e.g. `^[A-Za-z_][A-Za-z0-9_]*$` absolute end); preserve separate presentation/surface/record/data slot identity unless upstream constrains them. Re-run all nine M0 oracles, exact Golden integration and TS upstream validation, then browser literal Text / graph / slot checks and Compose. Do not silently fix the official Golden in runtime or bypass the gate. `pnpm test:profile` deliberately checks unchanged official Golden and remains failing until an approved spec correction. No M1-02 acceptance/progression claim.

Follow-up: [M1-A2UI-001 approved correction and verification](m1-01-a2ui-001-evidence.md). This earlier snapshot is kept for history.
