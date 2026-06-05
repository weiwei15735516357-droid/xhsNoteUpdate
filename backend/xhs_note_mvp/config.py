import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .models import AppConfig, FeishuSettings, ServerSettings


def parse_feishu_base_url(base_url: str) -> dict:
    parsed = urlparse(base_url)
    parts = [part for part in parsed.path.split("/") if part]
    app_token = ""
    if "base" in parts:
        index = parts.index("base")
        if index + 1 < len(parts):
            app_token = parts[index + 1]
    query = parse_qs(parsed.query)
    return {
        "app_token": app_token,
        "table_id": query.get("table", [""])[0],
        "view_id": query.get("view", [""])[0],
    }


def load_config(path: str | Path) -> AppConfig:
    config_path = Path(path)
    raw = json.loads(config_path.read_text(encoding="utf-8"))
    feishu = raw.get("feishu", {})
    server = raw.get("server", {})

    return AppConfig(
        feishu=FeishuSettings(
            app_id=feishu["app_id"],
            app_secret=feishu["app_secret"],
            app_token=feishu["app_token"],
            table_id=feishu["table_id"],
            view_id=feishu.get("view_id", ""),
            cover_mode=feishu.get("cover_mode", "attachment"),
        ),
        server=ServerSettings(
            host=server.get("host", "127.0.0.1"),
            port=int(server.get("port", 8766)),
        ),
    )


def save_config(path: str | Path, config: AppConfig) -> None:
    payload = {
        "server": {
            "host": config.server.host,
            "port": config.server.port,
        },
        "feishu": {
            "app_id": config.feishu.app_id,
            "app_secret": config.feishu.app_secret,
            "app_token": config.feishu.app_token,
            "table_id": config.feishu.table_id,
            "view_id": config.feishu.view_id,
            "cover_mode": config.feishu.cover_mode,
        },
    }
    Path(path).write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
