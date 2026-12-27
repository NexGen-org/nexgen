# Infrastructure Architecture — Reference PoC

Status: Modular Edge, Hybrid Connectivity, Purpose Based Storage, Layered Trust Architecture, Hybrid Environment, Progressive IaC, Hybrid Observability, Progressive Resilience and Adaptive Cost Control accepted. All nine initial infrastructure ADRs are accepted; cross-cutting review is recorded; remediation, detailed infrastructure design and runtime validation remain pending.

```mermaid
flowchart TD
 B[Browser] --> W
 B -->|HTTPS| G
 subgraph N[NexGen reference deployment]
 W[Web Client static assets]
 G[Engine Worker]
 G --> K[Public derived cache - KV candidate]
 end
 subgraph X[Independent external services]
 L[LLM provider]
 D1[Example commerce domain API]
 D2[Example real estate domain API]
 end
 G -->|HTTPS| L
 G -->|HTTPS default| D1
 G -->|HTTPS default| D2
```

## Boundaries
Only Engine and Web Client are initial NexGen deployables. Domain APIs, data, authorization, business logic, databases and hosting belong to independent domain operators and are outside project infrastructure. Sample domains are separate repositories/deployments; names are proposed, not existing resources. NexGen accesses domains only via validated adapters/contracts. Browser never receives LLM credentials. Read-only public mock data first; actions are mock-only in a later phase.

## Greenfield deployment
The legacy deployment is planned for retirement; the v0.1 reference implementation is a new deployment, not an in-place migration. Do not reuse legacy Workers, KV namespaces, credentials, deployment settings or persisted PageContext. Use newly configured Engine/Client resources and synthetic or public test fixtures. Retain the legacy source repositories for history/comparison only. Before retiring legacy resources, verify ownership, dependencies, routes, required data retention and credential revocation; never delete independent Domain infrastructure or unrelated shared resources. The current status of the legacy deployment and the exact retirement inventory remain unverified. See [Roadmap](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/roadmap.md).

## Network
HTTPS is the default for domain integration. Optional Service Bindings may be used when both operators explicitly configure and authorize them. No Cloudflare dependency for domains. See [networking](networking.md).

## Storage
Purpose Based Storage is accepted. Workers KV is the initial candidate for public/derived cache; request-local Execution State avoids mandatory persistent sessions. Durable Objects, D1 and R2 are candidates only for demonstrated Engine-owned requirements. Domain databases are outside scope. Concrete TTLs, keys and bindings remain pending. See [Storage & Cache Strategy](storage.md).

## Environments
Hybrid Environment is accepted. Local and Staging are initial environments; Production is added at release. Preview and Evaluation are temporary and optional; evaluation can run as a CI job. Configuration, credentials, cache and permissions are isolated by environment. Domain environments remain independent. See [Environment Management](environments.md).

## Delivery
Progressive IaC is accepted. Versioned Wrangler configuration, pnpm and GitHub Actions are the initial approach; additional IaC is introduced when justified. Deterministic contract and security checks, optional preview/evaluation, Staging verification and approved releases support reproducibility. Domain delivery is independent. See [IaC / CI/CD](delivery.md).

## Observability
Hybrid Observability is accepted. Native platform monitoring and portable application instrumentation cover logs, metrics and traces; an external backend can be added as needed. Measure individual Engine stages and Client rendering while keeping Domain internal monitoring outside scope. See [Observability](observability.md).

## Availability & Recovery
Progressive Resilience is accepted. Use risk-based, bounded recovery, safe degradation and fail-closed authorization, with additional redundancy only when justified. Recover Engine/Client from versioned configuration and verified artifacts; rebuild eligible cache and define recovery requirements before adding durable Engine state. Domain recovery is independent. See [Availability & Recovery](recovery.md).

## Cost Management
Adaptive Cost Control is accepted. Apply bounded execution, cost-aware safe reuse and deterministic limits, and measure usage by environment and processing stage. Introduce more advanced budget enforcement and model selection only when needed. Domain internal costs are outside scope; actual provider bills are not guaranteed by application limits. See [Cost Management](cost.md).

## Minimum PoC
The [Minimum PoC plan](../poc/plan.md) limits the initial implementation to Local then Staging, public read-only mock resources, configured external domains, REST, a fixed A2UI profile and bounded AI execution. First prove an uncached end-to-end path; add Context/Plan caching for measurement, and introduce other optimizations only when justified. No production deployment or real actions in this phase. See [Architecture review](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-architecture-review.md).

## Pending
Review remediation and detailed contracts; routing, concrete endpoint authorization, cache bindings, physical environment configuration, secret bindings, concrete workflows and IaC configuration, concrete telemetry configuration, numerical budgets and limits, recovery targets and runbooks. No cloud resources provisioned. Action isolation deferred to mock-action phase.

## Security
Layered Trust Architecture is accepted. Client, Engine, AI, Adapter, Action and Infrastructure controls respect independent Domain authorization. AI proposals do not grant execution authority. Runtime secrets are scoped and kept out of Client assets, AI inputs, caches and logs. Logical module separation is not physical isolation. See [Security & Secrets](security.md). Legacy code contains API-key logging. Do not reuse legacy credentials; investigate possible exposure and revoke affected legacy credentials as part of retirement. No legacy deployment changes here.

## References
- [Scope](scope.md)
- [INFRA-0001](../adr/INFRA-0001.md)
- [INFRA-0002](../adr/INFRA-0002.md)
- [INFRA-0003](../adr/INFRA-0003.md)
- [INFRA-0004](../adr/INFRA-0004.md)
- [INFRA-0005](../adr/INFRA-0005.md)
- [INFRA-0006](../adr/INFRA-0006.md)
- [INFRA-0007](../adr/INFRA-0007.md)
- [INFRA-0008](../adr/INFRA-0008.md)
- [INFRA-0009](../adr/INFRA-0009.md)
- [ADR-0018](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0018-deployment-independent.md)
