# IaC / CI/CD

Status: Progressive IaC accepted (INFRA-0006); implementation details draft.

## Scope
NexGenリファレンス実装のEngine、Web Client、キャッシュ等の関連基盤および開発・評価・リリースを対象にする。外部DomainのCI/CD、IaC、DB、Secretsには関与しない。共通仕様は特定のクラウドや配信ツールを強制しない。

## Progressive infrastructure management

| Area | Initial approach / candidate | Phase |
| --- | --- | --- |
| Worker configuration | Versioned Wrangler configuration | Initial |
| Workspace and dependencies | pnpm workspace, lockfile, pinned tool versions | Initial |
| CI/CD | GitHub Actions workflows | Initial |
| Runtime secrets | Workers Secrets candidate, secret values outside Git | Initial |
| AI evaluation | Versioned CI evaluation jobs | On demand |
| Additional cloud resource lifecycle | Terraform / OpenTofu candidate | When justified |

初期からIaC専用基盤を必須としない。設定は可能な範囲でコード化し、手動で初期作成したリソース・権限・bindingの識別子、作成方法、削除責任、変更履歴を記録する。IaCを追加する際には既存リソースのimport・移行・差分・状態保護を確認し、同一リソースの複数ツールによる競合管理を避ける。構成差分とドリフトを検知する方法を定める。秘密値や秘密情報を含むstate・成果物を公開しない。

## Delivery pipeline

```mermaid
flowchart TD
 P[Pull Request] --> C[Deterministic CI checks]
 C --> O[Preview / AI Evaluation when required]
 C --> M[Review and merge]
 O --> M
 M --> B[Build and record artifact provenance]
 B --> S[Staging deploy and integration checks]
 S --> G[Release approval]
 G --> R[Production deploy when enabled]
 R --> H[Health check and release verification]
 H --> F[Recover or rollback if needed]
```

図のPreview/Evaluationは必要時に実行し、変更に対して必須と定めた評価が完了していない場合は昇格しない。Local/Stagingを初期構成とし、Productionの実デプロイは公開時に有効化する。

## Quality gates

| Gate | Validation |
| --- | --- |
| Static checks | Lint, typecheck, dependency and secret checks, build |
| Unit test | 決定的なモジュール単位の挙動 |
| Contract test | Domain Interface、Resource Schema、API・UI IR契約 |
| Intent / Plan test | 意図解決の期待条件、許可操作・依存関係・スキーマ |
| Presentation test | UI IR、登録済みコンポーネント、A2UI変換 |
| Security test | 未許可操作、AI出力、接続先・認可境界、Secrets混入 |
| Compatibility / regression | バージョン、Adapter、既存挙動との互換性 |
| Integration / E2E | EngineからClientと独立したモックDomainまで |
| AI evaluation | Intent精度、Plan・Presentation妥当性、速度、トークン・コスト |

実装が存在する段階から該当するテストを追加する。PRの基礎チェックは自動化し、不合格・未実行の必須チェックでリリースしない。外部AI出力についてはスキーマ、意味・期待条件、契約、セキュリティを評価し、固定テキストの一致のみを合格基準としない。AI評価は決定的なセキュリティ検証の代替ではない。評価条件とベースラインは[Environment Management](environments.md)に従う。

## Release and security
- ビルド成果物、コミット、依存lockfile、仕様・Adapterバージョン、対象環境、設定・評価結果、承認・デプロイ結果を追跡する。環境別の成果物が必要なら対象ビルドを検証する。
- 外部PRの未信頼コードにデプロイ用資格情報・本番Secretsを渡さない。CIとデプロイの権限を最小化・分離し、Productionへの展開は明示的に承認する。
- StagingとProductionはキャッシュ・Secrets・権限を分離し、PoCは公開モック読み取りと後続の模擬Actionのみとする。
- リリース後の健全性を検証し、問題時に停止・復旧できるよう構成する。[Availability & Recovery](recovery.md)の復旧方針に従う。ロールバックと互換性の具体手順は詳細設計で定義する。
- 一時環境の作成・削除はINFRA-0005に従う。

## Pending
workflowとブランチ保護・承認設定、具体的な必須チェック、評価閾値、IaC製品・state backend、デプロイ資格情報、成果物保持・費用・復旧の詳細は未確定。本書は設計方針であり、実際のworkflow作成・テスト実行・デプロイ・プロビジョニングは未実施。

## References
- [INFRA-0006](../adr/INFRA-0006.md)
- [Environment Management](environments.md)
- [Security & Secrets](security.md)
- [ADR-0027: Layered Versioning](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0027-layered-versioning.md)
- [NexGen Roadmap](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/roadmap.md)
