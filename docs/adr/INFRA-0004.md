# INFRA-0004: Layered Trust Architecture

- Status: Accepted
- Date: 2026-12-26

## Context
NexGenのEngine、Client、AI Provider、外部Domainは異なる信頼境界を持つ。生成されたIntent、Plan、Presentationや外部データを実行権限として扱うことはできない。ADR-0017のセキュリティ原則とDomainの独立性を、リファレンス実装のインフラに適用する必要がある。

## Decision
Layered Trust Architectureを採用する。Client、Engine、AI、Adapter、Action、Infrastructure、Domainの各責務に応じてポリシー・検証・認可・Secrets管理を分離する。AIは提案・計画に限定し、信頼された決定的な処理が実行可否を判定する。Domainは業務操作の最終認可を担う。NexGenはDomain内部の認証基盤・Secrets・ネットワーク・DBを管理しない。

初期のリファレンス実装ではCloudflare WorkersのSecrets bindingをEngineのサーバー側資格情報の候補とする。開発・デプロイ環境、用途、接続先ごとに権限を限定する。SecretsはAIへの入力、Client配信物、共有キャッシュ、ログ、ソースコードに含めない。実行時に必要な秘密情報のみを信頼されたAdapter等に渡す。公開モックデータの読み取りPoCを先行し、Actionは後続の模擬操作のみとする。

以下の詳細設計を[Security & Secrets](../infrastructure/security.md)で追跡する。論理モジュール分離は独立したプロセス・資格情報の隔離を保証しないため、強い隔離が必要な処理は別途配置境界を検討する。仕様のDeployment Independentを維持する。

## Alternatives
- A. Centralized Security: Engineに管理を集約。
- B. Decentralized Security: 各システムの独立管理のみ。

## Consequences
共通原則とドメイン独立性を両立し、最小権限と防御の多層化を図れる。境界ごとの契約、検証、資格情報のライフサイクル、監査、障害時の拒否動作およびテストが必要になる。具体的な認証方式、資格情報構成、物理隔離、運用手順は未確定。安全性は実装・検証が完了するまで保証しない。

## Related
- [Security & Secrets](../infrastructure/security.md)
- [ADR-0017](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0017-security-trust.md)
- [ADR-0016](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0016-policy-based-hybrid.md)
- [ADR-0014](https://github.com/NexGen-org/nexgen-specification/blob/main/docs/adr/0014-trusted-ui.md)
