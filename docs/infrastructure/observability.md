# Observability

Status: Hybrid Observability accepted (INFRA-0007); implementation details draft.

## Scope and approach
Engine、Web Client、NexGenが所有するストレージ・運用基盤を対象とする。外部Domain API・LLMへの呼び出しは境界で計測するが、相手側の内部処理・DB・ログは管理対象外。双方の合意がある場合のみ安全にトレース文脈を連携する。

```mermaid
flowchart TD
 C[Web Client] --> T[Common telemetry interface]
 E[Engine modules] --> T
 T --> N[Cloudflare native observability - initial]
 T --> O[Portable exporter candidate]
 O --> B[External observability backend - optional]
```

Logs、Metrics、Tracesを用途別に計装する。初期は基盤標準の監視を活用し、OpenTelemetryを外部連携・共通計装の候補とする。共通インターフェースの具体API、ランタイム対応、エクスポート方式、バックエンドは詳細設計で検証する。

## Instrumentation matrix

| Layer | Signals |
| --- | --- |
| Client | 初回有用表示、描画完了、Client CPU、UIエラー |
| Intent Resolver | 解決時間、結果、失敗理由の分類 |
| Domain Context | 取得時間、契約検証、Context Cache hit/miss |
| Resource Executor / Adapter | 外部API応答時間、タイムアウト、エラー分類、Resource Cache |
| Hybrid Planner | Plan生成時間、Plan Cache、LLM呼び出し有無・回数 |
| AI transport | 推論・通信時間、モデル識別子、入力・出力トークン、費用 |
| Validator | 検証時間、スキーマ・ポリシー違反の分類 |
| Presentation Builder / Adapter | UI IR・変換時間、サイズ、Presentation Cache |
| Action Gateway | 模擬操作の判定・結果、承認・拒否・冪等性の監査 |
| Infrastructure | リクエスト数、CPU時間、成功率、エラー、キャッシュ・監視費用 |

Action関連は後続の模擬操作段階から計装する。外部APIの時間はNexGenから観測可能な往復時間であり、相手先の内部処理時間を推定で断定しない。ClientとEngineの測定は相関ID等で関連付ける。並列・ストリーミング処理では単純な個別時間の合計を総応答時間と見なさない。

## Telemetry contract and data protection
- 構造化イベントの候補属性: trace/request ID、環境、実装・依存仕様のバージョン、処理段階、結果、エラー分類、所要時間。ID・ユーザー入力など高カーディナリティの値をメトリクスlabelに無制限に使用しない。
- Client提供のIDや外部トレース文脈は信頼せず検証する。外部へ送信する相関情報を必要最小限に限定し、認証・認可の根拠としない。
- Secrets、トークン、認証ヘッダ、個人情報、未加工のURL/query、不要な入力・出力本文を収集・転送しない。許可フィールド、出力前の除去、アクセス制御、環境分離を行う。
- 運用診断ログとセキュリティ・Action監査イベントを区別する。監査要件に必要なイベントは通常のサンプリングで失われないよう設計する。保護・保持・削除・アクセス手順は模擬Action段階までに具体化する。
- 診断テレメトリの送信は本処理を不要に阻害しない。監査記録必須の操作については記録不能時の安全な拒否・回復方針を別途定める。
- 計装量・sampling・保持期間・外部送信先を管理し、監視自体のCPU・通信・費用を測定する。

## Performance verification and alerting
旧HTML生成方式との比較は同一条件で行い、冷/温キャッシュ、初回有用表示、TTFB、描画完了、p50/p95、生成トークン、LLM呼び出し回数、Worker/Client CPU、費用を記録する。モデル・プロンプト・データ・設定のバージョンを追跡し、費用の推定値と実測値を区別する。初期はエラー率・遅延・外部依存障害・キャッシュ異常・AI費用・監査異常の可視化を目指す。SLOとアラート閾値はPoC実測・[Availability & Recovery](recovery.md)・[Cost Management](cost.md)の方針に基づき詳細設計で決定する。

## Pending
具体的な計装ライブラリ、トレース伝播形式、監視・監査バックエンド、メトリクス定義、収集率、保存期間、アクセス権限、通知先、ダッシュボード、SLOは未確定。クラウド設定・計装実装・実測・セキュリティテストは未実施。

## References
- [INFRA-0007](../adr/INFRA-0007.md)
- [Security & Secrets](security.md)
- [Storage & Cache Strategy](storage.md)
- [Environment Management](environments.md)
- [NexGen Roadmap](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/roadmap.md)
- [OpenTelemetry: What is OpenTelemetry?](https://opentelemetry.io/docs/what-is-opentelemetry/)
- [Cloudflare Workers Observability](https://developers.cloudflare.com/workers/observability/)
