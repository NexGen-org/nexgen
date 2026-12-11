# INFRA-0001: Modular Edge Architecture

- Status: Accepted
- Date: 2026-12-11

## Context
PoCでドメイン独立性を検証しつつ、運用と通信の複雑さを抑える。

## Decision
Cloudflare Workersを初期実行基盤とし、Engine Worker、独立したEC・不動産Domain Worker、Web Clientの配信境界を設ける。Engine内部の論理責務はパッケージで分離する。物理分割は負荷、権限、障害分離等の必要性に応じる。読み取りPoCを先行し、Actionは後続の模擬取引のみとする。仕様はDeployment Independentを維持する。

## Alternatives
単一Worker、責務ごとのMicroservices。

## Consequences
初期運用を簡素化しながら独立ドメインを検証できる。共有Engineの負荷と信頼境界の監視が必要。詳細ネットワーク、環境、ストレージ、IaC、予算は別途設計する。

## Related
[Infrastructure Architecture](../infrastructure/architecture.md) / [ADR-0018](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0018-deployment-independent.md)

## Scope clarification (2026-12-11)
[INFRA-0001の補足](../infrastructure/scope.md)に従い、EC・不動産Domain Workerは独立した検証サービスの例でありNexGenの管理対象・必須デプロイではない。NexGenの初期デプロイはEngineとWeb Clientに限定する。ドメインの基盤・DBは指定しない。Modular Edgeの採用判断は維持する。
