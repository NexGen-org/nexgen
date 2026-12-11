# Infrastructure Architecture — PoC

Status: Deployment topology accepted; detailed infrastructure draft.

```mermaid
flowchart TD
 B[Browser] --> E[Cloudflare Edge]
 E --> W[Web Client static assets]
 B -->|HTTPS API| G[Engine Worker]
 G --> L[LLM API]
 G --> K[Public cache KV candidate]
 G --> D1[EC Domain Worker]
 G --> D2[Real Estate Domain Worker]
 D1 --> S1[EC database]
 D2 --> S2[Real Estate database]
```

## Boundaries
Engine modules stay in one deployment initially. Domain deployments and database ownership remain separate. The browser never receives LLM credentials. No real purchase or private resource access in the first read-only PoC.

## Pending decisions
Network routing and domain discovery; public versus internal connectivity; cache/storage bindings; environment isolation; secrets; CI/CD and IaC; observability and budgets; rollback and recovery. D1 and KV are candidates, not provisioned resources. Action execution isolation is deferred to mock-action phase.

## Security
Validate domain destinations and API responses; default deny; never log secrets. Legacy code contains API-key logging: remove and rotate potentially exposed credentials before reusing the environment. No legacy deployment changes in this decision.

## References
- [INFRA-0001](../adr/INFRA-0001.md)
- [Specification ADR-0018](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0018-deployment-independent.md)
- https://developers.cloudflare.com/workers/
