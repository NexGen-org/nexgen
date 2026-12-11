# Network Architecture

Status: Connectivity strategy accepted; detailed implementation draft.

```mermaid
flowchart TD
 B[Browser] -->|HTTPS| E[Engine Worker]
 E --> T[Transport selection]
 T -->|Service binding| I[Internal domain]
 T -->|HTTPS| X[External domain]
 E -->|HTTPS| L[LLM provider]
 I --> D[Domain-owned DB]
```

## Boundaries
- Internal binding names and destinations are configured by trusted deployment settings; never selected from arbitrary AI strings.
- External HTTPS destinations must be authorized and validated; reject unsafe addresses, validate redirects or disable them, isolate credentials by origin, and bound timeouts and response size. DNS rebinding and platform egress restrictions require explicit verification before arbitrary external discovery is enabled.
- Initial PoC uses configured allowlisted external origins and public mock data. General external discovery remains pending security validation.
- Domain authorization is mandatory regardless of transport. No automatic downgrade from private to public connectivity.
- Test both service binding and HTTPS paths, including rejected destinations, credential leakage, timeout and malformed response cases.

## Pending
Concrete routes, hostnames, account configuration, authentication contracts, egress controls and deployment tests. No infrastructure is provisioned by this document.

## References
- https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/
- https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html
