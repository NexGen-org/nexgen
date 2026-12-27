# INFRA-0005: Hybrid Environment

- Status: Accepted
- Date: 2026-12-27

## Context
通常のアプリケーション検証に加え、NexGenではIntent解決、Plan、Presentation、AIモデル、プロンプト、キャッシュ戦略の評価が必要になる。常設環境を用途ごとに増やすと初期運用負荷が増える。

## Decision
Hybrid Environmentを採用する。LocalとStagingを初期の固定された開発・検証環境とし、Productionは正式公開時に追加する。PreviewはPRの検証、EvaluationはAI品質・性能・コストの比較を目的に必要時のみ作成する。Evaluationは独立した常設環境を要求せず、再現可能なCI評価ジョブでもよい。

同じコードリビジョンと互換性が検証された成果物を環境間で昇格させ、環境固有の構成、Secrets、キャッシュ、アクセス権限を分離する。モデル、プロンプト、構成、データセット、仕様・実装のバージョンを評価結果に記録する。一時環境は期限・費用・削除の責任を定める。Productionを含むv0.1 PoCのActionは模擬操作のみとし、外部Domainの環境構成を強制・管理しない。

## Alternatives
- A. Single Environment: 単一環境。
- B. Fixed Environments: 固定環境のみ。

## Consequences
初期の運用を抑えつつ、PRやAIの変更を隔離して検証できる。環境間の差分管理、評価再現性、権限分離、削除漏れ防止が必要になる。[Environment Management](../infrastructure/environments.md)で詳細を追跡する。具体的な環境名、アカウント、デプロイ設定、評価閾値、リリースゲートは未確定。環境の作成・実装は未実施。

## Related
- [INFRA-0004](INFRA-0004.md)
- [ADR-0018: Deployment Independent](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0018-deployment-independent.md)
- [ADR-0027: Layered Versioning](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0027-layered-versioning.md)
