# Cost Management

Status: Adaptive Cost Control accepted (INFRA-0009); implementation details draft.

## Scope
NexGenリファレンス実装が負担するEngine、Client、ストレージ、外部API・AI利用、監視、CI/CD、Evaluationの費用を対象とする。Domain内部のインフラ・DB・運用費用はDomain運営者の責務。外部APIの利用料金をNexGenが負担する場合は対象に含める。購入等の業務取引金額・委譲予算とは別の管理とする。

## Budget layers

| Layer | Purpose |
| --- | --- |
| Project | 全体の運用予算、利用量・請求の照合 |
| Environment | Local/Staging/Production/Preview/Evaluation別の予算と権限 |
| Request | リクエスト単位の実行時間、呼び出し、推定費用の上限 |
| Execution | AIトークン、呼び出し・再試行回数、個別処理の制限 |

初期はRequest/Executionの決定的な上限とProject/Environment単位の利用量集計・アラートを優先する。グローバルな厳密予算執行が必要になった場合は、並行実行の予約・確定・解放を原子的に管理できる方式を選ぶ。結果整合性のキャッシュを厳密な予算残高の正本にしない。

## Cost-aware execution

```mermaid
flowchart TD
 I[Intent / candidate plan] --> P[Trusted cost policy and validation]
 P -->|Allowed| E[Bounded execution]
 P -->|Over budget| F[Validated lower-cost alternative]
 F -->|Allowed| E
 F -->|No safe alternative| S[Explicit budget-limit response]
 E --> U[Measure and account for usage]
 U -->|Continue only within policy| P
 U -->|Complete| R[Validated result]
```

- AI呼び出し前から予算・上限を確認する。AIがPlanを生成するための呼び出しにも上限を適用し、AI自身に予算変更権限を与えない。
- 安全に利用可能なDomain Context、Resource、Execution Plan、Presentationキャッシュまたは決定的ルールを優先し、AIが不要な処理ではAIを呼び出さない。キャッシュ再利用時も鮮度・認可・依存バージョンを検証する。
- AI生成・外部呼び出し・再試行・再計画には制限を設け、並列実行やストリーミング中も残りの実行予算を考慮する。停止までに発生した使用量や失敗分を計測する。
- 代替モデルや処理は契約、許容品質、データ保護、接続先ポリシーに適合している場合のみ選択する。安全に代替できない場合は明示的な制限エラーを返す。
- 重大操作の認可・承認・監査、Commit結果不明時の状態照会等の安全な復旧に必要な処理を省略しない。開始前に必要な処理予算を確保する方針とし、必要な確認ができない場合は新規操作を拒否する。PoCでは実取引を行わない。

## Cost signals

| Component | Measurement |
| --- | --- |
| Workers | リクエスト数、CPU時間 |
| KV / optional storage | 読み書き回数、保存量 |
| AI Provider | モデル別呼び出し数、入力・出力トークン、利用料金 |
| External API | 呼び出し数、NexGenが負担する利用料金 |
| Client delivery | 配信量・関連料金 |
| Observability | 収集・送信・保存量、費用 |
| CI/CD | 実行時間、関連費用 |
| Evaluation | 評価回数、AI・実行費用 |

[Observability](observability.md)と連携し、環境・実装・モデル・処理段階別に利用量を集計する。料金と使用量に基づく推定額と事業者の実請求を区別し、料金表の有効時点・通貨・集計期間を記録する。請求の遅延、並行リクエスト、キャンセル後の請求、固定料金等により推定額と実請求は一致しないことがある。アプリケーション側の上限や通知は請求額の保証ではない。事業者側の利用制限が適用可能かを別途確認する。

## Progressive introduction

| Feature | Phase |
| --- | --- |
| AI calls / token / execution-time limits | Initial |
| Bounded retries and external calls | Initial |
| Usage measurement and cost estimates | Initial |
| Layered cache and rule-based reuse | Initial |
| Environment-level spend alerting and reconciliation | Initial |
| Dynamic model selection | On demand |
| Per-user execution budget | On demand |
| Coordinated strict global budget enforcement | When required |
| Advanced cost-aware plan optimization | Future |

## Verification and pending
上限到達時、並行・再試行時、計測不能時、安全な代替経路がない場合、キャッシュ不整合、価格変更、未許可の予算変更をテストする。旧HTML生成方式との同条件比較で費用と品質・性能を評価する。予算額、具体的な制限値、使用量計測・価格更新方式、通知先、強制停止条件、永続化・競合制御は未確定。クラウド構築、課金設定、実測、テストは未実施。

## References
- [INFRA-0009](../adr/INFRA-0009.md)
- [ADR-0007: Hybrid Planner](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0007-hybrid-planner.md)
- [ADR-0011: Layered Cache](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0011-layered-cache.md)
- [Observability](observability.md)
- [Availability & Recovery](recovery.md)
- [Environment Management](environments.md)

## M0 Execution budget contract
[採用済みPlan Policy](https://github.com/NexGen-org/nexgen-specification/blob/main/specification/v0.1/plan/policy.md)に初期共通上限（リクエスト15秒、AI総1回、Resource最大5回・直列、入出力トークン4096/2048、再試行/再計画0、decoded Resource応答合計1MiB等）を定義した。実行環境別の実費・料金表・推定費用上限、provider側制限・計測/照合・実行時強制は未確定/未検証。性能目標と上限を区別し、公開前にアクセス/費用制限・新規資格情報を検証する。
