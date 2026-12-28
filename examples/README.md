# examples

架空のデータによるPoC例。

未実装。詳細契約は[仕様リポジトリ](https://github.com/NexGen-org/nexgen-specification)を参照。

独立したサンプルドメインのサービス実装・デプロイ・DBは別リポジトリで管理する。このディレクトリには契約例やテスト用フィクスチャのみを置く。候補: `nexgen-example-commerce`, `nexgen-example-real-estate`（未作成）。

- [Local Registry設定例](domain-registry.local.example.json)（合成Domain、実接続・資格情報なし）。正式Schema・fixtureは[仕様](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/domain)を参照。

EC/不動産の共通Resource/Query/Get例は[仕様側fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/resource/fixtures)が正本。Domain運営・サービス実装は独立（本repoへDomain DB/実サービスは追加しない）。

EC/不動産のIntent宣言・候補・解決結果・更新例は[仕様側Intent fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/intent/fixtures)が正本。実Domain、LLMや永続セッションは未構築。

EC/不動産・compare・continuationの[Plan/Result fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/plan/fixtures)が正本。実行環境・AI・Cacheは未構築。

[Presentation fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/presentation/fixtures)はEC/不動産の検証済みResultからlist/detail/compare、空結果・ページ継続を派生。実RendererやA2UI wire適合性を示すものではない。

[Event / Error / State fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/event/fixtures)は合成イベント/エラー/状態oracle。応答例は構造のみで実A2UI/HTTP適合性の証拠ではない。
