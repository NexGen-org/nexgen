# Infrastructure Architecture — Reference PoC

Status: Modular Edge and Hybrid Connectivity accepted; detailed infrastructure draft.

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

## Network
HTTPS is the default for domain integration. Optional Service Bindings may be used when both operators explicitly configure and authorize them. No Cloudflare dependency for domains. See [networking](networking.md).

## Storage
Engine may use public/derived cache (KV candidate); no baseline D1 or domain DB binding. Additional Engine persistence requires a demonstrated use case. Storage selection and TTL remain pending INFRA-0003.

## Pending
Routing, endpoint authorization, cache bindings, environments, secrets, CI/CD and IaC, observability, budget, rollback and recovery. No cloud resources provisioned. Action isolation deferred to mock-action phase.

## Security
Validate destinations and responses; default deny; never log secrets. Legacy code contains API-key logging; remove and rotate potentially exposed credentials before reuse. No legacy deployment changes here.

## References
- [Scope](scope.md)
- [INFRA-0001](../adr/INFRA-0001.md)
- [INFRA-0002](../adr/INFRA-0002.md)
- [ADR-0018](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0018-deployment-independent.md)
