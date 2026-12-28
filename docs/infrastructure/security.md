# Security & Secrets

Status: Layered Trust Architecture accepted (INFRA-0004); implementation details draft.

## Scope and trust boundaries
Domainの内部インフラは独立した運営者の責務。NexGenはEngine/Clientおよび接続契約を管理し、AI出力、Client入力、外部Domainのデータを未検証の入力として扱う。Intent、Capability、認可、同意を区別する。

| Layer | Responsibility |
| --- | --- |
| Client | 入力・UIイベント、信頼された承認UI、認証状態の安全な取り扱い |
| Engine | 入力・出力の検証、ポリシー適用、最小権限、認可判断 |
| AI | 推論・計画の提案のみ。Secrets・直接のAction実行権限を与えない |
| Adapter | 接続先・契約・応答の検証、接続先別資格情報の使用 |
| Action | リスク分類、Prepare / Commit、承認・期限・冪等性・競合制御 |
| Infrastructure | Secrets、通信、実行・デプロイ境界、監査 |
| Domain | 業務データ、アカウント、取引、最終認可。NexGenの運用対象外 |

```mermaid
flowchart TD
 C[Client / Trusted UI] -->|Untrusted request| V[Engine validation and policy]
 V --> P[Planner / AI proposal]
 P -->|Untrusted plan| V
 V --> R[Resource Adapter]
 V -->|Later mock-action phase| A[Action Gateway]
 A --> X[Action Adapter]
 R -->|Authorized request| D[Independent Domain API]
 X -->|Authorized request| D
 S[Engine runtime secrets] -.-> R
 S -.-> X
 S -.-> M[LLM transport]
 P --> M
 M --> L[External LLM Provider]
```

図は論理責務を示し、物理プロセス・ネットワーク隔離を意味しない。初期Modular Edge構成では同一Worker内のモジュールは独立したセキュリティ境界ではない。別の実行環境・資格情報が必要な場合はINFRA-0001に従って分割を検討する。

## Security controls
- Default Deny、Least Privilege、Domain Isolation、Data Minimizationを適用する。AI生成の権限・接続先・取引条件をそのまま信用しない。
- 外部リソースやManifestを指示として実行しない。許可された操作・引数・スキーマ・送信先を決定的に検証する。プロンプト対策のみを認可境界としない。
- Clientは登録済みコンポーネントと許可されたイベントのみを扱う。任意コード・未検証HTML・危険なURLを実行させない。重大操作のTrusted UIはAIや拡張で変更できない。
- 外部HTTPSと明示的に許可されたService Bindingを利用する。送信先、資格情報の境界、リダイレクト、タイムアウト等は[Networking](networking.md)に従う。外部発見は安全性の検証前には有効化しない。
- 共有キャッシュや過去のPlanを認可の根拠にしない。[Storage & Cache](storage.md)に従う。
- 認可・必要な検証ができない場合は実行を拒否する。重大操作の承認・期限・内容・最終認可をCommit時に再検証する。実取引はPoC対象外。
- ログは監査に必要な識別子、判定、結果等に限定し、Secrets・認証ヘッダ・不要な個人情報・入力本文を記録しない。[Observability](observability.md)の収集・監査分離方針に従い、ログの保護、保存期間、アクセス権限は詳細設計で具体化する。

## Secrets management
初期Cloudflare Workers実装では、サーバー側の固定資格情報にWorkers Secrets bindingを第一候補とする。共通仕様はSecrets製品に依存しない。

| Secret type | Owner / exposure |
| --- | --- |
| LLM API credential | Engine operator; LLM transport only |
| Domain integration credential (when required) | Authorized Engine integration; scoped to domain/origin and permitted operations |
| Deployment credential | CI/CD or authorized operator; separate from runtime |
| User authentication credential (when supported) | Dedicated authentication flow; not a shared service credential |
| Domain internal credentials | Domain operator; never required by NexGen |

- 環境・用途・接続先ごとに権限・資格情報を分離する。サーバー側で許可した接続先と操作にのみ資格情報を付与する。別ドメインやAIへ転送しない。
- 秘密値をリポジトリ、平文のデプロイ設定、Client配信物、AI入力、キャッシュ、ログに含めない。ローカル開発用の秘密値ファイルはGit管理外とする。設定例はダミー値・変数名のみを持つ。
- 必要な資格情報が未設定の場合は対象機能を安全に停止する。発行・権限・失効・ローテーション・監査の手順を整備する。漏えいが疑われる資格情報は失効・再発行を検討し、影響を調査する。
- 旧環境は廃止予定であり、旧実装・旧資格情報を新環境へ流用しない。新環境用の資格情報を新規発行し、旧実装のAPIキー出力による露出可能性を調査する。影響が疑われる旧資格情報は速やかに失効し、必要な場合は交換する。旧環境の停止・削除だけでは資格情報の失効は完了しない。旧環境の実際の稼働・ログの公開範囲は未確認。本決定では旧実装や実際の資格情報の変更は行わない。

## PoC scope and verification
初期はallowlistで指定した公開モックResourceの読み取りのみ。Action Adapterを実操作に接続しない。模擬購入段階でTrusted UI、個別承認、冪等性、失効、期限、競合制御を検証する。境界テストには不正なAI出力、他ドメインへの資格情報送信、未許可操作、危険な接続先、不正UI、キャッシュ混入、ログ・Client bundleへのSecrets混入を含める。

[Event / Error / State](../poc/event-state.md)で同一originのセッション隔離、opaque handle、CSRF/Revision/予約を設計済み（ユーザー認証や認可の代替ではない）。認証プロトコル、トークン形式、資格情報の実物、CORS/CSP等の具体的な設定、環境・権限・WAF・レート制限・監査運用、物理隔離要件は詳細設計で決定する。セキュリティテスト、プロビジョニング、実装、旧サービスの変更は未実施。

## References
- [INFRA-0004](../adr/INFRA-0004.md)
- [ADR-0017: Security & Trust Principles](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0017-security-trust.md)
- [ADR-0016: Policy-Based Hybrid](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0016-policy-based-hybrid.md)
- [ADR-0014: Trusted UI](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0014-trusted-ui.md)
- [Cloudflare Workers Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
- [OWASP Secrets Management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- [OWASP LLM Prompt Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)
