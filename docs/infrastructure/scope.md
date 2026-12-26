# Infrastructure ownership and scope

Clarification of accepted INFRA-0001 and INFRA-0002, 2026-12-11.

NexGen is a deployment-independent architecture, not a hosting platform for participating domains. The project maintains specification, reference Engine/Client, adapters, and development aids. The operator of a reference deployment manages only its own Engine/Client infrastructure. Domain operators own their Manifest/Context, Resource and Action APIs, business logic, identity/authorization, databases, storage, and hosting. NexGen never requires direct database access or a particular domain runtime. Domain final authorization remains mandatory. Sample domains are separate deployments and repositories, not production dependencies or core apps. HTTPS is the normal interoperability path; optional service bindings require explicit configuration and agreement by both operators. No change to ADR-0018 or ADR-0019 is required.

[INFRA-0003](../adr/INFRA-0003.md) (accepted 2026-12-26) concerns only Engine-owned storage/cache, not domain databases. Purpose Based Storage selects by data purpose and consistency requirements; Workers KV is the initial candidate for public/derived cache. Durable Objects, D1 and R2 are optional candidates only if needed. See [Storage & Cache Strategy](storage.md). No cloud resources provisioned.

[INFRA-0004](../adr/INFRA-0004.md) (accepted 2026-12-26) applies Layered Trust Architecture to the reference Engine/Client and their integration boundaries. The Domain operator remains responsible for internal credentials, identity infrastructure, hosting and final authorization. See [Security & Secrets](security.md).
