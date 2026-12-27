# INFRA-0006: Progressive IaC

- Status: Accepted
- Date: 2026-12-27

## Context
初期PoCでは構成の再現性と品質検証を確保しつつ、過度なインフラ管理や常設環境を避けたい。AIによる生成結果は非決定的なため、通常のソフトウェアテストに加え、契約・期待条件・品質の評価が必要になる。

## Decision
Progressive IaCを採用する。初期はWorker構成のWrangler設定、pnpm workspaceとlockfile、GitHub ActionsによるCI/CDをコードで管理する方針とする。クラウドリソース管理の複雑化に応じてTerraformまたはOpenTofu等のIaC導入を検討し、初期の必須依存とはしない。対象はNexGenのEngine、Client、キャッシュ、関連運用基盤のみであり、外部Domainのインフラやデプロイを管理しない。

PRの決定的な品質ゲート、必要時のPreview/Evaluation、mainへの統合、Stagingでの検証、承認後のProductionへの展開という段階的なパイプラインを採用する。AIの評価は固定文字列の一致のみを要求せず、契約と期待条件に照らして判定する。AI評価で認可・セキュリティ・契約の決定的検証を代替しない。環境・資格情報・成果物の分離と追跡性はINFRA-0004/0005に従う。

## Alternatives
- A. Manual Infrastructure: 手動管理を中心とする。
- B. Full IaC: 初期からインフラ全体をIaCで管理する。

## Consequences
初期構築を抑えながら再現性、変更履歴、検証とリリースの統制を確保する。未コード化の設定は記録し、ドリフト・手動変更・移行時の二重管理を防ぐ必要がある。具体的なworkflow、IaC製品・状態管理、承認権限、評価閾値、ロールバック条件は詳細設計で決定する。実際のCI/CD設定やクラウドリソース作成は未実施。

## Related
- [IaC / CI/CD](../infrastructure/delivery.md)
- [INFRA-0001](INFRA-0001.md)
- [INFRA-0004](INFRA-0004.md)
- [INFRA-0005](INFRA-0005.md)
- [ADR-0027](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0027-layered-versioning.md)
