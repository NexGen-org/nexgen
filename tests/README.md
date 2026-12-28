# tests

統合・認可・ドメイン分離のテスト。

未実装。詳細契約は[仕様リポジトリ](https://github.com/NexGen-org/nexgen-specification)を参照。

M1: [Manifest/Registryの正常・拒否fixtureとruntime acceptance matrix](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/domain/fixtures)を仕様コミット固定で利用する。構造Schemaの確認とResolver/Adapter/ネットワーク実行試験を区別する（後者は未実装）。

M1/M2: [Resource / Semantics fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/resource/fixtures)を仕様コミット固定で利用する。オフラインの2 Domain合成データと実装・独立HTTPS相互運用を区別し、Intent必須条件検証、Source/Adapter/Registry・ページング・結果検証・UI意味整合を実装レベルで確認する。

M1/M2: [Intent fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/intent/fixtures)を仕様コミット固定で利用。構造・意味・固定自然言語期待値・Revision更新と実モデルの意味完全性、安全な状態/認可、Plan/Result/UIを別個に検証する。実AI評価は未実施。

M1/M2: [Plan/Result fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/plan/fixtures)を仕様コミット固定で利用。候補拒否とI/O禁止、現行認可・Context/予算、独立Result検証、ページ継続、不正UI伝播の拒否を実行試験する。M3の再利用境界fixtureは実際のcache hit/失効・再検証とは区別する。

M1/M2: [Presentation fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/presentation/fixtures)を仕様コミット固定で利用する。意味保持・拒否・fallback・exact formattingのoffline testと、固定A2UI wire/Catalog/Renderer、ブラウザアクセシビリティ、状態/イベント、独立2 Domainの実行試験を区別する。後者は未実装。

M1/M2/M3: [Event / Error / State fixture](https://github.com/NexGen-org/nexgen-specification/tree/main/specification/v0.1/event/fixtures)を仕様コミット固定で利用。offline oracleとHTTP・所有者隔離・CSRF・競合予約/lease・再送/応答消失・TTL/容量・継続・実Renderer/複数instance検証を区別する。実行時未実装。

## M0 review amendment
M0 integrated offline fixture is in the specification repository, run alongside all six contract suites. M1/M2/M3 runtime acceptance gates are open.
[Review disposition](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-m0-contract-review-2026-12-28.md).


M0R-001〜005 closure: fixed golden, six per-contract validators, integration verify.py, review_regressions.py, typed_gate_probes.py; see [specification final disposition](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/reviews/v0.1-m0-completion-2026-12-28.md). M1 builds actual endpoint/browser/E2E tests from same fixtures, not just copied expected output; M0R-006/007/008 gates remain open.