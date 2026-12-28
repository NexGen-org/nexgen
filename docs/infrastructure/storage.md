# Storage & Cache Strategy

Status: Purpose Based Storage accepted (INFRA-0003); implementation details draft.

## Scope
Engineが所有するキャッシュ・実行状態のみを対象とする。ClientはUI・Navigation・Intentのローカル状態を管理し、DomainはResource・Account・Transactionおよび最終認可を管理する。DomainのDB、オブジェクトストレージ、バックアップ等は対象外。Engineが業務データの正本を保持する前提を置かない。

## Initial reference implementation

| Purpose | Default / candidate | Phase |
| --- | --- | --- |
| Domain Context Cache | Workers KV candidate | M3 (after uncached vertical slice) |
| Resource Cache | Workers KV candidate | M4 (only if justified by measurements) |
| Execution Plan Cache | Workers KV candidate | M3 (after uncached vertical slice) |
| Presentation Cache | Workers KV candidate | M4 (only if justified by measurements) |
| Transient Execution State | Request-local memory | Read-only PoC |
| Authoritative view verification state (not cache) | M1/M2 local synchronized short-lived memory; M3 coordinated atomic store if multi-instance (Durable Objects candidate) | Read-only PoC, see [Event / Error / State](../poc/event-state.md) |
| Durable, coordinated Engine state | Durable Objects candidate | Only if needed |
| Structured Engine-owned data | D1 candidate | Only if needed |
| Large Engine-owned objects | R2 candidate | Only if needed |
| Domain database / storage | Domain operator's choice | Out of scope |

導入順序・初期PoCの範囲は[最小PoC計画](../poc/plan.md)を正本とする。M0で再利用安全性の契約を定義し、M1/M2は非キャッシュ縦切りを優先する。M3でContext/Plan Cacheを検証し、Resource/Presentation CacheはM4の後続最適化で必要性を確認する。KVは公開・再利用が許可されたデータに限定する。公開範囲と再利用許可は別に扱い、Domainの鮮度・再利用条件が確認できない場合は再利用しない。4層は論理的に独立させるが、物理KV namespaceを4つ用意することは必須ではない。読み取りPoCで永続的なEngineセッションやD1、Durable Objects、R2を必須にしない。Workerのプロセス間・リクエスト間のメモリ保持を前提にしない。

## Cache layers

| Layer | Candidate content | Key / invalidation considerations |
| --- | --- | --- |
| Domain Context | Validated public manifest, schemas, semantics | Domain identity, context/schema revision |
| Resource | Cacheable public API result | Domain, resource ID, query, revision/freshness |
| Execution Plan | Validated reusable plan without user-specific data or capabilities | Normalized Intent, domain/context revision, planner/policy/model/tool versions |
| Presentation | Reusable validated UI IR or protocol output without private data | Relevant resource/plan revisions, component catalog, client capabilities, presentation/protocol versions, locale where relevant |

上記はキー設計の考慮事項であり、正式なキー形式ではない。TTLはデータ鮮度要件とドメインの許可に従って層別に定める。依存先の変更で互換性を失う派生キャッシュは無効化するか別バージョンのキーへ切り替える。安全に再利用できない場合はキャッシュを迂回する。古いContextやPlanを認可根拠として扱わない。具体値に依存するPlanとパラメータ化したPlanを区別し、後者の具体値も利用前に検証する。Intent・Context・Schema・Policy等への依存と失効時の再検証を契約化し、公開範囲、再利用条件、版の変更時に安全に確認できないキャッシュを使用しない（IR-003 / REV-002）。

## Consistency and trust
- Domainの認可は常に必須。Engine側のポリシー・認可・出力検証もキャッシュヒットで省略しない。
- 共有キャッシュに認証情報、個人情報、ユーザー固有の権限や承認トークンを保存しない。初期PoCは公開モックデータに限定する。
- Workers KVは結果整合性のため、認可・承認・取引・冪等性・原子的な競合制御の正本には使わない。
- 将来のActionではPrepare / Commit、期限、承認内容、認可、冪等性を再検証する。必要なEngine実行状態の永続化・競合制御方式は模擬操作の実装前に設計する。取引の正本はDomainに残る。
- キャッシュ障害は安全な読み取りに限り再取得・再計画で回復する。認可・整合性を検証できない場合は実行しない。
- ストレージ実装はEngine内の用途別インターフェースから分離し、Cloudflare固有のbindingを共通仕様に持ち込まない。

## Verification and pending
冷・温キャッシュを分け、層別のヒット率、LLM呼出回数、応答・描画時間、コストを計測する。ドメイン間混入、認可変更、バージョン更新、期限切れ、キャッシュ障害、破損データの試験を行う。具体的なTTL、キー形式、容量、削除・保持期間、binding、監視閾値は未確定。現時点で実装・プロビジョニング・実測は行っていない。

## References
- [INFRA-0003](../adr/INFRA-0003.md)
- [Infrastructure scope](scope.md)
- [ADR-0011: Layered Cache](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0011-layered-cache.md)
- [ADR-0024: Distributed State](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0024-distributed-state.md)
- [Cloudflare Workers KV: How KV works](https://developers.cloudflare.com/kv/concepts/how-kv-works/)
- [Cloudflare Durable Objects](https://developers.cloudflare.com/durable-objects/)
