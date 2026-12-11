# Infrastructure ownership and scope

Clarification of accepted INFRA-0001 and INFRA-0002, 2026-12-11.

NexGen is a deployment-independent architecture, not a hosting platform for participating domains. The project maintains specification, reference Engine/Client, adapters, and development aids. The operator of a reference deployment manages only its own Engine/Client infrastructure. Domain operators own their Manifest/Context, Resource and Action APIs, business logic, identity/authorization, databases, storage, and hosting. NexGen never requires direct database access or a particular domain runtime. Domain final authorization remains mandatory. Sample domains are separate deployments and repositories, not production dependencies or core apps. HTTPS is the normal interoperability path; optional service bindings require explicit configuration and agreement by both operators. No change to ADR-0018 or ADR-0019 is required.

INFRA-0003 (pending) concerns only Engine-owned storage/cache, not domain databases. KV is a candidate for public/derived cache; D1 is not a baseline requirement. No cloud resources provisioned.
