# NexGen

Intent-Driven Web Architecture のリファレンス実装。TypeScript / pnpm workspace を用いたMonorepo。

- [仕様の正本・ADR](https://github.com/NexGen-org/nexgen-specification)
- [Architecture v0.1](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/architecture.md)

## 状態
初期スキャフォールドのみ。Worker・Renderer・AI・認可は未実装。詳細ワイヤ仕様は未確定。

## 構成
- `apps/engine-worker`: Engineの実行境界
- `apps/domain-worker`: Domain Interfaceの実行境界
- `apps/web-client`: Web Renderer
- `packages/`: 論理責務別の実装
- `examples/`, `tests/`, `benchmarks/`: PoC検証

## 開発
Node.js 22以降とpnpm 10を想定。`pnpm install`、`pnpm typecheck`。初期構成にはアプリ実行・デプロイ設定は含まれない。

旧PoC: [data-transform](https://github.com/NexGen-org/nexgen-worker-data-transform)、[markup-generator](https://github.com/NexGen-org/nexgen-worker-markup-generator)。

## インフラ設計
- [Infrastructure Architecture](docs/infrastructure/architecture.md)
- [Infrastructure ADRs](docs/adr/README.md)
