# NexGen

Intent-Driven Web Architecture のリファレンス実装。TypeScript / pnpm workspace を用いたMonorepo。

- [仕様の正本・ADR](https://github.com/NexGen-org/nexgen-specification)
- [Architecture v0.1](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/architecture.md)

## 状態
M1-03 Default Browse縦切りの実装中（M1-02 Local Registry / Resource取得の受入済み）。M0詳細契約と独立レビューの設計処置は完了。Worker・本番Renderer・AI・認可の実装適合性は未検証。M0 Domain Manifest / RegistryおよびResource Contract / Semantics、Intent Contract / Intent Resolver、Execution Plan / Validation、Presentation IR / Presentation Generator、Event / Error Profile・State Synchronization初期契約は採用済み。M0完了判定はPASS。M1受入ゲートは未検証。

## 構成
- `apps/engine-worker`: Engineの実行境界
- `apps/web-client`: Web Renderer
- `packages/`: 論理責務別の実装
- `examples/`, `tests/`, `benchmarks/`: 契約例・テスト・PoC検証（独立したドメインサービスの運用は対象外）

## 開発
M1 LocalはNode.js 22（22.18以上）、pnpm 10.0.0、Docker Compose。詳細: [M1 Local実装方針](docs/poc/m1-local-implementation.md)。新規クラウド資産・資格情報は不要。

```sh
docker compose up --build -d
curl http://127.0.0.1:8787/healthz
docker compose down
```

現在はLocal readinessのみ。Remoteアクセスとイベント実行は未実装。契約取得・テスト: `sh scripts/checkout-contracts.sh`、`corepack pnpm install --frozen-lockfile`、`corepack pnpm typecheck`、`corepack pnpm test`。

新規構築方針：旧環境は廃止予定とし、旧Worker・KV・資格情報・PageContextを流用せず、新しいEngine/Client環境を構築する。旧リポジトリは比較・履歴用に保持する。実際の旧環境の停止・削除は未実施。

旧PoC: [data-transform](https://github.com/NexGen-org/nexgen-worker-data-transform)、[markup-generator](https://github.com/NexGen-org/nexgen-worker-markup-generator)。


### Dockerのみで開発・A2UI描画確認（Mac / Linux）

Node.js、pnpm、Pythonをホストに入れずに実行するための任意の開発用Composeです。Engineの通常起動は変更しません。ソースはホストで編集し、コンテナに読み取り専用で共有します。依存関係・固定契約・ビルド結果は個別のDocker Volumeに格納します。

リポジトリ直下で実行（読み取り専用のソースマウント内に、Volumeのマウント先を事前作成する）:

```sh
mkdir -p node_modules .contracts dist
docker compose -f compose.yaml -f compose.dev.yaml up -d --build dev
docker compose -f compose.yaml -f compose.dev.yaml exec dev bash
```

コンテナ内で初回セットアップ（仕様pinやlockfile更新時も実行）:

```sh
sh scripts/checkout-contracts.sh
corepack pnpm install --frozen-lockfile
corepack pnpm exec vite --config tests/spikes/vite.config.ts --host 0.0.0.0
```

ブラウザで `http://127.0.0.1:4173/` または `http://127.0.0.1:4173/?golden` を開く。M1-01は固定データのRenderer検証であり、Engineとの動的な接続はまだない。終了は Ctrl+C。

コンテナ内のテスト・ビルド（Vite終了後に実行）:

```sh
sh scripts/test-specification.sh
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm test:profile
corepack pnpm build
```

実ブラウザのPlaywright自動テストは既存のCIで検証する。開発イメージにはChromiumやそのOS依存ライブラリを含めないため、手動確認はホストブラウザを使用する。

停止・削除（既存Engineは維持、開発Volumeも保持）:

```sh
exit
docker compose -f compose.yaml -f compose.dev.yaml stop dev
```

以前のroot実行の開発コンテナで作成した `dev_node_modules` Volumeが残っていて Vite などが EACCES になる場合、開発コンテナだけを停止・削除して `docker volume rm nexgen-local_dev_node_modules` で再取得可能な依存関係Volumeだけを削除し、上記の起動とpnpm installを再実行する。Engine・契約Volume・ソースは削除しない。

開発用は非root実行、host loopbackのみ公開。開発時の依存取得・契約取得にはネットワークが必要で、ブリッジはegress隔離を保証しない。旧資格情報、クラウド、DB、実モデルは不要。Docker base imageはEngineと同じdigestに固定し、apt依存パッケージは個別pinしていない。開発コンテナはデプロイ対象外。

### M1-02 独立モックAPIのLocal確認（任意）

上記 dev コンテナで契約取得と依存インストールが完了してから、ホストの別ターミナルで実行:

```sh
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml up -d --build --wait mock
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml exec dev node --experimental-strip-types tests/examples/local-resource-smoke.ts
```

正常時は `"status": "ok"` と商品一覧、詳細、空結果、`"deniedReads": 0` を出力する。これは実HTTPによるResource境界の確認であり、Web Client / Engineイベントとの接続はまだない。モックは別コンテナで dev のネットワーク名前空間を共有し、127.0.0.1:8788 のみに待ち受ける。ホスト公開ポートなし。devブリッジは一般のegress隔離を保証しない。固定契約・Registry設定以外からの宛先選択は行わない。

終了時はモックだけ停止する（dev の再作成前にも停止する）:

```sh
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml rm -sf mock
```

実装状況・受入条件: [M1-02 evidence](docs/poc/m1-02-evidence.md)。

### M1-03 実データ描画プレビュー（開発検証）

M1-02のモックと開発コンテナが起動済みの状態で、リポジトリ直下から:

```sh
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml exec dev node --experimental-strip-types tests/examples/local-browse-smoke.ts --preview
```

Vite開発サーバを起動（既に起動している場合は設定変更後に再起動）して、`http://127.0.0.1:4173/?browse` を開く。宣言済みのdefault browseで取得した実HTTPデータの検証済み A2UI スナップショットを描画する。新しいデータを取得するにはコマンドを再実行・再読み込みする。既存 `/`、`/?golden` は固定Rendererプローブのまま。これは開発用の検証経路で、公開Event API・状態・操作をまだ実装していない。詳細: [M1-03 evidence](docs/poc/m1-03-evidence.md)。

### M1-03 Local Event接続（開発検証）

開発コンテナで契約・依存取得済みであることを確認し、ホストで以下を実行する。

```sh
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml up -d --build --wait event
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml exec dev node --experimental-strip-types tests/examples/local-event-smoke.ts
```

既存Viteを停止して再起動し、**http://localhost:4173/?live** を開く（この経路は localhost Origin 固定、127.0.0.1 ではない）。

```sh
docker compose -f compose.yaml -f compose.dev.yaml exec dev corepack pnpm exec vite --config tests/spikes/vite.config.ts --host 0.0.0.0
```

ブラウザから初回一覧を要求し、Engineが独立モックAPIを読み取り、検証済みA2UIを返す。「新しい一覧を取得」で明示的に新規viewを生成する。M1-04では検索・条件追加/削除・優先並び順変更が可能。詳細・比較も選択操作から実行可能。継続・再同期は非対応。従来の `?browse` は検証スナップショットのまま。Event Engineはdev名前空間のloopbackのみ、既存Engineの8787は変更なし。Local HTTPのセッションは本番認証ではない。dev再作成の前に event と mock を停止・削除する。

### M1-04 構造化検索・条件維持（開発検証）

同じ `?live` を開く。Manifestから得た検索項目（商品名・価格・在庫）と演算子を選択し、例として「商品価格 (JPY, 一括)」「以下」「100000」を入力して「新しい検索（条件を置き換える）」を押す。Laptop 14 / Laptop 15 の2件。優先並び順を商品価格・降順として「並び順を変更（条件を維持）」を押すと、Laptop 15 / Laptop 14 となり10万円以下の条件は維持される。100円以下の新しい検索は0件の正常応答。条件追加/削除も明示的な revision 付き更新。画面のフォームは限定された信頼済み Client shell であり、汎用フォーム・生成UI操作・自然言語入力は非対応。Eventプロセスを再起動すると状態が消えるため明示的に新しい一覧を取得する。

既存の開発コンテナを再構築する必要はない。コード更新後に Event Engine を再起動する:

```sh
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml restart event
docker compose -f compose.yaml -f compose.dev.yaml -f compose.resource.yaml exec dev node --experimental-strip-types tests/examples/local-event-smoke.ts
```

詳細: [M1-04 evidence](docs/poc/m1-04-evidence.md)。

### M1-04 詳細・比較（開発検証）

一覧/検索結果の「詳細・比較」で表示中のIDを1件選び「詳細を表示」、2〜5件選び「比較を表示」。Engineは選択したIDごとに新規GETし、検索条件を再検証してから、実効並び順を維持してA2UIへ変換する。選択順と描画順は区別し、個別取得Revisionも表示する。同一時点の一括取得ではない。詳細/比較からは「新しい一覧を取得」で明示的に新しいviewを開始する（元の一覧状態の復元は未対応）。

詳細: [M1-04 selection evidence](docs/poc/m1-04-selection-evidence.md)。

## 実装計画
- [Event / Error / State実装方針](docs/poc/event-state.md)
- [Presentation IR / Generator / A2UI実装方針](docs/poc/presentation.md)
- [Execution Plan / Validator / Executor実装方針](docs/poc/execution-plan.md)
- [Intent Resolver実装方針](docs/poc/intent-resolver.md)
- [Resource / Semantics / REST Adapter実装方針](docs/poc/resource-contract.md)
- [Domain Registry / Context Resolver実装方針](docs/poc/domain-registry.md)
- [Minimum PoC — Intent-Driven Rendering](docs/poc/plan.md)
- [Architecture review / 改善事項](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-architecture-review.md)

## インフラ設計
- [Infrastructure Architecture](docs/infrastructure/architecture.md)
- [Storage & Cache Strategy](docs/infrastructure/storage.md)
- [Security & Secrets](docs/infrastructure/security.md)
- [Environment Management](docs/infrastructure/environments.md)
- [IaC / CI/CD](docs/infrastructure/delivery.md)
- [Observability](docs/infrastructure/observability.md)
- [Availability & Recovery](docs/infrastructure/recovery.md)
- [Cost Management](docs/infrastructure/cost.md)
- [Infrastructure ADRs](docs/adr/README.md)

## 管理範囲
NexGenはEngine、Client、共通契約、Adapter、開発支援を提供する。各ドメインのAPI、業務ロジック、認可、DB、ホスティングはドメイン運営者の責務であり、このリファレンス実装の管理対象外。検証用ドメインも独立したリポジトリ・デプロイとして扱う。Cloudflare Service Bindingsは双方の運営者が明示的に設定できる場合の任意の最適化で、外部HTTPSを基本とする。

M0横断レビューP0改善・P1受入条件: [仕様正本](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-m0-contract-review-2026-12-28.md)。M1で新規実装、実HTTP/SDK/状態/セキュリティは未検証。旧環境は流用しない。


[M0詳細契約完了判定](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-m0-completion-2026-12-28.md)。M1 Local実装への移行可。実行時適合性は未検証。
