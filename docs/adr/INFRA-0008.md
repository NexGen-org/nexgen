# INFRA-0008: Progressive Resilience

- Status: Accepted
- Date: 2026-12-28

## Context
Engine、Client、LLM、外部Domain、Cacheには異なる障害特性・信頼境界がある。初期PoCから全面的に冗長化するのではなく、ADR-0026のPolicy Based Recoveryをインフラと運用に適用したい。

## Decision
Progressive Resilienceを採用する。初期は基盤の可用性機能を利用し、依存関係・処理の重要度・リスクに応じた制限付き再試行、検証済みの代替経路、部分結果、安全な縮退、状態照会、拒否を適用する。可用性のために認可・承認・検証を省略しない。AIはRecovery Policyを変更できない。実測や要件に応じて物理分離、冗長化、追加監視・復旧基盤を導入し、初期からマルチクラウドを要求しない。

EngineとClientはバージョン管理された構成・検証済み成果物から再構築し、再生成可能なキャッシュは安全に再取得する。Engine固有の永続状態・監査記録を導入する前に整合性、バックアップ、復旧、障害時の拒否・照会方針を定義する。Domainの業務データと最終認可・復旧はDomain運営者の責務であり、NexGenはDomain内部の冗長化やバックアップを管理しない。

## Alternatives
- A. Platform Managed: 基盤の可用性・復旧機能を中心とする。
- B. Full Redundancy: 初期から全面的に冗長化する。

## Consequences
安全な機能継続と低い初期運用負荷を両立する。復旧契約、障害注入試験、依存先ごとのタイムアウト、再試行予算、キャッシュ鮮度、互換性のあるリリース復旧・運用手順が必要になる。SLO・RTO・RPO等の数値は未確定。実装・障害試験・復旧検証は未実施。

## Related
- [Availability & Recovery](../infrastructure/recovery.md)
- [INFRA-0003](INFRA-0003.md)
- [INFRA-0006](INFRA-0006.md)
- [INFRA-0007](INFRA-0007.md)
- [ADR-0026: Policy Based Recovery](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0026-policy-based-recovery.md)
