# M1-04 Selection read (Local)
- 基準: 実装 main 7f0539b68ea5ba7a69d0d1d83e5545ff6d66a3c8 / 固定済み M0 詳細契約と A2UI 1.0。
- `resource.navigate` は現在有効な一覧、可視ID、明示的な対象Intentのみ。詳細1件、比較2〜5件。旧状態・他owner・未表示IDは拒否する。
- 新規Manifest Contextを確認、条件/必須順序/優先順序を保持。選択順に個別GET、各結果を次のGETの前に検証。違反時は部分的な成功UIを返さない。結果の描画順は実効順とID tie-break。選択順と取得Revisionを表示し、原子的スナップショットとは主張しない。
- 信頼済みClient shellに選択欄を追加。A2UIは固定のColumn/Textのまま。詳細/比較から新規一覧にのみ遷移可能。継続・再同期・自然言語・更新・本番認証・互換性のない操作のclarificationは未実装。
- 検証: HTTP contract、単体・Golden・profile、型/Lint/build、CLI smoke、Playwrightを既存CIで実行する。CI結果と実機確認をもって受入を判定する。
- 新規インフラ・資格情報・旧Worker流用なし。
