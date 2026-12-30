# M1 Local — accepted implementation direction

Decision date: 2026-12-30 JST. Status: accepted direction; M1-01 in progress (not a conformance or deployment claim).

## Baseline and scope

- Specification at M1 start: `NexGen-org/nexgen-specification@59345567df6e28fa8c79310c68e31685beaed0d5`; current approved M1-A2UI-001 pin: `NexGen-org/nexgen-specification@bad0bf039fac18b1818445b48161695da1ac13ab`.
- Implementation base: `NexGen-org/nexgen@8ead16e1f2f68655bd54f3fc09159173c371b951`.
- [M0 completion](https://github.com/NexGen-org/nexgen-specification/blob/59345567df6e28fa8c79310c68e31685beaed0d5/docs/reviews/v0.1-m0-completion-2026-12-28.md)
- [Detailed contracts](https://github.com/NexGen-org/nexgen-specification/tree/59345567df6e28fa8c79310c68e31685beaed0d5/specification/v0.1)
- [Architecture review/backlog](https://github.com/NexGen-org/nexgen-specification/blob/59345567df6e28fa8c79310c68e31685beaed0d5/docs/reviews/v0.1-architecture-review.md)
- [PoC plan](plan.md), [Infrastructure environment](../infrastructure/environments.md), [Delivery](../infrastructure/delivery.md).

Owner accepted TypeScript + Node.js, existing separate spec/implementation repositories and pnpm monorepo, **Docker Compose**, modular monolith, contract/Golden-centered tests, walking skeleton/vertical slice, minimum infrastructure cost. No existing ADR is replaced. No legacy environment, source, data or credentials are reused; REV-012 retirement remains independent.

## Runtime and cost

Local is Docker Compose, Engine single-process Node.js 22, with managed Web Client served same-origin by Engine once implemented. One Engine container now; add a separate process/container for the synthetic commerce REST test double during M1-02. It is not a managed external Domain deployment. Only the Engine port binds to host loopback; future mock service has no published port. CI observed that an internal-only network prevented host reachability even while the container was healthy; use a standard project bridge for the initial Local ingress. This does not enforce network egress isolation. The current health-only entry has no outbound transport; M1-02 must explicitly bind/enforce the Local test transport and remote access remains prohibited until its safety gates pass. No paid AI, Cloudflare resources, KV, Durable Objects, DB, Redis, load balancer, public ingress, persistent data volume, hosted telemetry, Terraform or preview environment. Build/install may need network; runtime must not need Internet. No new credentials. Docker/host compute and CI quota are not guaranteed free. Local memory limits must fail closed, not evade contracts. No Staging until M3 and separate resource approval.

Keep logical Registry, Context, Intent, Planner, Plan/Result validators, Executor, REST Adapter, Presentation, A2UI Adapter, State Coordinator, Error Mapper and Web Shell boundaries in existing workspace. Core must not import A2UI or platform Node/Worker APIs. No separate microservices or generic plugin/DI framework. Node HTTP entry point is Local; Worker boundary later. Hono/Vite/React, Ajv 2020-12, Vitest, Playwright and Biome are reference implementation choices; SDK version is independently verified against the fixed A2UI 1.0 profile, not a protocol decision. The initial health route is only a readiness probe, not the event API. All other requests fail closed until implemented.

## Contract verification

No duplicate NexGen schema; pin the specification commit, checkout locally/CI before tests, never retrieve schemas at runtime. A2UI source revision + SHA-256 + exact SDK/peer lockfile are recorded separately in config/contract-pins.json. Run Python oracles from pinned spec and TS checks; Golden expected outputs are oracles, never a production response. Tests inject deterministic IDs/clocks; runtime uses CSPRNG and real clock. Make parser/validation, permission, semantic equality and I/O assertions independent. Keep Web shell controls outside read-only A2UI surface. No fallback downgrade on SDK/schema mismatch. Fail closed if network destination assurance is not possible; no general loopback/private-network exemption. Local-only test transport must not be selectable in Staging. Explicit restart/resync, no automatic replay.

## Work order (all acceptance gates remain open until runtime evidence)

| Stage | Deliverable and acceptance |
| --- | --- |
| M1-01 | Reproducible Compose/lock/CI, pinned contract source, A2UI wire/catalog/renderer literal-text spike, lossless bounded parser and atomic reservation spike. Full state lifecycle and actual browser evidence still required. |
| M1-02 | Registry/Manifest/Resource semantics, independently running synthetic mock REST and mapped Local transport; typed query/get, denied I/O tests. |
| M1-03 | Default browse vertical slice through real event HTTP -> Context/Intent -> deterministic compiler / fake candidate -> independent Plan/Result -> IR -> A2UI -> browser. |
| M1-04 | Explicit search/update, detail/compare with fresh GET, page.next, explicit resync, interaction projection and actual state lifecycle. |
| M1-05 | Strict type, identity, policy, stale/new target, budgets, errors, concurrent operations, no stale replay and browser negative cases. |
| M1-06 | All applicable golden/acceptance evidence, clean checkout reproduction, independent review, completion report. |

## Mandatory gates

- M0R-001–005: lossless numeric decoding before conversion, duplicate keys, exact typed comparison incl boolean/0/1, absolute-end IDs before URL, exact Golden binding, old-context-independent new target authorization, normative error mapping; actual HTTP.
- M0R-006 and M0-R06: exact SDK and upstream schema/catalog, literal Text (no HTML, Markdown, auto-link or additional I/O), graph/slot exactness, keyboard/a11y, zero/false/empty, semantic fallback. No incompatible surface mounting.
- M0R-007: comparison always fresh permitted GET, real Plan/Result/Presentation binding, no empty/fabricated Plan.
- M0R-008: distinguish data continuation from state operation feasibility; 512 reservations, idle/absolute expiry, response loss, explicit restart/resync, no auto replay. Atomic owner/view isolation and fence, no cross-request isolate memory assumption.
- REV-005/006/007/008/009, IR-001/002: validation before outbound I/O, exact hard conditions through displayed result; zero-row success separate from invalid results; request budget 15s, one Manifest, <=5 sequential reads, zero retries, decoded limits. Verify HTTP status/error/no-store and Origin/session/CSRF/authorization.
- M0-R07: external DNS/rebinding/egress/redirect and Domain auth before remote access; M2 second independent HTTPS Domain. No remote access in M1 initial transport.
- M0-R08 and IR-004: actual AI and held-out evaluation M2; measured baselines, Staging and Context/Plan cache M3; further cache/streaming M4, Action M5. No M1 performance or security certification claim.

M1-01 is an implementation start, not M1 completion. Evidence is recorded in the PR and subsequent stage reports.

Initial evidence: [M1-01 implementation start](m1-01-evidence.md). The owner approved the upstream component-ID correction (A2UI 1.0 unchanged); see [M1-01 follow-up evidence](m1-01-a2ui-001-evidence.md). Remaining runtime acceptance gates are still open.
