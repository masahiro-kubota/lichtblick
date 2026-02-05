# Export Plotly 実装計画

## 役割分担

| 確認タイプ | 担当 | 例 |
|-----------|------|-----|
| コマンド実行・エラー確認 | **Claude** | `npm run typecheck`, `npm run build` |
| UI動作確認 | **人間** | Lichtblickでメニュー表示、ファイルダウンロード |
| 生成コード実行 | **人間** | Pythonでplotlyコード実行 |

---

## 実装手順

### Phase 1: 新規ファイル作成（既存コードに影響なし）

#### Step 1.1: plotly.ts を作成

**作業内容:**
- `packages/suite-base/src/panels/Plot/utils/plotly.ts` を新規作成
- Plotlyコード生成関数とダウンロード関数を実装

**確認 (Claude):**
- TypeScriptエラーチェック実行

---

### Phase 2: PlotCoordinator にメソッド追加

#### Step 2.1: 範囲取得メソッドを追加

**作業内容:**
- `PlotCoordinator.ts` に `getXAxisRange()` と `getYAxisRange()` を追加

**確認 (Claude):**
- TypeScriptエラーチェック実行

---

### Phase 3: コンテキストメニューに統合

#### Step 3.1: import文を追加

**作業内容:**
- `usePlotInteractionHandlers.ts` に plotly.ts からのimportを追加

#### Step 3.2: メニュー項目を追加

**作業内容:**
- `getPanelContextMenuItems` 関数内にPlotlyエクスポートのメニュー項目を追加
- `useCallback` の依存配列に `config` を追加

**確認 (Claude):**
- TypeScriptエラーチェック実行

---

### Phase 4: ビルド確認

**作業内容 (Claude):**
```bash
npm run typecheck
npm run build
```

**確認 (Claude):**
- ビルド成功を確認

---

### Phase 5: 実機テスト 【人間確認必要】

**作業内容 (人間):**
1. Lichtblickを起動
2. rosbagを開く
3. Plotパネルを追加
4. トピックを選択してプロットを表示
5. 表示範囲をズーム/パン
6. 右クリックでコンテキストメニューを開く
7. 「Export as Plotly code」を選択
8. ダウンロードされた.pyファイルを確認

**確認ポイント (人間):**
- [ ] メニューに「Export as Plotly code」が表示されるか
- [ ] クリックで.pyファイルがダウンロードされるか
- [ ] 生成されたコードにデータが含まれているか

---

### Phase 6: 生成コードの実行テスト 【人間確認必要】

**作業内容 (人間):**
```bash
pip install plotly
python downloaded_plot.py
```

**確認ポイント (人間):**
- [ ] Pythonで実行できるか
- [ ] Plotlyのグラフが表示されるか
- [ ] Lichtblickでの表示と同様のグラフになっているか

---

## 実装チェックリスト

```
Phase 1: 新規ファイル作成
  [ ] Step 1.1: plotly.ts 作成完了
  [ ] Claude: TypeScriptエラーチェック

Phase 2: PlotCoordinator 修正
  [ ] Step 2.1: メソッド追加完了
  [ ] Claude: TypeScriptエラーチェック

Phase 3: メニュー統合
  [ ] Step 3.1: import追加完了
  [ ] Step 3.2: メニュー項目追加完了
  [ ] Claude: TypeScriptエラーチェック

Phase 4: ビルド確認
  [ ] Claude: npm run typecheck 成功
  [ ] Claude: npm run build 成功

Phase 5: 実機テスト 【人間】
  [ ] 人間: Lichtblick UIで動作確認

Phase 6: 生成コードテスト 【人間】
  [ ] 人間: Pythonで実行成功
```

---

## ロールバック手順

問題が発生した場合：

```bash
# 変更をすべて取り消す
git checkout -- packages/suite-base/src/panels/Plot/

# または特定ファイルのみ
git checkout -- packages/suite-base/src/panels/Plot/utils/plotly.ts
git checkout -- packages/suite-base/src/panels/Plot/hooks/usePlotInteractionHandlers.ts
git checkout -- packages/suite-base/src/panels/Plot/PlotCoordinator.ts
```
