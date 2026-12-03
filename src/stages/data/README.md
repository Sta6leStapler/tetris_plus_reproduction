# ステージデータ自動読み込みフォルダ (`src/stages/data/`)

このフォルダ（またはサブフォルダ）に `.json` ファイルを配置すると、起動時・ビルド時に **`stageLoader.ts` が自動で読み込み、`id` 昇順で面選択画面に反映**されます。

## 対応フォーマット
1. **1ステージ単体JSON**（開発モードのステージエディタ「JSON書き出し」で出力される形式）
   - 例: `src/stages/data/egypt/stage_004.json`
2. **複数ステージパックJSON**（`{ "version": 1, "stages": [ ... ] }` 形式）
   - 例: `src/stages/data/egypt.json`（30面まとめなど）

## ルール
- `id` はステージ番号として使われます（例: `1` 〜 `150`）。
- `world` には `"egypt"` / `"angkor_wat"` / `"maya"` / `"knossos"` / `"atlantis"` のいずれかを指定すると、面選択画面のワールド別タブに自動分類されます。
- 同じ `id` が `src/stages/stages.json` と `src/stages/data/` の両方にある場合、`data/` 側のファイルが優先されます。
