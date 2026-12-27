# Minimum PoC — Intent-Driven Rendering

Status: Planning baseline; contracts, implementation, deployment and measurements pending.

## 目的
独立ドメインがResourceと意味を提供し、EngineがIntentを解決して読み取りを計画・検証・実行し、管理されたWeb Clientが同一Resourceを複数のUIで表現できることを実証する。業務領域固有の固定ページをCoreに実装しない。A2UIは初期Presentation Adapterであり共通契約ではない。

Greenfieldで新規構築する。旧Worker・KV・資格情報・PageContextを流用しない。旧環境の廃止は独立した運用作業であり、本書によるクラウド資産の作成・削除は行わない。

## 実装範囲と管理範囲

| 初期読み取りPoCに含む | 後続・対象外 |
| --- | --- |
| 設定済みDomain Registry/Manifestと検証 | 任意Domainの自動Discovery |
| Domain Context、最小Schema/Semantics、読み取りREST Adapter | GraphQL/MCP、任意API/SQL/コード、ドメイン横断結合 |
| Default/Explicit Intent、既知イベントの決定的処理、必要時のAI計画 | 広範なImplicit推論・自律タスク連鎖 |
| 制限付き読み取り操作、Plan/Resource検証 | 状態変更・購入・実取引用資格情報 |
| 最小Presentation IR（list/detail/compare） | 任意コード拡張、動的Catalog交渉、追加Adapter |
| 管理Web Client、固定Catalog/Profile、A2UI Adapter | 第三者Clientの信頼認証、ネイティブモバイルアプリ |
| 基本構造化ログ・計測、時間/呼出/トークン上限、決定的テスト | 外部監視基盤、厳密な全体予算執行 |
| Cacheの境界、最初は非キャッシュ経路、後に公開Context/Plan Cacheで比較 | 初期縦切り前の4層すべての最適化・非公開Cache |
| Local→Staging、版管理した設定とCI | Production、常設Preview/Evaluation、追加IaC、マルチクラウド、不必要な永続基盤 |

NexGenのデプロイ対象はEngine WorkerとWeb Clientのみ。EC・不動産の独立モックDomainは相互運用の検証参加者であり、内部実装・データベース・ホスティングは対象外。契約fixtureやテストダブルはtests/examplesに配置できる。最初は1ドメインで縦切りを成立させ、次にCoreの業務固有変更を伴わずに2ドメイン目を登録する。読み取りPoC全体の終了条件は独立2ドメインとの相互運用。旧アプリケーションに依存しない。

## 処理フロー

```mermaid
flowchart TD
 U[Managed Web Client] --> I[Intent Resolver]
 D[Configured Domain Context] --> P[Hybrid Planner]
 I --> P
 P --> V[Plan Validator]
 V --> R[Read-only Resource Executor]
 R --> X[Independent REST domain]
 X --> R
 R --> B[Presentation Builder]
 I --> B
 B --> A[A2UI Adapter]
 A --> U
```

Plannerは許可済みResource ID・意味メタデータに基づく読み取り操作を提案するのみ。任意URLを決定せず、直接実行・権限付与もしない。既知のDefault Intent・構造化操作は可能な限り決定的処理を選ぶ。最初の縦切りはFake Plannerで決定的に検証できるが、PoC完了までに実モデルによる対応可能な自然言語Intentも検証する。業務データは検証済みResourceから取得し、AIに捏造させない。表示目的はExecution Planの操作と分離し、検証済み結果から表現する。

## マイルストーン

| Stage | 内容 | 完了証拠 |
| --- | --- | --- |
| M0 契約設計 | Manifest/Registryの信頼境界、Resource/Semantics、Intent、Execution Plan、Presentation IR、最低限のEvent/Error・互換プロファイル | 版管理Schema・fixture・拒否ケース・上限。REV-001/005〜009/010の該当P0事項を解決。 |
| M1 Local縦切り | 1モックDomain、Default/Search/Detail/Compare、Validator、Fake Planner、A2UI Adapter/Web Client | 読み取りE2Eが再現可能。状態変更なし、既知操作ではLLM不要。 |
| M2 AI・相互運用 | 制限付き実モデル呼び出し、2つ目の独立Domain、固定Catalog/Profile、契約試験 | 両Domainの自然言語Intent、同一Resourceの一覧・詳細・比較、2ドメイン目をCore変更なく接続。 |
| M3 Staging・計測 | 新規Engine/Client環境、アクセス・費用制限、構造化処理時間、公開Context/Plan Cache、異常系と性能比較 | HTTPS相互運用、安全で制限付きの障害処理、再現可能な評価結果、Cache有無の比較。公開前に有料推論のアクセス制御・隔離・上限・新規資格情報を確認。 |
| M4 後続最適化 | Resource/Presentation Cache、追加互換性、ストリーミング・差分・SEO | 別スコープ。実測で必要性を確認し鮮度・障害試験を行う。初期縦切りの必須条件ではない。 |
| M5 模擬Action | Action Gateway/Adapter、Identity/認可、Prepare/Commit/状態照会、Trusted UI、必要な耐久状態・監査 | REV-003等P2契約と重複/結果不明Commit試験。実決済・事前委譲なし。 |

Localで契約と実装を検証してからStagingを構築する。Staging公開は最低限のアクセス制御・隔離・費用制限を確認してから行う。具体的なendpoint、Schema field、Renderer版、費用/時間上限、評価閾値は詳細設計で決める。

## 読み取りPoCの合格条件
- [ ] 契約：独立2ドメインのHTTPS相互運用・検証済み契約例。2ドメイン目は設定/Adapterのマッピングで接続し、Coreに業務領域固有ロジックを追加しない。
- [ ] Intent：Defaultと既知の構造化操作は可能な限り決定的に処理。自然言語は固定評価データの期待Intent・必須条件で評価。未対応Intentを明示拒否する。
- [ ] Plan/実行：許可外操作、無効filter、未知Resource、任意endpoint、過大上限、Domain不一致、すべての状態変更要求を実行前に拒否する。
- [ ] Data/UI：同じResource集合から一覧・詳細・比較が派生し、価格、単位、識別子、必須制約を維持する。データの捏造なし。固定A2UI Catalogに適合し、不正UIは拒否または安全な代替表現とする。
- [ ] 状態・操作：既知のローカル操作にAIを不要とし、古い・未知イベント、不正データ、非互換バージョンを拒否または安全に再同期する。
- [ ] セキュリティ：公開合成/モックデータ限定、実Action資格情報なし、設定済みorigin・リダイレクト・応答量制限、秘密情報や不要入力のログ/AIへの流出なし。Stagingの推論アクセス制御・濫用/費用制限の検証記録。
- [ ] 復旧：タイムアウト/依存エラー、不正応答、AI障害、不正Planを制限付きで回復または明示エラーとする。危険な再試行なし。Cache有効時に鮮度/認可/互換性が安全に確認できないデータは再利用しない。
- [ ] 再現性：固定依存バージョン、lockfile、設定、単体・契約・E2E、モデル評価条件と結果を記録。
- [ ] 可観測性：各段階の処理時間、AI回数・トークン、成功/失敗、Cache挙動、推定費用を機密データなしで計測。事業者利用量との照合方法を記録。
- [ ] 性能比較：安全に再現可能な隔離旧HTML方式、A2UI直接生成、Hybrid Planner＋A2UI、Cache併用を同じデータ・表示品質・負荷条件で比較。冷/温・失敗、TTFB、初回有用表示、描画完了、CPU、トークン/回数、費用、意味妥当性を記録。比較不能な方式は理由を記録し、旧環境・資格情報の再利用や安全でない生成HTMLの公開を行わない。

現時点ですべて未検証。ロードマップ記載のキャッシュ済み1秒以内、未キャッシュ初回有用表示3秒以内は暫定目標であり保証値ではない。評価データ数、Intent成功率の閾値、負荷条件、評価環境、予算・SLOは計測前に合意・記録し、未達も評価結果に残す。

## 次の詳細設計
Domain Manifest/Registry・Resource Contract（信頼起点・読み取り操作）から開始し、続いてIntent/Plan、Presentation/Event/Error Profileを定義する。正式Schema・互換性契約は[仕様リポジトリ](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1)に置く。本書は既存ADRを置き換えない。

## 参照
- [横断レビュー](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-architecture-review.md)
- [Roadmap](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/roadmap.md)
- [Infrastructure Architecture](../infrastructure/architecture.md)
- [Environment Management](../infrastructure/environments.md)
- [Delivery](../infrastructure/delivery.md)
