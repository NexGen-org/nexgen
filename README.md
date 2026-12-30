# NexGen

Intent-Driven Web Architecture のリファレンス実装。TypeScript / pnpm workspace を用いたMonorepo。

- [仕様の正本・ADR](https://github.com/NexGen-org/nexgen-specification)
- [Architecture v0.1](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/architecture.md)

## 状態
M1-01 Local基盤の実装中。M0詳細契約と独立レビューの設計処置は完了。Worker・本番Renderer・AI・認可の実装適合性は未検証。M0 Domain Manifest / RegistryおよびResource Contract / Semantics、Intent Contract / Intent Resolver、Execution Plan / Validation、Presentation IR / Presentation Generator、Event / Error Profile・State Synchronization初期契約は採用済み。M0完了判定はPASS。M1受入ゲートは未検証。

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