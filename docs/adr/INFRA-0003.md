# INFRA-0003: Purpose Based Storage

- Status: Accepted
- Date: 2026-12-26

## Context
ADR-0011はDomain Context、Resource、Execution Plan、Presentationの独立したキャッシュを、ADR-0024は責務別の状態管理と可能な限りステートレスなEngineを定める。キャッシュと実行状態では寿命・所有者・整合性・機密性が異なる。ドメインのDB・業務データの正本はNexGenの管理対象外である。

## Decision
用途・所有者・整合性・機密性・寿命に基づくPurpose Based Storageを採用する。初期の読み取りPoCでは、公開・再利用可能な派生データのキャッシュ基盤としてWorkers KVを第一候補とし、Execution Stateはリクエスト内で処理する。永続化が必要な場合のみ、競合制御を要するEngine実行状態にはDurable Objects、構造化されたEngine管理データにはD1、大容量データにはR2を候補として評価する。これらは初期必須構成ではない。

キャッシュは層ごとに独立したキー・有効期限・無効化を持つ。ドメイン・バージョン・クライアント能力等の依存関係を考慮し、認可・機密性の制約を優先する。KVを認可、承認、取引、冪等性、競合制御の正本にしない。キャッシュを経由しても認可を省略しない。各ドメインのDB・ストレージ方式は指定せず、Resource / Action Adapterを通じてのみアクセスする。ストレージの具体実装はEngine内のインターフェースから分離する。

## Alternatives
- A. Unified Storage: 単一DBへの集約。
- B. KV First: KVを中心とする構成。

## Consequences
初期の運用負荷を抑え、AI生成・データ取得の再利用による遅延とコストの改善を検証できる。層別の無効化、キャッシュの安全性、障害時の挙動、追加ストレージの選定・運用は必要になる。正確なTTL、キー形式、整合性契約、物理バインディングは詳細設計・PoCで決定する。現時点でクラウドリソースの作成や実装は行っていない。

## Related
- [Storage & Cache Strategy](../infrastructure/storage.md)
- [Infrastructure scope](../infrastructure/scope.md)
- [ADR-0011](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0011-layered-cache.md)
- [ADR-0024](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0024-distributed-state.md)
