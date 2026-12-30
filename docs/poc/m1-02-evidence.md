# M1-02 — Local Registry and Resource read evidence (2026-12-30 JST)

Status: **IN PROGRESS**, first read-only slice; not a conformance, security or acceptance claim. Base `NexGen-org/nexgen@1fa84e695c10a0251a5b028e12ce90ee7cfcb96b`; normative specification `NexGen-org/nexgen-specification@bad0bf039fac18b1818445b48161695da1ac13ab`. The [accepted Local plan](m1-local-implementation.md) and [PoC plan](plan.md) remain unchanged. No ADR, A2UI profile, specification, Schema or Golden Fixture changes.

## Implemented

- Core domain Registry: strict pinned schema validator, bounded parsing, canonical identifiers/origins/paths, duplicate and disabled entry rejection, immutable snapshot. Registry authorization is separate from untrusted Manifest declarations.
- Manifest: independently checked restricted inline schema and semantic/intent declarations, references and defaults, effective operation intersections; reject unsupported or inconsistent definitions before resource I/O.
- Resource: typed query and get, exact record identifiers, strict result envelope and record validation, identity, predicate, stable sort and page checks; zero rows remain a success. Continuation is not enabled before validated state binding.
- Test-only Local read session: exact synthetic commerce domain and registry configuration mapped to loopback and a trusted test-server port; GET only, no external resolution, no redirects, no retries, bounded decoded response, per-request deadline and operation budget. No public Engine event entry or general private-network exception. This is not a production authorization or DNS proof.
- Independently running synthetic commerce REST mock is a spawned Node process with its own HTTP listener and independently implemented synthetic rows, filtering, ordering and page checks; Golden outputs are not replayed by the mock. Tests also validate existing commerce and real-estate contract fixtures and exercise actual HTTP rejection/failure paths, including no follow-up reads after failure.

## Verification

Local TypeScript and Biome checks passed; regular Vitest 110/110 and mandatory profile 1/1 passed. The new contract suite runs with the existing `pnpm test` command; `pnpm test:profile` preserves the mandatory A2UI gate. Local checks use Node 24.24.0; target Node 22 / Docker and clean pinned Git checkouts are CI gates, not claimed from the executor. Local fixture copies are connector-provided pinned contents. No new dependencies, CI workflow, cloud resources, credentials, DNS configuration or legacy reuse. Browser UI and health-only public Engine entry remain unchanged.

## Remaining acceptance work

- Confirm CI on the exact PR head, including clean pinned specification checkout, independent Python oracles and Node 22 / Compose checks.
- Confirm runnable Local configuration and trusted schema packaging outside the test harness; wire the limited, independently running mock into the Compose development workflow without published mock ports. Verify network boundaries; no internet/remote Domain transport.
- Connect Registry/Manifest/Resource checks to the actual event, Context, Intent and Plan/Result authorization chain in the vertical slice. Test absolute-end identity, old-context-independent new-target authorization, strict comparison and normative error mapping end to end before claiming those gates.
- Complete validated state/continuation, concurrency and explicit resync in the scheduled stages; do not auto-replay. Full E2E and M1 acceptance remain open. Public `/healthz` stays at M1-01.

## Follow-up: Compose integration and owner reproduction

The owner ran `corepack pnpm test` (3 files, 110 PASS including 72 Domain cases) and `corepack pnpm test:profile` (1 PASS, unchanged official Golden) in their Mac's dev container at the initial PR head. Both existing GitHub Actions workflows (M1 Local, Local dev container) also reported success for `98dcfbd594d944ef7c3137bcfa3402d7280984ac`.

This follow-up adds:
- Opt-in `compose.resource.yaml`: a separate mock container sharing only the dev service network namespace, fixed loopback listener 8788, no host port publication, read-only source and contract mounts, no capabilities and no new external connectivity. Dev bridge is not general egress isolation. Default Engine and Web Renderer unchanged.
- Explicit Local registry configuration and synchronous loading of contract schemas from the pinned Git object (not the mutable checked-out files or Domain payload). No network schema retrieval; exact pinned HEAD required. The mock checks contract checkout pins before startup.
- Runnable Local smoke from dev to the independent participant: price constraint and stable ordering, detail, zero results, typed rejection, no follow-up reads. No Engine event endpoint or plan authorization assertion.
- CI adds the Compose smoke and verifies no published mock ports and no reachability through the dev bridge interface. CI on this updated head is required before accepting the integration.

Executor follow-up checks: TypeScript, Biome, normal Vitest 110/110 and mandatory profile 1/1 pass. Real loopback HTTP smoke passed with an isolated synthetic Git checkout, including denial in staging and pinned-object reads despite a modified worktree schema; this test does not substitute for the official pinned Git checkout or actual Docker Compose execution. Docker CLI is unavailable in the executor. CI must prove those. The owner has not run the new Compose overlay yet. M1-03 onwards and full M1 acceptance remain open.
