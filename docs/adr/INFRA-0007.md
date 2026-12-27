# INFRA-0007: Hybrid Observability

- Status: Accepted
- Date: 2026-12-27

## Context
旧PoCではAI生成・レンダリング速度・処理負荷が課題となった。NexGenはIntent、Resource、Plan、Presentation、Client描画の処理時間と障害を区別して観測する必要がある。Deployment IndependentとDomain Isolationを維持し、初期の運用負荷も抑えたい。

## Decision
Hybrid Observabilityを採用する。初期リファレンス実装ではCloudflareの標準監視を活用し、Engine/Clientの構造化ログ・メトリクス・トレースを共通計装インターフェースで管理する。OpenTelemetryをポータブルな計装・エクスポートの候補とし、必要に応じて外部監視バックエンドに接続する。具体的なSDK、Exporter、保存先は実行環境との互換性を検証して選定する。

NexGenの処理段階別の遅延・成功率・エラー、キャッシュ、AI呼び出し・トークン・コスト、Client描画、Actionの監査を計測する。外部Domainへの接続はNexGen側で観測するが、Domain内部の監視・DB・ログ収集は運営者の責務とする。分散トレースの連携は双方の合意と安全な相互運用に限る。

Secrets、認証情報、個人情報、不要なプロンプト・レスポンス本文をテレメトリに含めない。監査イベントと診断用テレメトリを区別し、監査要件を通常のサンプリングで損なわない。計装はアプリケーションの処理負荷・費用を考慮する。共通仕様に特定製品を強制しない。

## Alternatives
- A. Platform Native: 基盤標準の監視のみ。
- B. External Centralized: 初期から外部監視基盤に集約。

## Consequences
ボトルネック・障害の特定と旧PoCとの性能比較を容易にし、監視先の変更に備える。計装契約、サンプリング、保持期間、監査、費用、アラートの設計が必要になる。具体的なSLO、閾値、監視製品設定は未確定。監視環境の構築・計測・実装は未実施。

## Related
- [Observability](../infrastructure/observability.md)
- [INFRA-0003](INFRA-0003.md)
- [INFRA-0004](INFRA-0004.md)
- [INFRA-0005](INFRA-0005.md)
- [ADR-0017](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0017-security-trust.md)
