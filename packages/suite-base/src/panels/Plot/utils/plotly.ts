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
 * データセットラベルからトピック名とフィールドパスを抽出する
 * 例: "/vehicle/status/velocity_status.longitudinal_velocity"
 *   → topic: "/vehicle/status/velocity_status", field: "longitudinal_velocity"
 */
function parseDatasetLabel(label: string): { topic: string; field: string } {
  // ラベルは通常 "/topic/path.field.subfield" の形式
  const firstDotIndex = label.indexOf(".");
  if (firstDotIndex === -1) {
    return { topic: label, field: "" };
  }
  return {
    topic: label.substring(0, firstDotIndex),
    field: label.substring(firstDotIndex + 1),
  };
}

/**
 * PlotlyのPythonコードを生成する（MCAP読み込み版）
 */
export function generatePlotlyCode(options: PlotlyExportOptions): string {
  const { datasets, config, xAxisRange, yAxisRange, title } = options;

  const lines: string[] = [];

  // ヘッダーコメント
  lines.push(`#!/usr/bin/env python3`);
  lines.push(`"""
Plotly plot generated from Lichtblick

必要なパッケージ:
    pip install mcap mcap-ros2-support plotly

使い方:
    1. BAG_PATH にMCAPファイルのパスを設定
    2. python ${sanitizeFilename(title ?? "plot")}.py を実行
"""`);
  lines.push("");

  // インポート
  lines.push("from pathlib import Path");
  lines.push("from typing import Any");
  lines.push("import struct");
  lines.push("");
  lines.push("from mcap.reader import make_reader");
  lines.push("from mcap_ros2.decoder import DecoderFactory");
  lines.push("import plotly.graph_objects as go");
  lines.push("");

  // BAG_PATH設定
  lines.push("# " + "=".repeat(44));
  lines.push("# MCAPファイルのパス (必要に応じて変更してください)");
  lines.push("# " + "=".repeat(44));
  lines.push(
    'BAG_PATH = "/home/masa/lichtblick2/rosbag2_autoware_3mps/rosbag2_autoware_0.mcap"',
  );
  lines.push("");

  // CDRパーサー関数群
  lines.push(generateCdrParserFunctions());

  // シリーズ定義
  lines.push("# " + "=".repeat(44));
  lines.push("# プロットするデータ系列の定義");
  lines.push("# " + "=".repeat(44));
  lines.push("");
  lines.push("SERIES_CONFIG = [");
  datasets.forEach((dataset, index) => {
    const { topic, field } = parseDatasetLabel(dataset.label);
    const pathConfig = config.paths[index];
    const color = pathConfig?.color ?? getDefaultColor(index);
    const lineSize = pathConfig?.lineSize ?? 1;
    const showLine = pathConfig?.showLine !== false;

    lines.push("    {");
    lines.push(`        "topic": "${topic}",`);
    lines.push(`        "field": "${field}",`);
    lines.push(`        "name": "${pathConfig?.label ?? dataset.label}",`);
    lines.push(`        "color": "${color}",`);
    lines.push(`        "line_width": ${lineSize},`);
    lines.push(`        "mode": "${showLine ? "lines" : "markers"}",`);
    lines.push("    },");
  });
  lines.push("]");
  lines.push("");

  // レイアウト設定
  lines.push("# レイアウト設定");
  lines.push("LAYOUT_CONFIG = {");
  lines.push(`    "title": "${title ?? "Plot"}",`);
  lines.push(`    "showlegend": ${config.showLegend ? "True" : "False"},`);
  if (xAxisRange) {
    lines.push(`    "xaxis_range": [${xAxisRange.min}, ${xAxisRange.max}],`);
  }
  if (yAxisRange) {
    lines.push(`    "yaxis_range": [${yAxisRange.min}, ${yAxisRange.max}],`);
  }
  lines.push(`    "template": "plotly_white",`);
  lines.push("}");
  lines.push("");

  // メイン関数
  lines.push(generateMainFunction());

  return lines.join("\n");
}

/**
 * CDRパーサー関数群を生成
 */
function generateCdrParserFunctions(): string {
  return `
# ${"=".repeat(44)}
# ユーティリティ関数
# ${"=".repeat(44)}

def get_nested_value(obj: Any, path: str) -> Any:
    """Get a nested value using dot notation (supports both dict and object)"""
    if not path:
        return obj
    for key in path.split('.'):
        if hasattr(obj, key):
            obj = getattr(obj, key)
        elif isinstance(obj, dict):
            obj = obj.get(key)
        else:
            return None
    return obj


# ${"=".repeat(44)}
# ros2idl用の手動CDRパーサー (フォールバック)
# ${"=".repeat(44)}

def align(offset: int, alignment: int) -> int:
    return (offset + alignment - 1) & ~(alignment - 1)


def parse_string(data: bytes, offset: int) -> tuple[str, int]:
    str_len = struct.unpack_from('<I', data, offset)[0]
    offset += 4
    s = data[offset:offset + str_len - 1].decode('utf-8') if str_len > 0 else ""
    offset += str_len
    return s, offset


def parse_header(data: bytes, offset: int) -> tuple[dict, int]:
    sec = struct.unpack_from('<i', data, offset)[0]
    offset += 4
    nanosec = struct.unpack_from('<I', data, offset)[0]
    offset += 4
    frame_id, offset = parse_string(data, offset)
    return {'sec': sec, 'nanosec': nanosec, 'frame_id': frame_id}, offset


def parse_velocity_report(data: bytes) -> dict:
    offset = 4
    header, offset = parse_header(data, offset)
    offset = align(offset, 4)
    longitudinal_velocity = struct.unpack_from('<f', data, offset)[0]
    offset += 4
    lateral_velocity = struct.unpack_from('<f', data, offset)[0]
    offset += 4
    heading_rate = struct.unpack_from('<f', data, offset)[0]
    return {
        'header': header,
        'longitudinal_velocity': longitudinal_velocity,
        'lateral_velocity': lateral_velocity,
        'heading_rate': heading_rate,
    }


def parse_twist_stamped(data: bytes) -> dict:
    offset = 4
    header, offset = parse_header(data, offset)
    offset = align(offset, 4)
    linear_x, linear_y, linear_z, angular_x, angular_y, angular_z = struct.unpack_from('<6d', data, offset)
    return {
        'header': header,
        'twist': {
            'linear': {'x': linear_x, 'y': linear_y, 'z': linear_z},
            'angular': {'x': angular_x, 'y': angular_y, 'z': angular_z},
        }
    }


def parse_steering_report(data: bytes) -> dict:
    offset = 4
    header, offset = parse_header(data, offset)
    offset = align(offset, 4)
    steering_tire_angle = struct.unpack_from('<f', data, offset)[0]
    return {'header': header, 'steering_tire_angle': steering_tire_angle}


# ros2idl用パーサー (必要に応じて追加)
MANUAL_PARSERS = {
    'autoware_auto_vehicle_msgs/msg/VelocityReport': parse_velocity_report,
    'geometry_msgs/msg/TwistStamped': parse_twist_stamped,
    'autoware_auto_vehicle_msgs/msg/SteeringReport': parse_steering_report,
}

`;
}

/**
 * メイン関数を生成
 */
function generateMainFunction(): string {
  return `
# ${"=".repeat(44)}
# データ読み取り関数
# ${"=".repeat(44)}

def read_topic_data(bag_path: str, topic: str, field_path: str) -> tuple[list, list]:
    """MCAPのスキーマ情報を使って動的にパースする"""
    timestamps = []
    values = []

    # まずトピックのエンコーディングとスキーマ名を確認
    with open(bag_path, "rb") as f:
        reader = make_reader(f)
        summary = reader.get_summary()

        encoding = None
        schema_name = None
        for channel in summary.channels.values():
            if channel.topic == topic:
                schema = summary.schemas.get(channel.schema_id)
                if schema:
                    encoding = schema.encoding
                    schema_name = schema.name
                break

    if encoding is None:
        print(f"  Warning: Topic {topic} not found")
        return timestamps, values

    # ros2idl → 手動パーサーを使用
    if encoding == "ros2idl":
        parser = MANUAL_PARSERS.get(schema_name)
        if parser is None:
            print(f"  Warning: No manual parser for {schema_name} (ros2idl)")
            return timestamps, values

        with open(bag_path, "rb") as f:
            reader = make_reader(f)
            for _, _, message in reader.iter_messages(topics=[topic]):
                t = message.log_time / 1e9
                try:
                    msg = parser(message.data)
                    value = get_nested_value(msg, field_path)
                    if value is not None:
                        timestamps.append(t)
                        values.append(float(value))
                except Exception as e:
                    print(f"  Error parsing: {e}")
                    break
        return timestamps, values

    # ros2msg → DecoderFactoryで自動パース
    decoder = DecoderFactory()
    with open(bag_path, "rb") as f:
        reader = make_reader(f, decoder_factories=[decoder])

        for _, _, message, ros_msg in reader.iter_decoded_messages(topics=[topic]):
            t = message.log_time / 1e9
            value = get_nested_value(ros_msg, field_path)
            if value is not None:
                timestamps.append(t)
                values.append(float(value))

    return timestamps, values


def main():
    bag_path = Path(BAG_PATH)

    if not bag_path.exists():
        print(f"Error: File not found: {bag_path}")
        print("Please set BAG_PATH to your MCAP file path.")
        return

    # Read data for each series
    print("=== Reading data ===")
    series_data = []

    for series_cfg in SERIES_CONFIG:
        topic = series_cfg["topic"]
        field = series_cfg["field"]
        timestamps, values = read_topic_data(bag_path, topic, field)

        if timestamps:
            print(f"  {topic}.{field}: {len(timestamps)} points")
            series_data.append({
                "x": timestamps,
                "y": values,
                "name": series_cfg["name"],
                "color": series_cfg["color"],
                "line_width": series_cfg["line_width"],
                "mode": series_cfg["mode"],
            })
        else:
            print(f"  {topic}.{field}: No data")

    if not series_data:
        print("No data to plot")
        return

    # Create plot
    print("\\n=== Creating plot ===")
    fig = go.Figure()

    for series in series_data:
        fig.add_trace(go.Scatter(
            x=series["x"],
            y=series["y"],
            mode=series["mode"],
            name=series["name"],
            line=dict(color=series["color"], width=series["line_width"]),
        ))

    layout_args = {
        "title": LAYOUT_CONFIG.get("title", "Plot"),
        "showlegend": LAYOUT_CONFIG.get("showlegend", True),
        "template": LAYOUT_CONFIG.get("template", "plotly_white"),
    }

    if "xaxis_range" in LAYOUT_CONFIG:
        layout_args["xaxis"] = dict(range=LAYOUT_CONFIG["xaxis_range"])

    if "yaxis_range" in LAYOUT_CONFIG:
        layout_args["yaxis"] = dict(range=LAYOUT_CONFIG["yaxis_range"])

    fig.update_layout(**layout_args)

    # Show and save
    fig.show()

    # Save as HTML
    output_path = bag_path.parent / f"{bag_path.stem}_plot.html"
    fig.write_html(str(output_path))
    print(f"Saved to {output_path}")


if __name__ == "__main__":
    main()
`;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
}

function getDefaultColor(index: number): string {
  const colors = [
    "#1f77b4",
    "#ff7f0e",
    "#2ca02c",
    "#d62728",
    "#9467bd",
    "#8c564b",
    "#e377c2",
    "#7f7f7f",
    "#bcbd22",
    "#17becf",
  ];
  return colors[index % colors.length]!;
}

export function downloadPlotlyCode(filename: string, code: string): void {
  const blob = new Blob([code], { type: "text/plain" });
  downloadFiles([{ blob, fileName: `${filename}.py` }]);
}
