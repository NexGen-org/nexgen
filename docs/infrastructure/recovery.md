# Availability & Recovery

Status: Progressive Resilience accepted (INFRA-0008); implementation details draft.

## Scope
NexGenが管理するEngine、Client、ストレージ、設定、リリース、監視等を対象とする。外部Domainの内部インフラ・DB・業務取引の復旧はDomain運営者の責務。LLM Providerの内部復旧も提供者の責務。NexGenは依存先の障害を接続境界で検知し、安全に対処する。基盤標準の可用性機能を活用し、追加の冗長化は要件・実測に応じて検討する。

## Recovery policy

| Failure | Safe recovery |
| --- | --- |
| AI Provider | 対象Intent・契約に適合する検証済みPlan、実装済みの決定的ルール、安全なエラー |
| Domain API | 許容された読み取りの制限付き再試行、鮮度と認可を満たすキャッシュ、許可された部分結果 |
| Cache | 安全な再取得・再生成、検証できないキャッシュの破棄 |
| Presentation | 意味・必須条件を維持できる交渉済み基本コンポーネントへの縮退 |
| Client | 信頼された最小限のエラー・復旧UI |
| Authentication / Authorization / Consent | 対象操作を拒否。承認・認可・信頼境界を迂回しない |
| Action Commit | 結果不明は状態照会を優先し、冪等性とDomainの実行契約が保証する場合に限り再試行 |
| Release | 互換性・セキュリティを確認した成果物・設定への復旧、または安全な停止 |

AI障害時は全Intentを処理できるとは限らない。決定的なルールやPlan Cacheを再利用できる場合も、現在のResource、依存仕様、権限・ポリシーを検証する。部分結果や古いデータを返す場合は鮮度条件・依存関係・必須条件を満たし、不完全性・鮮度を明示する。重大操作の確認情報をキャッシュで代替しない。取引条件が変わった場合は再承認を要求する。

再試行・再計画・総実行時間・外部呼び出しには上限を設ける。安全な読み取りでは必要に応じてバックオフ、ジッター、負荷遮断を検討し、障害を波及させない。AIやClientが回復ポリシーを上書きできない。認可、接続先、整合性、監査要件を検証できない操作はFail Closedとする。初期PoCは公開モック読み取り、後続のActionは模擬操作のみ。

## Backup and restore

| Asset | Recovery approach |
| --- | --- |
| Engine / Client | Git、検証済みビルド成果物、構成の再展開 |
| Infrastructure configuration | バージョン管理された設定、必要な手動設定の記録 |
| Cache | 原則として安全に再取得・再生成、バージョン不整合の解消 |
| Engine-owned durable state | 導入前に整合性、バックアップ、復旧、RPO/RTOを定義 |
| Audit records | 必要な保持・耐久性・復旧・操作拒否方針を模擬Action導入前に定義 |
| Secrets | 安全な再発行・再設定、必要に応じ失効 |
| Domain databases and transactions | Independent domain operator |

リリース復旧ではコードだけでなく構成、依存仕様・Adapter、状態およびキャッシュの互換性を確認する。脆弱な旧バージョンへの無条件のロールバックは避け、互換性が維持できない場合は安全な停止・修正を選ぶ。永続状態を導入する場合、移行後の復旧可能性を事前検証する。

## Operational verification
障害検知・切り分けは[Observability](observability.md)に従う。AI/APIタイムアウト、キャッシュ障害、部分欠損、認可失敗、バージョン不整合、リリース障害、Commit応答喪失をモック等で検証する。読み取りの継続、安全な拒否、重複操作防止、復旧手順をテストする。初期は再構築手順と依存先別の回復方針を優先し、バックアップ・復旧訓練は永続状態の導入に合わせて追加する。

## Pending
SLO、SLI、RTO、RPO、タイムアウト・再試行上限、復旧判断・連絡先・運用手順、物理冗長化、保存先と保持期間は要件・PoC計測に基づき決定する。可用性・復旧目標は未検証であり、保証値ではない。実際の基盤構築・障害試験・復旧訓練は未実施。

## References
- [INFRA-0008](../adr/INFRA-0008.md)
- [ADR-0026: Policy Based Recovery](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0026-policy-based-recovery.md)
- [ADR-0013: Prepare / Commit](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0013-prepare-commit.md)
- [Storage & Cache Strategy](storage.md)
- [IaC / CI/CD](delivery.md)
- [Observability](observability.md)

## M0 Execution recovery contract
[Plan Policy](https://github.com/NexGen-org/nexgen-specification/blob/main/specification/v0.1/plan/policy.md)を参照。Policy Based Recoveryを維持し、初期読み取り経路ではfail fast、再試行/再計画0、部分結果を成功扱いしない。後続の安全な部分結果・再計画等は別契約と実測で判断。実装試験は未実施。
