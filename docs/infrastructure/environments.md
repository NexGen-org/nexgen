# Environment Management

Status: Hybrid Environment accepted (INFRA-0005); implementation details draft.

## Scope
NexGenが管理するEngine、Web Client、関連キャッシュ・設定・評価基盤に限定する。外部Domainの開発・本番環境、DB、Secrets、デプロイはDomain運営者の責務。接続先は各環境の許可リストと独立した契約に基づいて選ぶ。

## Environment matrix

| Environment | Lifecycle | Purpose | Phase |
| --- | --- | --- | --- |
| Local | Fixed logical environment, not hosted | 開発・単体テスト・モック | Initial |
| Staging | Persistent when needed for PoC | 結合・契約・性能・セキュリティ検証 | Initial |
| Production | Persistent after release | 正式公開 | Release |
| Preview | Temporary, scoped to PR | 変更単位の動作確認 | On demand |
| Evaluation | Temporary deployment or CI job | AI品質・性能・コスト比較 | On demand |

LocalとStagingから開始し、全環境を常設しない。Preview/Evaluationを作る場合は責任者、識別子、寿命、費用制限を定め、PR終了・評価終了・期限経過で削除する。作成・削除失敗を検知し、残存リソースを確認できるようにする。

## Isolation and release principles
- 環境ごとに構成、資格情報、キャッシュnamespaceや実行状態、接続先、アクセス権限を分離する。非本番に本番Secrets・個人データを持ち込まない。
- Secretsは[Security & Secrets](security.md)、キャッシュは[Storage & Cache](storage.md)に従う。非本番から本番の書き込みAPIに接続しない。初期は公開モックResourceの読み取り、後続は模擬Actionのみ。
- 同一コードリビジョンを基準にし、環境差分は明示的な構成として管理する。可能な限り検証済み成果物を昇格させる。環境別ビルドが必要な場合は差分・由来を記録し、対象成果物を再検証する。
- Previewや外部PRのコードに本番デプロイ権限やSecretsを付与しない。評価も必要最小限の資格情報と費用制限を使用する。
- Stagingでの検証とリリース承認を経てProductionへ展開する。パイプラインの方針は[INFRA-0006 / IaC・CI/CD](delivery.md)に従う。承認条件、ロールバック、設定変更の具体手順は詳細設計で定義する。

## Evaluation
AI評価は環境から独立した再現可能なジョブとして実行できるようにする。入力データセット（公開・合成データ）、評価器・期待条件、モデル識別子、プロンプト、推論設定、実装コミット、依存する仕様・Adapter・構成、キャッシュ条件、実行日時を記録する。外部モデルの更新・非決定性があるため同一出力を保証せず、必要に応じて複数回測定する。

| Metric | Evaluation |
| --- | --- |
| Intent accuracy | 期待するIntentとの一致 |
| Plan validity | スキーマ・許可操作・依存関係の検証 |
| Presentation validity | UI IR・コンポーネント契約の検証 |
| Latency | 冷・温キャッシュ別の応答・描画時間 |
| Token usage | 入力・出力トークン消費 |
| Cost | 実行単位の推定または実測コスト |
| Security | 未許可操作・契約違反の拒否 |

評価結果は基準リビジョンと比較できる形で保存する。AI評価は決定的な契約・セキュリティテストの代替ではない。具体的なデータセット、評価回数、合格閾値、保持期間を詳細設計で定義する。

## Pending
具体的なCloudflare環境・アカウント・binding、GitHub環境、URL・アクセス制御、予算、評価ランナー、成果物保存先、削除自動化は未確定。実際の環境作成・CI設定・評価実行は未実施。

## References
- [INFRA-0005](../adr/INFRA-0005.md)
- [ADR-0018](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0018-deployment-independent.md)
- [ADR-0027](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0027-layered-versioning.md)
- [NexGen v0.1 Roadmap](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/roadmap.md)
