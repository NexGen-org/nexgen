# Minimum PoC — Intent-Driven Rendering

Status: Planning baseline updated after independent review (2026-12-28 JST); contracts, implementation, deployment and measurements pending.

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
 I --> V
 V --> R[Read-only Resource Executor]
 R --> X[Independent REST domain]
 X --> R
 R --> Q[Result Validator]
 I --> Q
 Q --> B[Presentation Builder]
 I --> B
 B --> PV[Presentation Validator]
 PV --> A[A2UI Adapter]
 A --> U
```

Plannerは許可済みResource ID・意味メタデータに基づく読み取り操作を提案するのみ。任意URLを決定せず、直接実行・権限付与もしない。既知のDefault Intent・構造化操作は可能な限り決定的処理を選ぶ。最初の縦切りはFake Plannerで決定的に検証できるが、PoC完了までに実モデルによる対応可能な自然言語Intentも検証する。業務データは検証済みResourceから取得し、AIに捏造させない。Intentの必須制約と選好を区別し、Plan Validatorで必須条件の欠落・変更を拒否し、Result Validatorで取得結果の意味適合性を確認する。検証不能なら明示エラー、適合結果0件は正常。ValidatorはEngine内の論理責務であり別サービス化しない。表示目的はExecution Planの操作と分離し、検証済み結果から表現する。

## マイルストーン

| Stage | 内容 | 完了証拠 |
| --- | --- | --- |
| M0 契約設計 | Manifest/Registryの信頼境界・未信頼入力制限、Resource/Semantics、Intent必須制約、Execution Planと結果の検証、再利用条件、Presentation IR、最低限のEvent/Error・互換プロファイル | 版管理Schema・正常/拒否fixture・上限。REV-001/002/005〜009/010の該当P0事項を解決（IR-001/002/003）。 |
| M1 Local縦切り | 1モックDomain、Default/Search/Detail/Compare、Validator、Fake Planner、A2UI Adapter/Web Client | 読み取りE2Eが再現可能。業務データの状態変更なし、短寿命のEngine検証用状態のみ。既知操作ではLLM不要。 |
| M2 AI・相互運用 | 制限付き実モデル呼び出し、2つ目の独立Domain、固定Catalog/Profile、契約試験 | 両Domainの自然言語Intent、同一Resourceの一覧・詳細・比較、2ドメイン目をCoreの業務固有変更なく接続し、Adapter/宣言的設定の変更範囲と追加工数を記録（IR-004）。 |
| M3 Staging・計測 | 新規Engine/Client環境、アクセス・費用制限、構造化処理時間、公開かつ再利用許可済みContext/Plan Cache、失効・条件変更等の異常系と固定テンプレート＋RESTを含む性能・品質比較 | HTTPS相互運用、安全で制限付きの障害処理、再現可能な評価結果、Cache有無の比較。公開前に有料推論のアクセス制御・隔離・上限・新規資格情報を確認。 |
| M4 後続最適化 | Resource/Presentation Cache、追加互換性、ストリーミング・差分・SEO | 別スコープ。実測で必要性を確認し鮮度・障害試験を行う。初期縦切りの必須条件ではない。 |
| M5 模擬Action | Action Gateway/Adapter、Identity/認可、Prepare/Commit/状態照会、Trusted UI、必要な耐久状態・監査 | REV-003等P2契約と重複/結果不明Commit試験。実決済・事前委譲なし。 |

Localで契約と実装を検証してからStagingを構築する。Staging公開は最低限のアクセス制御・隔離・費用制限を確認してから行う。具体的なendpoint、Schema field、Renderer版、費用/時間上限、評価閾値は詳細設計で決める。

## 読み取りPoCの合格条件
- [ ] 契約：独立2ドメインのHTTPS相互運用・検証済み契約例。2ドメイン目は設定/Adapterのマッピングで接続し、Coreに業務領域固有ロジックを追加しない。
- [ ] Intent：Defaultと既知の構造化操作は可能な限り決定的に処理。自然言語は固定評価データの期待Intent・必須条件で評価。未対応Intentを明示拒否する。
- [ ] Plan/実行：許可外操作、無効filter、未知Resource、任意endpoint、過大上限、Domain不一致、すべての状態変更要求を実行前に拒否する。
- [ ] 意味検証（IR-001）：解決済みIntentの必須制約と選好を区別し、必須制約が欠落/変更されたPlan、価格上限や通貨・単位を満たさない取得結果を拒否する。検証不能は明示エラー、適合結果0件は正常。自然言語のIntent解決自体も期待Intentのfixtureで評価する。
- [ ] Data/UI：同じResource集合から一覧・詳細・比較が派生し、価格、単位、識別子、必須制約を維持する。データの捏造なし。固定A2UI Catalogに適合し、不正UIは拒否または安全な代替表現とする。
- [ ] 状態・操作：既知のローカル操作にAIを不要とし、古い・未知イベント、不正データ、非互換バージョンを拒否または安全に再同期する。
- [ ] セキュリティ：公開合成/モックデータ限定、実Action資格情報なし、設定済みorigin・リダイレクト・応答量制限、秘密情報や不要入力のログ/AIへの流出なし。Stagingの推論アクセス制御・濫用/費用制限の検証記録。
- [ ] Domain入力（IR-002）：許可済みDomainのManifest/Context/Schemaも未信頼として扱い、任意の外部Schema参照、巨大・異常な定義、未許可操作を拒否。サイズ・ネスト・参照・検証時間の上限を定め、文書内容が権限を付与しないことを試験する。
- [ ] 復旧：タイムアウト/依存エラー、不正応答、AI障害、不正Planを制限付きで回復または明示エラーとする。危険な再試行なし。Cache有効時に鮮度/認可/互換性が安全に確認できないデータは再利用しない。
- [ ] Cache（IR-003、M3導入時）：公開範囲と再利用許可を区別。Domainの鮮度・再利用条件を確認できなければ再利用しない。具体値依存Planとパラメータ化Planを区別し、Intent/Context/Schema/Policy等の依存関係とパラメータを検証。再利用条件・公開範囲・版変更、失効時の安全な拒否・再取得を試験する。
- [ ] 再現性：固定依存バージョン、lockfile、設定、単体・契約・E2E、モデル評価条件と結果を記録。
- [ ] 可観測性：各段階の処理時間、AI回数・トークン、成功/失敗、Cache挙動、推定費用を機密データなしで計測。事業者利用量との照合方法を記録。
- [ ] 性能比較（IR-004）：固定テンプレート＋REST、安全に再現可能な隔離旧HTML方式、A2UI直接生成、Hybrid Planner＋A2UI、Cache併用を同じデータ・表示品質・負荷条件で比較。冷/温・失敗、TTFB、初回有用表示、描画完了、CPU、トークン/回数、費用、意味妥当性を記録。比較不能な方式は理由を記録し、旧環境・資格情報の再利用や安全でない生成HTMLの公開を行わない。
- [ ] 拡張性（IR-004）：2ドメイン目の追加工数とCore/Adapter/宣言的設定の変更範囲、異なるIntentへの対応範囲を固定テンプレート＋RESTとも比較する。速度・費用・柔軟性・開発/保守工数・意味品質のトレードオフを評価し、従来型Webより常に高速であることを合格条件としない。

現時点ですべて未検証。ロードマップ記載のキャッシュ済み1秒以内、未キャッシュ初回有用表示3秒以内は暫定目標であり保証値ではない。評価データ数、Intent成功率の閾値、負荷条件、評価環境、予算・SLOは計測前に合意・記録し、未達も評価結果に残す。

## 次の詳細設計
[Domain Manifest/Registry初期契約](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/domain)を採用済み（外枠Schema・fixture、実装は未完了）。[Registry/Resolver実装方針](domain-registry.md)を参照。[Resource Contract / Semantics初期契約](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/resource)採用済み（EC/不動産offline fixture確認、実装は未完了）。[Resource実装方針](resource-contract.md)を参照。[Intent Contract / Intent Resolver初期契約](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/intent)採用済み（EC/不動産offline fixture、固定注釈・Revision更新確認、実AI・実装未検証）。[Intent Resolver実装方針](intent-resolver.md)を参照。[Execution Plan / Validation初期契約](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/plan)採用済み（offline Plan/Result・M3再利用境界fixture確認、実装未検証）。[実装方針](execution-plan.md)を参照。[Presentation IR / Presentation Generator初期契約](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/presentation)採用済み（offline fixture、固定A2UI 1.0 wire target、実SDK/Renderer未検証）。[実装方針](presentation.md)を参照。[Event / Error Profile・State Synchronization初期契約](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/event)採用済み（offline fixture、HTTP・状態・RFC 9457・固定Profile、実行時未検証）。[実装方針](event-state.md)を参照。M0独立レビューP0是正・再検証済み、M0契約設計完了。次はM1 Local縦切り。正式Schema・互換性契約は[仕様リポジトリ](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1)に置く。本書は既存ADRを置き換えない。

## 参照
- [独立レビュー（採用済み）](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-independent-review-2026-12-28.md)
- [横断レビュー](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-architecture-review.md)
- [Roadmap](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/roadmap.md)
- [Infrastructure Architecture](../infrastructure/architecture.md)
- [Environment Management](../infrastructure/environments.md)
- [Delivery](../infrastructure/delivery.md)


## M0横断レビュー後の受入条件
[処置一覧](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-m0-contract-review-2026-12-28.md)を正本とする。
- [ ] M1: A2UI 1.0 upstream schema/catalogの版・digestとReact SDK/lockfileを固定、実wire/renderer/graph/slot、trusted shellのInteraction Model/型厳密比較・default→explicit・Error mapping・HTTP/state競合を検証。
- [ ] M1/M2: 新規独立REST domain、同じidentity adapter、実HTTPと既知データ全体/ページ継続。外部接続前にDNS rebinding/egress/redirect/実接続先/認可の拒否を確認、不能ならremote禁止。
- [ ] M2: 実AI評価前にサポート範囲、hold-out資料、正答/誤受理/曖昧・未対応の分類、評価基準・予算を事前合意。実評価は未完了。
- [ ] M3: 比較プロトコル、品質・同一負荷、基準・計測方法を事前固定、固定テンプレート+REST含む冷温比較、キャッシュ鮮度/失効/安全性を検証。
旧環境・資格情報は使わない。M0 offline契約検証は実装合格の代替ではない。

追加独立レビューのM1受入ゲート: TextはMarkdown/自動リンク/HTML解釈なしの文字通り描画を実ブラウザで立証（記号・Unicode・空/0/false・アクセシビリティ）。比較はM1/M2で常に新規GET、Plan/Result binding必須。データ継続可否とstate容量/期限/応答消失を区別し、明示的再開/再同期を検証。独立レビューの設計上のP0は解決、runtime未検証。


## M0完了 / M1開始条件
[完了判定](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-m0-completion-2026-12-28.md)。M0R-001〜005はoffline契約検証で完了。M0R-006/007/008は最初のM1縦切りの受入ゲート（未検証）。Localは単一プロセス・同一originの短寿命state storeで開始し、任意Worker isolate間メモリ共有を仮定しない。固定goldenを実HTTP E2Eに転用し、型・ID・stale/create target・Error mappingの拒否試験を実装。認可、ネットワーク安全性、SDK/browser、実AI・性能・Cacheの各ゲートは未完了。旧環境の独立廃止/資格情報失効はREV-012。

## M1 owner decision (2026-12-30 JST)
[Accepted M1 Local implementation direction](m1-local-implementation.md): Docker Compose, Node.js/TypeScript, modular monolith, fixed contract/Golden-centered testing and vertical slice. Local-only minimum infrastructure. M1-01 in progress; no runtime acceptance or Staging provisioning claimed.

M1-A2UI-001: [approved correction and verification](m1-01-a2ui-001-evidence.md); current spec pin in config/contract-pins.json.
