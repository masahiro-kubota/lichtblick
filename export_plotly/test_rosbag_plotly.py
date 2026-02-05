#!/usr/bin/env python3
"""
rosbagからPlotlyで描画するテストスクリプト

必要なパッケージ:
    pip install mcap plotly

使い方:
    1. BAG_PATH にMCAPファイルのパスを設定
    2. python test_rosbag_plotly.py を実行
"""

from mcap.reader import make_reader
import struct
import plotly.graph_objects as go
from pathlib import Path
from typing import Any


# ============================================
# ここにrosbagのパスを入力してください
# ============================================
BAG_PATH = "/home/masa/lichtblick2/rosbag2_autoware_3mps/rosbag2_autoware_0.mcap"  # <-- ここを編集


# ============================================
# CDR パーサー (ROS2 メッセージ用)
# ============================================

def align(offset: int, alignment: int) -> int:
    """Align offset to the specified boundary"""
    return (offset + alignment - 1) & ~(alignment - 1)


def parse_string(data: bytes, offset: int) -> tuple[str, int]:
    """Parse a CDR string, return (string, new_offset)"""
    str_len = struct.unpack_from('<I', data, offset)[0]
    offset += 4
    s = data[offset:offset + str_len - 1].decode('utf-8') if str_len > 0 else ""
    offset += str_len
    return s, offset


def parse_header(data: bytes, offset: int) -> tuple[dict, int]:
    """Parse std_msgs/Header, return (header_dict, new_offset)"""
    sec = struct.unpack_from('<i', data, offset)[0]
    offset += 4
    nanosec = struct.unpack_from('<I', data, offset)[0]
    offset += 4
    frame_id, offset = parse_string(data, offset)
    return {'sec': sec, 'nanosec': nanosec, 'frame_id': frame_id}, offset


def get_nested_value(obj: dict, path: str) -> Any:
    """Get a nested value from a dict using dot notation (e.g., 'twist.linear.x')"""
    keys = path.split('.')
    for key in keys:
        if isinstance(obj, dict):
            obj = obj.get(key)
        else:
            return None
    return obj


# ============================================
# メッセージ型別パーサー
# ============================================

def parse_velocity_report(data: bytes) -> dict:
    """Parse autoware_auto_vehicle_msgs/msg/VelocityReport"""
    offset = 4  # Skip CDR header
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
    """Parse geometry_msgs/msg/TwistStamped"""
    offset = 4  # Skip CDR header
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
    """Parse autoware_auto_vehicle_msgs/msg/SteeringReport"""
    offset = 4  # Skip CDR header
    header, offset = parse_header(data, offset)
    offset = align(offset, 4)
    steering_tire_angle = struct.unpack_from('<f', data, offset)[0]
    return {
        'header': header,
        'steering_tire_angle': steering_tire_angle,
    }


# メッセージ型名とパーサーの対応表
MESSAGE_PARSERS = {
    'autoware_auto_vehicle_msgs/msg/VelocityReport': parse_velocity_report,
    'geometry_msgs/msg/TwistStamped': parse_twist_stamped,
    'autoware_auto_vehicle_msgs/msg/SteeringReport': parse_steering_report,
}


# ============================================
# データ読み取り関数
# ============================================

def read_topic_data(bag_path: str, topic: str, field_path: str) -> tuple[list, list]:
    """
    Read data from a topic and extract a specific field.

    Args:
        bag_path: Path to the MCAP file
        topic: Topic name (e.g., "/vehicle/status/velocity_status")
        field_path: Field path within the message (e.g., "longitudinal_velocity" or "twist.linear.x")

    Returns:
        (timestamps, values) tuple
    """
    timestamps = []
    values = []

    with open(bag_path, "rb") as f:
        reader = make_reader(f)
        summary = reader.get_summary()

        # Find the schema for this topic
        schema_name = None
        for channel in summary.channels.values():
            if channel.topic == topic:
                schema = summary.schemas.get(channel.schema_id)
                if schema:
                    schema_name = schema.name
                break

        if schema_name is None:
            print(f"Warning: Topic {topic} not found in bag")
            return timestamps, values

        parser = MESSAGE_PARSERS.get(schema_name)
        if parser is None:
            print(f"Warning: No parser for message type {schema_name}")
            print(f"  Available parsers: {list(MESSAGE_PARSERS.keys())}")
            return timestamps, values

        for schema, channel, message in reader.iter_messages(topics=[topic]):
            t = message.log_time / 1e9
            try:
                msg = parser(message.data)
                value = get_nested_value(msg, field_path)
                if value is not None:
                    timestamps.append(t)
                    values.append(value)
            except Exception as e:
                print(f"Error parsing message: {e}")
                break

    return timestamps, values


def list_topics(bag_path: str) -> dict:
    """List all topics in the bag, return dict of topic -> (schema_name, count)"""
    topics = {}
    with open(bag_path, "rb") as f:
        reader = make_reader(f)
        summary = reader.get_summary()

        for channel_id, channel in summary.channels.items():
            schema = summary.schemas.get(channel.schema_id)
            count = summary.statistics.channel_message_counts.get(channel_id, 0)
            schema_name = schema.name if schema else 'unknown'
            topics[channel.topic] = (schema_name, count)

    return topics


# ============================================
# メイン処理
# ============================================

def main():
    bag_path = Path(BAG_PATH)

    if not bag_path.exists():
        print(f"Error: File not found: {bag_path}")
        print("Please set BAG_PATH to your MCAP file path.")
        return

    # List topics
    print("=== Topics ===")
    topics = list_topics(bag_path)
    for topic, (schema_name, count) in sorted(topics.items()):
        supported = "✓" if schema_name in MESSAGE_PARSERS else " "
        print(f"  [{supported}] {topic}: {schema_name} ({count} msgs)")

    # ============================================
    # ここでデータを読み取り、プロットを作成
    # ============================================

    # 例: 速度データを読み取る
    print("\n=== Reading data ===")

    series_data = []

    # Series 1: longitudinal velocity
    t1, v1 = read_topic_data(bag_path, "/vehicle/status/velocity_status", "longitudinal_velocity")
    if t1:
        print(f"  /vehicle/status/velocity_status.longitudinal_velocity: {len(t1)} points")
        series_data.append({
            'x': t1,
            'y': v1,
            'name': '/vehicle/status/velocity_status.longitudinal_velocity',
        })

    # Series 2: twist linear x
    t2, v2 = read_topic_data(bag_path, "/localization/twist", "twist.linear.x")
    if t2:
        print(f"  /localization/twist.twist.linear.x: {len(t2)} points")
        series_data.append({
            'x': t2,
            'y': v2,
            'name': '/localization/twist.twist.linear.x',
        })

    if not series_data:
        print("No data to plot")
        return

    # Create plot
    print("\n=== Creating plot ===")
    fig = go.Figure()

    for series in series_data:
        fig.add_trace(go.Scatter(
            x=series['x'],
            y=series['y'],
            mode='lines',
            name=series['name']
        ))

    fig.update_layout(
        title="Plot from MCAP",
        xaxis_title="Time (s)",
        yaxis_title="Value",
        legend=dict(
            yanchor="top",
            y=0.99,
            xanchor="left",
            x=0.01
        )
    )

    output_path = bag_path.parent / f"{bag_path.stem}_plot.html"
    fig.write_html(str(output_path))
    print(f"Saved to {output_path}")


if __name__ == "__main__":
    main()
