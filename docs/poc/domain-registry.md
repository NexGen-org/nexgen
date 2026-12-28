# Domain Registry / Context Resolver — M0 reference implementation plan

Status: Accepted design direction; runtime unimplemented. The [common contract](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/domain) (including Schemas and fixtures) is authoritative. Do not duplicate the normative schemas here. Greenfield; no legacy PageContext, KV, credentials, Worker, or settings.

## Ownership and layout
- Registry configuration is owned by Engine operator, versioned and separately approved per Local/Staging; config examples live in examples/. No DB/registry API/central registry service.
- Engine Worker orchestrates resolution as a logical module. Core defines protocol-independent Context interface and deterministic validation responsibilities. REST Adapter owns trusted path mapping and final allowed destination checks. Exact package boundaries/file names follow existing workspace and are decided in M1; no separate service is required.
- Only Registry can grant connection/operation permissions within Engine policy. Manifest is untrusted data. Domain retains final authorization and hosting; independent mock Domains are not deployed by this monorepo.
- DNS identity is not network target; Registry explicitly maps origin/manifest path/read route. Local example uses reserved example.com and injected deterministic transport, no actual fetch. Staging uses only independently operated, approved HTTPS endpoints after network/egress checks; do not copy Local mock transport or allow credentials. No actual domain registration or resources provisioned.

## M1 work order
1. Pin the common specification commit and consume the versioned JSON Schemas/contract cases in CI; no runtime remote schema resolution. Validate trusted config on load (environment, origin/path canonicalization, duplicate IDs/operation keys, exact allowedOrigins).
2. Add injectable Manifest fetcher: exact registry URL, GET only, 200 JSON/UTF-8, reject redirects, bounded decoded stream, timeout and zero retries. Untrusted client supplies Domain ID only. Verify actual DNS/destination safety on selected Worker platform; unresolved enforcement blocks remote access, not bypassed by an allowlist. Local deterministic double cannot be selected in Staging by request.
3. Implement bounded parser/validator and semantic reference/identity/version/permission checks per spec. Resolve opaque definitions only using the adopted Resource/Semantics and Intent contracts; unknown definitions fail closed. Construct immutable Context with versions/digest, capability intersection and minimized Planner projection. Keep secrets/raw manifest/route authority out of AI.
4. Execute from vetted REST mapping only, recheck current Registry/Policy and snapshot, preserve domain-side auth. Resource query/get validation and result checks follow the accepted [Resource Contract](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/resource). No Action, private data, cross-domain query, dynamic catalog/theme or arbitrary Discovery.
5. Deterministic tests from specification fixture matrix including negative outbound I/O assertions; source version and environment config recorded. Evaluate two independent domains and log Adapter/config/Core change surface in M2. Add Context/Plan cache in M3 only after uncached flow, using permission/freshness/version revalidation.
6. Stage access and cost controls per INFRA-0004/0009 before public paid AI exposure. Record measured Worker CPU/memory/timeout and DNS/egress verification. Configuration revisions and deployment convergence must be evaluated; not an immediate global revocation guarantee.

## Evidence
M0 structural fixture sanity was checked in the specification repository. No resolver/adapter/runtime/security tests, actual API integration, deploy, or PoC completion claimed. REV-005/IR-002 contract portions are defined; corresponding M1/M2 tests remain pending; REV-006/009 plus REV-002/IR-003 retain remaining work.
