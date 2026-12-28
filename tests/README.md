# tests

統合・認可・ドメイン分離のテスト。

未実装。詳細契約は[仕様リポジトリ](https://github.com/NexGen-org/nexgen-specification)を参照。

M1: [Manifest/Registryの正常・拒否fixtureとruntime acceptance matrix](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/domain/fixtures)を仕様コミット固定で利用する。構造Schemaの確認とResolver/Adapter/ネットワーク実行試験を区別する（後者は未実装）。

M1/M2: [Resource / Semantics fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/resource/fixtures)を仕様コミット固定で利用する。オフラインの2 Domain合成データと実装・独立HTTPS相互運用を区別し、Intent必須条件検証、Source/Adapter/Registry・ページング・結果検証・UI意味整合を実装レベルで確認する。

M1/M2: [Intent fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/intent/fixtures)を仕様コミット固定で利用。構造・意味・固定自然言語期待値・Revision更新と実モデルの意味完全性、安全な状態/認可、Plan/Result/UIを別個に検証する。実AI評価は未実施。
