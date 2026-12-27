# INFRA-0009: Adaptive Cost Control

- Status: Accepted
- Date: 2026-12-28

## Context
NexGenではIntent、Plan、AIモデル、再試行、外部API、キャッシュの利用状況によって実行コストが変動する。インフラ利用料金の監視だけでは個別実行の費用・負荷を制御できない。初期PoCの費用を抑えながら、品質・安全性・可用性とのバランスを維持したい。

## Decision
Adaptive Cost Controlを採用する。Project、Environment、Request、Executionの各単位で予算・利用量・実行上限を管理する方針とする。初期はAI呼び出し回数、トークン、実行時間、再試行・外部呼び出しの上限、費用計測、Layered Cacheによる再利用を優先する。モデルの動的選択、ユーザー単位予算、高度な実行計画の費用最適化は必要時に追加する。

信頼されたEngineのポリシーが実行前・実行中に予算を評価し、必要に応じて安全で契約に適合する代替処理、制限付き縮退、実行停止を選択する。AI・Clientは費用上限を解除できない。コスト削減のために認可・承認・検証・必須条件・監査を省略しない。状態変更操作では結果不明時の状態照会と安全な復旧を優先し、予算超過を理由に操作を無条件で再試行しない。

NexGenが負担するインフラ、外部API、AI、監視、CI/CD、評価の費用を対象とし、Domain内部のインフラ費用・業務取引金額は管理対象外とする。実行予算と購入操作の承認金額は別のポリシーである。アプリケーション側の上限は事業者の請求上限を保証しない。利用量・請求との照合、アラート、並行実行時の予算競合制御を要件に応じて設計する。

## Alternatives
- A. Infrastructure Based: インフラ利用料金を中心に管理。
- B. Fixed Budget: 固定予算と実行上限を中心に管理。

## Consequences
初期の運用コストを抑え、キャッシュ・ルールベース処理・AI処理の比較と最適化を可能にする。計測・見積もり精度、価格改定、並行実行、失敗・再試行時の消費、品質・安全性を維持する必要がある。具体的な予算額、制限値、モデル選択・執行方法は未確定。実装・課金設定・費用の実測は未実施。

## Related
- [Cost Management](../infrastructure/cost.md)
- [INFRA-0007](INFRA-0007.md)
- [INFRA-0008](INFRA-0008.md)
- [ADR-0007: Hybrid Planner](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0007-hybrid-planner.md)
- [ADR-0011: Layered Cache](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0011-layered-cache.md)
