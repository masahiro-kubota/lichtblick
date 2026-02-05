# Export Plotly 機能実装ガイド

## 概要

Lichtblickのプロットパネルの現在の状態（選択トピック、描画方法、表示範囲）をPlotlyのPythonコードとしてエクスポートする機能を実装します。

## 実装方針

**方法1: 既存Plotパネルを拡張**

既存のCSVエクスポート機能と同様に、コンテキストメニュー（右クリック）に「Export as Plotly code」を追加する。

---

## 本体コード改造箇所（最小限）

### 変更ファイル一覧

| ファイル | 変更内容 | 変更量 |
|---------|----------|--------|
| `utils/plotly.ts` | **新規作成** | 約80行 |
| `hooks/usePlotInteractionHandlers.ts` | メニュー項目1つ追加 | +15行 |
| `PlotCoordinator.ts` | メソッド2つ追加 | +14行 |

**ベースパス**: `packages/suite-base/src/panels/Plot/`

---

## 変更詳細

### 1. 新規ファイル: `utils/plotly.ts`

```typescript
// SPDX-FileCopyrightText: Copyright (C) 2023-2026 Bayerische Motoren Werke Aktiengesellschaft (BMW AG)<lichtblick@bmwgroup.com>
// SPDX-License-Identifier: MPL-2.0

import { Immutable } from "@lichtblick/suite";
import { CsvDataset } from "@lichtblick/suite-base/panels/Plot/builders/IDatasetsBuilder";
import { downloadFiles } from "@lichtblick/suite-base/util/download";

import { PlotConfig } from "./config";

export type PlotlyExportOptions = {
  datasets: Immutable<CsvDataset[]>;
  config: Immutable<PlotConfig>;
  xAxisRange?: { min: number; max: number };
  yAxisRange?: { min: number; max: number };
  title?: string;
};

/**
 * PlotlyのPythonコードを生成する
 */
export function generatePlotlyCode(options: PlotlyExportOptions): string {
  const { datasets, config, xAxisRange, yAxisRange, title } = options;

  const lines: string[] = [
    "import plotly.graph_objects as go",
    "",
    "# データ定義",
  ];

  // 各シリーズのデータを変数として定義
  datasets.forEach((dataset, index) => {
    const seriesName = sanitizeVariableName(dataset.label);
    lines.push(`# Series ${index + 1}: ${dataset.label}`);
    lines.push(`${seriesName}_x = ${JSON.stringify(dataset.data.map((d) => d.x))}`);
    lines.push(`${seriesName}_y = ${JSON.stringify(dataset.data.map((d) => d.value))}`);
    lines.push("");
  });

  // Figure作成
  lines.push("# Figure作成");
  lines.push("fig = go.Figure()");
  lines.push("");

  // トレース追加
  lines.push("# トレース追加");
  datasets.forEach((dataset, index) => {
    const seriesName = sanitizeVariableName(dataset.label);
    const pathConfig = config.paths[index];
    const color = pathConfig?.color ?? getDefaultColor(index);
    const lineSize = pathConfig?.lineSize ?? 1;
    const showLine = pathConfig?.showLine !== false;

    lines.push(`fig.add_trace(go.Scatter(`);
    lines.push(`    x=${seriesName}_x,`);
    lines.push(`    y=${seriesName}_y,`);
    lines.push(`    mode="${showLine ? "lines" : "markers"}",`);
    lines.push(`    name="${pathConfig?.label ?? dataset.label}",`);
    lines.push(`    line=dict(color="${color}", width=${lineSize}),`);
    lines.push(`))`);
    lines.push("");
  });

  // レイアウト設定
  lines.push("# レイアウト設定");
  lines.push("fig.update_layout(");
  lines.push(`    title="${title ?? "Plot"}",`);
  lines.push(`    showlegend=${config.showLegend ? "True" : "False"},`);

  // X軸設定
  if (xAxisRange) {
    lines.push(`    xaxis=dict(range=[${xAxisRange.min}, ${xAxisRange.max}]),`);
  }

  // Y軸設定
  if (yAxisRange) {
    lines.push(`    yaxis=dict(range=[${yAxisRange.min}, ${yAxisRange.max}]),`);
  }

  lines.push(`    template="plotly_white",`);
  lines.push(")");
  lines.push("");

  // 表示
  lines.push("fig.show()");
  lines.push("");
  lines.push("# HTMLファイルとして保存する場合");
  lines.push('# fig.write_html("plot.html")');
  lines.push("");
  lines.push("# 画像として保存する場合（kaleido必要）");
  lines.push('# fig.write_image("plot.png", width=1200, height=600, scale=2)');

  return lines.join("\n");
}

function sanitizeVariableName(name: string): string {
  return name
    .replace(/[^a-zA-Z0-9_]/g, "_")
    .replace(/^[0-9]/, "_$&")
    .toLowerCase();
}

function getDefaultColor(index: number): string {
  const colors = [
    "#1f77b4", "#ff7f0e", "#2ca02c", "#d62728",
    "#9467bd", "#8c564b", "#e377c2", "#7f7f7f",
    "#bcbd22", "#17becf",
  ];
  return colors[index % colors.length]!;
}

export function downloadPlotlyCode(filename: string, code: string): void {
  const blob = new Blob([code], { type: "text/plain" });
  downloadFiles([{ blob, fileName: `${filename}.py` }]);
}
```

---

### 2. 修正: `hooks/usePlotInteractionHandlers.ts`

#### 追加するimport（23行目付近）

```typescript
import { downloadCSV } from "@lichtblick/suite-base/panels/Plot/utils/csv";
import { downloadPlotlyCode, generatePlotlyCode } from "@lichtblick/suite-base/panels/Plot/utils/plotly";  // ← 追加
```

#### 追加するメニュー項目（223行目付近、CSVダウンロードの後）

**変更前:**
```typescript
  const getPanelContextMenuItems = useCallback(() => {
    const items: PanelContextMenuItem[] = [
      {
        type: "item",
        label: "Download plot data as CSV",
        onclick: async () => {
          const data = await coordinator?.getCsvData();
          if (!data || !isMounted()) {
            return;
          }

          downloadCSV(customTitle ?? "plot_data", data, xAxisMode);
        },
      },
    ];
    return items;
  }, [coordinator, customTitle, isMounted, xAxisMode]);
```

**変更後:**
```typescript
  const getPanelContextMenuItems = useCallback(() => {
    const items: PanelContextMenuItem[] = [
      {
        type: "item",
        label: "Download plot data as CSV",
        onclick: async () => {
          const data = await coordinator?.getCsvData();
          if (!data || !isMounted()) {
            return;
          }

          downloadCSV(customTitle ?? "plot_data", data, xAxisMode);
        },
      },
      {
        type: "item",
        label: "Export as Plotly code",
        onclick: async () => {
          const data = await coordinator?.getCsvData();
          if (!data || !isMounted()) {
            return;
          }

          const code = generatePlotlyCode({
            datasets: data,
            config,
            xAxisRange: coordinator?.getXAxisRange(),
            yAxisRange: coordinator?.getYAxisRange(),
            title: customTitle,
          });
          downloadPlotlyCode(customTitle ?? "plot", code);
        },
      },
    ];
    return items;
  }, [config, coordinator, customTitle, isMounted, xAxisMode]);  // ← configを依存配列に追加
```

---

### 3. 修正: `PlotCoordinator.ts`

#### 追加するメソッド（クラスの末尾、`destroy()`メソッドの近くなど）

```typescript
  /**
   * 現在のX軸の表示範囲を取得
   * 優先順位: interactionBounds > globalBounds > configBounds
   */
  public getXAxisRange(): { min: number; max: number } | undefined {
    const min = this.interactionBounds?.x.min ?? this.globalBounds?.min ?? this.configBounds.x.min;
    const max = this.interactionBounds?.x.max ?? this.globalBounds?.max ?? this.configBounds.x.max;
    if (min != undefined && max != undefined) {
      return { min, max };
    }
    return undefined;
  }

  /**
   * 現在のY軸の表示範囲を取得
   * 優先順位: interactionBounds > configBounds
   */
  public getYAxisRange(): { min: number; max: number } | undefined {
    const min = this.interactionBounds?.y.min ?? this.configBounds.y.min;
    const max = this.interactionBounds?.y.max ?? this.configBounds.y.max;
    if (min != undefined && max != undefined) {
      return { min, max };
    }
    return undefined;
  }
```

---

## 生成されるPlotlyコード例

```python
import plotly.graph_objects as go

# データ定義
# Series 1: /vehicle/velocity
_vehicle_velocity_x = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5]
_vehicle_velocity_y = [10.5, 11.2, 12.1, 11.8, 12.5, 13.0]

# Series 2: /vehicle/acceleration
_vehicle_acceleration_x = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5]
_vehicle_acceleration_y = [0.5, 0.8, 0.3, -0.2, 0.4, 0.2]

# Figure作成
fig = go.Figure()

# トレース追加
fig.add_trace(go.Scatter(
    x=_vehicle_velocity_x,
    y=_vehicle_velocity_y,
    mode="lines",
    name="/vehicle/velocity",
    line=dict(color="#1f77b4", width=1),
))

fig.add_trace(go.Scatter(
    x=_vehicle_acceleration_x,
    y=_vehicle_acceleration_y,
    mode="lines",
    name="/vehicle/acceleration",
    line=dict(color="#ff7f0e", width=1),
))

# レイアウト設定
fig.update_layout(
    title="Vehicle Data",
    showlegend=True,
    xaxis=dict(range=[0.0, 0.5]),
    yaxis=dict(range=[-1.0, 15.0]),
    template="plotly_white",
)

fig.show()

# HTMLファイルとして保存する場合
# fig.write_html("plot.html")

# 画像として保存する場合（kaleido必要）
# fig.write_image("plot.png", width=1200, height=600, scale=2)
```

---

## 使い方

1. Plotパネルでデータを表示
2. 必要に応じてズーム/パンで表示範囲を調整
3. パネル上で右クリック
4. 「Export as Plotly code」を選択
5. `.py`ファイルがダウンロードされる

---

## 取得できる情報

| 項目 | 取得元 | 備考 |
|------|--------|------|
| プロットデータ | `getCsvData()` | 既存機能を流用 |
| トピック/フィールド | `config.paths` | |
| シリーズの色 | `config.paths[i].color` | |
| 線の太さ | `config.paths[i].lineSize` | |
| 線/マーカー | `config.paths[i].showLine` | |
| カスタムラベル | `config.paths[i].label` | |
| X軸範囲（ズーム含む） | `getXAxisRange()` | 新規追加 |
| Y軸範囲（ズーム含む） | `getYAxisRange()` | 新規追加 |
| レジェンド表示 | `config.showLegend` | |
| パネルタイトル | `customTitle` | |

---

## 将来の拡張アイデア

1. **テンプレート選択**: 論文用、プレゼン用などのスタイル
2. **Jupyter Notebook形式**: `.ipynb`としてエクスポート
3. **複数パネル統合**: 複数のPlotパネルを一つのsubplotsにまとめる
4. **mcapから直接読み込むコード生成**: rosbag再生なしでデータを取得するコードも生成
