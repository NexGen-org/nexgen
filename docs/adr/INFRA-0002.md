# INFRA-0002: Hybrid Connectivity

- Status: Accepted
- Date: 2026-12-11

## Context
内部通信の効率と独立した外部ドメインとの相互運用性を両立する。

## Decision
同一基盤内の構成済みDomain WorkerにはService Bindings、外部ドメインにはHTTPSを利用する。Resource AdapterとTransportを分離する。接続先・経路は信頼された設定と検証済みDiscoveryから決定し、AIによる任意URL指定を許さない。内部通信でも最終認可を省略しない。経路障害時に無条件で公開経路へ切り替えない。外部HTTPS経路もPoCで検証する。

## Alternatives
Public APIのみ、Private Bindingのみ。

## Consequences
内部通信と外部相互運用を両立する。接続先検証、SSRF対策、認証情報の分離、経路ごとのテストが必要。

## Related
[INFRA-0001](INFRA-0001.md) / [Networking](../infrastructure/networking.md) / [ADR-0019](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0019-adapter-based-resource-access.md)

## Scope clarification (2026-12-11)
独立ドメインへの外部HTTPSを基本経路とする。Service Bindingsは同一基盤にあり双方が明示的に許可・設定できる場合のみの任意の最適化。ドメインのCloudflare利用は必須ではない。内部接続の検証は利用可能なテスト環境で行い、外部HTTPS相互運用を必須のPoC検証とする。
